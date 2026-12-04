"use strict";

(function () {
  const extApi = globalThis.browser ?? globalThis.chrome;
  const PENDING_SUID_KEY = "clarityPendingPacsSuid";
  const PENDING_REPORT_SUID_KEY = "clarityPendingReportSuid";
  let openedSuidInThisPage = false;
  let openedReportSuidInThisPage = false;
  let searchSubmitting = false;
  let reportSearchSubmitting = false;
  let buttonToggles = {
    pacsLink: true,
    pacsReport: true,
  };

  async function loadButtonToggles() {
    try {
      const data = await extApi.storage.local.get({ buttonToggles });
      if (data && data.buttonToggles) {
        buttonToggles = { ...buttonToggles, ...data.buttonToggles };
      }
    } catch (_err) {
      // Use defaults
    }
  }

  function toPacsMrn(rawMrn) {
    const trimmed = String(rawMrn || "").trim();
    if (!trimmed) return "";
    // Medsynapse expects the numeric MRN without the "SN00" prefix (e.g. SN00918543 -> 918543)
    return trimmed.replace(/^sn0*/i, "");
  }

  function tryOpenStudyBySuid(suid) {
    if (!suid || openedSuidInThisPage) return false;
    const rows = document.querySelectorAll("#dataTable2 tbody tr");
    for (const row of rows) {
      const siCell = row.querySelector('td[tag="SI"]');
      if (!siCell) continue;
      if ((siCell.textContent || "").trim() === suid) {
        openedSuidInThisPage = true;
        const dispatchOpen = () => {
          row.scrollIntoView({ block: "center" });
          const target =
            row.querySelector("td:not([style*='display: none']):not([style*='display:none'])") ||
            row;

          // Wait briefly for Medsynapse jQuery row handlers to bind, then click + dblclick
          setTimeout(() => {
            target.dispatchEvent(
              new MouseEvent("click", {
                bubbles: true,
                cancelable: true,
                view: window,
              })
            );
            setTimeout(() => {
              target.dispatchEvent(
                new MouseEvent("dblclick", {
                  bubbles: true,
                  cancelable: true,
                  view: window,
                })
              );
            }, 200);
          }, 400);
        };

        if (document.readyState === "complete") {
          dispatchOpen();
        } else {
          window.addEventListener("load", dispatchOpen, { once: true });
        }
        return true;
      }
    }
    return false;
  }

  function runPacsSearch(rawMrn, suid) {
    const pacsMrn = toPacsMrn(rawMrn);
    if (!pacsMrn) return false;

    const patientInput = document.getElementById("PatientID");
    const findBtn = document.getElementById("cmdfind");
    if (!patientInput || !findBtn) return false;

    searchSubmitting = true;

    if (suid) {
      try {
        window.sessionStorage.setItem(PENDING_SUID_KEY, suid);
      } catch (_err) {
        // Ignore storage errors
      }
    } else {
      try {
        window.sessionStorage.removeItem(PENDING_SUID_KEY);
      } catch (_err) {
        // Ignore
      }
    }

    // Clear placeholder class used by Medsynapse's legacy jQuery plugin
    patientInput.classList.remove("placeholder");
    patientInput.value = pacsMrn;
    patientInput.dispatchEvent(new Event("input", { bubbles: true }));
    patientInput.dispatchEvent(new Event("change", { bubbles: true }));

    // Switch Time_Frame from "Last 3 Days" to "All"
    const timeSelect = document.getElementById("Time_Frame");
    if (timeSelect) {
      timeSelect.value = "All";
      timeSelect.dispatchEvent(new Event("change", { bubbles: true }));

      // Sync bootstrap-select wrapper UI if present
      const bsDropdown = timeSelect.nextElementSibling;
      if (bsDropdown && bsDropdown.classList.contains("bootstrap-select")) {
        const allLink = bsDropdown.querySelector('ul.dropdown-menu li[rel="1"] a');
        if (allLink) {
          allLink.click();
        }
      }
    }

    // Trigger Find (submits POST form and reloads page with filtered rows)
    setTimeout(() => {
      findBtn.click();
    }, 50);

    return true;
  }

  async function copyTextToClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (_err) {
        // Fall through to execCommand fallback on HTTP origins
      }
    }

    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;top:-9999px;left:-9999px;opacity:0;";
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    let copied = false;
    try {
      copied = document.execCommand("copy");
    } catch (_err) {
      copied = false;
    }
    ta.remove();
    return copied;
  }

  function formatStudyDateForInput(isoDate, sampleValue) {
    const match = String(isoDate || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return "";
    const [, yyyy, mm, dd] = match;
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const mmm = months[parseInt(mm, 10) - 1] || mm;
    const sample = String(sampleValue || "").trim();

    if (/^\d{2}-[A-Za-z]{3}-\d{4}$/.test(sample)) {
      return `${dd}-${mmm}-${yyyy}`;
    }
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(sample)) {
      return `${dd}/${mm}/${yyyy}`;
    }
    if (/^\d{2}-\d{2}-\d{4}$/.test(sample)) {
      return `${dd}-${mm}-${yyyy}`;
    }
    if (/^\d{4}\/\d{2}\/\d{2}$/.test(sample)) {
      return `${yyyy}/${mm}/${dd}`;
    }
    // Medsynapse default is typically DD-MMM-YYYY or YYYY-MM-DD
    return sample ? `${yyyy}-${mm}-${dd}` : `${dd}-${mmm}-${yyyy}`;
  }

  function setReportCompactLayout(compact) {
    const styleId = "clarity-rcs-compact-style";
    let styleEl = document.getElementById(styleId);

    if (!compact) {
      if (styleEl) styleEl.remove();
      return;
    }

    if (!styleEl) {
      styleEl = document.createElement("style");
      styleEl.id = styleId;
      styleEl.textContent = `
        body, html { overflow: hidden !important; margin: 0 !important; padding: 0 !important; }
        .modal-header, form#Form1 > br, .heading_W, .footer, .page-footer, #footer {
          display: none !important;
        }
        ul.nav.nav-pills {
          position: fixed !important;
          top: 0 !important;
          left: 0 !important;
          right: 0 !important;
          height: 32px !important;
          margin: 0 !important;
          padding: 3px 8px !important;
          background: #f1f5f9 !important;
          border-bottom: 1px solid #cbd5e1 !important;
          z-index: 10000 !important;
        }
        ul.nav.nav-pills > li > a {
          padding: 3px 10px !important;
          font-size: 12px !important;
        }
        #divReport {
          position: fixed !important;
          top: 32px !important;
          left: 0 !important;
          width: 100vw !important;
          height: calc(100vh - 32px) !important;
          min-height: calc(100vh - 32px) !important;
          z-index: 9999 !important;
          background: #ffffff !important;
        }
      `;
      document.head.appendChild(styleEl);
    }
  }

  function collapseReportSearchPanel() {
    const searchInput = document.getElementById("serachText");
    if (!searchInput) return;
    const searchTable = searchInput.closest("table");
    if (!searchTable) return;

    searchTable.style.display = "none";

    let toggleBtn = document.getElementById("clarity-toggle-rcs-search");
    if (!toggleBtn) {
      toggleBtn = document.createElement("button");
      toggleBtn.id = "clarity-toggle-rcs-search";
      toggleBtn.type = "button";
      toggleBtn.style.cssText =
        "position:fixed;top:4px;right:12px;z-index:99999;padding:3px 10px;font-size:11px;font-weight:600;border:none;border-radius:4px;background:#0f766e;color:#ffffff;cursor:pointer;box-shadow:0 1px 4px rgba(0,0,0,0.25);";
      toggleBtn.addEventListener("click", () => {
        const isHidden = searchTable.style.display === "none";
        searchTable.style.display = isHidden ? "" : "none";
        setReportCompactLayout(!isHidden);
        toggleBtn.textContent = isHidden
          ? "Hide Search Filters"
          : "Show Search Filters";
      });
      document.body.appendChild(toggleBtn);
    }
    toggleBtn.textContent = "Show Search Filters";

    // Apply compact layout immediately and once again after the PDF iframe mounts
    setReportCompactLayout(true);
    setTimeout(() => setReportCompactLayout(true), 400);
  }

  function tryOpenReportBySuid(suid) {
    if (!suid || openedReportSuidInThisPage || reportSearchSubmitting) return false;
    const rows = document.querySelectorAll("#datatable tbody tr[tag]");
    for (const row of rows) {
      if ((row.getAttribute("tag") || "").trim() === suid) {
        const reportLink = row.querySelector('a[onclick*="showReport"]');
        if (!reportLink) continue;
        openedReportSuidInThisPage = true;
        setTimeout(() => {
          reportLink.click();
          collapseReportSearchPanel();
        }, 150);
        return true;
      }
    }
    return false;
  }

  function checkPendingReportSuid() {
    if (reportSearchSubmitting) return;
    let pendingSuid = "";
    try {
      pendingSuid = window.sessionStorage.getItem(PENDING_REPORT_SUID_KEY) || "";
    } catch (_err) {
      return;
    }
    if (!pendingSuid) return;

    if (tryOpenReportBySuid(pendingSuid)) {
      try {
        window.sessionStorage.removeItem(PENDING_REPORT_SUID_KEY);
      } catch (_err) {
        // Ignore
      }
    }
  }

  function runReportContentSearch(rawMrn, studyDate, suid) {
    const pacsMrn = toPacsMrn(rawMrn);
    if (!pacsMrn) return false;

    const searchInput = document.getElementById("serachText");
    const searchBtn = document.getElementById("search");
    if (!searchInput || !searchBtn) return false;

    if (suid) {
      reportSearchSubmitting = true;
      try {
        window.sessionStorage.setItem(PENDING_REPORT_SUID_KEY, suid);
      } catch (_err) {
        // Ignore
      }
    }

    searchInput.value = pacsMrn;
    searchInput.dispatchEvent(new Event("input", { bubbles: true }));
    searchInput.dispatchEvent(new Event("change", { bubbles: true }));

    if (studyDate) {
      const dateFrom = document.getElementById("DateFrom");
      const dateTo = document.getElementById("DateTo");
      const chkFrom = document.getElementById("chkSearchDateFrom");
      const chkTo = document.getElementById("chkSearchDateTo");

      if (chkFrom) chkFrom.checked = true;
      if (chkTo) chkTo.checked = true;

      if (dateFrom) {
        const formatted = formatStudyDateForInput(studyDate, dateFrom.value);
        if (formatted) {
          dateFrom.value = formatted;
          dateFrom.dispatchEvent(new Event("change", { bubbles: true }));
        }
      }
      if (dateTo) {
        const formatted = formatStudyDateForInput(studyDate, dateTo.value);
        if (formatted) {
          dateTo.value = formatted;
          dateTo.dispatchEvent(new Event("change", { bubbles: true }));
        }
      }
    }

    setTimeout(() => {
      searchBtn.click();
      // Allow AJAX-rendered #datatable results to be matched after search starts
      setTimeout(() => {
        reportSearchSubmitting = false;
        checkPendingReportSuid();
      }, 300);
    }, 100);
    return true;
  }

  async function openReportSearchForMrn(mrn, studyDate, suid) {
    const cleanMrn = toPacsMrn(mrn);
    if (!cleanMrn) return;

    try {
      await extApi.runtime.sendMessage({
        type: "SET_PENDING_REPORT_MRN",
        mrn: cleanMrn,
        studyDate: studyDate || "",
        suid: suid || "",
      });
    } catch (_err) {
      // Ignore
    }

    // Trigger Medsynapse's sidebar Report Content Search link (#A8 / OpenRCS())
    // which generates the required ?prm= token without triggering ForgedError.
    const docsToCheck = [document];
    try {
      if (window.top && window.top.document && window.top.document !== document) {
        docsToCheck.push(window.top.document);
      }
    } catch (_err) {}

    for (const doc of docsToCheck) {
      const rcsLink = doc.querySelector('#A8, a[onclick*="OpenRCS"]');
      if (rcsLink) {
        rcsLink.click();
        return;
      }
    }
  }

  function attachCopyStudyLinkButtons() {
    if (!buttonToggles.pacsLink && !buttonToggles.pacsReport) return;
    const leftRows = document.querySelectorAll("#dataTable1 tbody tr");
    const rightRows = document.querySelectorAll("#dataTable2 tbody tr");
    if (!leftRows.length || !rightRows.length) return;

    const count = Math.min(leftRows.length, rightRows.length);
    for (let i = 0; i < count; i++) {
      const leftRow = leftRows[i];
      const rightRow = rightRows[i];
      if (!leftRow || leftRow.dataset.pacsLinkAttached === "true") continue;

      const piCell = rightRow.querySelector('td[tag="PI"]');
      const siCell = rightRow.querySelector('td[tag="SI"]');
      const sdCell = rightRow.querySelector('td[tag="SD"]');
      const mrn = piCell ? (piCell.textContent || "").trim() : "";
      const suid = siCell ? (siCell.textContent || "").trim() : "";
      const studyDate = sdCell ? (sdCell.textContent || "").trim() : "";
      if (!mrn || !suid) continue;

      const firstCell = leftRow.children[0];
      if (!firstCell) continue;

      leftRow.dataset.pacsLinkAttached = "true";

      const linkIconSvg =
        '<svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="display:block;"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>';
      const checkIconSvg =
        '<svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" style="display:block;"><polyline points="20 6 9 17 4 12"/></svg>';

      const btn = document.createElement("button");
      btn.type = "button";
      btn.innerHTML = linkIconSvg;
      btn.title = "Copy direct study link for ClarityMDT";
      btn.style.cssText =
        "margin-right:4px;padding:2px 4px;border:none;border-radius:3px;background:#0f766e;color:#ffffff;cursor:pointer;vertical-align:middle;display:inline-flex;align-items:center;justify-content:center;";

      btn.addEventListener("click", async (e) => {
        e.preventDefault();
        e.stopPropagation();
        const url = `http://192.168.10.222/PACSStudyList#mrn=${encodeURIComponent(
          mrn
        )}&suid=${encodeURIComponent(suid)}`;

        const ok = await copyTextToClipboard(url);
        if (ok) {
          btn.innerHTML = checkIconSvg;
          btn.style.background = "#16a34a";
          setTimeout(() => {
            btn.innerHTML = linkIconSvg;
            btn.style.background = "#0f766e";
          }, 1500);
          return;
        }

        // Custom fallback dialog with an explicit Copy button
        const overlay = document.createElement("div");
        overlay.style.cssText =
          "position:fixed;inset:0;background:rgba(0,0,0,0.45);z-index:999999;display:flex;align-items:center;justify-content:center;";
        const box = document.createElement("div");
        box.style.cssText =
          "background:#ffffff;color:#0f172a;padding:14px;border-radius:8px;width:360px;max-width:90vw;font-family:system-ui,sans-serif;box-shadow:0 10px 25px rgba(0,0,0,0.25);";
        const input = document.createElement("input");
        input.type = "text";
        input.readOnly = true;
        input.value = url;
        input.style.cssText =
          "width:100%;box-sizing:border-box;padding:6px 8px;border:1px solid #cbd5e1;border-radius:4px;font-size:12px;margin-bottom:10px;";
        const row = document.createElement("div");
        row.style.cssText = "display:flex;justify-content:flex-end;gap:8px;";
        const copyBtn = document.createElement("button");
        copyBtn.type = "button";
        copyBtn.textContent = "Copy";
        copyBtn.style.cssText =
          "background:#0f766e;color:#ffffff;border:none;border-radius:4px;padding:6px 12px;font-size:12px;font-weight:600;cursor:pointer;";
        const cancelBtn = document.createElement("button");
        cancelBtn.type = "button";
        cancelBtn.textContent = "Cancel";
        cancelBtn.style.cssText =
          "background:#e2e8f0;color:#0f172a;border:none;border-radius:4px;padding:6px 12px;font-size:12px;font-weight:600;cursor:pointer;";

        copyBtn.addEventListener("click", async () => {
          input.select();
          await copyTextToClipboard(url);
          overlay.remove();
          btn.innerHTML = checkIconSvg;
          btn.style.background = "#16a34a";
          setTimeout(() => {
            btn.innerHTML = linkIconSvg;
            btn.style.background = "#0f766e";
          }, 1500);
        });
        cancelBtn.addEventListener("click", () => overlay.remove());

        row.appendChild(cancelBtn);
        row.appendChild(copyBtn);
        box.appendChild(input);
        box.appendChild(row);
        overlay.appendChild(box);
        document.body.appendChild(overlay);
        input.select();
      });

      btn.addEventListener("dblclick", (e) => {
        e.stopPropagation();
      });

      const reportBtn = document.createElement("button");
      reportBtn.type = "button";
      reportBtn.textContent = "R";
      reportBtn.title = "Search finalized reports for this MRN";
      reportBtn.style.cssText =
        "margin-right:4px;padding:1px 5px;font-size:10px;font-weight:700;border:none;border-radius:3px;background:#1e40af;color:#ffffff;cursor:pointer;vertical-align:middle;line-height:1.3;";

      reportBtn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        openReportSearchForMrn(mrn, studyDate, suid);
      });

      reportBtn.addEventListener("dblclick", (e) => {
        e.stopPropagation();
      });

      if (buttonToggles.pacsReport && buttonToggles.pacsLink) {
        firstCell.insertBefore(reportBtn, firstCell.firstChild);
        firstCell.insertBefore(btn, reportBtn);
      } else if (buttonToggles.pacsReport) {
        firstCell.insertBefore(reportBtn, firstCell.firstChild);
      } else if (buttonToggles.pacsLink) {
        firstCell.insertBefore(btn, firstCell.firstChild);
      }
    }
  }

  function checkPendingSuidAfterReload() {
    if (searchSubmitting) return;
    let pendingSuid = "";
    try {
      pendingSuid = window.sessionStorage.getItem(PENDING_SUID_KEY) || "";
    } catch (_err) {
      return;
    }
    if (!pendingSuid) return;

    if (tryOpenStudyBySuid(pendingSuid)) {
      try {
        window.sessionStorage.removeItem(PENDING_SUID_KEY);
      } catch (_err) {
        // Ignore
      }
    }
  }

  extApi.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || message.type !== "RUN_PACS_SEARCH") return false;

    // Only respond from the frame that actually contains #PatientID and #cmdfind
    if (!document.getElementById("PatientID") || !document.getElementById("cmdfind")) {
      return false;
    }

    const ok = runPacsSearch(message.mrn, message.suid);
    sendResponse({ ok });
    return false;
  });

  async function consumePendingPacsSearch() {
    // Only consume from the frame that actually contains #PatientID and #cmdfind
    if (!document.getElementById("PatientID") || !document.getElementById("cmdfind")) {
      return;
    }

    try {
      const res = await extApi.runtime.sendMessage({
        type: "CONSUME_PENDING_PACS_MRN",
      });
      if (res && res.ok && res.mrn) {
        runPacsSearch(res.mrn, res.suid);
        return;
      }
    } catch (_err) {
      // Ignore if no pending PACS MRN
    }

    checkPendingSuidAfterReload();
  }

  async function consumePendingReportSearch() {
    if (!document.getElementById("serachText") || !document.getElementById("search")) {
      return;
    }

    try {
      const res = await extApi.runtime.sendMessage({
        type: "CONSUME_PENDING_REPORT_MRN",
      });
      if (res && res.ok && res.mrn) {
        runReportContentSearch(res.mrn, res.studyDate, res.suid);
        return;
      }
    } catch (_err) {
      // Ignore
    }

    checkPendingReportSuid();
  }

  loadButtonToggles().then(() => {
    attachCopyStudyLinkButtons();
    consumePendingPacsSearch();
    consumePendingReportSearch();

    const observer = new MutationObserver(() => {
      attachCopyStudyLinkButtons();
      checkPendingSuidAfterReload();
      checkPendingReportSuid();
    });
    if (document.body) {
      observer.observe(document.body, { childList: true, subtree: true });
    }
  });
})();
