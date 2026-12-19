"use client";

let pdfjsPromise: Promise<typeof import("pdfjs-dist")> | null = null;

/**
 * Lazily load pdfjs-dist on the client only and configure the self-hosted worker.
 * Using /pdf.worker.min.mjs keeps PDF rendering working offline and under strict CSP,
 * including on Android Chromium browsers that lack a built-in PDF viewer plugin.
 */
export async function getPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import("pdfjs-dist").then((pdfjsLib) => {
      if (typeof window !== "undefined") {
        pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      }
      return pdfjsLib;
    });
  }
  return pdfjsPromise;
}

// Simple in-memory cache for rendered PDF page-1 thumbnail data URLs
const thumbnailCache = new Map<string, string>();
const inflightThumbnails = new Map<string, Promise<string>>();

/**
 * Render the first page of a PDF (from a URL or File) to a PNG data URL thumbnail.
 * Results for URL keys are cached in memory for the session.
 */
export async function renderPdfThumbnail(
  source: { url: string; cacheKey: string } | { file: File; cacheKey: string },
  maxWidth = 360
): Promise<string> {
  const { cacheKey } = source;
  const cached = thumbnailCache.get(cacheKey);
  if (cached) return cached;

  const inflight = inflightThumbnails.get(cacheKey);
  if (inflight) return inflight;

  const promise = (async () => {
    const pdfjsLib = await getPdfjs();
    let data: ArrayBuffer;

    if ("file" in source) {
      data = await source.file.arrayBuffer();
    } else {
      const response = await fetch(source.url);
      if (!response.ok) {
        throw new Error(`Failed to fetch PDF (${response.status})`);
      }
      data = await response.arrayBuffer();
    }

    const loadingTask = pdfjsLib.getDocument({ data });
    const pdfDoc = await loadingTask.promise;

    try {
      const page = await pdfDoc.getPage(1);
      const baseViewport = page.getViewport({ scale: 1 });
      const dpr = typeof window !== "undefined" ? Math.min(window.devicePixelRatio || 1, 2) : 1;
      const scale = Math.min((maxWidth * dpr) / baseViewport.width, 2);
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));

      const context = canvas.getContext("2d");
      if (!context) {
        throw new Error("Could not create canvas 2D context");
      }

      // Fill white background so transparent PDFs look clean in dark mode too
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({
        canvasContext: context,
        canvas,
        viewport,
      }).promise;

      const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
      thumbnailCache.set(cacheKey, dataUrl);
      return dataUrl;
    } finally {
      await loadingTask.destroy();
    }
  })().finally(() => {
    inflightThumbnails.delete(cacheKey);
  });

  inflightThumbnails.set(cacheKey, promise);
  return promise;
}
