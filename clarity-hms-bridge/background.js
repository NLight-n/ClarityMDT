"use strict";

const extApi = globalThis.browser ?? globalThis.chrome;

const INSTAHMS_EMR_URL =
  "http://192.168.10.12/instahms/emr/EMRMainDisplay.do?_method=list&mr_no=";

const DOMAIN_ORIGIN = "https://claritymdt.snhrc.org";
const LAN_IP_ORIGIN = "https://192.168.11.143";
const BASE_ORIGIN = DOMAIN_ORIGIN;
const CLARITY_ORIGINS = [DOMAIN_ORIGIN, LAN_IP_ORIGIN];
const PACS_LOGIN_URL = "http://192.168.10.222/PACSLogin";
const PATHOLOGY_HOME_URL = "http://192.168.10.250/pws/home.aspx";
const REMOTE_MANIFEST_URL =
  "https://raw.githubusercontent.com/NLight-n/ClarityMDT/main/clarity-hms-bridge/manifest.json";
const CLARITY_FIREFOX_INSTALL_URL = `${DOMAIN_ORIGIN}/api/extensions/firefox`;
const IRLOG_FIREFOX_INSTALL_URL = `${DOMAIN_ORIGIN}/irlog/api/extensions/firefox`;
const UPDATE_CHECK_INTERVAL_MS = 12 * 60 * 60 * 1000;

let lastSeenClarityOrigin = "";

async function resolveClarityOrigin() {
  // 1. Reuse origin from any currently open ClarityMDT / IRLog tab
  try {
    const tabs = await extApi.tabs.query({
      url: ["https://claritymdt.snhrc.org/*", "https://192.168.11.143/*"],
    });
    if (tabs && tabs.length > 0) {
      for (const tab of tabs) {
        if (!tab.url) continue;
        try {
          const origin = new URL(tab.url).origin;
          if (CLARITY_ORIGINS.includes(origin)) {
            lastSeenClarityOrigin = origin;
            return origin;
          }
        } catch (_err) {
          // ignore malformed URL
        }
      }
    }
  } catch (_err) {
    // ignore
  }

  // 2. Use last remembered origin if available
  if (lastSeenClarityOrigin && CLARITY_ORIGINS.includes(lastSeenClarityOrigin)) {
    return lastSeenClarityOrigin;
  }
  try {
    const stored = await extApi.storage.local.get({ lastClarityOrigin: "" });
    if (stored.lastClarityOrigin && CLARITY_ORIGINS.includes(stored.lastClarityOrigin)) {
      lastSeenClarityOrigin = stored.lastClarityOrigin;
      return stored.lastClarityOrigin;
    }
  } catch (_err) {
    // ignore
  }

  // 3. Probe domain first (works when Windows hosts file is configured); fallback to LAN IP
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1200);
    await fetch(`${DOMAIN_ORIGIN}/api/auth/csrf`, {
      method: "GET",
      mode: "no-cors",
      signal: controller.signal,
    });
    clearTimeout(timer);
    return DOMAIN_ORIGIN;
  } catch (_err) {
    return LAN_IP_ORIGIN;
  }
}

async function getFirefoxInstallUrl() {
  const origin = await resolveClarityOrigin();
  const prefs = await getTargetPrefs();
  if (prefs.enableClarity) return `${origin}/api/extensions/firefox`;
  if (prefs.enableIrlog) return `${origin}/irlog/api/extensions/firefox`;
  return `${origin}/api/extensions/firefox`;
}
const TARGET_URLS = {
  clarity: `${BASE_ORIGIN}/cases/new?fromHms=1`,
  irlog: `${BASE_ORIGIN}/irlog/worklist/?fromHms=1`,
};
let inMemoryPrefill = null;
let inMemoryPacsRequest = null;
let inMemoryReportMrn = null;
let inMemoryPathologyMrn = null;
let inMemoryUnlockedCreds = null;
let pendingAfterUnlock = null;
const autoLoginArmed = {
  clarity: 0,
  irlog: 0,
  instahms: 0,
  pacs: 0,
  pathology: 0,
};

function normalizeSnMrn(rawMrn) {
  const clean = String(rawMrn || "").trim();
  if (!clean) return "";
  if (/^\d{1,8}$/.test(clean)) {
    return `SN${clean.padStart(8, "0")}`;
  }
  if (/^sn\d{1,8}$/i.test(clean)) {
    return `SN${clean.slice(2).padStart(8, "0")}`;
  }
  return clean;
}

function armAutoLogin(target) {
  if (!Object.prototype.hasOwnProperty.call(autoLoginArmed, target)) return;
  autoLoginArmed[target] = Date.now() + 45000;
}

async function getUnlockedCreds() {
  if (inMemoryUnlockedCreds) return inMemoryUnlockedCreds;
  try {
    if (extApi.storage && extApi.storage.session) {
      const data = await extApi.storage.session.get("unlockedCreds");
      if (data && data.unlockedCreds) {
        inMemoryUnlockedCreds = data.unlockedCreds;
        return inMemoryUnlockedCreds;
      }
    }
  } catch (_err) {
    // Ignore
  }
  return null;
}

async function setUnlockedCreds(creds) {
  inMemoryUnlockedCreds = creds || null;
  try {
    if (extApi.storage && extApi.storage.session) {
      if (creds) {
        await extApi.storage.session.set({ unlockedCreds: creds });
      } else {
        await extApi.storage.session.remove("unlockedCreds");
      }
    }
  } catch (_err) {
    // Ignore
  }
}

async function promptUnlockIfLocked(deferredAction) {
  const creds = await getUnlockedCreds();
  if (creds) return true;
  const { encryptedVault } = await extApi.storage.local.get("encryptedVault");
  if (!encryptedVault) return false;
  if (deferredAction) {
    pendingAfterUnlock = deferredAction;
  }
  await extApi.tabs.create({ url: extApi.runtime.getURL("unlock.html") });
  return "PROMPTED";
}

function flashBadge(tabId, text, color) {
  if (!extApi.action || !tabId) return;
  extApi.action.setBadgeBackgroundColor({ tabId, color });
  extApi.action.setBadgeText({ tabId, text });
  setTimeout(() => {
    extApi.action.setBadgeText({ tabId, text: "" });
  }, 2500);
}

async function getTargetPrefs() {
  try {
    const stored = await extApi.storage.local.get({
      enableClarity: true,
      enableIrlog: false,
    });
    return {
      enableClarity: Boolean(stored.enableClarity),
      enableIrlog: Boolean(stored.enableIrlog),
    };
  } catch (_err) {
    return { enableClarity: true, enableIrlog: false };
  }
}

async function syncActionPopup() {
  if (!extApi.action || !extApi.action.setPopup) return;
  const prefs = await getTargetPrefs();
  const popup = prefs.enableClarity && prefs.enableIrlog ? "popup.html" : "";
  await extApi.action.setPopup({ popup });
}

async function openTargetWithPrefill(target, payload) {
  const origin = await resolveClarityOrigin();
  const targetPath =
    target === "irlog"
      ? "/irlog/worklist/?fromHms=1"
      : "/cases/new?fromHms=1";
  const targetUrl = `${origin}${targetPath}`;
  armAutoLogin(target === "irlog" ? "irlog" : "clarity");
  inMemoryPrefill = payload;
  try {
    if (extApi.storage && extApi.storage.session) {
      await extApi.storage.session.set({ pendingHmsPrefill: payload });
    }
  } catch (_err) {
    // inMemoryPrefill remains available as fallback
  }

  // Reuse an existing tab for the target app (preferring pinned tabs) instead of opening a duplicate
  try {
    const queryUrls =
      target === "irlog"
        ? [
            "https://claritymdt.snhrc.org/irlog/*",
            "https://192.168.11.143/irlog/*",
          ]
        : [
            "https://claritymdt.snhrc.org/*",
            "https://192.168.11.143/*",
          ];
    const tabs = await extApi.tabs.query({ url: queryUrls });
    const matching = (tabs || []).filter((t) => {
      if (!t.id || !t.url) return false;
      try {
        const path = new URL(t.url).pathname;
        return target === "irlog"
          ? path.startsWith("/irlog")
          : !path.startsWith("/irlog");
      } catch (_err) {
        return false;
      }
    });
    // Prefer pinned tab first
    const reuseTab = matching.find((t) => t.pinned) || matching[0];
    if (reuseTab && reuseTab.id) {
      await extApi.tabs.update(reuseTab.id, { url: targetUrl, active: true });
      if (reuseTab.windowId && extApi.windows && extApi.windows.update) {
        extApi.windows.update(reuseTab.windowId, { focused: true }).catch(() => {});
      }
      return;
    }
  } catch (_err) {
    // Fall through to creating a new tab
  }

  await extApi.tabs.create({ url: targetUrl });
}

async function openPacsWithMrn(mrn, suid) {
  const cleanMrn = String(mrn || "").trim();
  const cleanSuid = String(suid || "").trim();
  if (!cleanMrn) return false;

  let existingLoginTab = null;

  // If a PACS tab (other than PACSLogin) is already open, focus it and trigger search directly
  try {
    const pacsTabs = await extApi.tabs.query({
      url: "http://192.168.10.222/*",
    });
    // Sort pinned tabs first so we prefer reusing pinned PACS tabs
    const orderedPacsTabs = (pacsTabs || []).slice().sort((a, b) => {
      return Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
    });
    for (const pacsTab of orderedPacsTabs) {
      if (!pacsTab.id) continue;
      if (/PACSLogin/i.test(pacsTab.url || "")) {
        if (!existingLoginTab) existingLoginTab = pacsTab;
        continue;
      }
      try {
        const res = await extApi.tabs.sendMessage(pacsTab.id, {
          type: "RUN_PACS_SEARCH",
          mrn: cleanMrn,
          suid: cleanSuid,
        });
        if (res && res.ok) {
          await extApi.tabs.update(pacsTab.id, { active: true });
          if (pacsTab.windowId && extApi.windows && extApi.windows.update) {
            extApi.windows.update(pacsTab.windowId, { focused: true }).catch(() => {});
          }
          return true;
        }
      } catch (_err) {
        // Content script wasn't injected yet (e.g. tab opened before extension load) — inject & retry
        try {
          if (extApi.scripting && extApi.scripting.executeScript) {
            await extApi.scripting.executeScript({
              target: { tabId: pacsTab.id, allFrames: true },
              files: ["pacs-content.js"],
            });
            const retryRes = await extApi.tabs.sendMessage(pacsTab.id, {
              type: "RUN_PACS_SEARCH",
              mrn: cleanMrn,
              suid: cleanSuid,
            });
            if (retryRes && retryRes.ok) {
              await extApi.tabs.update(pacsTab.id, { active: true });
              if (pacsTab.windowId && extApi.windows && extApi.windows.update) {
                extApi.windows.update(pacsTab.windowId, { focused: true }).catch(() => {});
              }
              return true;
            }
          }
        } catch (_injectErr) {
          // Fall through to opening PACSLogin
        }
      }
    }
  } catch (_err) {
    // Ignore tabs.query errors
  }

  // Never open /PACSStudyList without ?prm= (triggers ForgedError); open PACSLogin instead
  const unlockState = await promptUnlockIfLocked({
    type: "OPEN_PACS_WITH_MRN",
    mrn: cleanMrn,
    suid: cleanSuid,
  });
  if (unlockState === "PROMPTED") {
    return true;
  }

  armAutoLogin("pacs");
  const pacsReq = { mrn: cleanMrn, suid: cleanSuid };
  inMemoryPacsRequest = pacsReq;
  try {
    if (extApi.storage && extApi.storage.session) {
      await extApi.storage.session.set({ pendingPacsRequest: pacsReq });
    }
  } catch (_err) {
    // inMemoryPacsRequest remains available as fallback
  }

  // Reuse existing (preferring pinned) PACSLogin tab instead of creating a new tab
  if (existingLoginTab && existingLoginTab.id) {
    await extApi.tabs.update(existingLoginTab.id, { url: PACS_LOGIN_URL, active: true });
    if (existingLoginTab.windowId && extApi.windows && extApi.windows.update) {
      extApi.windows.update(existingLoginTab.windowId, { focused: true }).catch(() => {});
    }
    return true;
  }

  await extApi.tabs.create({ url: PACS_LOGIN_URL });
  return true;
}

async function pushFromTab(tabId, target) {
  const res = await extApi.tabs.sendMessage(tabId, {
    type: "SCRAPE_PATIENT",
  });
  if (!res || !res.ok || !res.patient) {
    return false;
  }
  if (target === "pacs") {
    return openPacsWithMrn(res.patient.mrn);
  }
  await openTargetWithPrefill(target, res.patient);
  return true;
}

async function restoreVaultFromSyncIfMissing() {
  try {
    if (!extApi.storage || !extApi.storage.sync || !extApi.storage.local) return;
    const localData = await extApi.storage.local.get("encryptedVault");
    if (localData && localData.encryptedVault) return;

    const syncData = await extApi.storage.sync.get([
      "encryptedVault",
      "savedCredFlags",
      "enableClarity",
      "enableIrlog",
      "buttonToggles",
    ]);
    if (syncData && syncData.encryptedVault) {
      await extApi.storage.local.set(syncData);
      await syncActionPopup();
    }
  } catch (_err) {
    // Ignore sync errors (e.g. quota or disabled)
  }
}

if (extApi.runtime.onInstalled) {
  extApi.runtime.onInstalled.addListener(() => {
    restoreVaultFromSyncIfMissing().then(() => syncActionPopup());
  });
}
if (extApi.runtime.onStartup) {
  extApi.runtime.onStartup.addListener(() => {
    restoreVaultFromSyncIfMissing().then(() => syncActionPopup());
  });
}
restoreVaultFromSyncIfMissing().then(() => syncActionPopup());

// Direct toolbar click (fires when popup is "" — i.e., 0 or 1 target enabled)
if (extApi.action && extApi.action.onClicked) {
  extApi.action.onClicked.addListener(async (tab) => {
    if (!tab || !tab.id) return;

    const prefs = await getTargetPrefs();
    const target = prefs.enableClarity
      ? "clarity"
      : prefs.enableIrlog
        ? "irlog"
        : null;

    if (!target) {
      extApi.runtime.openOptionsPage();
      return;
    }

    try {
      const pushed = await pushFromTab(tab.id, target);
      flashBadge(tab.id, pushed ? "OK" : "!", pushed ? "#0f766e" : "#b91c1c");
    } catch (_err) {
      // Tab is not an InstaHMS EMR page or content script isn't loaded
      flashBadge(tab.id, "!", "#b91c1c");
    }
  });
}

extApi.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || !message.type) return false;

  if (message.type === "GET_VAULT_STATUS") {
    getUnlockedCreds()
      .then((creds) =>
        sendResponse({ unlocked: Boolean(creds), creds: creds || null })
      )
      .catch(() => sendResponse({ unlocked: false, creds: null }));
    return true;
  }

  if (message.type === "SET_UNLOCKED_CREDS") {
    setUnlockedCreds(message.creds)
      .then(async () => {
        const deferred = pendingAfterUnlock;
        pendingAfterUnlock = null;
        if (deferred && deferred.type === "OPEN_PACS_WITH_MRN" && deferred.mrn) {
          await openPacsWithMrn(deferred.mrn, deferred.suid);
        } else if (
          deferred &&
          deferred.type === "OPEN_PATHOLOGY_BY_MRN" &&
          deferred.mrn
        ) {
          await openPathologyWithMrn(deferred.mrn);
        }
        sendResponse({ ok: true });
      })
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message.type === "LOCK_VAULT") {
    setUnlockedCreds(null)
      .then(() => sendResponse({ ok: true }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message.type === "RAW_PRINT_ESTICKER") {
    (async () => {
      try {
        const stored = await extApi.storage.local.get("nexusAuth");
        const nexusAuth = (stored && stored.nexusAuth) || {};
        const headers = {
          "Content-Type": "application/json",
        };
        if (message.nexusToken || nexusAuth.token) {
          headers["x-insta-nexus-token"] = message.nexusToken || nexusAuth.token;
        }
        if (message.nexusUser || nexusAuth.user) {
          headers["x-insta-nexus-user"] = message.nexusUser || nexusAuth.user;
        }

        const res = await fetch("http://127.0.0.1:9876/devices/rawprint/print", {
          method: "POST",
          headers,
          body: JSON.stringify({
            document_name: "HMS RAW Document",
            data: message.data,
            target: "DMP",
          }),
        });

        if (!res.ok) {
          sendResponse({ ok: false, error: `HTTP_${res.status}` });
          return;
        }
        sendResponse({ ok: true });
      } catch (err) {
        sendResponse({
          ok: false,
          error: err ? String(err.message || err) : "RAW_PRINT_FAILED",
        });
      }
    })();
    return true;
  }

  if (message.type === "CONSUME_AUTO_LOGIN") {
    (async () => {
      const target = message.target;
      const armedUntil = autoLoginArmed[target] || 0;
      // Consume immediately so at most 1 auto-login attempt occurs per trigger
      autoLoginArmed[target] = 0;

      if (!armedUntil || Date.now() > armedUntil) {
        sendResponse({ ok: false, reason: "NOT_ARMED" });
        return;
      }

      const creds = await getUnlockedCreds();
      const targetCreds = creds && creds[target];
      if (!targetCreds || !targetCreds.username || !targetCreds.password) {
        sendResponse({ ok: false, reason: "NO_CREDS" });
        return;
      }

      sendResponse({ ok: true, creds: targetCreds });
    })();
    return true;
  }

  if (message.type === "SYNC_ACTION_POPUP") {
    syncActionPopup()
      .then(() => sendResponse({ ok: true }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message.type === "PUSH_ACTIVE_TAB_TO") {
    (async () => {
      try {
        const tabs = await extApi.tabs.query({
          active: true,
          currentWindow: true,
        });
        const activeTab = tabs && tabs[0];
        if (!activeTab || !activeTab.id) {
          sendResponse({ ok: false, error: "NO_ACTIVE_TAB" });
          return;
        }
        const pushed = await pushFromTab(activeTab.id, message.target);
        if (!pushed) {
          flashBadge(activeTab.id, "!", "#b91c1c");
          sendResponse({ ok: false, error: "NO_PATIENT" });
          return;
        }
        flashBadge(activeTab.id, "OK", "#0f766e");
        sendResponse({ ok: true });
      } catch (_err) {
        sendResponse({ ok: false, error: "NO_PATIENT" });
      }
    })();
    return true;
  }

  if (message.type === "SET_PENDING_REPORT_MRN") {
    const cleanMrn = String(message.mrn || "").trim();
    const studyDate = String(message.studyDate || "").trim();
    const suid = String(message.suid || "").trim();
    inMemoryReportMrn = cleanMrn ? { mrn: cleanMrn, studyDate, suid } : null;
    (async () => {
      try {
        if (extApi.storage && extApi.storage.session) {
          if (cleanMrn) {
            await extApi.storage.session.set({
              pendingReportSearch: inMemoryReportMrn,
            });
          } else {
            await extApi.storage.session.remove("pendingReportSearch");
          }
        }
      } catch (_err) {
        // Ignore
      }
      sendResponse({ ok: true });
    })();
    return true;
  }

  if (message.type === "CONSUME_PENDING_REPORT_MRN") {
    (async () => {
      let req = inMemoryReportMrn;
      inMemoryReportMrn = null;
      try {
        if (extApi.storage && extApi.storage.session) {
          const data = await extApi.storage.session.get("pendingReportSearch");
          if (data && data.pendingReportSearch) {
            req = data.pendingReportSearch;
          }
          await extApi.storage.session.remove("pendingReportSearch");
        }
      } catch (_err) {
        // Ignore
      }
      sendResponse({
        ok: Boolean(req && req.mrn),
        mrn: req ? req.mrn : null,
        studyDate: req ? req.studyDate : null,
        suid: req ? req.suid : null,
      });
    })();
    return true;
  }

  if (message.type === "OPEN_PACS_BY_MRN") {
    openPacsWithMrn(message.mrn, message.suid)
      .then((ok) => sendResponse({ ok }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message.type === "CONSUME_PENDING_PACS_MRN") {
    (async () => {
      let req = inMemoryPacsRequest;
      inMemoryPacsRequest = null;

      try {
        if (extApi.storage && extApi.storage.session) {
          const data = await extApi.storage.session.get("pendingPacsRequest");
          if (data && data.pendingPacsRequest) {
            req = data.pendingPacsRequest;
          }
          await extApi.storage.session.remove("pendingPacsRequest");
        }
      } catch (_err) {
        // Ignore storage errors if inMemoryPacsRequest already captured it
      }

      sendResponse({
        ok: Boolean(req && req.mrn),
        mrn: req ? req.mrn : null,
        suid: req ? req.suid : null,
      });
    })();
    return true;
  }

  if (message.type === "CONSUME_PENDING_PATHOLOGY_MRN") {
    const peekOnly = Boolean(message.peek);
    (async () => {
      let mrn = inMemoryPathologyMrn;
      if (!peekOnly) {
        inMemoryPathologyMrn = null;
      }

      try {
        if (extApi.storage && extApi.storage.session) {
          const data = await extApi.storage.session.get("pendingPathologyMrn");
          if (data && data.pendingPathologyMrn) {
            mrn = data.pendingPathologyMrn;
          }
          if (!peekOnly) {
            await extApi.storage.session.remove("pendingPathologyMrn");
          }
        }
      } catch (_err) {
        // Ignore storage errors
      }

      sendResponse({ ok: Boolean(mrn), mrn: mrn || null });
    })();
    return true;
  }

  if (message.type === "OPEN_PATHOLOGY_BY_MRN") {
    const mrn = normalizeSnMrn(message.mrn);
    if (!mrn) {
      sendResponse({ ok: false, error: "MISSING_MRN" });
      return false;
    }

    (async () => {
      const unlockState = await promptUnlockIfLocked({
        type: "OPEN_PATHOLOGY_BY_MRN",
        mrn,
      });
      if (unlockState === "PROMPTED") {
        sendResponse({ ok: true, prompted: true });
        return;
      }

      await openPathologyWithMrn(mrn);
      sendResponse({ ok: true });
    })();
    return true;
  }

  if (message.type === "CONSUME_PENDING_PREFILL") {
    (async () => {
      let payload = inMemoryPrefill;
      inMemoryPrefill = null;

      try {
        if (extApi.storage && extApi.storage.session) {
          const data = await extApi.storage.session.get("pendingHmsPrefill");
          if (data && data.pendingHmsPrefill) {
            payload = data.pendingHmsPrefill;
          }
          await extApi.storage.session.remove("pendingHmsPrefill");
        }
      } catch (_err) {
        // Ignore storage errors if inMemoryPrefill already captured it
      }

      sendResponse({ ok: Boolean(payload), payload: payload || null });
    })();

    return true;
  }

  if (message.type === "FETCH_PATIENT_BY_MRN") {
    const rawMrn = String(message.mrn || "").trim();
    if (!rawMrn) {
      sendResponse({ ok: false, error: "MISSING_MRN" });
      return false;
    }

    const mrn = /^\d{1,8}$/.test(rawMrn)
      ? `SN${rawMrn.padStart(8, "0")}`
      : /^sn\d{1,8}$/i.test(rawMrn)
        ? `SN${rawMrn.slice(2).padStart(8, "0")}`
        : rawMrn;

    (async () => {
      try {
        if (extApi.permissions && extApi.permissions.contains) {
          const hasPerm = await extApi.permissions.contains({
            origins: ["http://192.168.10.12/instahms/*"],
          });
          if (!hasPerm) {
            sendResponse({
              ok: false,
              error: "PERMISSION_DENIED",
              detail: "Enable 192.168.10.12 in about:addons -> Permissions",
            });
            return;
          }
        }

        const res = await fetch(INSTAHMS_EMR_URL + encodeURIComponent(mrn), {
          method: "GET",
          credentials: "include",
        });

        if (res.redirected && /login/i.test(res.url)) {
          sendResponse({ ok: false, error: "NOT_LOGGED_IN" });
          return;
        }
        if (!res.ok) {
          sendResponse({ ok: false, error: `HTTP_${res.status}` });
          return;
        }
        const html = await res.text();
        sendResponse({ ok: true, html });
      } catch (err) {
        // Fallback: if background fetch is blocked (e.g. HTTPS-Only Mode), ask an open InstaHMS tab
        try {
          const hmsTabs = await extApi.tabs.query({
            url: "http://192.168.10.12/instahms/*",
          });
          for (const hmsTab of hmsTabs) {
            if (!hmsTab.id) continue;
            const tabRes = await extApi.tabs.sendMessage(hmsTab.id, {
              type: "FETCH_PATIENT_SAME_ORIGIN",
              mrn,
            });
            if (tabRes) {
              sendResponse(tabRes);
              return;
            }
          }
        } catch (_fallbackErr) {
          // Ignore fallback errors and report original network error
        }

        sendResponse({
          ok: false,
          error: "NETWORK_ERROR",
          detail: `${err ? String(err.message || err) : "Unknown error"} (check HTTPS-Only Mode or keep an InstaHMS tab open)`,
        });
      }
    })();

    return true; // Keep message channel open for async sendResponse
  }

  if (message.type === "CHECK_EXTENSION_UPDATE") {
    checkForExtensionUpdate(true).then(sendResponse);
    return true;
  }

  if (message.type === "INSTALL_EXTENSION_UPDATE") {
    (async () => {
      try {
        const installUrl = await getFirefoxInstallUrl();
        await extApi.tabs.create({ url: installUrl });
        if (extApi.action && extApi.action.setBadgeText) {
          await extApi.action.setBadgeText({ text: "" });
        }
        sendResponse({ ok: true });
      } catch (err) {
        sendResponse({
          ok: false,
          error: err ? String(err.message || err) : "Failed to open installer",
        });
      }
    })();
    return true;
  }

  return false;
});

async function openPathologyWithMrn(rawMrn) {
  const mrn = normalizeSnMrn(rawMrn);
  if (!mrn) return false;

  armAutoLogin("pathology");
  inMemoryPathologyMrn = mrn;
  try {
    if (extApi.storage && extApi.storage.session) {
      await extApi.storage.session.set({ pendingPathologyMrn: mrn });
    }
  } catch (_err) {
    // inMemoryPathologyMrn remains available as fallback
  }

  try {
    const pwsTabs = await extApi.tabs.query({
      url: "http://192.168.10.250/pws/*",
    });
    const existingTab = pwsTabs && pwsTabs[0];
    if (existingTab && existingTab.id) {
      await extApi.tabs.update(existingTab.id, {
        url: PATHOLOGY_HOME_URL,
        active: true,
      });
      return true;
    }
  } catch (_err) {
    // Ignore tab query failure and create a new tab
  }

  await extApi.tabs.create({ url: PATHOLOGY_HOME_URL });
  return true;
}

function compareVersions(a, b) {
  const pa = String(a || "0").split(".").map((n) => parseInt(n, 10) || 0);
  const pb = String(b || "0").split(".").map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i += 1) {
    const na = pa[i] || 0;
    const nb = pb[i] || 0;
    if (na > nb) return 1;
    if (na < nb) return -1;
  }
  return 0;
}

async function checkForExtensionUpdate(force) {
  const currentVersion = extApi.runtime.getManifest().version || "0.0.0";
  const installUrl = await getFirefoxInstallUrl();
  try {
    if (!force) {
      const stored = await extApi.storage.local.get("extensionUpdateInfo");
      const info = stored && stored.extensionUpdateInfo;
      if (info && Date.now() - (info.checkedAt || 0) < UPDATE_CHECK_INTERVAL_MS) {
        return { ok: true, ...info, installUrl };
      }
    }

    const res = await fetch(`${REMOTE_MANIFEST_URL}?t=${Date.now()}`, {
      cache: "no-store",
    });
    if (!res.ok) {
      return { ok: false, error: `HTTP_${res.status}`, currentVersion };
    }
    const remote = await res.json();
    const latestVersion = String((remote && remote.version) || "").trim();
    const available =
      Boolean(latestVersion) && compareVersions(latestVersion, currentVersion) > 0;

    const info = {
      available,
      currentVersion,
      latestVersion: latestVersion || currentVersion,
      checkedAt: Date.now(),
    };
    await extApi.storage.local.set({ extensionUpdateInfo: info });

    if (extApi.action && extApi.action.setBadgeText) {
      if (available) {
        await extApi.action.setBadgeBackgroundColor({ color: "#0284c7" });
        await extApi.action.setBadgeText({ text: "UPD" });
      } else {
        await extApi.action.setBadgeText({ text: "" });
      }
    }

    return { ok: true, ...info, installUrl };
  } catch (err) {
    return {
      ok: false,
      error: err ? String(err.message || err) : "NETWORK_ERROR",
      currentVersion,
    };
  }
}

if (extApi.runtime && extApi.runtime.onStartup) {
  extApi.runtime.onStartup.addListener(() => {
    checkForExtensionUpdate(false);
  });
}
checkForExtensionUpdate(false);
