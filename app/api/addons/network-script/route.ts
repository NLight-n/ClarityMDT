import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUserFromRequest } from "@/lib/auth/getCurrentUser";

const DOMAIN_REGEX = /^(?!-)[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*(?<!-)$/;
const IPV4_REGEX =
  /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;

function buildCreateBat(domain: string, serverIp: string): string {
  const lines = [
    "",
    "@echo off",
    "setlocal EnableExtensions",
    "",
    "title ClarityMDT - Network Configuration",
    "",
    ":: ==========================================",
    ":: ClarityMDT Internal Network Configuration",
    ":: ==========================================",
    "",
    `set "SERVER_IP=${serverIp}"`,
    `set "DOMAIN=${domain}"`,
    'set "HOSTS=%SystemRoot%\\System32\\drivers\\etc\\hosts"',
    "",
    ":: Check administrator privileges",
    "net session >nul 2>&1",
    "if %errorlevel% neq 0 (",
    "    echo Requesting Administrator privileges...",
    `    powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"`,
    "    exit /b",
    ")",
    "",
    "echo.",
    "echo ==========================================",
    "echo       ClarityMDT Network Setup",
    "echo ==========================================",
    "echo.",
    "",
    ":: Update hosts file using PowerShell",
    "echo Updating Windows hosts file...",
    "",
    "powershell -NoProfile -ExecutionPolicy Bypass -Command ^",
    `  "$ErrorActionPreference = 'Stop';" ^`,
    `  "$p = '%HOSTS%';" ^`,
    `  "$d = '%DOMAIN%';" ^`,
    `  "$ip = '%SERVER_IP%';" ^`,
    `  "$lines = @(Get-Content -LiteralPath $p);" ^`,
    `  "$filtered = @($lines | Where-Object { $_ -notmatch '^\\s*#' -and $_ -notmatch ('(^|\\s)' + [regex]::Escape($d) + '(\\s|$)') });" ^`,
    `  "$filtered += ($ip + '    ' + $d);" ^`,
    `  "Set-Content -LiteralPath $p -Value $filtered -Encoding ascii;"`,
    "",
    "if errorlevel 1 (",
    "    echo.",
    "    echo ERROR: Could not update hosts file.",
    "    echo Please check Administrator permissions.",
    "    pause",
    "    exit /b 1",
    ")",
    "",
    "echo Hosts file updated successfully.",
    "",
    "echo.",
    "echo Flushing Windows DNS cache...",
    "ipconfig /flushdns",
    "",
    "echo.",
    "echo ==========================================",
    "echo Configuration completed!",
    "echo.",
    "echo Domain: %DOMAIN%",
    "echo Server: %SERVER_IP%",
    "echo.",
    "echo Access ClarityMDT at:",
    "echo https://%DOMAIN%",
    "echo ==========================================",
    "echo.",
    "",
    "pause",
    "",
  ];
  return lines.join("\r\n");
}

function buildRemoveBat(domain: string): string {
  const lines = [
    "",
    "@echo off",
    "setlocal EnableExtensions",
    "",
    "title ClarityMDT - Remove Network Configuration",
    "",
    ":: ==========================================",
    ":: ClarityMDT Internal Network Configuration",
    ":: ==========================================",
    "",
    `set "DOMAIN=${domain}"`,
    'set "HOSTS=%SystemRoot%\\System32\\drivers\\etc\\hosts"',
    "",
    ":: Check administrator privileges",
    "net session >nul 2>&1",
    "if %errorlevel% neq 0 (",
    "    echo Requesting Administrator privileges...",
    `    powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"`,
    "    exit /b",
    ")",
    "",
    "echo.",
    "echo ==========================================",
    "echo     ClarityMDT Network Removal",
    "echo ==========================================",
    "echo.",
    "",
    "echo Removing ClarityMDT domain entry...",
    "",
    "powershell -NoProfile -ExecutionPolicy Bypass -Command ^",
    `  "$ErrorActionPreference = 'Stop';" ^`,
    `  "$p = '%HOSTS%';" ^`,
    `  "$d = '%DOMAIN%';" ^`,
    `  "$lines = [System.IO.File]::ReadAllLines($p);" ^`,
    `  "$filtered = @($lines | Where-Object { $_ -notmatch ('(^|\\s)' + [regex]::Escape($d) + '(\\s|$)') });" ^`,
    `  "[System.IO.File]::WriteAllLines($p, [string[]]$filtered, [System.Text.Encoding]::ASCII);"`,
    "",
    "if errorlevel 1 (",
    "    echo.",
    "    echo ERROR: Could not update hosts file.",
    "    echo Please check Administrator permissions.",
    "    pause",
    "    exit /b 1",
    ")",
    "",
    "echo Hosts file updated successfully.",
    "",
    "echo.",
    "echo Flushing Windows DNS cache...",
    "ipconfig /flushdns",
    "",
    "if errorlevel 1 (",
    "    echo WARNING: DNS cache flush failed.",
    ")",
    "",
    "echo.",
    "echo ==========================================",
    "echo ClarityMDT mapping removed!",
    "echo.",
    "echo Domain: %DOMAIN%",
    "echo.",
    "echo Normal DNS resolution restored.",
    "echo ==========================================",
    "echo.",
    "",
    "pause",
    "",
  ];
  return lines.join("\r\n");
}

// GET /api/addons/network-script?type=setup|remove
export async function GET(request: NextRequest) {
  try {
    const user = await getCurrentUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const type = searchParams.get("type");
    const isSetup = type === "setup" || type === "create";
    if (!isSetup && type !== "remove") {
      return NextResponse.json(
        { error: "Invalid script type. Use ?type=setup or ?type=remove." },
        { status: 400 }
      );
    }

    const settings = await prisma.networkSettings.findUnique({
      where: { id: "single" },
    });

    const domain = settings?.domain?.trim() || "";
    const lanIp = settings?.lanIp?.trim() || "";

    if (!domain || !DOMAIN_REGEX.test(domain)) {
      return NextResponse.json(
        {
          error:
            "Domain is not configured yet. Ask an Admin to set it under Settings → Admin → Network Config.",
        },
        { status: 400 }
      );
    }

    if (isSetup && (!lanIp || !IPV4_REGEX.test(lanIp))) {
      return NextResponse.json(
        {
          error:
            "LAN IP address is not configured yet. Ask an Admin to set it under Settings → Admin → Network Config.",
        },
        { status: 400 }
      );
    }

    const content = isSetup
      ? buildCreateBat(domain, lanIp)
      : buildRemoveBat(domain);
    const fileName = isSetup
      ? "setup-ClarityMDT.bat"
      : "Remove-ClarityMDT.bat";

    return new NextResponse(content, {
      status: 200,
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("Error generating network script:", error);
    return NextResponse.json(
      { error: "Failed to generate network script" },
      { status: 500 }
    );
  }
}
