"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  Download,
  Loader2,
  X,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Move,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { PdfCanvasViewer } from "./PdfCanvasViewer";

export interface ViewerAttachment {
  id: string;
  fileName: string;
  fileType: string;
  /** Optional custom stream URL (e.g. for linked Library items) */
  streamUrl?: string;
  /** Optional custom download URL (e.g. for linked Library items) */
  downloadUrl?: string;
}

interface FileViewerModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  attachmentId: string;
  fileName: string;
  fileType: string;
  streamUrl?: string;
  downloadUrl?: string;
  /** Optional list of attachments to enable Previous / Next navigation inside the modal */
  attachments?: ViewerAttachment[];
  /** Callback invoked when the user navigates to another attachment */
  onNavigate?: (attachment: ViewerAttachment) => void;
}

export function FileViewerModal({
  open,
  onOpenChange,
  attachmentId,
  fileName,
  fileType,
  streamUrl,
  downloadUrl,
  attachments,
  onNavigate,
}: FileViewerModalProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [pdfData, setPdfData] = useState<ArrayBuffer | null>(null);
  const [pdfPageCount, setPdfPageCount] = useState<number>(0);

  // Zoom and pan state (zoom applies to both images and PDFs; pan applies to images)
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const imageContainerRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);

  const isImage = fileType.startsWith("image/");
  const isPdf =
    fileType === "application/pdf" ||
    fileName.toLowerCase().endsWith(".pdf") ||
    fileType === "application/msword" ||
    fileType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    fileType === "application/vnd.ms-excel" ||
    fileType === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
    fileType === "application/vnd.ms-powerpoint" ||
    fileType === "application/vnd.openxmlformats-officedocument.presentationml.presentation";

  // Navigation state
  const currentIndex = attachments ? attachments.findIndex((a) => a.id === attachmentId) : -1;
  const hasMultiple = Boolean(attachments && attachments.length > 1 && onNavigate && currentIndex >= 0);
  const hasPrev = hasMultiple && currentIndex > 0;
  const hasNext = hasMultiple && attachments != null && currentIndex < attachments.length - 1;

  const handlePrev = useCallback(() => {
    if (hasPrev && attachments && onNavigate) {
      onNavigate(attachments[currentIndex - 1]);
    }
  }, [hasPrev, attachments, onNavigate, currentIndex]);

  const handleNext = useCallback(() => {
    if (hasNext && attachments && onNavigate) {
      onNavigate(attachments[currentIndex + 1]);
    }
  }, [hasNext, attachments, onNavigate, currentIndex]);

  // Keyboard navigation (Left / Right arrows)
  useEffect(() => {
    if (!open || !hasMultiple) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        handlePrev();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        handleNext();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, hasMultiple, handlePrev, handleNext]);

  // Fetch file stream whenever modal opens or attachment changes
  useEffect(() => {
    if (!open || !attachmentId) return;

    let cancelled = false;
    let createdUrl: string | null = null;
    const abortController = new AbortController();

    setLoading(true);
    setError(null);
    setObjectUrl(null);
    setPdfData(null);
    setPdfPageCount(0);
    // Reset zoom and pan when opening a new file
    setZoom(1);
    setPan({ x: 0, y: 0 });

    const targetStreamUrl = streamUrl || `/api/attachments/stream/${attachmentId}`;

    fetch(targetStreamUrl, {
      signal: abortController.signal,
    })
      .then(async (response) => {
        if (!response.ok) {
          let errorMessage = response.statusText;
          try {
            const errorData = await response.json();
            if (errorData.error) {
              errorMessage = errorData.error;
              if (errorData.details) {
                errorMessage += `: ${errorData.details}`;
              }
            }
          } catch {
            // If JSON parsing fails, use status text
          }
          throw new Error(`Failed to load file: ${errorMessage}`);
        }
        return response.blob();
      })
      .then(async (blob) => {
        if (cancelled) return;

        if (isPdf) {
          const buffer = await blob.arrayBuffer();
          if (cancelled) return;
          setPdfData(buffer);
        } else {
          createdUrl = URL.createObjectURL(blob);
          setObjectUrl(createdUrl);
        }
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled || err?.name === "AbortError") return;
        console.error("Error loading file:", err);
        setError(err.message || "Failed to load file");
        setLoading(false);
      });

    return () => {
      cancelled = true;
      abortController.abort();
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [open, attachmentId, streamUrl, isPdf]);

  // Zoom functions
  const handleZoomIn = useCallback(() => {
    setZoom((prev) => Math.min(prev + 0.25, isPdf ? 3 : 5));
  }, [isPdf]);

  const handleZoomOut = useCallback(() => {
    setZoom((prev) => Math.max(prev - 0.25, 0.5));
  }, []);

  const handleResetZoom = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  // Pan functions (drag to pan for images)
  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (zoom > 1) {
        setIsDragging(true);
        setDragStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
      }
    },
    [zoom, pan]
  );

  const handleMouseMove = useCallback(
    (e: React.MouseEvent) => {
      if (isDragging && zoom > 1) {
        setPan({
          x: e.clientX - dragStart.x,
          y: e.clientY - dragStart.y,
        });
      }
    },
    [isDragging, zoom, dragStart]
  );

  const handleMouseUp = useCallback(() => {
    setIsDragging(false);
  }, []);

  // Wheel zoom
  const handleWheel = useCallback(
    (e: React.WheelEvent) => {
      if (isImage && e.ctrlKey) {
        e.preventDefault();
        const delta = e.deltaY > 0 ? -0.1 : 0.1;
        setZoom((prev) => Math.max(0.5, Math.min(5, prev + delta)));
      }
    },
    [isImage]
  );

  const handleDownload = () => {
    window.open(downloadUrl || `/api/attachments/file/${attachmentId}`, "_blank");
  };

  const canZoom = isImage || isPdf;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-6xl w-[95vw] h-[90vh] p-0 flex flex-col"
        aria-describedby="file-viewer-description"
      >
        <span id="file-viewer-description" className="sr-only">
          File viewer for {fileName}
        </span>
        <DialogHeader className="px-6 py-3 border-b flex-shrink-0 pr-12">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 flex-1 min-w-0">
              <DialogTitle className="text-base sm:text-lg font-semibold truncate min-w-0">
                {fileName}
              </DialogTitle>
              {hasMultiple && attachments && (
                <span className="text-xs text-muted-foreground whitespace-nowrap px-2 py-0.5 rounded-full bg-muted">
                  {currentIndex + 1} / {attachments.length}
                </span>
              )}
              {isPdf && pdfPageCount > 0 && !loading && !error && (
                <span className="hidden sm:inline text-xs text-muted-foreground whitespace-nowrap">
                  {pdfPageCount} {pdfPageCount === 1 ? "page" : "pages"}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0">
              {canZoom && (
                <>
                  {zoom !== 1 && (
                    <div className="hidden sm:flex items-center gap-1 px-1.5 text-xs text-muted-foreground tabular-nums">
                      {isImage && zoom > 1 && <Move className="h-3 w-3" />}
                      <span>{Math.round(zoom * 100)}%</span>
                    </div>
                  )}
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={handleZoomOut}
                    title="Zoom Out (Ctrl + Scroll)"
                    disabled={zoom <= 0.5}
                  >
                    <ZoomOut className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={handleResetZoom}
                    title="Reset Zoom"
                    disabled={zoom === 1 && pan.x === 0 && pan.y === 0}
                  >
                    <RotateCcw className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={handleZoomIn}
                    title="Zoom In (Ctrl + Scroll)"
                    disabled={zoom >= (isPdf ? 3 : 5)}
                  >
                    <ZoomIn className="h-4 w-4" />
                  </Button>
                </>
              )}
              <Button
                variant="outline"
                size="icon"
                onClick={handleDownload}
                title="Download"
              >
                <Download className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </DialogHeader>

        <div className="relative flex-1 overflow-hidden bg-muted/30 flex items-center justify-center">
          {/* Previous attachment button */}
          {hasMultiple && (
            <Button
              variant="secondary"
              size="icon"
              onClick={handlePrev}
              disabled={!hasPrev}
              title="Previous attachment (←)"
              aria-label="Previous attachment"
              className="absolute left-3 top-1/2 -translate-y-1/2 z-20 h-12 w-12 rounded-full shadow-lg bg-background/85 hover:bg-background border border-border/60 backdrop-blur-sm disabled:opacity-30"
            >
              <ChevronLeft className="h-6 w-6" />
            </Button>
          )}

          {/* Next attachment button */}
          {hasMultiple && (
            <Button
              variant="secondary"
              size="icon"
              onClick={handleNext}
              disabled={!hasNext}
              title="Next attachment (→)"
              aria-label="Next attachment"
              className="absolute right-3 top-1/2 -translate-y-1/2 z-20 h-12 w-12 rounded-full shadow-lg bg-background/85 hover:bg-background border border-border/60 backdrop-blur-sm disabled:opacity-30"
            >
              <ChevronRight className="h-6 w-6" />
            </Button>
          )}

          {loading && (
            <div className="flex flex-col items-center gap-4">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
              <p className="text-sm text-muted-foreground">
                {fileType.includes("word") ||
                fileType.includes("excel") ||
                fileType.includes("powerpoint")
                  ? "Converting to PDF..."
                  : "Loading file..."}
              </p>
            </div>
          )}

          {error && (
            <div className="flex flex-col items-center gap-4 text-center p-6">
              <X className="h-8 w-8 text-destructive" />
              <div>
                <p className="text-sm font-medium text-destructive mb-1">
                  Failed to load file
                </p>
                <p className="text-xs text-muted-foreground">{error}</p>
              </div>
              <Button variant="outline" onClick={handleDownload}>
                <Download className="h-4 w-4 mr-2" />
                Download instead
              </Button>
            </div>
          )}

          {!loading && !error && (
            <div className="w-full h-full flex items-center justify-center">
              {isImage && objectUrl ? (
                <div
                  ref={imageContainerRef}
                  className="w-full h-full flex items-center justify-center overflow-hidden p-4 sm:px-16"
                  onMouseDown={handleMouseDown}
                  onMouseMove={handleMouseMove}
                  onMouseUp={handleMouseUp}
                  onMouseLeave={handleMouseUp}
                  onWheel={handleWheel}
                  style={{
                    cursor:
                      zoom > 1 ? (isDragging ? "grabbing" : "grab") : "default",
                  }}
                >
                  <img
                    ref={imageRef}
                    src={objectUrl}
                    alt={fileName}
                    className="max-w-full max-h-full object-contain select-none"
                    style={{
                      transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                      transition: isDragging ? "none" : "transform 0.1s ease-out",
                    }}
                    draggable={false}
                  />
                </div>
              ) : isPdf && pdfData ? (
                <div className="w-full h-full sm:px-14">
                  <PdfCanvasViewer
                    data={pdfData}
                    zoom={zoom}
                    fileName={fileName}
                    onDownload={handleDownload}
                    onPageCountChange={setPdfPageCount}
                  />
                </div>
              ) : (
                <div className="text-center p-8">
                  <p className="text-sm text-muted-foreground mb-4">
                    Preview not available for this file type
                  </p>
                  <Button onClick={handleDownload}>
                    <Download className="h-4 w-4 mr-2" />
                    Download file
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
