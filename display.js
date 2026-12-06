/* =========================================================
   DORAK — display.js
   شاشة العرض
   ========================================================= */

(function () {
  "use strict";

  const U = new Proxy({}, { get: (_, k) => (window.DorakUtils || {})[k] });
  const UI = new Proxy({}, { get: (_, k) => (window.DorakUI || {})[k] });

  const STORAGE_KEY = "dorak_display_tenant";
  const state = {
    tenantId: null,
    tenant: null,
    services: [],
    tickets: [],
    unsubTickets: null,
    lastCalledTicketId: null,
    lastCalledAt: null,
    soundEnabled: true,
  };
  const $ = (id) => document.getElementById(id);

  let checkFbInterval = null;

  const safe = (p, ms = 15000) =>
    Promise.race([
      Promise.resolve(p),
      new Promise((_, rej) =>
        setTimeout(() => rej(new Error("timeout بعد " + ms + "ms")), ms)
      ),
    ]);

  // لا اعتماد على ui.js: قراءة مباشرة من اللينك والـ localStorage
  function getParam(name) {
    try {
      return new URLSearchParams(window.location.search).get(name);
    } catch (_) {
      return null;
    }
  }
  function getSaved() {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch (_) {
      return null;
    }
  }
  function save(v) {
    try {
      localStorage.setItem(STORAGE_KEY, v);
    } catch (_) {}
  }
  function clearSaved() {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (_) {}
  }
  function esc(s) {
    return String(s ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        }[c])
    );
  }

  function init() {
    try {
      bindClock();
    } catch (e) {
      console.error("[display] clock:", e);
    }
    try {
      bindSetupForm();
    } catch (e) {
      console.error("[display] setup form:", e);
    }

    const tenantId = (getParam("t") || getSaved() || "").trim();
    if (tenantId) {
      save(tenantId);
      startDisplay(tenantId);
    } else {
      showSetup();
    }
  }

  function bindSetupForm() {
    const form = $("setupForm");
    if (!form) return;
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const id = ($("setupTenantId").value || "").trim();
      if (!id) return;
      save(id);

      // بدون ريفريش: نحدّث اللينك ونشغّل الشاشة مباشرة
      try {
        window.history.replaceState(null, "", "?t=" + encodeURIComponent(id));
      } catch (_) {}
      showBoot();
      startDisplay(id);
    });
  }

  function showBoot() {
    const setup = $("displaySetup"),
      boot = $("displayBoot"),
      err = $("displayError"),
      main = $("displayMain");
    if (setup) setup.hidden = true;
    if (err) err.hidden = true;
    if (main) main.hidden = true;
    if (boot) boot.hidden = false;
  }

  function showSetup() {
    const setup = $("displaySetup"),
      boot = $("displayBoot"),
      err = $("displayError"),
      main = $("displayMain");
    if (setup) setup.hidden = false;
    if (boot) boot.hidden = true;
    if (err) err.hidden = true;
    if (main) main.hidden = true;
  }

  function showError(msg) {
    const setup = $("displaySetup"),
      boot = $("displayBoot"),
      err = $("displayError"),
      main = $("displayMain"),
      msgEl = $("displayErrorMsg");
    if (setup) setup.hidden = true;
    if (boot) boot.hidden = true;
    if (err) err.hidden = false;
    if (main) main.hidden = true;
    if (msgEl) msgEl.textContent = msg;
  }

  function bindClock() {
    const clock = $("displayClock");
    if (!clock) return;
    const update = () => {
      clock.textContent = new Date().toLocaleTimeString("ar-EG", {
        hour: "2-digit",
        minute: "2-digit",
      });
    };
    update();
    setInterval(update, 30000);
  }

  function startDisplay(tenantId) {
    state.tenantId = tenantId;
    if (checkFbInterval) clearInterval(checkFbInterval);

    let waited = 0;
    checkFbInterval = setInterval(() => {
      waited += 200;
      if (window.DorakFirebase && window.DorakFirebase.ready) {
        clearInterval(checkFbInterval);
        loadTenant(tenantId);
      } else if (waited >= 10000) {
        clearInterval(checkFbInterval);
        showError("تعذّر تهيئة Firebase. تأكد من config.js واتصال الإنترنت.");
      }
    }, 200);
  }

  async function loadTenant(tenantId) {
    try {
      const FBx = window.DorakFirebase;
      const [tenant, services] = await safe(
        Promise.all([
          FBx.getDoc(`tenants/${tenantId}`),
          FBx.getDocs(`tenants/${tenantId}/services`),
        ]),
        15000
      );

      if (!tenant) {
        clearSaved(); // عشان ما يفضلش عالق على id غلط
        showError(
          "المكان غير موجود. تأكد من الـ tenantId ثم افتح display.html من جديد."
        );
        return;
      }

      state.tenant = tenant;
      state.services = (services || []).filter((s) => s.active !== false);

      const boot = $("displayBoot"),
        main = $("displayMain"),
        placeName = $("displayPlaceName"),
        logo = $("displayLogo");
      if (boot) boot.hidden = true;
      if (main) main.hidden = false;
      if (placeName) placeName.textContent = tenant.name || "—";
      if (logo) logo.textContent = (tenant.name || "D").trim().charAt(0);

      subscribeTickets();
      enableAudioOnFirstInteraction();
    } catch (err) {
      console.error("[display]", err);
      const denied =
        err &&
        (err.code === "permission-denied" ||
          /permission/i.test(err.message || ""));
      showError(
        denied
          ? "الـ Firestore Rules بتمنع قراءة بيانات الشاشة بدون تسجيل دخول. اسمح بالقراءة العامة لـ tenants/services/tickets."
          : err.message || "تعذّر تحميل البيانات."
      );
    }
  }

  function enableAudioOnFirstInteraction() {
    const unlock = () => {
      state.soundEnabled = true;
      document.removeEventListener("click", unlock);
      document.removeEventListener("keydown", unlock);
      document.removeEventListener("touchstart", unlock);
    };
    document.addEventListener("click", unlock);
    document.addEventListener("keydown", unlock);
    document.addEventListener("touchstart", unlock);
  }

  function subscribeTickets() {
    if (state.unsubTickets) state.unsubTickets();
    const H = window.DorakFirebase.helpers;
    const dayKey = U.todayKey();
    state.unsubTickets = window.DorakFirebase.onCollection(
      `tenants/${state.tenantId}/tickets`,
      (tickets) => {
        state.tickets = tickets;
        try {
          render();
        } catch (e) {
          console.error("[display render]", e);
        }
        markOnline(true);
      },
      [H.where("dayKey", "==", dayKey)],
      (err) => {
        console.error("[display subscribe]", err);
        markOnline(false);
      }
    );
  }

  function markOnline(on) {
    const dot = document.querySelector(".display-footer__dot");
    const status = $("displayStatus");
    if (dot) dot.classList.toggle("is-offline", !on);
    if (status)
      status.textContent = on
        ? "متصل · التحديث لحظي"
        : "غير متصل · إعادة المحاولة...";
  }

  const motionOn = () => {
    try {
      return !!(UI.Motion && UI.Motion.enabled() && window.gsap);
    } catch (_) {
      return false;
    }
  };

  function render() {
    const serviceMap = Object.fromEntries(state.services.map((s) => [s.id, s]));
    const called = state.tickets
      .filter((t) => t.status === "called")
      .sort((a, b) => ((a.calledAt || "") < (b.calledAt || "") ? 1 : -1));
    const current = called[0];

    const currentNumEl = $("displayCurrentNumber");
    const currentSvcEl = $("displayCurrentService");
    const currentCounterEl = $("displayCurrentCounter");

    if (current) {
      const changed = current.id !== state.lastCalledTicketId;
      const displayNum =
        current.displayNumber ||
        `${current.prefix || "A"}-${current.number || "—"}`;

      if (changed) {
        if (motionOn() && currentNumEl) {
          try {
            window.gsap.fromTo(
              currentNumEl,
              { y: 60, opacity: 0, scale: 0.85 },
              {
                y: 0,
                opacity: 1,
                scale: 1,
                duration: 0.8,
                ease: "back.out(1.4)",
              }
            );
          } catch (_) {}
        }
        if (currentNumEl) {
          currentNumEl.textContent = displayNum;
          currentNumEl.classList.add("is-called");
          setTimeout(() => currentNumEl.classList.remove("is-called"), 1500);
        }
        showCallOverlay(displayNum, current.serviceName || "—");
        announce(displayNum, current.serviceName);
        state.lastCalledTicketId = current.id;
        state.lastCalledAt = Date.now();
      } else if (currentNumEl) {
        currentNumEl.textContent = displayNum;
      }

      if (currentSvcEl) currentSvcEl.textContent = current.serviceName || "—";
      const svc = serviceMap[current.serviceId];
      if (currentCounterEl)
        currentCounterEl.textContent = svc
          ? `كاونتر ${svc.activeServers || 1} · ${svc.name || ""}`
          : "";
    } else {
      if (currentNumEl) currentNumEl.textContent = "—";
      if (currentSvcEl) currentSvcEl.textContent = "لا يوجد نداء حالي";
      if (currentCounterEl) currentCounterEl.textContent = "";
      state.lastCalledTicketId = null;
    }

    const waiting = state.tickets
      .filter((t) => t.status === "waiting")
      .sort((a, b) => ((a.createdAt || "") < (b.createdAt || "") ? -1 : 1))
      .slice(0, 6);
    const grid = $("displayNextGrid");

    if (grid) {
      grid.innerHTML = "";
      if (!waiting.length) {
        grid.innerHTML = `<div class="display-next__empty">لا يوجد من ينتظر حاليًا</div>`;
      } else {
        waiting.forEach((t) => {
          const svc = serviceMap[t.serviceId];
          const item = document.createElement("div");
          item.className = "display-next__item";
          item.style.setProperty("--service-color", svc?.color || "#E5482D");
          item.innerHTML = `
              <span class="display-next__item-num">${esc(
                t.displayNumber
              )}</span>
              <div class="display-next__item-info">
                <span class="display-next__item-service">${esc(
                  t.serviceName || "—"
                )}</span>
                <span class="display-next__item-meta">~${
                  svc?.avgServiceMinutes || 8
                } د</span>
              </div>`;
          grid.appendChild(item);
          if (motionOn()) {
            try {
              window.gsap.from(item, {
                opacity: 0,
                x: 20,
                duration: 0.4,
                ease: "power2.out",
              });
            } catch (_) {}
          }
        });
      }
    }
  }

  let overlayTimer = null;
  function showCallOverlay(num, service) {
    const overlay = $("displayOverlay");
    if (!overlay) return;
    const numEl = $("overlayNumber");
    const svcEl = $("overlayService");
    if (numEl) numEl.textContent = num;
    if (svcEl) svcEl.textContent = service;
    overlay.hidden = false;
    if (overlayTimer) clearTimeout(overlayTimer);
    overlayTimer = setTimeout(() => {
      overlay.hidden = true;
    }, 6000);
  }

  function announce(num, service) {
    if (!state.soundEnabled) return;
    try {
      U.beep?.(880, 0.2, 0.15);
      setTimeout(() => U.beep?.(1100, 0.2, 0.15), 260);
      setTimeout(() => U.beep?.(880, 0.3, 0.15), 520);
      setTimeout(() => {
        U.speak?.(`الرقم ${num}. ${service || ""}. توجّه للكاونتر.`);
      }, 900);
    } catch (e) {
      console.error("[display announce]", e);
    }
  }

  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", init);
  else init();
})();
