import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUserFromRequest } from "@/lib/auth/getCurrentUser";
import { isAdmin } from "@/lib/permissions/accessControl";
import { z } from "zod";

const DOMAIN_REGEX = /^(?!-)[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*(?<!-)$/;
const IPV4_REGEX =
  /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;

const updateNetworkSchema = z.object({
  domain: z
    .string()
    .trim()
    .min(1, "Domain is required")
    .max(253)
    .regex(DOMAIN_REGEX, "Enter a valid domain name (e.g., claritymdt.snhrc.org) without https:// or paths"),
  lanIp: z
    .string()
    .trim()
    .regex(IPV4_REGEX, "Enter a valid IPv4 LAN address (e.g., 192.168.11.143)"),
});

// GET /api/settings/network - Read configured domain and LAN IP (any authenticated user)
export async function GET(request: NextRequest) {
  try {
    const user = await getCurrentUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const settings = await prisma.networkSettings.findUnique({
      where: { id: "single" },
    });

    return NextResponse.json({
      domain: settings?.domain || "",
      lanIp: settings?.lanIp || "",
    });
  } catch (error) {
    console.error("Error fetching network settings:", error);
    return NextResponse.json(
      { error: "Failed to fetch network settings" },
      { status: 500 }
    );
  }
}

// PUT /api/settings/network - Save domain and LAN IP (Admin only)
export async function PUT(request: NextRequest) {
  try {
    const user = await getCurrentUserFromRequest(request);
    if (!user || !isAdmin(user)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    const parsed = updateNetworkSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid input" },
        { status: 400 }
      );
    }

    const updated = await prisma.networkSettings.upsert({
      where: { id: "single" },
      create: {
        id: "single",
        domain: parsed.data.domain,
        lanIp: parsed.data.lanIp,
      },
      update: {
        domain: parsed.data.domain,
        lanIp: parsed.data.lanIp,
      },
    });

    return NextResponse.json({
      domain: updated.domain || "",
      lanIp: updated.lanIp || "",
    });
  } catch (error) {
    console.error("Error saving network settings:", error);
    return NextResponse.json(
      { error: "Failed to save network settings" },
      { status: 500 }
    );
  }
}
