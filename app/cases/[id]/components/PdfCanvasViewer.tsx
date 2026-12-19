"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, AlertCircle, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getPdfjs } from "@/lib/pdf/pdfjs";

interface PdfCanvasViewerProps {
  data: ArrayBuffer;
  zoom: number;
  fileName: string;
  onDownload: () => void;
  onPageCountChange?: (count: number) => void;
  /** Called on a clean click/tap (not a drag/pan) inside the viewer */
  onPaneClick?: () => void;
}

/**
 * Cross-platform PDF viewer rendered with PDF.js onto <canvas> elements.
 * Works reliably on Android Chromium large touch displays as well as desktop browsers.
 * Supports default left-click/drag panning with grab/grabbing hand cursor.
 */
export function PdfCanvasViewer({
  data,
  zoom,
  fileName,
  onDownload,
  onPageCountChange,
  onPaneClick,
}: PdfCanvasViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [pdfDoc, setPdfDoc] = useState<any>(null);
  const [pageCount, setPageCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(800);

  // Drag-to-pan state
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef<{
    x: number;
    y: number;
    scrollLeft: number;
    scrollTop: number;
    moved: boolean;
  } | null>(null);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const el = containerRef.current;
    if (!el) return;
    panStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      scrollLeft: el.scrollLeft,
      scrollTop: el.scrollTop,
      moved: false,
    };
    setIsPanning(true);
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture is unavailable
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = panStartRef.current;
    const el = containerRef.current;
    if (!start || !el) return;

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (!start.moved && (Math.abs(dx) > 4 || Math.abs(dy) > 4)) {
      start.moved = true;
    }

    el.scrollLeft = start.scrollLeft - dx;
    el.scrollTop = start.scrollTop - dy;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = panStartRef.current;
    const el = containerRef.current;
    panStartRef.current = null;
    setIsPanning(false);
    if (el) {
      try {
        el.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
    if (start && !start.moved) {
      onPaneClick?.();
    }
  };

  // Measure container width so pages fit nicely on any screen size
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateWidth = () => {
      const w = el.clientWidth;
      if (w > 0) {
        setContainerWidth(Math.max(240, w - 32));
      }
    };

    updateWidth();

    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Load PDF document when data changes
  useEffect(() => {
    let cancelled = false;
    let loadingTask: any = null;

    setLoading(true);
    setError(null);
    setPdfDoc(null);
    setPageCount(0);

    (async () => {
      try {
        const pdfjsLib = await getPdfjs();
        // Pass a copy of the buffer so PDF.js worker transferring it doesn't detach caller's buffer
        const dataCopy = data.slice(0);
        loadingTask = pdfjsLib.getDocument({ data: dataCopy });
        const doc = await loadingTask.promise;

        if (cancelled) {
          await loadingTask.destroy();
          return;
        }

        setPdfDoc(doc);
        setPageCount(doc.numPages);
        onPageCountChange?.(doc.numPages);
        setLoading(false);
      } catch (err: any) {
        if (!cancelled) {
          console.error("PDF.js failed to load document:", err);
          setError(err?.message || "Unable to render PDF document.");
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      if (loadingTask) {
        loadingTask.destroy().catch(() => {});
      }
    };
  }, [data, onPageCountChange]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center w-full h-full gap-3">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        <p className="text-sm text-muted-foreground">Rendering PDF...</p>
      </div>
    );
  }

  if (error || !pdfDoc) {
    return (
      <div className="flex flex-col items-center justify-center w-full h-full gap-4 p-8 text-center">
        <AlertCircle className="h-8 w-8 text-destructive" />
        <div>
          <p className="text-sm font-medium text-destructive mb-1">
            Failed to render PDF
          </p>
          <p className="text-xs text-muted-foreground">
            {error || "This PDF could not be displayed inline."}
          </p>
        </div>
        <Button variant="outline" onClick={onDownload}>
          <Download className="h-4 w-4 mr-2" />
          Download to view
        </Button>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className={`w-full h-full overflow-auto px-4 py-4 flex flex-col items-center gap-4 select-none touch-none ${
        isPanning ? "cursor-grabbing" : "cursor-grab"
      }`}
      aria-label={`PDF viewer for ${fileName}`}
    >
      {Array.from({ length: pageCount }, (_, i) => i + 1).map((pageNumber) => (
        <PdfPageCanvas
          key={`${pageNumber}`}
          pdfDoc={pdfDoc}
          pageNumber={pageNumber}
          targetWidth={Math.min(containerWidth, 1200) * zoom}
        />
      ))}
    </div>
  );
}

interface PdfPageCanvasProps {
  pdfDoc: any;
  pageNumber: number;
  targetWidth: number;
}

function PdfPageCanvas({ pdfDoc, pageNumber, targetWidth }: PdfPageCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [rendering, setRendering] = useState(true);

  useEffect(() => {
    let cancelled = false;
    let renderTask: any = null;

    (async () => {
      try {
        setRendering(true);
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const scale = targetWidth / baseViewport.width;
        const dpr = typeof window !== "undefined" ? Math.min(window.devicePixelRatio || 1, 2) : 1;
        const viewport = page.getViewport({ scale: scale * dpr });

        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;

        const context = canvas.getContext("2d");
        if (!context) return;

        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        canvas.style.width = `${Math.floor(viewport.width / dpr)}px`;
        canvas.style.height = `${Math.floor(viewport.height / dpr)}px`;

        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);

        renderTask = page.render({
          canvasContext: context,
          canvas,
          viewport,
        });

        await renderTask.promise;
        if (!cancelled) {
          setRendering(false);
        }
      } catch (err: any) {
        // Ignore cancellation errors triggered when zoom/document changes rapidly
        if (err?.name !== "RenderingCancelledException" && !cancelled) {
          console.error(`Error rendering PDF page ${pageNumber}:`, err);
          setRendering(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      if (renderTask) {
        try {
          renderTask.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, [pdfDoc, pageNumber, targetWidth]);

  return (
    <div className="relative bg-white shadow-md rounded border border-border/60 flex-shrink-0 overflow-hidden">
      <canvas ref={canvasRef} className="block" />
      {rendering && (
        <div className="absolute inset-0 flex items-center justify-center bg-white/70">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      )}
    </div>
  );
}
