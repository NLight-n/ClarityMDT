import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUserFromRequest } from "@/lib/auth/getCurrentUser";
import { getMinioClient, getDefaultBucket } from "@/lib/minio";
import { createAuditLog, AuditAction, getIpAddress } from "@/lib/audit/logger";
import { canManageLibraryRole } from "@/lib/library/constants";
import { z } from "zod";

const updateSectionSchema = z.object({
  name: z.string().trim().min(1, "Section name is required").max(120).optional(),
  description: z.string().trim().max(500).optional().nullable(),
});

// PATCH /api/library/sections/[id] - Update a library section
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
        { error: "Only Consultants, Coordinators, and Admins can modify library sections" },
        { status: 403 }
      );
    }

    const { id } = await params;
    const body = await request.json();
    const parsed = updateSectionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid input" },
        { status: 400 }
      );
    }

    if (parsed.data.name) {
      const duplicate = await prisma.librarySection.findFirst({
        where: {
          id: { not: id },
          name: { equals: parsed.data.name, mode: "insensitive" },
        },
      });
      if (duplicate) {
        return NextResponse.json(
          { error: "A section with this name already exists" },
          { status: 409 }
        );
      }
    }

    const updated = await prisma.librarySection.update({
      where: { id },
      data: {
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.description !== undefined
          ? { description: parsed.data.description }
          : {}),
      },
      include: {
        createdBy: { select: { id: true, name: true } },
        _count: { select: { items: true } },
      },
    });

    await createAuditLog({
      action: AuditAction.LIBRARY_SECTION_UPDATE,
      userId: user.id,
      details: {
        sectionId: updated.id,
        name: updated.name,
        description: updated.description,
      },
      ipAddress: getIpAddress(request.headers),
    });

    return NextResponse.json(updated);
  } catch (error) {
    console.error("Error updating library section:", error);
    return NextResponse.json(
      { error: "Failed to update library section" },
      { status: 500 }
    );
  }
}

// DELETE /api/library/sections/[id] - Delete a library section and its stored files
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
        { error: "Only Consultants, Coordinators, and Admins can modify library sections" },
        { status: 403 }
      );
    }

    const { id } = await params;
    const section = await prisma.librarySection.findUnique({
      where: { id },
      include: { items: { select: { storageKey: true } } },
    });

    if (!section) {
      return NextResponse.json({ error: "Section not found" }, { status: 404 });
    }

    // Delete files from MinIO (best-effort)
    if (section.items.length > 0) {
      try {
        const client = getMinioClient();
        const bucket = getDefaultBucket();
        await Promise.all(
          section.items.map((item) =>
            client.removeObject(bucket, item.storageKey).catch(() => {})
          )
        );
      } catch (err) {
        console.error("Error cleaning up section files from MinIO:", err);
      }
    }

    await prisma.librarySection.delete({ where: { id } });

    await createAuditLog({
      action: AuditAction.LIBRARY_SECTION_DELETE,
      userId: user.id,
      details: {
        sectionId: section.id,
        name: section.name,
        deletedItemsCount: section.items.length,
      },
      ipAddress: getIpAddress(request.headers),
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting library section:", error);
    return NextResponse.json(
      { error: "Failed to delete library section" },
      { status: 500 }
    );
  }
}
