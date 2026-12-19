"use client";

import { useEffect, useRef, useState } from "react";
import { FileIcon, defaultStyles } from "react-file-icon";
import { Folder, Image as ImageIcon, Loader2 } from "lucide-react";
import { renderPdfThumbnail } from "@/lib/pdf/pdfjs";

interface AttachmentThumbnailProps {
  /** Attachment ID for uploaded attachments */
  attachmentId?: string;
  /** Optional explicit stream URL (e.g. for Library items) */
  streamUrl?: string;
  /** Raw File object for staged (not yet uploaded) files */
  file?: File;
  fileName: string;
  fileType: string;
  isDicomBundle?: boolean;
  /** Container aspect/size classes; defaults to full width 4:3 thumbnail box */
  className?: string;
}

export function AttachmentThumbnail({
  attachmentId,
  streamUrl,
  file,
  fileName,
  fileType,
  isDicomBundle,
  className = "w-full aspect-[4/3]",
}: AttachmentThumbnailProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [localImageUrl, setLocalImageUrl] = useState<string | null>(null);
  const [pdfThumbUrl, setPdfThumbUrl] = useState<string | null>(null);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfError, setPdfError] = useState(false);

  const isImage = fileType.startsWith("image/");
  const isPdf =
    fileType === "application/pdf" || fileName.toLowerCase().endsWith(".pdf");

  // Lazy-observe visibility before fetching/rendering PDF thumbnails
  useEffect(() => {
    if (!isPdf) return;
    const el = containerRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "200px" }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [isPdf]);

  // Create object URL for staged local image files
  useEffect(() => {
    if (!isImage || !file) return;
    const url = URL.createObjectURL(file);
    setLocalImageUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [isImage, file]);

  // Generate PDF page-1 thumbnail when visible
  useEffect(() => {
    if (!isPdf || !isVisible) return;
    let cancelled = false;

    const source = file
      ? { file, cacheKey: `file:${file.name}:${file.size}:${file.lastModified}` }
      : streamUrl
      ? { url: streamUrl, cacheKey: `url:${streamUrl}` }
      : attachmentId
      ? { url: `/api/attachments/stream/${attachmentId}`, cacheKey: `att:${attachmentId}` }
      : null;

    if (!source) return;

    setPdfLoading(true);
    setPdfError(false);

    renderPdfThumbnail(source)
      .then((dataUrl) => {
        if (!cancelled) {
          setPdfThumbUrl(dataUrl);
          setPdfLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          console.error("Failed to render PDF thumbnail:", err);
          setPdfError(true);
          setPdfLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isPdf, isVisible, attachmentId, streamUrl, file]);

  const renderFallbackIcon = () => {
    if (isDicomBundle) {
      return <Folder className="h-12 w-12 text-blue-600" />;
    }

    const extension = fileName.split(".").pop()?.toLowerCase() || "";
    if (isImage) {
      return <ImageIcon className="h-10 w-10 text-blue-500" aria-label="Image file" />;
    }

    const fileIconProps =
      extension && defaultStyles[extension as keyof typeof defaultStyles]
        ? { ...defaultStyles[extension as keyof typeof defaultStyles] }
        : {};

    return (
      <div className="w-12 h-12 flex items-center justify-center">
        <FileIcon
          extension={extension || undefined}
          {...fileIconProps}
          labelColor="#ffffff"
          labelUppercase={false}
        />
      </div>
    );
  };

  const imageSrc = file
    ? localImageUrl
    : streamUrl
    ? streamUrl
    : attachmentId
    ? `/api/attachments/stream/${attachmentId}`
    : null;

  return (
    <div
      ref={containerRef}
      className={`relative overflow-hidden rounded-md bg-muted/60 border border-border/50 flex items-center justify-center ${className}`}
    >
      {isImage && imageSrc && !imageError ? (
        <img
          src={imageSrc}
          alt={fileName}
          loading="lazy"
          onError={() => setImageError(true)}
          className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
        />
      ) : isPdf && pdfThumbUrl && !pdfError ? (
        <img
          src={pdfThumbUrl}
          alt={fileName}
          className="w-full h-full object-cover object-top bg-white transition-transform duration-200 group-hover:scale-[1.03]"
        />
      ) : isPdf && pdfLoading ? (
        <div className="flex flex-col items-center justify-center gap-1 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" />
          <span className="text-[10px]">Loading preview</span>
        </div>
      ) : (
        renderFallbackIcon()
      )}
    </div>
  );
}
