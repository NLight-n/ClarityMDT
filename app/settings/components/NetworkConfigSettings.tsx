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
import { Loader2, Network, Save, CheckCircle2, AlertCircle } from "lucide-react";

export function NetworkConfigSettings() {
  const [domain, setDomain] = useState("");
  const [lanIp, setLanIp] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/settings/network")
      .then((res) => (res.ok ? res.json() : { domain: "", lanIp: "" }))
      .then((data) => {
        if (!cancelled) {
          setDomain(data.domain || "");
          setLanIp(data.lanIp || "");
        }
      })
      .catch((err) => console.error("Failed to load network settings:", err))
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
      const res = await fetch("/api/settings/network", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          domain: domain.trim(),
          lanIp: lanIp.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatus({
          type: "error",
          message: data.error || "Failed to save network configuration.",
        });
        return;
      }

      setDomain(data.domain || "");
      setLanIp(data.lanIp || "");
      setStatus({
        type: "success",
        message:
          "Network configuration saved. Users can now download updated scripts from the Add-ons tab.",
      });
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
          <Network className="h-5 w-5 text-primary" />
          <CardTitle>Network Configuration</CardTitle>
        </div>
        <CardDescription>
          Configure the internal ClarityMDT domain and server LAN IP address. These values are used to dynamically generate the Windows hosts setup and removal scripts in the <strong>Add-ons</strong> tab.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSave} className="space-y-5 max-w-lg">
          <div className="space-y-2">
            <Label htmlFor="network-domain">Domain Name</Label>
            <Input
              id="network-domain"
              placeholder="e.g., claritymdt.snhrc.org"
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              required
            />
            <p className="text-xs text-muted-foreground">
              Hostname only — do not include <code>https://</code> or trailing slashes.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="network-lan-ip">Server LAN IP Address</Label>
            <Input
              id="network-lan-ip"
              placeholder="e.g., 192.168.11.143"
              value={lanIp}
              onChange={(e) => setLanIp(e.target.value)}
              required
            />
            <p className="text-xs text-muted-foreground">
              IPv4 address of the ClarityMDT server on the hospital LAN.
            </p>
          </div>

          {status && (
            <div
              className={`flex items-start gap-2 rounded-md border p-3 text-sm ${
                status.type === "success"
                  ? "border-green-200 bg-green-50 text-green-800 dark:border-green-900 dark:bg-green-950/40 dark:text-green-300"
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

          <Button type="submit" disabled={saving || !domain.trim() || !lanIp.trim()}>
            {saving ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Save className="mr-2 h-4 w-4" />
            )}
            Save Network Config
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
