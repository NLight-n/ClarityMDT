"use strict";

(function () {
  const extApi = globalThis.browser ?? globalThis.chrome;
  const parser = globalThis.ClarityHmsParser;
  if (!parser) return;

  let buttonToggles = {
    hmsCnslt: true,
    hmsEmr: true,
    hmsPacs: true,
    hmsPath: true,
    hmsEstkr: false,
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

  extApi.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || !message.type) return false;

    if (message.type === "SCRAPE_PATIENT") {
      // Only respond from the frame that actually contains #patientDetailsTab
      if (!document.querySelector("#patientDetailsTab")) {
        return false;
      }

      const patient = parser.parseInstaHmsPatient(document);
      sendResponse({
        ok: Boolean(patient),
        patient,
      });
      return false;
    }

    if (message.type === "FETCH_PATIENT_SAME_ORIGIN") {
      // Run in top frame only so we don't duplicate fetches across frames
      if (window !== window.top) return false;

      const mrn = String(message.mrn || "").trim();
      fetch(`/instahms/emr/EMRMainDisplay.do?_method=list&mr_no=${encodeURIComponent(mrn)}`, {
        method: "GET",
        credentials: "include",
      })
        .then(async (res) => {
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
        })
        .catch((err) => {
          sendResponse({
            ok: false,
            error: "NETWORK_ERROR",
            detail: err ? String(err.message || err) : "Same-origin fetch failed",
          });
        });

      return true;
    }

    return false;
  });

  function attachHmsPacsButton() {
    if (!buttonToggles.hmsPacs && !buttonToggles.hmsPath) return;
    const table = document.querySelector("#patientDetailsTab");
    if (!table) return;

    const labels = table.querySelectorAll("td.formlabel");
    for (const labelCell of labels) {
      const labelText = (labelCell.textContent || "")
        .replace(/[:.\s/]+/g, "")
        .toLowerCase();
      if (labelText !== "mrno" && labelText !== "mrn") continue;

      const valueCell = labelCell.nextElementSibling;
      if (!valueCell || valueCell.dataset.pacsBridgeAttached === "true") return;

      const mrn = (valueCell.textContent || "").replace(/\s+/g, " ").trim();
      if (!mrn) return;

      valueCell.dataset.pacsBridgeAttached = "true";

      const innerDiv = valueCell.querySelector("div");
      if (innerDiv) {
        innerDiv.style.display = "inline-flex";
        innerDiv.style.alignItems = "center";
        innerDiv.style.gap = "6px";
      }

      const container = innerDiv || valueCell;

      if (buttonToggles.hmsPacs) {
        const pacsBtn = document.createElement("button");
        pacsBtn.id = "hms-open-pacs-btn";
        pacsBtn.dataset.hmsBridgeUi = "true";
        pacsBtn.type = "button";
        pacsBtn.textContent = "PACS";
        pacsBtn.title = "Open studies in Medsynapse PACS";
        pacsBtn.style.cssText =
          "background:#b45309;color:#ffffff;border:none;border-radius:4px;padding:1px 7px;cursor:pointer;font-size:11px;font-weight:600;line-height:1.4;margin-left:6px;vertical-align:middle;";

        pacsBtn.addEventListener("click", async () => {
          await extApi.runtime.sendMessage({
            type: "OPEN_PACS_BY_MRN",
            mrn,
          });
        });

        container.appendChild(pacsBtn);
      }

      if (buttonToggles.hmsPath) {
        const pathBtn = document.createElement("button");
        pathBtn.id = "hms-open-path-btn";
        pathBtn.dataset.hmsBridgeUi = "true";
        pathBtn.type = "button";
        pathBtn.textContent = "Path";
        pathBtn.title = "Open Pathology results";
        pathBtn.style.cssText =
          "background:#0f766e;color:#ffffff;border:none;border-radius:4px;padding:1px 7px;cursor:pointer;font-size:11px;font-weight:600;line-height:1.4;margin-left:4px;vertical-align:middle;";

        pathBtn.addEventListener("click", async () => {
          await extApi.runtime.sendMessage({
            type: "OPEN_PATHOLOGY_BY_MRN",
            mrn,
          });
        });

        container.appendChild(pathBtn);
      }

      return;
    }
  }

  function buildEstickerEpl(patient, qty) {
    const name = String(patient.patientName || "").replace(/"/g, "'");
    const mrn = String(patient.mrn || "").replace(/"/g, "");
    const sexShort =
      patient.gender === "Female"
        ? "F"
        : patient.gender === "Male"
          ? "M"
          : patient.gender === "Other"
            ? "O"
            : "";
    const ageStr = patient.age ? `${patient.age} Y` : "";
    const count = Math.max(1, Math.min(20, parseInt(qty, 10) || 5));

    return (
      `<xpml><page quantity='0' pitch='15.8 mm'></xpml>I8,A\n` +
      `q455\n` +
      `S1\n` +
      `O\n` +
      `JF\n` +
      `D13\n` +
      `ZT\n` +
      `Q126,25\n` +
      `<xpml></page></xpml><xpml><page quantity='1' pitch='15.8 mm'></xpml>N\n` +
      `A410,112,2,4,1,1,N,"${name}"\n` +
      `A161,71,2,3,1,1,N,"SEX : ${sexShort}"\n` +
      `A161,38,2,3,1,1,N,"AGE : ${ageStr}"\n` +
      `B418,78,2,1,2,4,44,N,"${mrn}"\n` +
      `A377,28,2,3,1,1,N,"${mrn}"\n` +
      `P${count}\n\n` +
      `<xpml></page></xpml><xpml><end/></xpml>\n`
    );
  }

  function showEstickerModal(patient) {
    const existing = document.getElementById("clarity-esticker-modal");
    if (existing) existing.remove();

    const overlay = document.createElement("div");
    overlay.id = "clarity-esticker-modal";
    overlay.style.cssText =
      "position:fixed;inset:0;background:rgba(15,23,42,0.5);z-index:999999;display:flex;align-items:center;justify-content:center;font-family:system-ui,sans-serif;";

    const box = document.createElement("div");
    box.style.cssText =
      "background:#ffffff;color:#0f172a;border-radius:8px;padding:16px;width:460px;max-width:92vw;box-shadow:0 12px 30px rgba(0,0,0,0.25);";

    const title = document.createElement("div");
    title.textContent = `E-Sticker Print — ${patient.patientName || patient.mrn}`;
    title.style.cssText = "font-size:14px;font-weight:700;margin-bottom:8px;";

    const qtyRow = document.createElement("div");
    qtyRow.style.cssText =
      "display:flex;align-items:center;gap:8px;margin-bottom:8px;font-size:12px;";
    const qtyLabel = document.createElement("label");
    qtyLabel.textContent = "Quantity:";
    const qtyInput = document.createElement("input");
    qtyInput.type = "number";
    qtyInput.min = "1";
    qtyInput.max = "20";
    qtyInput.value = "5";
    qtyInput.style.cssText =
      "width:60px;padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px;font-size:12px;";
    qtyRow.appendChild(qtyLabel);
    qtyRow.appendChild(qtyInput);

    const textarea = document.createElement("textarea");
    textarea.readOnly = true;
    textarea.rows = 12;
    textarea.value = buildEstickerEpl(patient, qtyInput.value);
    textarea.style.cssText =
      "width:100%;box-sizing:border-box;font-family:monospace;font-size:11px;padding:8px;border:1px solid #cbd5e1;border-radius:4px;background:#f8fafc;margin-bottom:10px;";

    qtyInput.addEventListener("input", () => {
      textarea.value = buildEstickerEpl(patient, qtyInput.value);
    });

    const status = document.createElement("div");
    status.style.cssText = "font-size:12px;min-height:18px;margin-bottom:8px;";

    const btnRow = document.createElement("div");
    btnRow.style.cssText = "display:flex;justify-content:flex-end;gap:8px;";

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.textContent = "Close";
    closeBtn.style.cssText =
      "background:#e2e8f0;color:#0f172a;border:none;border-radius:4px;padding:6px 12px;font-size:12px;font-weight:600;cursor:pointer;";
    closeBtn.addEventListener("click", () => overlay.remove());

    const printBtn = document.createElement("button");
    printBtn.type = "button";
    printBtn.textContent = "Print";
    printBtn.style.cssText =
      "background:#7c3aed;color:#ffffff;border:none;border-radius:4px;padding:6px 14px;font-size:12px;font-weight:600;cursor:pointer;";

    printBtn.addEventListener("click", async () => {
      printBtn.disabled = true;
      printBtn.textContent = "Printing...";
      status.textContent = "";

      try {
        const res = await extApi.runtime.sendMessage({
          type: "RAW_PRINT_ESTICKER",
          data: textarea.value,
        });
        if (res && res.ok) {
          status.textContent = "Print Spooled!";
          status.style.color = "#0f766e";
        } else {
          status.textContent =
            "Print failed. Ensure Insta Nexus rawprint (127.0.0.1:9876) is running.";
          status.style.color = "#b91c1c";
        }
      } catch (_err) {
        status.textContent = "Extension communication error.";
        status.style.color = "#b91c1c";
      } finally {
        printBtn.disabled = false;
        printBtn.textContent = "Print";
      }
    });

    btnRow.appendChild(closeBtn);
    btnRow.appendChild(printBtn);
    box.appendChild(title);
    box.appendChild(qtyRow);
    box.appendChild(textarea);
    box.appendChild(status);
    box.appendChild(btnRow);
    overlay.appendChild(box);
    document.body.appendChild(overlay);
  }

  // Capture Nexus user/token automatically if user visits billprint.do
  if (/\/billprint\.do/i.test(window.location.pathname)) {
    const scripts = document.querySelectorAll("script");
    for (const s of scripts) {
      const txt = s.textContent || "";
      const userM = txt.match(/var\s+userid\s*=\s*'([^']+)'/);
      const tokenM = txt.match(/var\s+nexusToken\s*=\s*'([^']+)'/);
      if (userM && tokenM) {
        extApi.storage.local
          .set({ nexusAuth: { user: userM[1], token: tokenM[1] } })
          .catch(() => {});
        break;
      }
    }
  }

  async function openEstickerForMrn(mrn, btnEl) {
    const emrUrl = `http://192.168.10.12/instahms/emr/EMRMainDisplay.do?_method=list&mr_no=${encodeURIComponent(
      mrn
    )}`;

    const origText = btnEl.textContent;
    btnEl.disabled = true;
    btnEl.textContent = "...";
    try {
      const res = await fetch(emrUrl, {
        method: "GET",
        credentials: "include",
      });
      if (res.ok) {
        const html = await res.text();
        const doc = new DOMParser().parseFromString(html, "text/html");
        const patient = parser.parseInstaHmsPatient(doc);
        if (patient) {
          showEstickerModal(patient);
          return;
        }
      }
      window.alert("Could not load patient demographics from InstaHMS EMR.");
    } catch (_err) {
      window.alert("Failed to fetch patient details for E-Sticker.");
    } finally {
      btnEl.disabled = false;
      btnEl.textContent = origText;
    }
  }

  function attachOpListButtons() {
    if (!buttonToggles.hmsCnslt && !buttonToggles.hmsEmr && !buttonToggles.hmsEstkr) {
      return;
    }
    const resultTable = document.getElementById("resultTable");
    if (!resultTable) return;

    const rows = resultTable.querySelectorAll('tr[id^="toolbarRow"]');
    for (const row of rows) {
      if (row.dataset.opButtonsAttached === "true") continue;

      const onclickAttr = row.getAttribute("onclick") || "";
      const consultMatch = onclickAttr.match(/consultation_id\s*:\s*'([^']+)'/);
      const mrnInput = row.querySelector('input[name="_mrno"]');
      const mrnMatch = onclickAttr.match(/mr_no\s*:\s*'([^']+)'/);

      const consultationId = consultMatch ? consultMatch[1].trim() : "";
      const mrn = (mrnInput ? mrnInput.value : mrnMatch ? mrnMatch[1] : "").trim();
      if (!mrn) continue;

      const nameCell = row.children[2];
      if (!nameCell) continue;

      row.dataset.opButtonsAttached = "true";

      const btnWrap = document.createElement("span");
      btnWrap.dataset.hmsBridgeUi = "true";
      btnWrap.style.cssText =
        "display:inline-flex;align-items:center;gap:4px;margin-left:6px;vertical-align:middle;";

      const makeBtn = (label, bg, url, title) => {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = label;
        b.title = title;
        b.style.cssText = `background:${bg};color:#ffffff;border:none;border-radius:3px;padding:1px 6px;cursor:pointer;font-size:10px;font-weight:600;line-height:1.4;`;
        b.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          window.open(url, "_blank");
        });
        return b;
      };

      if (buttonToggles.hmsCnslt && consultationId) {
        const consultUrl = `http://192.168.10.12/instahms/consultation/index.htm#/filter/1/patient/${encodeURIComponent(
          mrn
        )}/consultation/${encodeURIComponent(consultationId)}?retain_route_params=true`;
        btnWrap.appendChild(
          makeBtn("Cnslt", "#0f766e", consultUrl, "Open Consultation in new tab")
        );
      }

      if (buttonToggles.hmsEmr) {
        const emrUrl = `http://192.168.10.12/instahms/emr/EMRMainDisplay.do?_method=list&mr_no=${encodeURIComponent(
          mrn
        )}`;
        btnWrap.appendChild(
          makeBtn("EMR", "#1e40af", emrUrl, "Open Patient EMR in new tab")
        );
      }

      if (buttonToggles.hmsPacs) {
        const pacsBtn = document.createElement("button");
        pacsBtn.type = "button";
        pacsBtn.textContent = "PACS";
        pacsBtn.title = "Open studies in Medsynapse PACS";
        pacsBtn.style.cssText =
          "background:#b45309;color:#ffffff;border:none;border-radius:3px;padding:1px 6px;cursor:pointer;font-size:10px;font-weight:600;line-height:1.4;";
        pacsBtn.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          extApi.runtime.sendMessage({
            type: "OPEN_PACS_BY_MRN",
            mrn,
          });
        });
        btnWrap.appendChild(pacsBtn);
      }

      if (buttonToggles.hmsEstkr) {
        const stkrBtn = document.createElement("button");
        stkrBtn.type = "button";
        stkrBtn.textContent = "e-stkr";
        stkrBtn.title = "Open E-Sticker print page for latest bill";
        stkrBtn.style.cssText =
          "background:#7c3aed;color:#ffffff;border:none;border-radius:3px;padding:1px 6px;cursor:pointer;font-size:10px;font-weight:600;line-height:1.4;";
        stkrBtn.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          openEstickerForMrn(mrn, stkrBtn);
        });
        btnWrap.appendChild(stkrBtn);
      }

      if (!btnWrap.childElementCount) continue;

      nameCell.style.whiteSpace = "nowrap";
      nameCell.appendChild(btnWrap);
    }
  }

  function formatDmy(date) {
    const dd = String(date.getDate()).padStart(2, "0");
    const mm = String(date.getMonth() + 1).padStart(2, "0");
    const yyyy = date.getFullYear();
    return `${dd}-${mm}-${yyyy}`;
  }

  function getOpTodayDate(form) {
    const scripts = form.querySelectorAll("script");
    for (const s of scripts) {
      const m = (s.textContent || "").match(
        /getDateTime\(\s*['"](\d{2})-(\d{2})-(\d{4})['"]/
      );
      if (m) {
        return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
      }
    }
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }

  function applyOpQuickDateFilter(form, getRange) {
    const today = getOpTodayDate(form);
    const { from, to } = getRange(today);

    const fromInput = form.querySelector("#visited_date1");
    const toInput = form.querySelector("#visited_date2");
    if (fromInput) {
      fromInput.value = formatDmy(from);
      fromInput.dispatchEvent(new Event("change", { bubbles: true }));
    }
    if (toInput) {
      toInput.value = formatDmy(to);
      toInput.dispatchEvent(new Event("change", { bubbles: true }));
    }

    for (const id of ["#status_", "#visit_status_"]) {
      const cb = form.querySelector(id);
      if (cb && !cb.checked) {
        cb.click();
      }
    }

    const searchBtn = form.querySelector("#Search");
    if (searchBtn) {
      searchBtn.click();
    } else {
      form.submit();
    }
  }

  function attachOpQuickDateFilters() {
    const form = document.querySelector('form[name="consultationForm"]');
    if (!form || document.getElementById("hms-op-quick-filters")) return;

    const target =
      form.querySelector(".searchBasicOpts") ||
      form.querySelector(".searchBody") ||
      form;
    if (!target) return;

    const bar = document.createElement("div");
    bar.id = "hms-op-quick-filters";
    bar.style.cssText =
      "display:inline-flex;align-items:center;gap:5px;margin-left:10px;vertical-align:middle;";

    const label = document.createElement("span");
    label.textContent = "Quick:";
    label.style.cssText = "font-size:11px;font-weight:600;color:#475569;";
    bar.appendChild(label);

    const presets = [
      {
        label: "Today",
        getRange: (d) => ({ from: d, to: d }),
      },
      {
        label: "Yesterday",
        getRange: (d) => {
          const y = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1);
          return { from: y, to: y };
        },
      },
      {
        label: "Last 1 week",
        getRange: (d) => ({
          from: new Date(d.getFullYear(), d.getMonth(), d.getDate() - 7),
          to: d,
        }),
      },
      {
        label: "Last 1 month",
        getRange: (d) => ({
          from: new Date(d.getFullYear(), d.getMonth() - 1, d.getDate()),
          to: d,
        }),
      },
    ];

    for (const preset of presets) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = preset.label;
      btn.style.cssText =
        "background:#0f766e;color:#ffffff;border:none;border-radius:3px;padding:2px 8px;cursor:pointer;font-size:11px;font-weight:600;line-height:1.4;";
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        applyOpQuickDateFilter(form, preset.getRange);
      });
      bar.appendChild(btn);
    }

    const normalizeSnMrn = (rawMrn) => {
      const clean = String(rawMrn || "").trim();
      if (!clean) return "";
      if (/^\d{1,8}$/.test(clean)) {
        return `SN${clean.padStart(8, "0")}`;
      }
      if (/^sn\d{1,8}$/i.test(clean)) {
        return `SN${clean.slice(2).padStart(8, "0")}`;
      }
      return clean;
    };

    const emrMrnInput = document.createElement("input");
    emrMrnInput.id = "hms-quick-emr-mrn";
    emrMrnInput.type = "text";
    emrMrnInput.maxLength = 10;
    emrMrnInput.placeholder = "MRN";
    emrMrnInput.title = "Enter MRN (up to 10 chars) and click EMR Search to open directly";
    emrMrnInput.style.cssText =
      "width:92px;padding:1px 6px;border:1px solid #94a3b8;border-radius:3px;font-size:11px;line-height:1.4;margin-left:4px;vertical-align:middle;";

    const openQuickEmrSearch = () => {
      const sanitized = normalizeSnMrn(emrMrnInput.value);
      if (sanitized) {
        window.open(
          `http://192.168.10.12/instahms/emr/EMRMainDisplay.do?_method=list&mr_no=${encodeURIComponent(
            sanitized
          )}`,
          "_blank"
        );
      } else {
        window.open(
          "http://192.168.10.12/instahms/emr/EMRMainDisplay.do?_method=list",
          "_blank"
        );
      }
    };

    emrMrnInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        openQuickEmrSearch();
      }
    });
    bar.appendChild(emrMrnInput);

    const emrSearchBtn = document.createElement("button");
    emrSearchBtn.type = "button";
    emrSearchBtn.textContent = "EMR Search";
    emrSearchBtn.title = "Open Patient EMR (or EMR Search) in new tab";
    emrSearchBtn.style.cssText =
      "background:#1e40af;color:#ffffff;border:none;border-radius:3px;padding:2px 8px;cursor:pointer;font-size:11px;font-weight:600;line-height:1.4;";
    emrSearchBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      openQuickEmrSearch();
    });
    bar.appendChild(emrSearchBtn);

    target.appendChild(bar);
  }

  loadButtonToggles().then(() => {
    attachHmsPacsButton();
    attachOpListButtons();
    attachOpQuickDateFilters();

    const observer = new MutationObserver(() => {
      attachHmsPacsButton();
      attachOpListButtons();
      attachOpQuickDateFilters();
    });
    observer.observe(document.body, { childList: true, subtree: true });
  });
})();
