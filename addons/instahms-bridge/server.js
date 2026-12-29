"use strict";

const http = require("http");
const { URL } = require("url");
const cheerio = require("cheerio");

const PORT = Number(process.env.PORT || 4100);

// In-memory configuration (pushed dynamically from ClarityMDT Admin Settings -> HMS Bridge,
// with optional env-var fallback if someone prefers .env).
const state = {
  hmsBaseUrl: (process.env.INSTAHMS_BASE_URL || "").replace(/\/+$/, ""),
  hmsUsername: process.env.INSTAHMS_USERNAME || "",
  hmsPassword: process.env.INSTAHMS_PASSWORD || "",
  hmsHospital: process.env.INSTAHMS_HOSPITAL || "",
  bridgeToken: process.env.HMS_BRIDGE_TOKEN || "",
  // Simple cookie jar: Map<cookieName, cookieValue>
  cookies: new Map(),
  // Single-flight login promise so concurrent lookups share one login
  loginPromise: null,
};

function isConfigured() {
  return Boolean(state.hmsBaseUrl && state.hmsUsername && state.hmsPassword);
}

function sendJson(res, statusCode, data) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    "Content-Type": "application/json",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      try {
        const text = Buffer.concat(chunks).toString("utf8");
        resolve(text ? JSON.parse(text) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on("error", reject);
  });
}

function getBearerToken(req) {
  const auth = req.headers["authorization"] || "";
  if (auth.toLowerCase().startsWith("bearer ")) {
    return auth.slice(7).trim();
  }
  const alt = req.headers["x-bridge-token"];
  return typeof alt === "string" ? alt.trim() : "";
}

function isAuthorized(req) {
  if (!state.bridgeToken) return true;
  return getBearerToken(req) === state.bridgeToken;
}

function storeCookies(response) {
  let setCookies = [];
  if (typeof response.headers.getSetCookie === "function") {
    setCookies = response.headers.getSetCookie();
  } else {
    const single = response.headers.get("set-cookie");
    if (single) setCookies = [single];
  }
  for (const header of setCookies) {
    const pair = header.split(";")[0];
    const eq = pair.indexOf("=");
    if (eq > 0) {
      const name = pair.slice(0, eq).trim();
      const value = pair.slice(eq + 1).trim();
      if (value) {
        state.cookies.set(name, value);
      } else {
        state.cookies.delete(name);
      }
    }
  }
}

function cookieHeader() {
  if (state.cookies.size === 0) return "";
  return Array.from(state.cookies.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
}

async function hmsFetch(targetUrl, options = {}, maxRedirects = 5) {
  let currentUrl = targetUrl;
  let currentOpts = { ...options };

  for (let i = 0; i <= maxRedirects; i++) {
    const headers = new Headers(currentOpts.headers || {});
    const cookie = cookieHeader();
    if (cookie) headers.set("Cookie", cookie);
    if (!headers.has("User-Agent")) {
      headers.set("User-Agent", "ClarityMDT-InstaHMS-Bridge/1.0");
    }

    const res = await fetch(currentUrl, {
      ...currentOpts,
      headers,
      redirect: "manual",
    });

    storeCookies(res);

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      if (!location) return res;
      currentUrl = new URL(location, currentUrl).toString();
      // Follow redirect as GET
      currentOpts = { method: "GET" };
      continue;
    }

    return res;
  }

  throw new Error("Too many redirects from InstaHMS");
}

function cleanText(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function toTitleCase(value) {
  return cleanText(value)
    .split(" ")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

function formatPatientName(rawName, targetApp) {
  let name = cleanText(rawName);
  if (!name) return "";
  if (targetApp === "irlog") {
    name = name.replace(
      /^(?:(?:mr|mrs|ms|miss|dr|prof|smt|shri|kumari|master|baby(?:\s+of)?)\.?\s+)+/i,
      ""
    );
  }
  return toTitleCase(name);
}

function normalizeLabel(labelText) {
  return cleanText(labelText).replace(/[:.\s/]+/g, "").toLowerCase();
}

function normalizeSnMrn(rawMrn) {
  const clean = String(rawMrn || "").trim();
  if (!clean) return "";
  if (/^\d{1,8}$/.test(clean)) return `SN${clean.padStart(8, "0")}`;
  if (/^sn\d{1,8}$/i.test(clean)) return `SN${clean.slice(2).padStart(8, "0")}`;
  return clean;
}

function parseAgeAndGender(rawText) {
  const text = cleanText(rawText);
  let age = "";
  let ageNote = "";
  let gender = "";

  const yearMatch = text.match(/(\d+)\s*(?:Y|Yr|Yrs|Year|Years)\b/i);
  if (yearMatch) {
    age = yearMatch[1];
  } else if (/\d+\s*(?:M|Mo|Months?|D|Days?)\b/i.test(text)) {
    age = "0";
    ageNote = "Pediatric (<1Y) — please verify age";
  }

  const genderMatch = text.match(/\b(Female|Male|Other|F|M)\b/i);
  if (genderMatch) {
    const g = genderMatch[1].toLowerCase();
    if (g === "f" || g === "female") gender = "Female";
    else if (g === "m" || g === "male") gender = "Male";
    else gender = "Other";
  }

  return { age, ageNote, gender };
}

function isLoginPageHtml(html) {
  const $ = cheerio.load(html);
  const hasDetails = $("#patientDetailsTab").length > 0;
  const hasPassword = $('input[type="password"]').length > 0;
  return !hasDetails && hasPassword;
}

function parseInstaHmsPatientHtml(html) {
  const $ = cheerio.load(html);
  const table = $("#patientDetailsTab");
  if (table.length === 0) return null;

  const result = {
    mrn: "",
    patientName: "",
    age: "",
    gender: "",
    ageNote: "",
  };

  table.find("td.formlabel").each((_idx, el) => {
    const labelCell = $(el);
    const valueCell = labelCell.next("td.forminfo");
    if (valueCell.length === 0) return;

    const key = normalizeLabel(labelCell.text());
    const clone = valueCell.clone();
    clone.find("button, [data-hms-bridge-ui]").remove();
    const innerDiv = clone.find("div[title]").first();
    const rawValue = cleanText(clone.text() || innerDiv.attr("title") || "");

    if (key === "mrno" || key === "mrn") {
      result.mrn = rawValue;
    } else if (key === "name" || key === "patientname") {
      result.patientName = rawValue;
    } else if (key === "agegender") {
      const fallbackTitle = cleanText(innerDiv.attr("title") || "");
      const parsed = parseAgeAndGender(rawValue || fallbackTitle);
      result.age = parsed.age;
      result.gender = parsed.gender;
      result.ageNote = parsed.ageNote;
    }
  });

  if (!result.mrn && !result.patientName) {
    return null;
  }

  return result;
}

async function loginToInstaHms() {
  if (state.loginPromise) {
    return state.loginPromise;
  }

  state.loginPromise = (async () => {
    state.cookies.clear();
    const loginPageUrl = `${state.hmsBaseUrl}/instahms/loginForm.do`;
    const getRes = await hmsFetch(loginPageUrl, { method: "GET" });
    if (!getRes.ok) {
      throw new Error(`Failed to fetch InstaHMS login page (HTTP ${getRes.status})`);
    }
    const loginHtml = await getRes.text();
    const $ = cheerio.load(loginHtml);

    // Find the form containing the password input
    const passInput = $('input[type="password"]').first();
    if (passInput.length === 0) {
      throw new Error("InstaHMS login form password field not found");
    }

    const form = passInput.closest("form");
    const action = form.attr("action") || "/instahms/login.do";
    const postUrl = new URL(action, loginPageUrl).toString();

    const params = new URLSearchParams();

    // Preserve all hidden inputs (e.g., tokens, method names)
    form.find('input[type="hidden"]').each((_i, el) => {
      const name = $(el).attr("name");
      if (name) {
        params.set(name, $(el).attr("value") || "");
      }
    });

    // Populate username field
    const userInput = form
      .find('input[name*="user" i], input[id*="user" i], input[name*="login" i], input[type="text"]')
      .first();
    const userNameAttr = userInput.attr("name") || "username";
    const passNameAttr = passInput.attr("name") || "password";

    params.set(userNameAttr, state.hmsUsername);
    params.set(passNameAttr, state.hmsPassword);

    // Optional hospital field
    if (state.hmsHospital) {
      const hospInput = form
        .find('input[name*="hospital" i], select[name*="hospital" i]')
        .first();
      const hospName = hospInput.attr("name");
      if (hospName) {
        params.set(hospName, state.hmsHospital);
      }
    }

    const postRes = await hmsFetch(postUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Referer: loginPageUrl,
      },
      body: params.toString(),
    });

    if (!postRes.ok) {
      throw new Error(`InstaHMS login POST failed (HTTP ${postRes.status})`);
    }

    const postHtml = await postRes.text();
    if (isLoginPageHtml(postHtml)) {
      throw new Error("InstaHMS rejected credentials (returned login page)");
    }
  })().finally(() => {
    state.loginPromise = null;
  });

  return state.loginPromise;
}

async function fetchPatientByMrn(rawMrn, targetApp = "clarity") {
  const mrn = normalizeSnMrn(rawMrn);
  if (!mrn) {
    return { ok: false, status: 400, error: "MISSING_MRN" };
  }

  const lookupUrl = `${state.hmsBaseUrl}/instahms/emr/EMRMainDisplay.do?_method=list&mr_no=${encodeURIComponent(
    mrn
  )}`;

  let res = await hmsFetch(lookupUrl, { method: "GET" });
  let html = await res.text();

  // Session expired or first lookup — log in and retry once
  if (isLoginPageHtml(html)) {
    await loginToInstaHms();
    res = await hmsFetch(lookupUrl, { method: "GET" });
    html = await res.text();
  }

  if (isLoginPageHtml(html)) {
    return { ok: false, status: 401, error: "NOT_LOGGED_IN" };
  }

  if (!res.ok) {
    return { ok: false, status: 502, error: `HTTP_${res.status}` };
  }

  const patient = parseInstaHmsPatientHtml(html);
  if (!patient) {
    return { ok: false, status: 404, error: "NOT_FOUND" };
  }

  const formattedMrn =
    targetApp === "irlog" && patient.mrn
      ? String(patient.mrn).trim().replace(/^sn0*/i, "")
      : patient.mrn;

  return {
    ok: true,
    patient: {
      mrn: formattedMrn,
      patientName: formatPatientName(patient.patientName, targetApp),
      age: patient.age,
      gender: patient.gender,
      ageNote: patient.ageNote,
    },
  };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://localhost:${PORT}`);

  if (req.method === "GET" && url.pathname === "/health") {
    return sendJson(res, 200, {
      ok: true,
      configured: isConfigured(),
      hmsBaseUrl: state.hmsBaseUrl || null,
    });
  }

  if (req.method === "POST" && url.pathname === "/config") {
    if (!isAuthorized(req)) {
      return sendJson(res, 401, { ok: false, error: "UNAUTHORIZED" });
    }
    try {
      const body = await readJsonBody(req);
      if (body.hmsBaseUrl !== undefined) {
        state.hmsBaseUrl = String(body.hmsBaseUrl || "").trim().replace(/\/+$/, "");
      }
      if (body.hmsUsername !== undefined) {
        state.hmsUsername = String(body.hmsUsername || "").trim();
      }
      if (body.hmsPassword !== undefined && body.hmsPassword !== "") {
        state.hmsPassword = String(body.hmsPassword);
      }
      if (body.hmsHospital !== undefined) {
        state.hmsHospital = String(body.hmsHospital || "").trim();
      }
      if (body.bridgeToken !== undefined) {
        state.bridgeToken = String(body.bridgeToken || "").trim();
      }
      // Reset session cookies whenever config updates
      state.cookies.clear();
      return sendJson(res, 200, { ok: true, configured: isConfigured() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: "INVALID_JSON" });
    }
  }

  if (req.method === "GET" && url.pathname === "/patient") {
    if (!isAuthorized(req)) {
      return sendJson(res, 401, { ok: false, error: "UNAUTHORIZED" });
    }
    if (!isConfigured()) {
      return sendJson(res, 409, {
        ok: false,
        error: "NOT_CONFIGURED",
        detail: "HMS Bridge credentials have not been pushed from ClarityMDT Admin settings yet.",
      });
    }

    const mrn = url.searchParams.get("mrn") || "";
    const app = (url.searchParams.get("app") || "clarity").toLowerCase();
    const caller = req.headers["x-client-app"] || app;

    try {
      const result = await fetchPatientByMrn(mrn, app);
      if (!result.ok) {
        console.log(`[lookup] caller=${caller} mrn=${mrn} status=${result.error}`);
        return sendJson(res, result.status || 500, {
          ok: false,
          error: result.error,
        });
      }
      console.log(`[lookup] caller=${caller} mrn=${result.patient.mrn} status=OK`);
      return sendJson(res, 200, result);
    } catch (err) {
      console.error(`[lookup] caller=${caller} mrn=${mrn} error:`, err.message);
      return sendJson(res, 502, {
        ok: false,
        error: "HMS_ERROR",
        detail: err.message,
      });
    }
  }

  return sendJson(res, 404, { ok: false, error: "NOT_FOUND" });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`instahms-bridge listening on :${PORT} (configured=${isConfigured()})`);
});
