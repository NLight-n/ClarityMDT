import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUserFromRequest } from "@/lib/auth/getCurrentUser";
import { createAuditLog, AuditAction, getIpAddress } from "@/lib/audit/logger";
import { canManageLibraryRole } from "@/lib/library/constants";
import { z } from "zod";

const createSectionSchema = z.object({
  name: z.string().trim().min(1, "Section name is required").max(120),
  description: z.string().trim().max(500).optional().nullable(),
});

// GET /api/library/sections - List all library sections with item counts
export async function GET(request: NextRequest) {
  try {
    const user = await getCurrentUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const sections = await prisma.librarySection.findMany({
      include: {
        createdBy: {
          select: { id: true, name: true },
        },
        _count: {
          select: { items: true },
        },
      },
      orderBy: { name: "asc" },
    });

    return NextResponse.json(sections);
  } catch (error) {
    console.error("Error fetching library sections:", error);
    return NextResponse.json(
      { error: "Failed to fetch library sections" },
      { status: 500 }
    );
  }
}

// POST /api/library/sections - Create a new library section
export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!canManageLibraryRole(user.role)) {
      return NextResponse.json(
        { error: "Only Consultants, Coordinators, and Admins can create library sections" },
        { status: 403 }
      );
    }

    const body = await request.json();
    const parsed = createSectionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid input" },
        { status: 400 }
      );
    }

    const existing = await prisma.librarySection.findFirst({
      where: {
        name: { equals: parsed.data.name, mode: "insensitive" },
      },
    });
    if (existing) {
      return NextResponse.json(
        { error: "A section with this name already exists" },
        { status: 409 }
      );
    }

    const section = await prisma.librarySection.create({
      data: {
        name: parsed.data.name,
        description: parsed.data.description || null,
        createdById: user.id,
      },
      include: {
        createdBy: {
          select: { id: true, name: true },
        },
        _count: {
          select: { items: true },
        },
      },
    });

    await createAuditLog({
      action: AuditAction.LIBRARY_SECTION_CREATE,
      userId: user.id,
      details: {
        sectionId: section.id,
        name: section.name,
        description: section.description,
      },
      ipAddress: getIpAddress(request.headers),
    });

    return NextResponse.json(section, { status: 201 });
  } catch (error) {
    console.error("Error creating library section:", error);
    return NextResponse.json(
      { error: "Failed to create library section" },
      { status: 500 }
    );
  }
}
