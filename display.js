/* =========================================================
   DORAK — display.js
   شاشة العرض
   ========================================================= */

(function () {
  "use strict";

  // Proxies: بتقرأ الـ globals وقت الاستخدام مش وقت التحميل
  const U = new Proxy({}, { get: (_, k) => (window.DorakUtils || {})[k] });
  const UI = new Proxy({}, { get: (_, k) => (window.DorakUI || {})[k] });
  const FB = () => window.DorakFirebase;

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

  function init() {
    // قراءة الـ tenantId من اللينك أو من التخزين المحلي
    let tenantId = UI.param("t") || U.getStored("dorak_display_tenant");

    if (tenantId) {
      U.setStored("dorak_display_tenant", tenantId);
      startDisplay(tenantId);
    } else {
      showSetup();
    }
    bindClock();
    bindSetupForm();
  }

  function bindSetupForm() {
    const form = $("setupForm");
    if (!form) return;
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const id = $("setupTenantId").value.trim();
      if (!id) return;

      U.setStored("dorak_display_tenant", id);
      UI.setParam("t", id);
      window.location.reload();
    });
  }

  function showSetup() {
    const setup = $("displaySetup");
    const boot = $("displayBoot");
    const main = $("displayMain");
    if (setup) setup.hidden = false;
    if (boot) boot.hidden = true;
    if (main) main.hidden = true;
  }

  function showError(msg) {
    const boot = $("displayBoot");
    const err = $("displayError");
    const main = $("displayMain");
    const msgEl = $("displayErrorMsg");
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

    // ننتظر Firebase يجهز
    checkFbInterval = setInterval(async () => {
      if (window.DorakFirebase && window.DorakFirebase.ready) {
        clearInterval(checkFbInterval);
        try {
          const [tenant, services] = await Promise.all([
            window.DorakFirebase.getDoc(`tenants/${tenantId}`),
            window.DorakFirebase.getDocs(`tenants/${tenantId}/services`),
          ]);
          if (!tenant) {
            showError("المكان غير موجود. تأكد من الـ tenantId.");
            return;
          }

          state.tenant = tenant;
          state.services = (services || []).filter((s) => s.active !== false);

          const boot = $("displayBoot");
          const main = $("displayMain");
          const placeName = $("displayPlaceName");
          const logo = $("displayLogo");

          if (boot) boot.hidden = true;
          if (main) main.hidden = false;
          if (placeName) placeName.textContent = tenant.name || "—";
          if (logo) logo.textContent = (tenant.name || "D").trim().charAt(0);

          subscribeTickets();
          enableAudioOnFirstInteraction();
        } catch (err) {
          console.error("[display]", err);
          showError(err.message || "تعذّر تحميل البيانات.");
        }
      }
    }, 200);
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
    const dayKey = window.DorakUtils.todayKey();
    state.unsubTickets = window.DorakFirebase.onCollection(
      `tenants/${state.tenantId}/tickets`,
      (tickets) => {
        state.tickets = tickets;
        render();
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
        if (
          window.DorakUI &&
          window.DorakUI.Motion &&
          window.DorakUI.Motion.enabled() &&
          window.gsap
        ) {
          window.gsap.fromTo(
            currentNumEl,
            { y: 60, opacity: 0, scale: 0.85 },
            { y: 0, opacity: 1, scale: 1, duration: 0.8, ease: "back.out(1.4)" }
          );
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
                <span class="display-next__item-num">${window.DorakUtils.escapeHtml(
                  t.displayNumber
                )}</span>
                <div class="display-next__item-info">
                  <span class="display-next__item-service">${window.DorakUtils.escapeHtml(
                    t.serviceName || "—"
                  )}</span>
                  <span class="display-next__item-meta">~${
                    svc?.avgServiceMinutes || 8
                  } د</span>
                </div>`;
          grid.appendChild(item);

          if (
            window.DorakUI &&
            window.DorakUI.Motion &&
            window.DorakUI.Motion.enabled() &&
            window.gsap
          ) {
            window.gsap.from(item, {
              opacity: 0,
              x: 20,
              duration: 0.4,
              ease: "power2.out",
            });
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
    if (!state.soundEnabled || !window.DorakUtils) return;
    window.DorakUtils.beep(880, 0.2, 0.15);
    setTimeout(() => window.DorakUtils.beep(1100, 0.2, 0.15), 260);
    setTimeout(() => window.DorakUtils.beep(880, 0.3, 0.15), 520);
    setTimeout(() => {
      window.DorakUtils.speak(`الرقم ${num}. ${service}. توجّه للكاونتر.`);
    }, 900);
  }

  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", init);
  else init();
})();
