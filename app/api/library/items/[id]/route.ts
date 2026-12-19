import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUserFromRequest } from "@/lib/auth/getCurrentUser";
import { getMinioClient, getDefaultBucket } from "@/lib/minio";
import { createAuditLog, AuditAction, getIpAddress } from "@/lib/audit/logger";
import { canManageLibraryRole } from "@/lib/library/constants";
import { z } from "zod";

const updateItemSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(500).optional().nullable(),
  sectionId: z.string().uuid().optional(),
});

// GET /api/library/items/[id]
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
    const item = await prisma.libraryItem.findUnique({
      where: { id },
      include: {
        section: { select: { id: true, name: true } },
        uploadedBy: { select: { id: true, name: true } },
        _count: { select: { caseLinks: true } },
      },
    });

    if (!item) {
      return NextResponse.json({ error: "Item not found" }, { status: 404 });
    }

    return NextResponse.json(item);
  } catch (error) {
    console.error("Error fetching library item:", error);
    return NextResponse.json(
      { error: "Failed to fetch library item" },
      { status: 500 }
    );
  }
}

// PATCH /api/library/items/[id]
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!canManageLibraryRole(user.role)) {
      return NextResponse.json(
        { error: "Only Consultants, Coordinators, and Admins can modify library items" },
        { status: 403 }
      );
    }

    const { id } = await params;
    const body = await request.json();
    const parsed = updateItemSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid input" },
        { status: 400 }
      );
    }

    const updated = await prisma.libraryItem.update({
      where: { id },
      data: {
        ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
        ...(parsed.data.description !== undefined
          ? { description: parsed.data.description || null }
          : {}),
        ...(parsed.data.sectionId !== undefined
          ? { sectionId: parsed.data.sectionId }
          : {}),
      },
      include: {
        section: { select: { id: true, name: true } },
        uploadedBy: { select: { id: true, name: true } },
        _count: { select: { caseLinks: true } },
      },
    });

    await createAuditLog({
      action: AuditAction.LIBRARY_ITEM_UPDATE,
      userId: user.id,
      details: {
        itemId: updated.id,
        sectionId: updated.sectionId,
        title: updated.title,
        description: updated.description,
        fileName: updated.fileName,
      },
      ipAddress: getIpAddress(request.headers),
    });

    return NextResponse.json(updated);
  } catch (error) {
    console.error("Error updating library item:", error);
    return NextResponse.json(
      { error: "Failed to update library item" },
      { status: 500 }
    );
  }
}

// DELETE /api/library/items/[id]
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!canManageLibraryRole(user.role)) {
      return NextResponse.json(
        { error: "Only Consultants, Coordinators, and Admins can modify library items" },
        { status: 403 }
      );
    }

    const { id } = await params;
    const item = await prisma.libraryItem.findUnique({ where: { id } });
    if (!item) {
      return NextResponse.json({ error: "Item not found" }, { status: 404 });
    }

    try {
      const client = getMinioClient();
      const bucket = getDefaultBucket();
      await client.removeObject(bucket, item.storageKey);
    } catch (err) {
      console.error("Error deleting library item from MinIO:", err);
    }

    await prisma.libraryItem.delete({ where: { id } });

    await createAuditLog({
      action: AuditAction.LIBRARY_ITEM_DELETE,
      userId: user.id,
      details: {
        itemId: item.id,
        sectionId: item.sectionId,
        title: item.title,
        fileName: item.fileName,
        category: item.category,
      },
      ipAddress: getIpAddress(request.headers),
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting library item:", error);
    return NextResponse.json(
      { error: "Failed to delete library item" },
      { status: 500 }
    );
  }
}
