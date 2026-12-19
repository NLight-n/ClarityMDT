import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUserFromRequest } from "@/lib/auth/getCurrentUser";
import { isCoordinator } from "@/lib/permissions/accessControl";

// GET /api/admin/library-storage - Storage summary and item list for Library files
export async function GET(request: NextRequest) {
  try {
    const user = await getCurrentUserFromRequest(request);
    if (!user || !isCoordinator(user)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const items = await prisma.libraryItem.findMany({
      include: {
        section: { select: { id: true, name: true } },
        uploadedBy: { select: { id: true, name: true } },
        _count: { select: { caseLinks: true } },
      },
      orderBy: { fileSize: "desc" },
    });

    const totalSize = items.reduce((sum, item) => sum + (item.fileSize || 0), 0);

    const byCategory = {
      ARTICLES: { count: 0, size: 0 },
      IMAGES: { count: 0, size: 0 },
      OTHERS: { count: 0, size: 0 },
    };

    const sectionMap = new Map<
      string,
      { id: string; name: string; count: number; size: number }
    >();

    for (const item of items) {
      const size = item.fileSize || 0;
      if (item.category in byCategory) {
        byCategory[item.category].count += 1;
        byCategory[item.category].size += size;
      }

      const secId = item.sectionId;
      const existing = sectionMap.get(secId) || {
        id: secId,
        name: item.section?.name || "Unknown",
        count: 0,
        size: 0,
      };
      existing.count += 1;
      existing.size += size;
      sectionMap.set(secId, existing);
    }

    const sections = Array.from(sectionMap.values()).sort(
      (a, b) => b.size - a.size
    );

    return NextResponse.json({
      totalSize,
      totalItems: items.length,
      totalSections: sections.length,
      byCategory,
      sections,
      items: items.map((item) => ({
        id: item.id,
        title: item.title,
        fileName: item.fileName,
        fileSize: item.fileSize,
        category: item.category,
        sectionName: item.section?.name || "Unknown",
        uploadedByName: item.uploadedBy?.name || "Unknown",
        linkedCasesCount: item._count?.caseLinks ?? 0,
        createdAt: item.createdAt,
      })),
    });
  } catch (error) {
    console.error("Error fetching library storage data:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
