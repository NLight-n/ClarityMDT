import { NextRequest, NextResponse } from "next/server";
import { getCurrentUserFromRequest } from "@/lib/auth/getCurrentUser";
import { isConsultant, isCoordinator } from "@/lib/permissions/accessControl";
import { createAuditLog, AuditAction, getIpAddress } from "@/lib/audit/logger";
import { getHmsBridgeConfig, pushConfigToSidecar } from "@/lib/hms/bridgeClient";

/**
 * GET /api/hms/patient?mrn=<MRN>
 * Server-side proxy to the optional instahms-bridge sidecar container.
 * - Returns { ok: false, enabled: false } when sidecar is disabled or unconfigured,
 *   so the client can transparently fall back to the browser extension.
 * - Returns { ok: true, enabled: true, patient: { mrn, patientName, age, gender, ageNote } }
 *   on success.
 */
export async function GET(request: NextRequest) {
  try {
    const user = await getCurrentUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!isConsultant(user) && !isCoordinator(user)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const mrn = (searchParams.get("mrn") || "").trim();
    if (!mrn) {
      return NextResponse.json(
        { ok: false, enabled: true, error: "MISSING_MRN" },
        { status: 400 }
      );
    }

    const config = await getHmsBridgeConfig();
    if (!config || !config.enabled || !config.bridgeUrl) {
      return NextResponse.json({
        ok: false,
        enabled: false,
        error: "SIDECAR_DISABLED",
      });
    }

    const callSidecar = async () => {
      const headers: Record<string, string> = {
        "X-Client-App": "claritymdt",
      };
      if (config.bridgeToken) {
        headers["Authorization"] = `Bearer ${config.bridgeToken}`;
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
        const res = await fetch(
          `${config.bridgeUrl}/patient?mrn=${encodeURIComponent(mrn)}&app=clarity`,
          { headers, signal: controller.signal }
        );
        return res;
      } finally {
        clearTimeout(timer);
      }
    };

    let res = await callSidecar();

    // If sidecar restarted and lost in-memory config, re-push and retry once automatically
    if (res.status === 409) {
      const synced = await pushConfigToSidecar(config);
      if (synced.ok) {
        res = await callSidecar();
      }
    }

    const data = await res.json().catch(() => ({ ok: false, error: "INVALID_RESPONSE" }));

    await createAuditLog({
      action: AuditAction.HMS_PATIENT_LOOKUP,
      userId: user.id,
      details: {
        mrn,
        source: "sidecar",
        ok: Boolean(res.ok && data.ok),
        error: data.ok ? null : data.error || `HTTP_${res.status}`,
      },
      ipAddress: getIpAddress(request.headers),
    });

    if (!res.ok || !data.ok) {
      return NextResponse.json({
        ok: false,
        enabled: true,
        error: data.error || `HTTP_${res.status}`,
        detail: data.detail || null,
      });
    }

    return NextResponse.json({
      ok: true,
      enabled: true,
      patient: data.patient,
    });
  } catch (error: any) {
    console.error("HMS sidecar lookup failed:", error);
    return NextResponse.json({
      ok: false,
      enabled: true,
      error: "SIDECAR_UNREACHABLE",
      detail: error?.message || "Sidecar unreachable",
    });
  }
}
