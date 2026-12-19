import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUserFromRequest } from "@/lib/auth/getCurrentUser";
import { getMinioClient, getDefaultBucket, ensureBucket } from "@/lib/minio";
import { convertToPdf } from "@/lib/office/convertToPdf";
import { uploadFile } from "@/lib/minio/upload";

function isOfficeDocument(fileName: string, fileType: string): boolean {
  const lowerName = fileName.toLowerCase();
  return (
    fileType === "application/msword" ||
    fileType ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    fileType === "application/vnd.ms-excel" ||
    fileType ===
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
    fileType === "application/vnd.ms-powerpoint" ||
    fileType ===
      "application/vnd.openxmlformats-officedocument.presentationml.presentation" ||
    /\.(doc|docx|xls|xlsx|ppt|pptx)$/.test(lowerName)
  );
}

function generateLibraryPdfCacheKey(sectionId: string, itemId: string): string {
  return `library/${sectionId}/converted-pdf/${itemId}.pdf`;
}

/**
 * GET /api/library/stream/[id] - Stream a library file inline from MinIO
 * - For inline viewing (?download=1 not set): Office files (DOC/DOCX/XLS/XLSX/PPT/PPTX)
 *   are converted to PDF and cached in MinIO, matching case attachments behavior.
 * - For downloads (?download=1): Always streams the original uploaded file.
 * - Supports HTTP Range requests for video playback.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const item = await prisma.libraryItem.findUnique({ where: { id } });
    if (!item) {
      return NextResponse.json({ error: "Library item not found" }, { status: 404 });
    }

    const client = getMinioClient();
    const bucket = getDefaultBucket();
    await ensureBucket(bucket);

    const { searchParams } = new URL(request.url);
    const isDownload = searchParams.get("download") === "1";
    const disposition = isDownload ? "attachment" : "inline";

    let storageKey = item.storageKey;
    let contentType = item.fileType;
    let fileName = item.fileName;

    // For inline preview of Office files, convert to PDF and cache in MinIO
    if (!isDownload && isOfficeDocument(item.fileName, item.fileType)) {
      const pdfStorageKey = generateLibraryPdfCacheKey(item.sectionId, item.id);
      try {
        await client.statObject(bucket, pdfStorageKey);
        storageKey = pdfStorageKey;
        contentType = "application/pdf";
        fileName = item.fileName.replace(/\.[^/.]+$/, "") + ".pdf";
      } catch (err: any) {
        if (err?.code === "NoSuchKey" || err?.code === "NotFound") {
          const origStream = await client.getObject(bucket, item.storageKey);
          const origChunks: Buffer[] = [];
          for await (const chunk of origStream) {
            origChunks.push(chunk);
          }
          const origBuffer = Buffer.concat(origChunks);

          try {
            const pdfBuffer = await convertToPdf(origBuffer, item.fileName);
            await uploadFile(pdfBuffer, pdfStorageKey, {
              contentType: "application/pdf",
            });
            storageKey = pdfStorageKey;
            contentType = "application/pdf";
            fileName = item.fileName.replace(/\.[^/.]+$/, "") + ".pdf";
          } catch (conversionError: any) {
            console.error("Error converting library Office file to PDF:", conversionError);
            return NextResponse.json(
              {
                error: "Failed to convert Office file to PDF",
                details:
                  conversionError?.message ||
                  "Conversion failed. Please ensure LibreOffice is installed and accessible.",
              },
              { status: 500 }
            );
          }
        } else {
          throw err;
        }
      }
    }

    const stat = await client.statObject(bucket, storageKey);
    const totalSize = stat.size;
    const rangeHeader = request.headers.get("range");

    if (rangeHeader && !isDownload) {
      const match = rangeHeader.match(/bytes=(\d+)-(\d*)/);
      if (match) {
        const start = parseInt(match[1], 10);
        const end = match[2] ? parseInt(match[2], 10) : totalSize - 1;
        const clampedEnd = Math.min(end, totalSize - 1);
        const length = clampedEnd - start + 1;

        const stream = await client.getPartialObject(
          bucket,
          storageKey,
          start,
          length
        );
        const chunks: Buffer[] = [];
        for await (const chunk of stream) {
          chunks.push(chunk);
        }
        const buffer = Buffer.concat(chunks);

        return new NextResponse(buffer, {
          status: 206,
          headers: {
            "Content-Type": contentType,
            "Content-Range": `bytes ${start}-${clampedEnd}/${totalSize}`,
            "Accept-Ranges": "bytes",
            "Content-Length": buffer.length.toString(),
            "Cache-Control": "private, max-age=3600",
          },
        });
      }
    }

    const fileStream = await client.getObject(bucket, storageKey);
    const chunks: Buffer[] = [];
    for await (const chunk of fileStream) {
      chunks.push(chunk);
    }
    const fileBuffer = Buffer.concat(chunks);

    return new NextResponse(fileBuffer, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `${disposition}; filename="${encodeURIComponent(fileName)}"`,
        "Content-Length": totalSize.toString(),
        "Accept-Ranges": "bytes",
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (error: any) {
    if (error?.code === "NoSuchKey" || error?.code === "NotFound") {
      return NextResponse.json(
        { error: "File not found in storage" },
        { status: 404 }
      );
    }
    console.error("Error streaming library item:", error);
    return NextResponse.json(
      { error: "Failed to stream library item" },
      { status: 500 }
    );
  }
}
