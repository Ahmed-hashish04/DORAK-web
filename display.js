/* =========================================================
   DORAK — display.js
   شاشة العرض
   ========================================================= */

   (function () {
    "use strict";
    const D = window.DORAK || {};
    const U = window.DorakUtils || {};
    const UI = window.DorakUI;
    const FB = () => window.DorakFirebase;
  
    const state = { tenantId: null, tenant: null, services: [], tickets: [], unsubTickets: null, lastCalledTicketId: null, lastCalledAt: null, soundEnabled: true };
    const $ = (id) => document.getElementById(id);
  
    function init() {
      let tenantId = UI.param("t") || U.getStored("dorak_display_tenant");
      if (tenantId) { U.setStored("dorak_display_tenant", tenantId); startDisplay(tenantId); }
      else showSetup();
      bindClock(); bindSetupForm();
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
  
    function showSetup() { $("displaySetup").hidden = false; $("displayBoot").hidden = true; $("displayMain").hidden = true; }
    function showError(msg) { $("displayBoot").hidden = true; $("displayError").hidden = false; $("displayMain").hidden = true; $("displayErrorMsg").textContent = msg; }
  
    function bindClock() {
      const clock = $("displayClock");
      if (!clock) return;
      const update = () => { clock.textContent = new Date().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" }); };
      update(); setInterval(update, 30000);
    }
  
    async function startDisplay(tenantId) {
      state.tenantId = tenantId;
      if (!FB()?.ready) { showError("Firebase غير مهيأ. راجع js/config.js."); return; }
      try {
        const [tenant, services] = await Promise.all([FB().getDoc(`tenants/${tenantId}`), FB().getDocs(`tenants/${tenantId}/services`)]);
        if (!tenant) { showError("المكان غير موجود."); return; }
        state.tenant = tenant;
        state.services = (services || []).filter((s) => s.active !== false);
        $("displayBoot").hidden = true; $("displayMain").hidden = false;
        $("displayPlaceName").textContent = tenant.name || "—";
        $("displayLogo").textContent = (tenant.name || "D").trim().charAt(0);
        subscribeTickets(); enableAudioOnFirstInteraction();
      } catch (err) { console.error("[display]", err); showError(err.message || "تعذّر تحميل البيانات."); }
    }
  
    function enableAudioOnFirstInteraction() {
      const unlock = () => { state.soundEnabled = true; document.removeEventListener("click", unlock); document.removeEventListener("keydown", unlock); document.removeEventListener("touchstart", unlock); };
      document.addEventListener("click", unlock); document.addEventListener("keydown", unlock); document.addEventListener("touchstart", unlock);
    }
  
    function subscribeTickets() {
      if (state.unsubTickets) state.unsubTickets();
      const H = FB().helpers;
      const dayKey = U.todayKey();
      state.unsubTickets = FB().onCollection(`tenants/${state.tenantId}/tickets`, (tickets) => {
        state.tickets = tickets; render(); markOnline(true);
      }, [H.where("dayKey", "==", dayKey)], (err) => { console.error("[display subscribe]", err); markOnline(false); });
    }
  
    function markOnline(on) {
      const dot = document.querySelector(".display-footer__dot");
      const status = $("displayStatus");
      if (dot) dot.classList.toggle("is-offline", !on);
      if (status) status.textContent = on ? "متصل · التحديث لحظي" : "غير متصل · إعادة المحاولة...";
    }
  
    function render() {
      const serviceMap = Object.fromEntries(state.services.map((s) => [s.id, s]));
      const called = state.tickets.filter((t) => t.status === "called").sort((a, b) => (a.calledAt || "") < (b.calledAt || "") ? 1 : -1);
      const current = called[0];
      const currentNumEl = $("displayCurrentNumber");
      const currentSvcEl = $("displayCurrentService");
      const currentCounterEl = $("displayCurrentCounter");
  
      if (current) {
        const changed = current.id !== state.lastCalledTicketId;
        const displayNum = current.displayNumber || `${current.prefix || "A"}-${current.number || "—"}`;
        if (changed) {
          if (UI?.Motion?.enabled()) window.gsap.fromTo(currentNumEl, { y: 60, opacity: 0, scale: 0.85 }, { y: 0, opacity: 1, scale: 1, duration: 0.8, ease: "back.out(1.4)" });
          currentNumEl.textContent = displayNum;
          currentNumEl.classList.add("is-called");
          setTimeout(() => currentNumEl.classList.remove("is-called"), 1500);
          showCallOverlay(displayNum, current.serviceName || "—");
          announce(displayNum, current.serviceName);
          state.lastCalledTicketId = current.id; state.lastCalledAt = Date.now();
        } else currentNumEl.textContent = displayNum;
        currentSvcEl.textContent = current.serviceName || "—";
        const svc = serviceMap[current.serviceId];
        currentCounterEl.textContent = svc ? `كاونتر ${svc.activeServers || 1} · ${svc.name || ""}` : "";
      } else {
        currentNumEl.textContent = "—"; currentSvcEl.textContent = "لا يوجد نداء حالي"; currentCounterEl.textContent = "";
        state.lastCalledTicketId = null;
      }
  
      const waiting = state.tickets.filter((t) => t.status === "waiting").sort((a, b) => (a.createdAt || "") < (b.createdAt || "") ? -1 : 1).slice(0, 6);
      const grid = $("displayNextGrid");
      grid.innerHTML = "";
      if (!waiting.length) grid.innerHTML = `<div class="display-next__empty">لا يوجد من ينتظر حاليًا</div>`;
      else {
        waiting.forEach((t) => {
          const svc = serviceMap[t.serviceId];
          const item = document.createElement("div");
          item.className = "display-next__item";
          item.style.setProperty("--service-color", svc?.color || "#E5482D");
          item.innerHTML = `
            <span class="display-next__item-num">${U.escapeHtml(t.displayNumber)}</span>
            <div class="display-next__item-info">
              <span class="display-next__item-service">${U.escapeHtml(t.serviceName || "—")}</span>
              <span class="display-next__item-meta">~${svc?.avgServiceMinutes || 8} د</span>
            </div>`;
          grid.appendChild(item);
          if (UI?.Motion?.enabled()) window.gsap.from(item, { opacity: 0, x: 20, duration: 0.4, ease: "power2.out" });
        });
      }
    }
  
    let overlayTimer = null;
    function showCallOverlay(num, service) {
      const overlay = $("displayOverlay");
      if (!overlay) return;
      $("overlayNumber").textContent = num;
      $("overlayService").textContent = service;
      overlay.hidden = false;
      if (overlayTimer) clearTimeout(overlayTimer);
      overlayTimer = setTimeout(() => { overlay.hidden = true; }, 6000);
    }
  
    function announce(num, service) {
      if (!state.soundEnabled) return;
      U.beep(880, 0.2, 0.15);
      setTimeout(() => U.beep(1100, 0.2, 0.15), 260);
      setTimeout(() => U.beep(880, 0.3, 0.15), 520);
      setTimeout(() => { U.speak(`الرقم ${num}. ${service}. توجّه للكاونتر.`); }, 900);
    }
  
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
    else init();
  })();