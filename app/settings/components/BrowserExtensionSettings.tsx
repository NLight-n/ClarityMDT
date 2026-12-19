"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Download, Puzzle, ExternalLink, Network, Trash2 } from "lucide-react";

const GITHUB_XPI_URL =
  "https://raw.githubusercontent.com/NLight-n/ClarityMDT/main/clarity-hms-bridge/downloads/clarity-hms-bridge.xpi";
const GITHUB_CHROME_ZIP_URL =
  "https://raw.githubusercontent.com/NLight-n/ClarityMDT/main/clarity-hms-bridge/downloads/clarity-hms-bridge-chrome.zip";

export function BrowserExtensionSettings() {
  const [networkConfig, setNetworkConfig] = useState<{
    domain: string;
    lanIp: string;
  }>({ domain: "", lanIp: "" });
  const [loadingNetwork, setLoadingNetwork] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/settings/network")
      .then((res) => (res.ok ? res.json() : { domain: "", lanIp: "" }))
      .then((data) => {
        if (!cancelled) {
          setNetworkConfig({
            domain: data.domain || "",
            lanIp: data.lanIp || "",
          });
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingNetwork(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const isNetworkConfigured = Boolean(
    networkConfig.domain && networkConfig.lanIp
  );

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h2 className="text-xl font-semibold">HMS Extension</h2>
        <p className="text-sm text-muted-foreground">
          Browser extensions to bridge patient demographics directly from InstaHMS into ClarityMDT.
        </p>
      </div>
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Puzzle className="h-5 w-5 text-teal-700" />
            <CardTitle>InstaHMS Browser Extension (Firefox)</CardTitle>
          </div>
          <CardDescription>
            Bridge basic patient demographics (MRN, Name, Age, Gender) directly from InstaHMS into ClarityMDT.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex flex-wrap items-center gap-3">
            <Button asChild>
              <a href="/api/extensions/firefox">
                <ExternalLink className="mr-2 h-4 w-4" />
                Install Firefox Extension
              </a>
            </Button>

            <Button variant="outline" asChild>
              <a
                href={GITHUB_XPI_URL}
                download="clarity-hms-bridge.xpi"
              >
                <Download className="mr-2 h-4 w-4" />
                Download .xpi File
              </a>
            </Button>
          </div>

          <div className="rounded-md border bg-muted/40 p-4 text-sm space-y-2">
            <p className="font-medium">How to use after installing:</p>
            <ol className="list-decimal list-inside space-y-1 text-muted-foreground">
              <li>
                Open the Firefox Extensions (puzzle) icon in your toolbar and{" "}
                <span className="font-medium text-foreground">Pin to Toolbar</span>{" "}
                for quick access.
              </li>
              <li>
                Keep an InstaHMS tab signed in (<code className="text-xs">192.168.10.12</code>).
              </li>
              <li>
                <span className="font-medium text-foreground">Push from HMS:</span>{" "}
                On any InstaHMS patient chart, click the ClarityMDT toolbar icon to open a pre-filled New Case form.
              </li>
              <li>
                <span className="font-medium text-foreground">Pull into ClarityMDT:</span>{" "}
                Enter an MRN on the Create New Case page and click{" "}
                <span className="font-medium text-foreground">Fetch from HMS</span>.
              </li>
            </ol>
            <p className="text-xs text-muted-foreground pt-1">
              Note: If Firefox prompts for site permissions on first use, allow access for{" "}
              <code>192.168.10.12</code> and <code>192.168.11.143</code>.
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Puzzle className="h-5 w-5 text-teal-700" />
            <CardTitle>InstaHMS Browser Extension (Chrome / Edge)</CardTitle>
          </div>
          <CardDescription>
            Manual installation package for Google Chrome and Microsoft Edge.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="outline" asChild>
              <a
                href={GITHUB_CHROME_ZIP_URL}
                download="clarity-hms-bridge-chrome.zip"
              >
                <Download className="mr-2 h-4 w-4" />
                Download Chrome Extension (.zip)
              </a>
            </Button>
          </div>

          <div className="rounded-md border bg-muted/40 p-4 text-sm space-y-2">
            <p className="font-medium">How to install manually in Chrome / Edge:</p>
            <ol className="list-decimal list-inside space-y-1 text-muted-foreground">
              <li>
                Download and extract{" "}
                <code className="text-xs">clarity-hms-bridge-chrome.zip</code> to a permanent folder on your PC (do not delete this folder after installing).
              </li>
              <li>
                Open{" "}
                <code className="text-xs">chrome://extensions</code> (or{" "}
                <code className="text-xs">edge://extensions</code>) in a new tab.
              </li>
              <li>
                Turn on <span className="font-medium text-foreground">Developer mode</span> (toggle in the top-right corner).
              </li>
              <li>
                Click <span className="font-medium text-foreground">Load unpacked</span> and select the extracted folder containing{" "}
                <code className="text-xs">manifest.json</code>.
              </li>
              <li>
                Click the Extensions (puzzle) icon in the toolbar and{" "}
                <span className="font-medium text-foreground">Pin</span> ClarityMDT - InstaHMS Bridge.
              </li>
            </ol>
            <p className="text-xs text-muted-foreground pt-1">
              Keep an InstaHMS tab signed in (<code className="text-xs">192.168.10.12</code>) for both Push and{" "}
              <span className="font-medium text-foreground">Fetch from HMS</span>.
            </p>
          </div>
        </CardContent>
      </Card>

      <div className="space-y-1 pt-2">
        <h2 className="text-xl font-semibold">ClarityMDT Network Configuration</h2>
        <p className="text-sm text-muted-foreground">
          Download Windows batch scripts generated from the server&apos;s configured domain and LAN IP to map ClarityMDT in your Windows hosts file.
        </p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Network className="h-5 w-5 text-primary" />
            <CardTitle>Windows Hosts File Scripts (.bat)</CardTitle>
          </div>
          <CardDescription>
            {loadingNetwork ? (
              "Loading network configuration..."
            ) : isNetworkConfigured ? (
              <>
                Configured for domain{" "}
                <code className="text-xs font-semibold">{networkConfig.domain}</code>{" "}
                &rarr;{" "}
                <code className="text-xs font-semibold">{networkConfig.lanIp}</code>.
              </>
            ) : (
              "Not configured yet. Ask an Admin to set the Domain and LAN IP under Settings → Admin → Network Config."
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex flex-wrap items-center gap-3">
            {isNetworkConfigured ? (
              <>
                <Button asChild>
                  <a
                    href="/api/addons/network-script?type=setup"
                    download="setup-ClarityMDT.bat"
                  >
                    <Download className="mr-2 h-4 w-4" />
                    Setup Internal Access (setup-ClarityMDT.bat)
                  </a>
                </Button>
                <Button variant="outline" asChild>
                  <a
                    href="/api/addons/network-script?type=remove"
                    download="Remove-ClarityMDT.bat"
                  >
                    <Trash2 className="mr-2 h-4 w-4" />
                    Download Remove-ClarityMDT.bat
                  </a>
                </Button>
              </>
            ) : (
              <>
                <Button disabled>
                  <Download className="mr-2 h-4 w-4" />
                  Setup Internal Access (setup-ClarityMDT.bat)
                </Button>
                <Button variant="outline" disabled>
                  <Trash2 className="mr-2 h-4 w-4" />
                  Download Remove-ClarityMDT.bat
                </Button>
              </>
            )}
          </div>

          <div className="rounded-md border bg-muted/40 p-4 text-sm space-y-2">
            <p className="font-medium">How to use on a Windows PC:</p>
            <ol className="list-decimal list-inside space-y-1 text-muted-foreground">
              <li>
                Download{" "}
                <code className="text-xs">setup-ClarityMDT.bat</code> and double-click it to run (it automatically requests Administrator privileges).
              </li>
              <li>
                It updates the Windows hosts file and flushes the DNS cache.
              </li>
              <li>
                Afterward, open{" "}
                <code className="text-xs">
                  https://{networkConfig.domain || "your-domain"}
                </code>{" "}
                in your browser.
              </li>
              <li>
                To undo this mapping later, run{" "}
                <code className="text-xs">Remove-ClarityMDT.bat</code>.
              </li>
            </ol>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
