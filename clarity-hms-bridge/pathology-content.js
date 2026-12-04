"use strict";

(function () {
  const extApi = globalThis.browser ?? globalThis.chrome;

  function setInputValue(el, value) {
    if (!el || value === undefined || value === null) return;
    const descriptor = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value"
    );
    if (descriptor && descriptor.set) {
      descriptor.set.call(el, String(value));
    } else {
      el.value = String(value);
    }
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function hasSearchForm() {
    return Boolean(
      document.getElementById("ContentPlaceHolder1_txthnum") &&
        document.getElementById("ContentPlaceHolder1_Submit")
    );
  }

  function submitHospitalNumberSearch(mrn) {
    const input = document.getElementById("ContentPlaceHolder1_txthnum");
    const submitBtn = document.getElementById("ContentPlaceHolder1_Submit");
    if (!input || !submitBtn) return false;

    input.focus();
    setInputValue(input, mrn);
    input.dispatchEvent(new Event("blur", { bubbles: true }));
    setTimeout(() => {
      submitBtn.click();
    }, 500);
    return true;
  }

  extApi.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || message.type !== "RUN_PATHOLOGY_SEARCH") return false;
    const ok = submitHospitalNumberSearch(message.mrn);
    sendResponse({ ok });
    return false;
  });

  let radioClicked = false;
  let formSubmitted = false;

  function tryHandlePathologyPage() {
    if (formSubmitted) return true;

    // Step 2: Search input is rendered (either full reload or UpdatePanel partial postback)
    if (hasSearchForm()) {
      formSubmitted = true;
      // Wait briefly for ASP.NET UpdatePanel to finish updating __VIEWSTATE / __EVENTVALIDATION
      setTimeout(() => {
        extApi.runtime
          .sendMessage({ type: "CONSUME_PENDING_PATHOLOGY_MRN", peek: false })
          .then((res) => {
            if (res && res.ok && res.mrn) {
              submitHospitalNumberSearch(res.mrn);
            }
          })
          .catch(() => {
            // Ignore
          });
      }, 300);
      return true;
    }

    // Step 1: Search input is hidden until "Hospital Number" radio postback runs
    if (!radioClicked) {
      const hospRadio = document.getElementById("ContentPlaceHolder1_rblsearch_0");
      if (hospRadio && !hospRadio.checked) {
        radioClicked = true;
        extApi.runtime
          .sendMessage({ type: "CONSUME_PENDING_PATHOLOGY_MRN", peek: true })
          .then((res) => {
            if (res && res.ok && res.mrn) {
              hospRadio.click();
            }
          })
          .catch(() => {
            // Ignore
          });
      }
    }

    return false;
  }

  if (!tryHandlePathologyPage()) {
    const observer = new MutationObserver(() => {
      if (tryHandlePathologyPage()) {
        observer.disconnect();
      }
    });
    observer.observe(document.documentElement || document.body, {
      childList: true,
      subtree: true,
    });
    setTimeout(() => observer.disconnect(), 12000);
  }
})();
