import { prisma } from "@/lib/prisma";
import { decryptPHI } from "@/lib/security/phiEncryption";

export interface DecryptedHmsBridgeConfig {
  enabled: boolean;
  bridgeUrl: string;
  bridgeToken: string;
  hmsBaseUrl: string;
  hmsUsername: string;
  hmsPassword: string;
  hmsHospital: string;
}

export async function getHmsBridgeConfig(): Promise<DecryptedHmsBridgeConfig | null> {
  const settings = await prisma.hmsBridgeSettings.findUnique({
    where: { id: "single" },
  });
  if (!settings) return null;

  return {
    enabled: settings.enabled,
    bridgeUrl: (settings.bridgeUrl || "").trim().replace(/\/+$/, ""),
    bridgeToken: decryptPHI(settings.bridgeToken) || "",
    hmsBaseUrl: (settings.hmsBaseUrl || "").trim().replace(/\/+$/, ""),
    hmsUsername: (settings.hmsUsername || "").trim(),
    hmsPassword: decryptPHI(settings.hmsPassword) || "",
    hmsHospital: (settings.hmsHospital || "").trim(),
  };
}

export async function pushConfigToSidecar(
  config: DecryptedHmsBridgeConfig
): Promise<{ ok: boolean; error?: string }> {
  if (!config.bridgeUrl) {
    return { ok: false, error: "Bridge URL is not set" };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (config.bridgeToken) {
      headers["Authorization"] = `Bearer ${config.bridgeToken}`;
    }

    const res = await fetch(`${config.bridgeUrl}/config`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        hmsBaseUrl: config.hmsBaseUrl,
        hmsUsername: config.hmsUsername,
        hmsPassword: config.hmsPassword,
        hmsHospital: config.hmsHospital,
        bridgeToken: config.bridgeToken,
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      return {
        ok: false,
        error: data.error || `Sidecar responded with HTTP ${res.status}`,
      };
    }

    return { ok: true };
  } catch (err: any) {
    return {
      ok: false,
      error:
        err?.name === "AbortError"
          ? "Sidecar connection timed out"
          : err?.message || "Could not reach sidecar container",
    };
  }
}
