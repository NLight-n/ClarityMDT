import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUserFromRequest } from "@/lib/auth/getCurrentUser";
import { uploadFile, generateLibraryStorageKey } from "@/lib/minio/upload";
import {
  LIBRARY_MAX_FILE_SIZE,
  detectLibraryCategory,
  isLibraryFileAllowed,
} from "@/lib/library/constants";

// GET /api/library/items - List library items (optionally filtered by sectionId or search)
export async function GET(request: NextRequest) {
  try {
    const user = await getCurrentUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const sectionId = searchParams.get("sectionId");
    const search = searchParams.get("search")?.trim();

    const where: any = {};
    if (sectionId) {
      where.sectionId = sectionId;
    }
    if (search) {
      where.OR = [
        { title: { contains: search, mode: "insensitive" } },
        { fileName: { contains: search, mode: "insensitive" } },
      ];
    }

    const items = await prisma.libraryItem.findMany({
      where,
      include: {
        section: { select: { id: true, name: true } },
        uploadedBy: { select: { id: true, name: true } },
        _count: { select: { caseLinks: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json(items);
  } catch (error) {
    console.error("Error fetching library items:", error);
    return NextResponse.json(
      { error: "Failed to fetch library items" },
      { status: 500 }
    );
  }
}

// POST /api/library/items - Upload a new educational material into a section
export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const sectionId = (formData.get("sectionId") as string | null)?.trim();
    const titleInput = (formData.get("title") as string | null)?.trim();

    if (!file) {
      return NextResponse.json({ error: "File is required" }, { status: 400 });
    }
    if (!sectionId) {
      return NextResponse.json(
        { error: "Section is required" },
        { status: 400 }
      );
    }

    const section = await prisma.librarySection.findUnique({
      where: { id: sectionId },
    });
    if (!section) {
      return NextResponse.json({ error: "Section not found" }, { status: 404 });
    }

    if (file.size > LIBRARY_MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: "File exceeds maximum allowed size of 10MB" },
        { status: 400 }
      );
    }

    if (!isLibraryFileAllowed(file.name, file.type)) {
      return NextResponse.json(
        {
          error:
            "Unsupported file type. Allowed: PDF, Images, Word, Excel, PowerPoint, Text/CSV, Short Videos (MP4, WebM, MOV, OGG).",
        },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const storageKey = generateLibraryStorageKey(sectionId, file.name);
    const contentType = file.type || "application/octet-stream";

    await uploadFile(buffer, storageKey, { contentType });

    const category = detectLibraryCategory(file.name, contentType);
    const defaultTitle = file.name.replace(/\.[^/.]+$/, "");
    const title = titleInput || defaultTitle || file.name;

    const item = await prisma.libraryItem.create({
      data: {
        sectionId,
        title,
        fileName: file.name,
        fileType: contentType,
        fileSize: file.size,
        storageKey,
        category,
        uploadedById: user.id,
      },
      include: {
        section: { select: { id: true, name: true } },
        uploadedBy: { select: { id: true, name: true } },
        _count: { select: { caseLinks: true } },
      },
    });

    return NextResponse.json(item, { status: 201 });
  } catch (error) {
    console.error("Error uploading library item:", error);
    return NextResponse.json(
      { error: "Failed to upload library item" },
      { status: 500 }
    );
  }
}
