/* =========================================================
   DORAK — staff.js
   لوحة الموظفين
   ========================================================= */

(function () {
  "use strict";

  // Proxies: بتقرأ الـ globals وقت الاستخدام مش وقت التحميل
  const U = new Proxy({}, { get: (_, k) => (window.DorakUtils || {})[k] });
  const UI = new Proxy({}, { get: (_, k) => (window.DorakUI || {})[k] });
  const Auth = () => window.DorakAuth;
  const Q = () => window.DorakQueue;
  const FB = () => window.DorakFirebase;
  const Analytics = () => window.DorakAnalytics;

  const state = {
    tenantId: null,
    services: [],
    selectedService: null,
    tickets: [],
    unsubTickets: null,
    queueFilter: "",
    view: "tickets",
    lastIssued: null,
  };
  const $ = (id) => document.getElementById(id);
  const el = {};
  let entered = false;

  // دالة الحماية من التعليق (Timeout)
  const safe = (p, ms = 10000) =>
    Promise.race([
      Promise.resolve(p),
      new Promise((_, rej) =>
        setTimeout(() => rej(new Error("timeout بعد " + ms + "ms")), ms)
      ),
    ]);

  function setScreen(isApp) {
    el.authScreen.hidden = isApp;
    el.dashApp.hidden = !isApp;
    el.authScreen.style.display = isApp ? "none" : "";
    el.dashApp.style.display = isApp ? "" : "none";
  }

  function resetLoginBtn() {
    try {
      UI.setBusy(el.loginBtn, false);
    } catch (_) {}
    el.loginBtn.disabled = false;
    el.loginBtn.textContent = "دخول";
  }

  function init() {
    cacheDom();
    bindSidebar();
    bindGlobal();

    const checkFb = setInterval(() => {
      if (window.DorakFirebase && window.DorakFirebase.ready) {
        clearInterval(checkFb);
        if (!el.loginForm.dataset.bound) {
          el.loginForm.dataset.bound = "true";
          bindAuth();
        }
      }
    }, 100);

    Auth().watch(async (user, profile) => {
      if (user && profile) {
        try {
          await enterApp(profile);
        } catch (e) {
          console.error(e);
        }
      } else if (!entered) {
        setScreen(false);
      }
    });
  }

  function cacheDom() {
    el.authScreen = $("authScreen");
    el.dashApp = $("dashApp");
    el.loginForm = $("loginForm");
    el.loginEmail = $("loginEmail");
    el.loginPassword = $("loginPassword");
    el.loginError = $("loginError");
    el.loginBtn = $("loginBtn");
    el.userName = $("userName");
    el.userRole = $("userRole");
    el.userAvatar = $("userAvatar");
    el.tenantName = $("tenantName");
    el.logoutBtn = $("logoutBtn");
    el.dashContent = $("dashContent");
    el.dashSidebar = $("dashSidebar");
    el.sidebarToggle = $("sidebarToggle");
    el.sidebarBackdrop = $("sidebarBackdrop");
    el.staffServices = $("staffServices");
    el.manualTicketForm = $("manualTicketForm");
    el.manualName = $("manualName");
    el.manualPhone = $("manualPhone");
    el.manualSource = $("manualSource");
    el.issueManualBtn = $("issueManualBtn");
    el.staffSelectedService = $("staffSelectedService");
    el.staffSelectedServiceName = $("staffSelectedServiceName");
    el.lastIssuedCard = $("lastIssuedCard");
    el.lastIssuedNumber = $("lastIssuedNumber");
    el.printLastBtn = $("printLastBtn");
    el.queueServiceFilter = $("queueServiceFilter");
    el.queueStrip = $("queueStrip");
    el.waitingList = $("waitingList");
    el.calledList = $("calledList");
    el.inServiceList = $("inServiceList");
    el.waitingCount = $("waitingCount");
    el.calledCount = $("calledCount");
    el.inServiceCount = $("inServiceCount");
    el.staffStats = $("staffStats");
    el.staffRecentTickets = $("staffRecentTickets");
    el.seniorQuickBtn = $("seniorQuickBtn");
    el.connectionStatus = $("connectionStatus");
  }

  function bindAuth() {
    el.loginForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      el.loginError.hidden = true;
      const email = el.loginEmail.value.trim();
      const password = el.loginPassword.value;
      if (!email || !password) {
        showAuthError("أدخل البريد وكلمة المرور");
        return;
      }

      try {
        UI.setBusy(el.loginBtn, true, "جارٍ الدخول...");
      } catch (_) {}
      el.loginBtn.disabled = true;

      try {
        console.log("[DORAK STAFF] 1) signIn...");
        const cred = await safe(FB().signIn(email, password), 15000);

        console.log("[DORAK STAFF] 2) loadProfile...");
        const profile = await safe(Auth().loadProfile(cred.user.uid), 15000);
        if (!profile)
          throw new Error("لم يتم العثور على ملفك في قاعدة البيانات.");

        console.log("[DORAK STAFF] 3) enterApp...");
        await enterApp(profile);
      } catch (err) {
        console.error("Login Error:", err);
        showAuthError(err?.message || "تعذّر تسجيل الدخول، تأكد من اتصالك.");
      } finally {
        resetLoginBtn();
      }
    });

    el.logoutBtn.addEventListener("click", async () => {
      await Auth().logout();
      window.location.reload();
    });
  }

  function showAuthError(msg) {
    if (el.loginError) {
      el.loginError.textContent = msg;
      el.loginError.hidden = false;
    } else {
      alert(msg);
    }
  }

  async function enterApp(profile) {
    if (entered) return;

    const allowed = ["owner", "manager", "staff", "doctor", "super_admin"];
    if (!allowed.includes(profile.role)) {
      await Auth().logout();
      showAuthError("هذا الحساب لا يملك صلاحية دخول لوحة الموظفين.");
      return;
    }

    state.tenantId = profile.tenantId;
    if (!state.tenantId) {
      showAuthError("الحساب غير مرتبط بأي مكان.");
      return;
    }

    entered = true;
    setScreen(true);

    try {
      el.userName.textContent = profile.name || profile.email || "—";
      el.userRole.textContent = roleLabel(profile.role);
      el.userAvatar.textContent = (profile.name || profile.email || "?")
        .trim()
        .charAt(0);
      el.tenantName.textContent = Auth().tenant()?.name || "—";
    } catch (e) {
      console.error("[DORAK STAFF] header error:", e);
    }

    // الداتا بتتحمل في الخلفية، ومش بتعطّل الدخول
    loadServices()
      .then(() => {
        return refreshTickets();
      })
      .then(() => {
        try {
          subscribeTickets();
          renderOverviewStats();
        } catch (e) {
          console.error(e);
        }
      })
      .catch((e) => console.error("[DORAK STAFF] loadAll error:", e));
  }

  function roleLabel(role) {
    return (
      {
        owner: "مالك",
        manager: "مدير",
        staff: "استقبال",
        doctor: "طبيب",
        super_admin: "مسؤول النظام",
        viewer: "مشاهد",
      }[role] || role
    );
  }

  function setConnection(online) {
    if (!el.connectionStatus) return;
    el.connectionStatus.textContent = online ? "متصل" : "غير متصل";
    el.connectionStatus.previousElementSibling?.classList.toggle(
      "is-offline",
      !online
    );
  }

  function bindSidebar() {
    el.sidebarToggle?.addEventListener("click", () => {
      el.dashSidebar.classList.add("is-open");
      el.sidebarBackdrop.hidden = false;
    });
    el.sidebarBackdrop?.addEventListener("click", () => {
      el.dashSidebar.classList.remove("is-open");
      el.sidebarBackdrop.hidden = true;
    });
    document
      .querySelectorAll(".dash-nav__item")
      .forEach((btn) =>
        btn.addEventListener("click", () => switchView(btn.dataset.view))
      );
  }

  function switchView(view) {
    state.view = view;
    document
      .querySelectorAll(".dash-nav__item")
      .forEach((b) => b.classList.toggle("is-active", b.dataset.view === view));
    document.querySelectorAll(".dash-view").forEach((v) => {
      v.hidden = v.dataset.view !== view;
    });
    if (window.innerWidth <= 1024) {
      el.dashSidebar.classList.remove("is-open");
      el.sidebarBackdrop.hidden = true;
    }
    if (view === "queue") renderQueue();
    if (view === "today") renderOverviewStats();
  }

  function bindGlobal() {
    if (el.seniorQuickBtn) {
      el.seniorQuickBtn.setAttribute(
        "aria-pressed",
        UI.isSeniorMode() ? "true" : "false"
      );
      el.seniorQuickBtn.addEventListener("click", () => {
        const on = UI.toggleSeniorMode();
        el.seniorQuickBtn.setAttribute("aria-pressed", on ? "true" : "false");
      });
    }
    el.manualTicketForm.addEventListener("submit", issueManualTicket);
    el.printLastBtn.addEventListener("click", () =>
      printTicket(state.lastIssued)
    );
    el.queueServiceFilter.addEventListener("change", () => {
      state.queueFilter = el.queueServiceFilter.value;
      renderQueue();
    });
  }

  async function loadServices() {
    try {
      state.services = await Q().listActiveServices(state.tenantId);
    } catch (err) {
      console.error("loadServices", err);
      state.services = [];
    }
    renderServices();
    renderFilter();
  }

  function renderServices() {
    el.staffServices.innerHTML = "";
    if (!state.services.length) {
      el.staffServices.appendChild(
        UI.emptyState({
          icon: "🗂",
          title: "لا توجد خدمات",
          text: "اطلب من المدير إضافة خدمات أولًا.",
        })
      );
      return;
    }
    state.services.forEach((svc) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "service-pick";
      btn.dataset.serviceId = svc.id;
      btn.innerHTML = `
          <div>
            <div class="service-pick__name">${U.escapeHtml(svc.name)}</div>
            <div class="service-pick__meta">~${
              svc.avgServiceMinutes || 8
            } د · ${svc.activeServers || 1} كاونتر</div>
          </div>
          <span aria-hidden="true">›</span>`;
      btn.addEventListener("click", () => selectService(svc, btn));
      el.staffServices.appendChild(btn);
    });
  }

  function renderFilter() {
    const select = el.queueServiceFilter;
    select.innerHTML = '<option value="">كل الخدمات</option>';
    state.services.forEach((s) => {
      const o = document.createElement("option");
      o.value = s.id;
      o.textContent = s.name;
      select.appendChild(o);
    });
  }

  function selectService(svc, btn) {
    state.selectedService = svc;
    document
      .querySelectorAll(".service-pick")
      .forEach((b) => b.classList.remove("is-selected"));
    btn.classList.add("is-selected");
    el.staffSelectedService.hidden = false;
    el.staffSelectedServiceName.textContent = svc.name;
    el.issueManualBtn.disabled = false;
  }

  async function issueManualTicket(e) {
    if (e) e.preventDefault();
    if (!state.selectedService) {
      UI.toast("اختر خدمة أولًا", "warn");
      return;
    }
    const name = el.manualName.value.trim();
    const phone = el.manualPhone.value.trim();
    const source = el.manualSource.value;
    if (phone && !U.isValidPhone(phone)) {
      UI.toast("رقم الهاتف غير صالح", "warn");
      return;
    }

    UI.setBusy(el.issueManualBtn, true, "جارٍ الإصدار...");

    try {
      const ticket = await Q().issueTicket({
        tenantId: state.tenantId,
        serviceId: state.selectedService.id,
        customer: { name, phone },
        source,
      });
      state.lastIssued = ticket;
      showLastIssued(ticket);
      UI.toast(`تم إصدار ${ticket.displayNumber}`, "success");
      el.manualName.value = "";
      el.manualPhone.value = "";
      await refreshTickets();
    } catch (err) {
      console.error("issueManual", err);
      UI.toast(err.message || "تعذّر الإصدار", "error");
    } finally {
      UI.setBusy(el.issueManualBtn, false);
    }
  }

  function showLastIssued(ticket) {
    el.lastIssuedCard.hidden = false;
    el.lastIssuedNumber.textContent = ticket.displayNumber;
    if (UI?.Motion?.enabled()) UI.Motion.pulse(el.lastIssuedNumber, 1.1);
  }

  function subscribeTickets() {
    if (state.unsubTickets) state.unsubTickets();
    const H = FB().helpers;
    const dayKey = U.todayKey();
    state.unsubTickets = FB().onCollection(
      `tenants/${state.tenantId}/tickets`,
      (tickets) => {
        state.tickets = tickets.sort((a, b) =>
          (a.createdAt || "") < (b.createdAt || "") ? -1 : 1
        );
        renderAll();
        setConnection(true);
      },
      [H.where("dayKey", "==", dayKey)],
      (err) => {
        console.error("tickets listener", err);
        setConnection(false);
      }
    );
  }

  async function refreshTickets() {
    try {
      const H = FB().helpers;
      const dayKey = U.todayKey();
      state.tickets = await FB().getDocs(`tenants/${state.tenantId}/tickets`, [
        H.where("dayKey", "==", dayKey),
      ]);
      renderAll();
    } catch (err) {
      console.error("refreshTickets", err);
    }
  }

  function renderAll() {
    renderQueue();
    renderOverviewStats();
  }

  function filteredTickets() {
    return state.queueFilter
      ? state.tickets.filter((t) => t.serviceId === state.queueFilter)
      : state.tickets;
  }

  function renderQueue() {
    const list = filteredTickets();
    const waiting = list.filter((t) => t.status === "waiting");
    const called = list.filter((t) => t.status === "called");
    const inService = list.filter((t) => t.status === "in_service");
    el.waitingCount.textContent = waiting.length;
    el.calledCount.textContent = called.length;
    el.inServiceCount.textContent = inService.length;
    renderQueueList(el.waitingList, waiting, "waiting");
    renderQueueList(el.calledList, called, "called");
    renderQueueList(el.inServiceList, inService, "in_service");
    renderQueueStrip();
  }

  function renderQueueStrip() {
    if (!el.queueStrip) return;
    el.queueStrip.innerHTML = "";
    state.services.forEach((svc) => {
      const svcTickets = state.tickets.filter((t) => t.serviceId === svc.id);
      const waiting = svcTickets.filter((t) => t.status === "waiting").length;
      const called = svcTickets.filter((t) => t.status === "called");
      const current = called[0]?.displayNumber || "—";
      const tile = document.createElement("div");
      tile.className = "queue-tile";
      tile.style.setProperty("--service-color", svc.color || "#E5482D");
      tile.innerHTML = `
          <div class="queue-tile__name">${U.escapeHtml(svc.name)}</div>
          <div class="queue-tile__num">${U.escapeHtml(current)}</div>
          <div class="queue-tile__meta">${waiting} منتظر</div>`;
      el.queueStrip.appendChild(tile);
    });
  }

  function renderQueueList(container, tickets, kind) {
    container.innerHTML = "";
    if (!tickets.length) {
      container.appendChild(
        UI.emptyState({
          icon: "—",
          title: "لا يوجد",
          text: kind === "waiting" ? "لا يوجد منتظرون" : "—",
        })
      );
      return;
    }
    tickets.forEach((t) => {
      const item = document.createElement("article");
      item.className = "queue-item";
      if (kind === "called") item.classList.add("queue-item--called");
      if (kind === "in_service") item.classList.add("queue-item--in-service");
      const actions = [];
      if (kind === "waiting") {
        actions.push({
          label: "استدعاء",
          cls: "btn--seal",
          fn: () => doCall(t),
        });
        actions.push({ label: "تخطي", cls: "btn--ghost", fn: () => doSkip(t) });
      } else if (kind === "called") {
        actions.push({ label: "بدأت", cls: "btn--seal", fn: () => doStart(t) });
        actions.push({
          label: "إعادة نداء",
          cls: "btn--outline",
          fn: () => doRecall(t),
        });
        actions.push({ label: "تخطي", cls: "btn--ghost", fn: () => doSkip(t) });
      } else if (kind === "in_service")
        actions.push({
          label: "إنهاء",
          cls: "btn--seal",
          fn: () => doComplete(t),
        });
      item.innerHTML = `
          <div class="queue-item__top">
            <span class="queue-item__num">${U.escapeHtml(
              t.displayNumber
            )}</span>
            <span class="queue-item__service">${U.escapeHtml(
              t.serviceName || ""
            )}</span>
          </div>
          ${
            t.name
              ? `<div class="queue-item__name">${U.escapeHtml(t.name)}</div>`
              : ""
          }
          <div class="queue-item__actions"></div>`;
      const actionsWrap = item.querySelector(".queue-item__actions");
      actions.forEach((a) => {
        const b = document.createElement("button");
        b.className = "btn " + a.cls;
        b.textContent = a.label;
        b.addEventListener("click", a.fn);
        actionsWrap.appendChild(b);
      });
      container.appendChild(item);
      if (UI?.Motion?.enabled() && kind === "called")
        window.gsap.from(item, {
          scale: 0.96,
          opacity: 0.6,
          duration: 0.3,
          ease: "power2.out",
        });
    });
  }

  async function doCall(ticket) {
    try {
      await Q().updateTicketStatus(state.tenantId, ticket.id, "called", {
        calledBy: Auth().current()?.uid || null,
      });
      UI.toast(`تم نداء ${ticket.displayNumber}`, "success");
      U.beep(880, 0.15, 0.12);
    } catch (err) {
      UI.toast(err.message || "تعذّر النداء", "error");
    }
  }
  async function doStart(ticket) {
    try {
      await Q().updateTicketStatus(state.tenantId, ticket.id, "in_service", {
        calledBy: Auth().current()?.uid || null,
      });
      UI.toast("بدأت الخدمة", "success");
    } catch (err) {
      UI.toast(err.message || "تعذّر البدء", "error");
    }
  }
  async function doComplete(ticket) {
    try {
      await Q().updateTicketStatus(state.tenantId, ticket.id, "completed");
      UI.toast("انتهت الخدمة", "success");
    } catch (err) {
      UI.toast(err.message || "تعذّر الإنهاء", "error");
    }
  }
  async function doSkip(ticket) {
    try {
      await Q().updateTicketStatus(state.tenantId, ticket.id, "skipped");
      UI.toast("تم التخطي", "info");
    } catch (err) {
      UI.toast(err.message || "تعذّر التخطي", "error");
    }
  }
  async function doRecall(ticket) {
    try {
      await Q().recallTicket(state.tenantId, ticket.id);
      UI.toast("تم إعادة النداء", "success");
      U.beep(880, 0.15, 0.12);
    } catch (err) {
      UI.toast(err.message || "تعذّر الإعادة", "error");
    }
  }

  function renderOverviewStats() {
    if (!el.staffStats) return;
    const stats = Analytics().computeStats(state.tickets);
    el.staffStats.innerHTML = `
        ${statCard("إجمالي اليوم", stats.total, "", "")}
        ${statCard("منتظرون الآن", stats.waiting, "", "amber")}
        ${statCard("قيد الخدمة", stats.inService, "", "blue")}
        ${statCard("اكتملت", stats.completed, "", "success")}
        ${statCard("متوسط الانتظار", stats.avgWait, "د", "")}
        ${statCard("متوسط الخدمة", stats.avgService, "د", "")}`;
    renderRecentTickets();
  }

  function statCard(label, value, unit = "", variant = "") {
    return `<div class="stat-card ${
      variant ? "stat-card--" + variant : ""
    }"><span class="stat-card__label">${label}</span><span class="stat-card__value">${U.formatNumber(
      value
    )}${unit ? `<small>${unit}</small>` : ""}</span></div>`;
  }

  function renderRecentTickets() {
    if (!el.staffRecentTickets) return;
    const recent = [...state.tickets]
      .sort((a, b) => ((a.createdAt || "") < (b.createdAt || "") ? 1 : -1))
      .slice(0, 15);
    el.staffRecentTickets.innerHTML = "";
    if (!recent.length) {
      el.staffRecentTickets.innerHTML = `<tr><td colspan="5" style="text-align:center;color:var(--ink-mute);padding:32px;">لا توجد تذاكر اليوم</td></tr>`;
      return;
    }
    recent.forEach((t) => {
      const tr = document.createElement("tr");
      const statusLabel =
        {
          waiting: "منتظر",
          called: "نداء",
          in_service: "قيد الخدمة",
          completed: "انتهت",
          skipped: "تخطي",
          cancelled: "ملغاة",
        }[t.status] || t.status;
      tr.innerHTML = `
          <td><code>${U.escapeHtml(t.displayNumber)}</code></td>
          <td>${U.escapeHtml(t.serviceName || "—")}</td>
          <td>${U.escapeHtml(t.name || "—")}</td>
          <td><span class="badge badge--${badgeFor(
            t.status
          )}">${statusLabel}</span></td>
          <td>${UI.formatTime(t.createdAt)}</td>`;
      el.staffRecentTickets.appendChild(tr);
    });
  }

  function badgeFor(status) {
    return (
      {
        waiting: "waiting",
        called: "called",
        in_service: "service",
        completed: "done",
        skipped: "skipped",
        cancelled: "cancelled",
      }[status] || "waiting"
    );
  }

  function printTicket(ticket) {
    if (!ticket) return;
    const printArea = document.getElementById("printArea");
    printArea.innerHTML = `
        <div style="font-family:'IBM Plex Sans Arabic',sans-serif;padding:24px;text-align:center;border:2px dashed #1C1B19;border-radius:16px;max-width:320px;margin:20px auto;">
          <div style="font-size:12px;letter-spacing:2px;color:#8A8275;">DORAK · دورك</div>
          <div style="font-size:14px;margin:12px 0 4px;color:#4A4640;">رقم الانتظار</div>
          <div style="font-family:'IBM Plex Mono',monospace;font-size:64px;font-weight:700;line-height:1;color:#1C1B19;">${U.escapeHtml(
            ticket.displayNumber
          )}</div>
          <div style="font-size:14px;margin-top:12px;color:#4A4640;">${U.escapeHtml(
            ticket.serviceName || ""
          )}</div>
          ${
            ticket.name
              ? `<div style="font-size:13px;margin-top:8px;color:#8A8275;">${U.escapeHtml(
                  ticket.name
                )}</div>`
              : ""
          }
          <div style="margin-top:16px;padding-top:12px;border-top:1px dashed #D9D0BE;font-size:11px;color:#8A8275;">${UI.formatTime(
            ticket.createdAt
          )} · ${U.escapeHtml(U.todayKey())}</div>
        </div>`;
    setTimeout(() => window.print(), 100);
  }

  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", init);
  else init();
})();
