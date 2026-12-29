import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUserFromRequest } from "@/lib/auth/getCurrentUser";
import { isAdmin } from "@/lib/permissions/accessControl";
import { encryptPHI, decryptPHI } from "@/lib/security/phiEncryption";
import { createAuditLog, AuditAction, getIpAddress } from "@/lib/audit/logger";
import { pushConfigToSidecar } from "@/lib/hms/bridgeClient";
import { z } from "zod";

const updateSchema = z.object({
  enabled: z.boolean(),
  bridgeUrl: z.string().trim().max(300).optional().default(""),
  bridgeToken: z.string().trim().max(300).optional(),
  hmsBaseUrl: z.string().trim().max(300).optional().default(""),
  hmsUsername: z.string().trim().max(200).optional().default(""),
  hmsPassword: z.string().max(300).optional(),
  hmsHospital: z.string().trim().max(200).optional().default(""),
});

// GET /api/settings/hms-bridge - Admin only (never exposes plaintext secrets)
export async function GET(request: NextRequest) {
  try {
    const user = await getCurrentUserFromRequest(request);
    if (!user || !isAdmin(user)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const settings = await prisma.hmsBridgeSettings.findUnique({
      where: { id: "single" },
    });

    return NextResponse.json({
      enabled: settings?.enabled ?? false,
      bridgeUrl: settings?.bridgeUrl || "",
      hasToken: Boolean(settings?.bridgeToken),
      hmsBaseUrl: settings?.hmsBaseUrl || "http://192.168.10.12",
      hmsUsername: settings?.hmsUsername || "",
      hasPassword: Boolean(settings?.hmsPassword),
      hmsHospital: settings?.hmsHospital || "",
    });
  } catch (error) {
    console.error("Error fetching HMS bridge settings:", error);
    return NextResponse.json(
      { error: "Failed to fetch HMS bridge settings" },
      { status: 500 }
    );
  }
}

// PUT /api/settings/hms-bridge - Save & push config to sidecar (Admin only)
export async function PUT(request: NextRequest) {
  try {
    const user = await getCurrentUserFromRequest(request);
    if (!user || !isAdmin(user)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    const parsed = updateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid input" },
        { status: 400 }
      );
    }

    const existing = await prisma.hmsBridgeSettings.findUnique({
      where: { id: "single" },
    });

    const newTokenPlain =
      parsed.data.bridgeToken && parsed.data.bridgeToken.length > 0
        ? parsed.data.bridgeToken
        : decryptPHI(existing?.bridgeToken) || "";

    const newPasswordPlain =
      parsed.data.hmsPassword && parsed.data.hmsPassword.length > 0
        ? parsed.data.hmsPassword
        : decryptPHI(existing?.hmsPassword) || "";

    const bridgeUrl = parsed.data.bridgeUrl.replace(/\/+$/, "");
    const hmsBaseUrl = parsed.data.hmsBaseUrl.replace(/\/+$/, "");

    const updated = await prisma.hmsBridgeSettings.upsert({
      where: { id: "single" },
      create: {
        id: "single",
        enabled: parsed.data.enabled,
        bridgeUrl: bridgeUrl || null,
        bridgeToken: newTokenPlain ? encryptPHI(newTokenPlain) : null,
        hmsBaseUrl: hmsBaseUrl || null,
        hmsUsername: parsed.data.hmsUsername || null,
        hmsPassword: newPasswordPlain ? encryptPHI(newPasswordPlain) : null,
        hmsHospital: parsed.data.hmsHospital || null,
      },
      update: {
        enabled: parsed.data.enabled,
        bridgeUrl: bridgeUrl || null,
        bridgeToken: newTokenPlain ? encryptPHI(newTokenPlain) : null,
        hmsBaseUrl: hmsBaseUrl || null,
        hmsUsername: parsed.data.hmsUsername || null,
        hmsPassword: newPasswordPlain ? encryptPHI(newPasswordPlain) : null,
        hmsHospital: parsed.data.hmsHospital || null,
      },
    });

    // Best-effort live push to the sidecar container
    let syncResult: { ok: boolean; error?: string } = { ok: false };
    if (updated.enabled && bridgeUrl) {
      syncResult = await pushConfigToSidecar({
        enabled: true,
        bridgeUrl,
        bridgeToken: newTokenPlain,
        hmsBaseUrl,
        hmsUsername: parsed.data.hmsUsername || "",
        hmsPassword: newPasswordPlain,
        hmsHospital: parsed.data.hmsHospital || "",
      });
    }

    await createAuditLog({
      action: AuditAction.HMS_BRIDGE_SETTINGS_UPDATE,
      userId: user.id,
      details: {
        enabled: updated.enabled,
        bridgeUrl: updated.bridgeUrl,
        hmsBaseUrl: updated.hmsBaseUrl,
        hmsUsername: updated.hmsUsername,
        synced: syncResult.ok,
      },
      ipAddress: getIpAddress(request.headers),
    });

    return NextResponse.json({
      enabled: updated.enabled,
      bridgeUrl: updated.bridgeUrl || "",
      hasToken: Boolean(updated.bridgeToken),
      hmsBaseUrl: updated.hmsBaseUrl || "",
      hmsUsername: updated.hmsUsername || "",
      hasPassword: Boolean(updated.hmsPassword),
      hmsHospital: updated.hmsHospital || "",
      sync: syncResult,
    });
  } catch (error) {
    console.error("Error saving HMS bridge settings:", error);
    return NextResponse.json(
      { error: "Failed to save HMS bridge settings" },
      { status: 500 }
    );
  }
}
