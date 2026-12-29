"use client";

import { useEffect, useState } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Loader2, ServerCog, Save, CheckCircle2, AlertCircle } from "lucide-react";

export function HmsBridgeSettings() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [enabled, setEnabled] = useState(false);
  const [bridgeUrl, setBridgeUrl] = useState("http://instahms-bridge:4100");
  const [bridgeToken, setBridgeToken] = useState("");
  const [hasToken, setHasToken] = useState(false);
  const [hmsBaseUrl, setHmsBaseUrl] = useState("http://192.168.10.12");
  const [hmsUsername, setHmsUsername] = useState("");
  const [hmsPassword, setHmsPassword] = useState("");
  const [hasPassword, setHasPassword] = useState(false);
  const [hmsHospital, setHmsHospital] = useState("");

  const [status, setStatus] = useState<{
    type: "success" | "error" | "warning";
    message: string;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/settings/hms-bridge")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data) {
          setEnabled(Boolean(data.enabled));
          setBridgeUrl(data.bridgeUrl || "http://instahms-bridge:4100");
          setHasToken(Boolean(data.hasToken));
          setHmsBaseUrl(data.hmsBaseUrl || "http://192.168.10.12");
          setHmsUsername(data.hmsUsername || "");
          setHasPassword(Boolean(data.hasPassword));
          setHmsHospital(data.hmsHospital || "");
        }
      })
      .catch((err) => console.error("Failed to load HMS bridge settings:", err))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatus(null);

    try {
      const res = await fetch("/api/settings/hms-bridge", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled,
          bridgeUrl: bridgeUrl.trim(),
          bridgeToken: bridgeToken.trim() || undefined,
          hmsBaseUrl: hmsBaseUrl.trim(),
          hmsUsername: hmsUsername.trim(),
          hmsPassword: hmsPassword || undefined,
          hmsHospital: hmsHospital.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatus({
          type: "error",
          message: data.error || "Failed to save HMS Bridge settings.",
        });
        return;
      }

      setHasToken(Boolean(data.hasToken));
      setHasPassword(Boolean(data.hasPassword));
      setBridgeToken("");
      setHmsPassword("");

      if (!data.enabled) {
        setStatus({
          type: "success",
          message:
            "HMS Bridge disabled. ClarityMDT will fall back to the browser extension for MRN lookup.",
        });
      } else if (data.sync?.ok) {
        setStatus({
          type: "success",
          message: "Settings saved and synced live with the instahms-bridge sidecar.",
        });
      } else {
        setStatus({
          type: "warning",
          message: `Settings saved, but could not reach sidecar yet: ${data.sync?.error || "Unknown error"}. ClarityMDT will auto-sync on the next lookup.`,
        });
      }
    } catch {
      setStatus({
        type: "error",
        message: "An unexpected error occurred while saving.",
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center p-8">
          <Loader2 className="h-6 w-6 animate-spin" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <ServerCog className="h-5 w-5 text-primary" />
          <CardTitle>HMS Bridge Sidecar</CardTitle>
        </div>
        <CardDescription>
          Optional server-side patient identifier lookup shared by ClarityMDT and IRLog. When enabled, MRN blur-lookup uses the sidecar first (works on phones &amp; any PC without the extension), then falls back to the browser extension.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSave} className="space-y-5 max-w-xl">
          <div className="flex items-center justify-between rounded-lg border p-3 bg-muted/20">
            <div>
              <Label htmlFor="hms-bridge-enabled" className="text-sm font-medium">
                Enable Server HMS Bridge
              </Label>
              <p className="text-xs text-muted-foreground">
                Turn off if this hospital does not run the sidecar container.
              </p>
            </div>
            <Switch
              id="hms-bridge-enabled"
              checked={enabled}
              onCheckedChange={setEnabled}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="hms-bridge-url">Sidecar Bridge URL</Label>
            <Input
              id="hms-bridge-url"
              placeholder="http://instahms-bridge:4100"
              value={bridgeUrl}
              onChange={(e) => setBridgeUrl(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              Internal Docker URL for the optional <code>instahms-bridge</code> container.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="hms-bridge-token">Shared Bearer Token</Label>
            <Input
              id="hms-bridge-token"
              type="password"
              placeholder={hasToken ? "•••••••• (saved — leave blank to keep)" : "Enter a shared secret token"}
              value={bridgeToken}
              onChange={(e) => setBridgeToken(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              Encrypted at rest. Use the same token in IRLog&apos;s backend config.
            </p>
          </div>

          <div className="border-t pt-4 space-y-4">
            <p className="text-sm font-medium">InstaHMS Read-Only Service Account</p>

            <div className="space-y-2">
              <Label htmlFor="hms-base-url">InstaHMS Base URL</Label>
              <Input
                id="hms-base-url"
                placeholder="http://192.168.10.12"
                value={hmsBaseUrl}
                onChange={(e) => setHmsBaseUrl(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="hms-username">Username</Label>
                <Input
                  id="hms-username"
                  placeholder="Read-only login ID"
                  value={hmsUsername}
                  onChange={(e) => setHmsUsername(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="hms-password">Password</Label>
                <Input
                  id="hms-password"
                  type="password"
                  placeholder={hasPassword ? "•••••••• (saved)" : "Service account password"}
                  value={hmsPassword}
                  onChange={(e) => setHmsPassword(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="hms-hospital">Hospital Name / Code (optional)</Label>
              <Input
                id="hms-hospital"
                placeholder="Leave blank if login page does not require it"
                value={hmsHospital}
                onChange={(e) => setHmsHospital(e.target.value)}
              />
            </div>
          </div>

          {status && (
            <div
              className={`flex items-start gap-2 rounded-md border p-3 text-sm ${
                status.type === "success"
                  ? "border-green-200 bg-green-50 text-green-800 dark:border-green-900 dark:bg-green-950/40 dark:text-green-300"
                  : status.type === "warning"
                  ? "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300"
                  : "border-destructive/40 bg-destructive/10 text-destructive"
              }`}
            >
              {status.type === "success" ? (
                <CheckCircle2 className="h-4 w-4 mt-0.5 flex-shrink-0" />
              ) : (
                <AlertCircle className="h-4 w-4 mt-0.5 flex-shrink-0" />
              )}
              <span>{status.message}</span>
            </div>
          )}

          <Button type="submit" disabled={saving}>
            {saving ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Save className="mr-2 h-4 w-4" />
            )}
            Save &amp; Sync Bridge
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
