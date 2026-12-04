import { NextResponse } from "next/server";
import { readFile } from "fs/promises";
import path from "path";

const GITHUB_XPI_URL =
  "https://raw.githubusercontent.com/NLight-n/ClarityMDT/main/clarity-hms-bridge/downloads/clarity-hms-bridge.xpi";

export async function GET() {
  let fileBuffer: Buffer | null = null;

  try {
    const upstream = await fetch(`${GITHUB_XPI_URL}?t=${Date.now()}`, {
      cache: "no-store",
    });
    if (upstream.ok) {
      fileBuffer = Buffer.from(await upstream.arrayBuffer());
    }
  } catch {
    // Upstream GitHub fetch failed; fall back to local package
  }

  if (!fileBuffer) {
    const candidates = [
      path.join(process.cwd(), "clarity-hms-bridge", "downloads", "clarity-hms-bridge.xpi"),
      path.join(process.cwd(), "public", "downloads", "clarity-hms-bridge.xpi"),
    ];

    for (const filePath of candidates) {
      try {
        fileBuffer = await readFile(filePath);
        break;
      } catch {
        // Try next candidate
      }
    }
  }

  if (fileBuffer) {
    return new NextResponse(fileBuffer, {
      status: 200,
      headers: {
        "Content-Type": "application/x-xpinstall",
        "Content-Disposition": 'inline; filename="clarity-hms-bridge.xpi"',
        "Cache-Control": "no-cache",
      },
    });
  }

  return NextResponse.json(
    { error: "Firefox extension package not found" },
    { status: 404 }
  );
}
