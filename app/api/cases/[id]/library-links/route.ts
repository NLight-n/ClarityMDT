import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUserFromRequest } from "@/lib/auth/getCurrentUser";
import { canEditCase, canViewCase } from "@/lib/permissions/accessControl";
import { z } from "zod";

const linkSchema = z.object({
  libraryItemId: z.string().min(1, "libraryItemId is required"),
});

// GET /api/cases/[id]/library-links - List library items linked to a case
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
    const canView = await canViewCase(user, id);
    if (!canView) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const links = await prisma.caseLibraryLink.findMany({
      where: { caseId: id },
      include: {
        libraryItem: {
          include: {
            section: { select: { id: true, name: true } },
            uploadedBy: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json(links);
  } catch (error) {
    console.error("Error fetching case library links:", error);
    return NextResponse.json(
      { error: "Failed to fetch linked library items" },
      { status: 500 }
    );
  }
}

// POST /api/cases/[id]/library-links - Link an existing library item to a case
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const canEdit = await canEditCase(user, id);
    if (!canEdit) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    const parsed = linkSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid input" },
        { status: 400 }
      );
    }

    const item = await prisma.libraryItem.findUnique({
      where: { id: parsed.data.libraryItemId },
    });
    if (!item) {
      return NextResponse.json(
        { error: "Library item not found" },
        { status: 404 }
      );
    }

    const link = await prisma.caseLibraryLink.upsert({
      where: {
        caseId_libraryItemId: {
          caseId: id,
          libraryItemId: parsed.data.libraryItemId,
        },
      },
      create: {
        caseId: id,
        libraryItemId: parsed.data.libraryItemId,
      },
      update: {},
      include: {
        libraryItem: {
          include: {
            section: { select: { id: true, name: true } },
            uploadedBy: { select: { id: true, name: true } },
          },
        },
      },
    });

    return NextResponse.json(link, { status: 201 });
  } catch (error) {
    console.error("Error linking library item to case:", error);
    return NextResponse.json(
      { error: "Failed to link library item" },
      { status: 500 }
    );
  }
}

// DELETE /api/cases/[id]/library-links?libraryItemId=... - Unlink a library item from a case
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const canEdit = await canEditCase(user, id);
    if (!canEdit) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const libraryItemId = searchParams.get("libraryItemId");
    if (!libraryItemId) {
      return NextResponse.json(
        { error: "libraryItemId query param is required" },
        { status: 400 }
      );
    }

    await prisma.caseLibraryLink.deleteMany({
      where: {
        caseId: id,
        libraryItemId,
      },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error unlinking library item from case:", error);
    return NextResponse.json(
      { error: "Failed to unlink library item" },
      { status: 500 }
    );
  }
}
