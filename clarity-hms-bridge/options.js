"use strict";

(function () {
  const extApi = globalThis.browser ?? globalThis.chrome;
  const vaultLib = globalThis.ClarityCryptoVault;

  const ORIGINS = {
    clarity: ["https://192.168.11.143/*"],
    irlog: ["https://192.168.11.143/*"],
    instahms: ["http://192.168.10.12/instahms/*"],
    pacs: ["http://192.168.10.222/*"],
    pathology: ["http://192.168.10.250/*"],
  };

  const DEFAULT_BUTTON_TOGGLES = {
    clarityFetch: true,
    clarityPacs: true,
    irlogPacs: true,
    irlogEmr: true,
    hmsCnslt: true,
    hmsEmr: true,
    hmsPacs: true,
    hmsPath: true,
    hmsEstkr: false,
    pacsLink: true,
    pacsReport: true,
  };

  const els = {
    enableClarity: document.getElementById("enableClarity"),
    enableIrlog: document.getElementById("enableIrlog"),
    permClarity: document.getElementById("permClarity"),
    permIrlog: document.getElementById("permIrlog"),
    permInstahms: document.getElementById("permInstahms"),
    permPacs: document.getElementById("permPacs"),
    permPathology: document.getElementById("permPathology"),

    btnClarityFetch: document.getElementById("btnClarityFetch"),
    btnClarityPacs: document.getElementById("btnClarityPacs"),
    btnIrlogPacs: document.getElementById("btnIrlogPacs"),
    btnIrlogEmr: document.getElementById("btnIrlogEmr"),
    btnHmsCnslt: document.getElementById("btnHmsCnslt"),
    btnHmsEmr: document.getElementById("btnHmsEmr"),
    btnHmsPacs: document.getElementById("btnHmsPacs"),
    btnHmsPath: document.getElementById("btnHmsPath"),
    btnHmsEstkr: document.getElementById("btnHmsEstkr"),
    btnPacsLink: document.getElementById("btnPacsLink"),
    btnPacsReport: document.getElementById("btnPacsReport"),

    vaultStateText: document.getElementById("vaultStateText"),
    lockNowBtn: document.getElementById("lockNowBtn"),
    setupPinBox: document.getElementById("setupPinBox"),
    unlockPinBox: document.getElementById("unlockPinBox"),
    newPin: document.getElementById("newPin"),
    confirmPin: document.getElementById("confirmPin"),
    setPinBtn: document.getElementById("setPinBtn"),
    unlockPin: document.getElementById("unlockPin"),
    unlockBtn: document.getElementById("unlockBtn"),
    resetVaultBtn: document.getElementById("resetVaultBtn"),
    pinStatus: document.getElementById("pinStatus"),
    exportBackupBtn: document.getElementById("exportBackupBtn"),
    importBackupBtn: document.getElementById("importBackupBtn"),
    importBackupFile: document.getElementById("importBackupFile"),

    claritySavedBadge: document.getElementById("claritySavedBadge"),
    irlogSavedBadge: document.getElementById("irlogSavedBadge"),
    hmsSavedBadge: document.getElementById("hmsSavedBadge"),
    pacsSavedBadge: document.getElementById("pacsSavedBadge"),
    pathSavedBadge: document.getElementById("pathSavedBadge"),

    clarityUser: document.getElementById("clarityUser"),
    clarityPass: document.getElementById("clarityPass"),
    irlogUser: document.getElementById("irlogUser"),
    irlogPass: document.getElementById("irlogPass"),
    hmsHospital: document.getElementById("hmsHospital"),
    hmsUser: document.getElementById("hmsUser"),
    hmsPass: document.getElementById("hmsPass"),
    pacsUser: document.getElementById("pacsUser"),
    pacsPass: document.getElementById("pacsPass"),
    pathUser: document.getElementById("pathUser"),
    pathPass: document.getElementById("pathPass"),

    saveCredsBtn: document.getElementById("saveCredsBtn"),
    saveStatus: document.getElementById("saveStatus"),
    extVersionText: document.getElementById("extVersionText"),
    checkUpdateBtn: document.getElementById("checkUpdateBtn"),
    installUpdateBtn: document.getElementById("installUpdateBtn"),
    updateStatus: document.getElementById("updateStatus"),
  };

  const credInputs = [
    els.clarityUser,
    els.clarityPass,
    els.irlogUser,
    els.irlogPass,
    els.hmsHospital,
    els.hmsUser,
    els.hmsPass,
    els.pacsUser,
    els.pacsPass,
    els.pathUser,
    els.pathPass,
  ];

  let activePin = null;

  function setStatus(el, msg, isError) {
    el.textContent = msg || "";
    el.className = isError ? "status error" : "status";
  }

  function setCredsEnabled(enabled) {
    for (const input of credInputs) {
      input.disabled = !enabled;
    }
    els.saveCredsBtn.disabled = !enabled;
  }

  function computeSavedCredFlags(creds) {
    const c = creds || {};
    return {
      clarity: Boolean(c.clarity && c.clarity.username && c.clarity.password),
      irlog: Boolean(c.irlog && c.irlog.username && c.irlog.password),
      instahms: Boolean(c.instahms && c.instahms.username && c.instahms.password),
      pacs: Boolean(c.pacs && c.pacs.username && c.pacs.password),
      pathology: Boolean(c.pathology && c.pathology.username && c.pathology.password),
    };
  }

  function renderSavedBadges(flags) {
    const f = flags || {};
    els.claritySavedBadge.classList.toggle("hidden", !f.clarity);
    els.irlogSavedBadge.classList.toggle("hidden", !f.irlog);
    els.hmsSavedBadge.classList.toggle("hidden", !f.instahms);
    els.pacsSavedBadge.classList.toggle("hidden", !f.pacs);
    els.pathSavedBadge.classList.toggle("hidden", !f.pathology);
  }

  function populateCreds(creds) {
    const c = creds || {};
    els.clarityUser.value = (c.clarity && c.clarity.username) || "";
    els.clarityPass.value = (c.clarity && c.clarity.password) || "";
    els.irlogUser.value = (c.irlog && c.irlog.username) || "";
    els.irlogPass.value = (c.irlog && c.irlog.password) || "";
    els.hmsHospital.value = (c.instahms && c.instahms.hospital) || "";
    els.hmsUser.value = (c.instahms && c.instahms.username) || "";
    els.hmsPass.value = (c.instahms && c.instahms.password) || "";
    els.pacsUser.value = (c.pacs && c.pacs.username) || "";
    els.pacsPass.value = (c.pacs && c.pacs.password) || "";
    els.pathUser.value = (c.pathology && c.pathology.username) || "";
    els.pathPass.value = (c.pathology && c.pathology.password) || "";
  }

  function collectCreds() {
    return {
      clarity: {
        username: els.clarityUser.value.trim(),
        password: els.clarityPass.value,
      },
      irlog: {
        username: els.irlogUser.value.trim(),
        password: els.irlogPass.value,
      },
      instahms: {
        hospital: els.hmsHospital.value.trim(),
        username: els.hmsUser.value.trim(),
        password: els.hmsPass.value,
      },
      pacs: {
        username: els.pacsUser.value.trim(),
        password: els.pacsPass.value,
      },
      pathology: {
        username: els.pathUser.value.trim(),
        password: els.pathPass.value,
      },
    };
  }

  async function refreshPermissions() {
    if (!extApi.permissions || !extApi.permissions.contains) return;
    const [hasClarity, hasHms, hasPacs, hasPath] = await Promise.all([
      extApi.permissions.contains({ origins: ORIGINS.clarity }),
      extApi.permissions.contains({ origins: ORIGINS.instahms }),
      extApi.permissions.contains({ origins: ORIGINS.pacs }),
      extApi.permissions.contains({ origins: ORIGINS.pathology }),
    ]);
    els.permClarity.checked = hasClarity;
    els.permIrlog.checked = hasClarity;
    els.permInstahms.checked = hasHms;
    els.permPacs.checked = hasPacs;
    els.permPathology.checked = hasPath;
  }

  async function togglePermission(checkbox, origins) {
    if (!extApi.permissions) return;
    if (checkbox.checked) {
      const granted = await extApi.permissions.request({ origins });
      checkbox.checked = granted;
    } else {
      await extApi.permissions.remove({ origins });
      checkbox.checked = false;
    }
    await refreshPermissions();
  }

  async function mirrorToSync(data) {
    try {
      if (extApi.storage && extApi.storage.sync) {
        await extApi.storage.sync.set(data);
      }
    } catch (_err) {
      // Ignore if sync is unavailable or disabled
    }
  }

  async function removeFromSync(keys) {
    try {
      if (extApi.storage && extApi.storage.sync) {
        await extApi.storage.sync.remove(keys);
      }
    } catch (_err) {
      // Ignore
    }
  }

  async function refreshVaultUI() {
    let localData = await extApi.storage.local.get({
      enableClarity: true,
      enableIrlog: false,
      buttonToggles: DEFAULT_BUTTON_TOGGLES,
      encryptedVault: null,
      savedCredFlags: null,
    });

    if (!localData.encryptedVault && extApi.storage && extApi.storage.sync) {
      try {
        const syncData = await extApi.storage.sync.get([
          "encryptedVault",
          "savedCredFlags",
          "enableClarity",
          "enableIrlog",
          "buttonToggles",
        ]);
        if (syncData && syncData.encryptedVault) {
          await extApi.storage.local.set(syncData);
          localData = { ...localData, ...syncData };
        }
      } catch (_err) {
        // Ignore
      }
    }

    const bt = { ...DEFAULT_BUTTON_TOGGLES, ...(localData.buttonToggles || {}) };
    els.enableClarity.checked = Boolean(localData.enableClarity);
    els.enableIrlog.checked = Boolean(localData.enableIrlog);
    els.btnClarityFetch.checked = Boolean(bt.clarityFetch);
    els.btnClarityPacs.checked = Boolean(bt.clarityPacs);
    els.btnIrlogPacs.checked = Boolean(bt.irlogPacs);
    els.btnIrlogEmr.checked = Boolean(bt.irlogEmr);
    els.btnHmsCnslt.checked = Boolean(bt.hmsCnslt);
    els.btnHmsEmr.checked = Boolean(bt.hmsEmr);
    els.btnHmsPacs.checked = Boolean(bt.hmsPacs);
    els.btnHmsPath.checked = Boolean(bt.hmsPath);
    els.btnHmsEstkr.checked = Boolean(bt.hmsEstkr);
    els.btnPacsLink.checked = Boolean(bt.pacsLink);
    els.btnPacsReport.checked = Boolean(bt.pacsReport);

    const hasVault = Boolean(localData.encryptedVault);
    els.exportBackupBtn.classList.toggle("hidden", !hasVault);
    const sessionState = await extApi.runtime.sendMessage({
      type: "GET_VAULT_STATUS",
    });

    if (sessionState && sessionState.unlocked && sessionState.creds) {
      renderSavedBadges(computeSavedCredFlags(sessionState.creds));
    } else if (hasVault && localData.savedCredFlags) {
      renderSavedBadges(localData.savedCredFlags);
    } else {
      renderSavedBadges(null);
    }

    if (!hasVault && !activePin) {
      els.vaultStateText.textContent =
        "Set a PIN (min 4 alphanumeric characters) before entering credentials.";
      els.setupPinBox.classList.remove("hidden");
      els.unlockPinBox.classList.add("hidden");
      els.lockNowBtn.classList.add("hidden");
      setCredsEnabled(false);
      populateCreds(null);
      return;
    }

    if (sessionState && sessionState.unlocked && activePin) {
      els.vaultStateText.textContent = "Vault unlocked for this browser session.";
      els.setupPinBox.classList.add("hidden");
      els.unlockPinBox.classList.add("hidden");
      els.lockNowBtn.classList.remove("hidden");
      setCredsEnabled(true);
      populateCreds(sessionState.creds);
      return;
    }

    // Vault exists (or was unlocked in another tab without activePin here) -> ask PIN to edit
    els.vaultStateText.textContent =
      sessionState && sessionState.unlocked
        ? "Unlocked in session. Enter PIN to view or edit credentials."
        : "Locked. Enter your PIN to unlock saved credentials.";
    els.setupPinBox.classList.add("hidden");
    els.unlockPinBox.classList.remove("hidden");
    els.lockNowBtn.classList.toggle("hidden", !(sessionState && sessionState.unlocked));
    setCredsEnabled(false);
    populateCreds(null);
  }

  async function saveTargetToggles() {
    await extApi.storage.local.set({
      enableClarity: els.enableClarity.checked,
      enableIrlog: els.enableIrlog.checked,
    });
    await extApi.runtime.sendMessage({ type: "SYNC_ACTION_POPUP" });
  }

  async function saveButtonToggles() {
    const buttonToggles = {
      clarityFetch: els.btnClarityFetch.checked,
      clarityPacs: els.btnClarityPacs.checked,
      irlogPacs: els.btnIrlogPacs.checked,
      irlogEmr: els.btnIrlogEmr.checked,
      hmsCnslt: els.btnHmsCnslt.checked,
      hmsEmr: els.btnHmsEmr.checked,
      hmsPacs: els.btnHmsPacs.checked,
      hmsPath: els.btnHmsPath.checked,
      hmsEstkr: els.btnHmsEstkr.checked,
      pacsLink: els.btnPacsLink.checked,
      pacsReport: els.btnPacsReport.checked,
    };
    await extApi.storage.local.set({ buttonToggles });
  }

  els.enableClarity.addEventListener("change", saveTargetToggles);
  els.enableIrlog.addEventListener("change", saveTargetToggles);
  for (const btnEl of [
    els.btnClarityFetch,
    els.btnClarityPacs,
    els.btnIrlogPacs,
    els.btnIrlogEmr,
    els.btnHmsCnslt,
    els.btnHmsEmr,
    els.btnHmsPacs,
    els.btnHmsPath,
    els.btnHmsEstkr,
    els.btnPacsLink,
    els.btnPacsReport,
  ]) {
    btnEl.addEventListener("change", saveButtonToggles);
  }

  els.permClarity.addEventListener("change", () =>
    togglePermission(els.permClarity, ORIGINS.clarity)
  );
  els.permIrlog.addEventListener("change", () =>
    togglePermission(els.permIrlog, ORIGINS.irlog)
  );
  els.permInstahms.addEventListener("change", () =>
    togglePermission(els.permInstahms, ORIGINS.instahms)
  );
  els.permPacs.addEventListener("change", () =>
    togglePermission(els.permPacs, ORIGINS.pacs)
  );
  els.permPathology.addEventListener("change", () =>
    togglePermission(els.permPathology, ORIGINS.pathology)
  );

  els.setPinBtn.addEventListener("click", async () => {
    const pin = els.newPin.value.trim();
    const confirm = els.confirmPin.value.trim();
    if (!/^[a-zA-Z0-9]{4,}$/.test(pin)) {
      setStatus(els.pinStatus, "PIN must be at least 4 alphanumeric characters.", true);
      return;
    }
    if (pin !== confirm) {
      setStatus(els.pinStatus, "PINs do not match.", true);
      return;
    }

    activePin = pin;
    els.newPin.value = "";
    els.confirmPin.value = "";

    const emptyCreds = collectCreds();
    const encryptedVault = await vaultLib.encryptVault(activePin, emptyCreds);
    await extApi.storage.local.set({ encryptedVault });
    await mirrorToSync({ encryptedVault });
    await extApi.runtime.sendMessage({
      type: "SET_UNLOCKED_CREDS",
      creds: emptyCreds,
    });

    setStatus(els.pinStatus, "PIN set. You can now enter and save credentials.", false);
    await refreshVaultUI();
  });

  els.unlockBtn.addEventListener("click", async () => {
    const pin = els.unlockPin.value.trim();
    if (!pin) return;

    const { encryptedVault } = await extApi.storage.local.get("encryptedVault");
    try {
      const creds = await vaultLib.decryptVault(pin, encryptedVault);
      activePin = pin;
      els.unlockPin.value = "";
      await extApi.storage.local.set({
        savedCredFlags: computeSavedCredFlags(creds),
      });
      await extApi.runtime.sendMessage({
        type: "SET_UNLOCKED_CREDS",
        creds,
      });
      setStatus(els.pinStatus, "Unlocked.", false);
      await refreshVaultUI();
    } catch (_err) {
      setStatus(els.pinStatus, "Incorrect PIN.", true);
    }
  });

  els.lockNowBtn.addEventListener("click", async () => {
    activePin = null;
    await extApi.runtime.sendMessage({ type: "LOCK_VAULT" });
    setStatus(els.pinStatus, "Vault locked.", false);
    await refreshVaultUI();
  });

  els.resetVaultBtn.addEventListener("click", async () => {
    if (!window.confirm("Reset and erase all saved credentials and PIN?")) return;
    activePin = null;
    await extApi.storage.local.remove(["encryptedVault", "savedCredFlags"]);
    await removeFromSync(["encryptedVault", "savedCredFlags"]);
    await extApi.runtime.sendMessage({ type: "LOCK_VAULT" });
    setStatus(els.pinStatus, "Saved credentials cleared. You can set a new PIN.", false);
    await refreshVaultUI();
  });

  els.saveCredsBtn.addEventListener("click", async () => {
    if (!activePin) {
      setStatus(els.saveStatus, "Unlock with your PIN first.", true);
      return;
    }
    const creds = collectCreds();
    const savedCredFlags = computeSavedCredFlags(creds);
    const encryptedVault = await vaultLib.encryptVault(activePin, creds);
    await extApi.storage.local.set({ encryptedVault, savedCredFlags });
    await mirrorToSync({ encryptedVault, savedCredFlags });
    await extApi.runtime.sendMessage({
      type: "SET_UNLOCKED_CREDS",
      creds,
    });
    renderSavedBadges(savedCredFlags);
    setStatus(els.saveStatus, "Credentials encrypted & saved.", false);
    setTimeout(() => setStatus(els.saveStatus, "", false), 2000);
  });

  els.exportBackupBtn.addEventListener("click", async () => {
    const data = await extApi.storage.local.get([
      "encryptedVault",
      "savedCredFlags",
      "enableClarity",
      "enableIrlog",
      "buttonToggles",
    ]);
    if (!data.encryptedVault) {
      setStatus(els.pinStatus, "No saved credentials to export.", true);
      return;
    }
    const payload = {
      format: "clarity-hms-bridge-backup",
      version: 1,
      exportedAt: new Date().toISOString(),
      ...data,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "clarity-hms-bridge-backup.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus(els.pinStatus, "Encrypted backup exported.", false);
  });

  els.importBackupBtn.addEventListener("click", () => {
    els.importBackupFile.value = "";
    els.importBackupFile.click();
  });

  els.importBackupFile.addEventListener("change", async () => {
    const file = els.importBackupFile.files && els.importBackupFile.files[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!parsed || !parsed.encryptedVault) {
        setStatus(els.pinStatus, "Invalid backup file (missing vault).", true);
        return;
      }
      const toSave = {
        encryptedVault: parsed.encryptedVault,
      };
      if (parsed.savedCredFlags) toSave.savedCredFlags = parsed.savedCredFlags;
      if (typeof parsed.enableClarity === "boolean") {
        toSave.enableClarity = parsed.enableClarity;
      }
      if (typeof parsed.enableIrlog === "boolean") {
        toSave.enableIrlog = parsed.enableIrlog;
      }
      if (parsed.buttonToggles && typeof parsed.buttonToggles === "object") {
        toSave.buttonToggles = parsed.buttonToggles;
      }
      await extApi.storage.local.set(toSave);
      await mirrorToSync(toSave);
      activePin = null;
      await extApi.runtime.sendMessage({ type: "LOCK_VAULT" });
      await extApi.runtime.sendMessage({ type: "REFRESH_POPUP_PREFS" });
      await refreshVaultUI();
      setStatus(
        els.pinStatus,
        "Backup imported. Enter your PIN to unlock.",
        false
      );
    } catch (_err) {
      setStatus(els.pinStatus, "Could not read backup file.", true);
    }
  });

  let pendingUpdateVersion = "";

  function renderUpdateInfo(info) {
    const manifest = extApi.runtime.getManifest();
    const currentVersion = (info && info.currentVersion) || manifest.version || "-";
    els.extVersionText.textContent = `Installed version: v${currentVersion}`;

    if (info && info.available && info.latestVersion) {
      pendingUpdateVersion = info.latestVersion;
      els.installUpdateBtn.textContent = `Install Update (v${info.latestVersion})`;
      els.installUpdateBtn.classList.remove("hidden");
      setStatus(
        els.updateStatus,
        `Update available: v${info.latestVersion} (current: v${currentVersion}).`,
        false
      );
    } else {
      pendingUpdateVersion = "";
      els.installUpdateBtn.classList.add("hidden");
    }
  }

  async function loadCachedUpdateInfo() {
    renderUpdateInfo(null);
    try {
      const stored = await extApi.storage.local.get("extensionUpdateInfo");
      if (stored && stored.extensionUpdateInfo) {
        renderUpdateInfo(stored.extensionUpdateInfo);
      }
    } catch (_err) {
      // Ignore
    }
  }

  els.checkUpdateBtn.addEventListener("click", async () => {
    els.checkUpdateBtn.disabled = true;
    setStatus(els.updateStatus, "Checking GitHub for updates...", false);
    try {
      const res = await extApi.runtime.sendMessage({ type: "CHECK_EXTENSION_UPDATE" });
      if (!res || !res.ok) {
        setStatus(
          els.updateStatus,
          `Update check failed (${(res && res.error) || "network error"}).`,
          true
        );
      } else {
        renderUpdateInfo(res);
        if (!res.available) {
          setStatus(
            els.updateStatus,
            `You are on the latest version (v${res.currentVersion}).`,
            false
          );
        }
      }
    } catch (_err) {
      setStatus(els.updateStatus, "Update check failed.", true);
    } finally {
      els.checkUpdateBtn.disabled = false;
    }
  });

  els.installUpdateBtn.addEventListener("click", async () => {
    const verLabel = pendingUpdateVersion ? `v${pendingUpdateVersion}` : "the latest version";
    if (!window.confirm(`Download and install ClarityMDT - InstaHMS Bridge ${verLabel}?`)) {
      return;
    }
    const res = await extApi.runtime.sendMessage({ type: "INSTALL_EXTENSION_UPDATE" });
    if (!res || !res.ok) {
      setStatus(
        els.updateStatus,
        `Could not open installer (${(res && res.error) || "error"}).`,
        true
      );
    } else {
      setStatus(
        els.updateStatus,
        "Installer opened in a new tab. Confirm installation in Firefox.",
        false
      );
    }
  });

  refreshPermissions();
  refreshVaultUI();
  loadCachedUpdateInfo();
})();
