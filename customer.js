/* =========================================================
   DORAK — customer.js
   رحلة العميل الكاملة
   ========================================================= */

(function () {
  "use strict";

  const U = new Proxy({}, { get: (_, k) => (window.DorakUtils || {})[k] });
  const UI = new Proxy({}, { get: (_, k) => (window.DorakUI || {})[k] });
  const Q = () => window.DorakQueue;
  const FB = () => window.DorakFirebase;

  const state = {
    tenantId: null,
    tenant: null,
    services: [],
    selectedService: null,
    ticket: null,
    service: null,
    queue: { waiting: [], byStatus: {} },
    unsubQueue: null,
    unsubTicket: null,
    voiceOn: false,
    lastNearAlertAt: 0,
    demoTickTimer: null,
    demoMode: false,
  };

  const $ = (id) => document.getElementById(id);
  const el = {};

  // دالة الحماية من التعليق
  const safe = (p, ms = 15000) =>
    Promise.race([
      Promise.resolve(p),
      new Promise((_, rej) =>
        setTimeout(() => rej(new Error("timeout بعد " + ms + "ms")), ms)
      ),
    ]);

  function cacheDom() {
    el.bootLoader = $("bootLoader");
    el.bootError = $("bootError");
    el.bootErrorMsg = $("bootErrorMsg");
    el.main = $("mainContent");
    el.placeName = $("placeName");
    el.placeSub = $("placeSub");
    el.placeLogo = $("placeLogo");
    el.stepSelectService = $("stepSelectService");
    el.stepDetails = $("stepDetails");
    el.stepTicket = $("stepTicket");
    el.stepDone = $("stepDone");
    el.stepCancelled = $("stepCancelled");
    el.servicesList = $("servicesList");
    el.servicesEmpty = $("servicesEmpty");
    el.backToServices = $("backToServices");
    el.ticketForm = $("ticketForm");
    el.custName = $("custName");
    el.custPhone = $("custPhone");
    el.serviceSummary = $("serviceSummary");
    el.issueBtn = $("issueBtn");
    el.skipDetailsBtn = $("skipDetailsBtn");
    el.bigTicket = $("bigTicket");
    el.ticketNumber = $("ticketNumber");
    el.ticketService = $("ticketService");
    el.ticketAhead = $("ticketAhead");
    el.ticketWait = $("ticketWait");
    el.ticketStatusBox = $("ticketStatusBox");
    el.ticketStatusDot = $("ticketStatusDot");
    el.ticketStatusText = $("ticketStatusText");
    el.progressWrap = $("progressWrap");
    el.progressBar = $("progressBar");
    el.nearAlert = $("nearAlert");
    el.calledBox = $("calledBox");
    el.calledNumber = $("calledNumber");
    el.refreshBtn = $("refreshBtn");
    el.cancelTicketBtn = $("cancelTicketBtn");
    el.newTicketBtn = $("newTicketBtn");
    el.newTicketBtn2 = $("newTicketBtn2");
    el.seniorToggle = $("seniorToggle");
    el.voiceToggle = $("voiceToggle");
    el.helpFab = $("helpFab");
  }

  function showStep(name) {
    [
      "stepSelectService",
      "stepDetails",
      "stepTicket",
      "stepDone",
      "stepCancelled",
    ].forEach((k) => {
      if (el[k]) el[k].hidden = k !== name;
    });
    if (UI?.Motion?.enabled() && el[name]) {
      window.gsap.fromTo(
        el[name],
        { opacity: 0, y: 10 },
        { opacity: 1, y: 0, duration: 0.45, ease: "power3.out" }
      );
    }
    window.scrollTo({
      top: 0,
      behavior: UI?.prefersReducedMotion() ? "auto" : "smooth",
    });
  }

  async function boot() {
    cacheDom();
    bindGlobalUI();
    const demo = UI.param("demo") === "1";
    const senior = UI.param("senior") === "1";
    if (senior) UI.setSeniorMode(true);
    const tenantParam = UI.param("t");
    const serviceParam = UI.param("s");

    if (demo || !tenantParam) {
      state.demoMode = true;
      setupDemo();
      return;
    }

    // ننتظر Firebase يجهز
    let retries = 0;
    const checkFb = setInterval(async () => {
      if (window.DorakFirebase && window.DorakFirebase.ready) {
        clearInterval(checkFb);
        try {
          await loadReal(tenantParam, serviceParam);
        } catch (err) {
          console.error("[customer boot]", err);
          showBootError(err.message || "تعذّر تحميل بيانات المكان.");
        }
      } else if (retries++ > 100) {
        clearInterval(checkFb);
        showBootError("تعذّر الاتصال بالسيرفر. يرجى تحديث الصفحة.");
      }
    }, 100);
  }

  function setupDemo() {
    state.tenantId = "demo";
    state.tenant = {
      name: "عيادة النور التخصصية",
      logoText: "ن",
      settings: {},
    };
    state.services = [
      {
        id: "srv_kashf_ahmed",
        name: "كشف د. أحمد",
        prefix: "K",
        avgServiceMinutes: 8,
        activeServers: 1,
        active: true,
        color: "#E5482D",
        displayOrder: 1,
      },
      {
        id: "srv_kashf_mohamed",
        name: "كشف د. محمد",
        prefix: "M",
        avgServiceMinutes: 10,
        activeServers: 1,
        active: true,
        color: "#3B5B8C",
        displayOrder: 2,
      },
      {
        id: "srv_reception",
        name: "الاستقبال والاستفسارات",
        prefix: "R",
        avgServiceMinutes: 4,
        activeServers: 2,
        active: true,
        color: "#1E7B5C",
        displayOrder: 3,
      },
    ];
    el.bootLoader.hidden = true;
    el.main.hidden = false;
    renderPlace();
    renderServices();
    showStep("stepSelectService");
  }

  async function loadReal(tenantId, serviceParam) {
    state.tenantId = tenantId;

    const tenant = await safe(Q().getTenant(tenantId), 10000);
    if (!tenant) throw new Error("المكان غير موجود.");
    state.tenant = tenant;

    // حل مشكلة الـ Rules
    const allServices = await safe(
      FB().getDocs(`tenants/${tenantId}/services`),
      10000
    );
    state.services = allServices
      .filter((s) => s.active !== false)
      .sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0));

    el.bootLoader.hidden = true;
    el.main.hidden = false;
    renderPlace();
    renderServices();
    showStep("stepSelectService");

    if (serviceParam) {
      const found = state.services.find((s) => s.id === serviceParam);
      if (found) selectService(found);
    }
  }

  function showBootError(msg) {
    el.bootLoader.hidden = true;
    el.bootError.hidden = false;
    if (el.bootErrorMsg) el.bootErrorMsg.textContent = msg;
    el.main.hidden = true;
  }

  function renderPlace() {
    const name = state.tenant?.name || "المكان";
    if (el.placeName) el.placeName.textContent = name;
    if (el.placeSub) el.placeSub.textContent = "دورك · تذكرة الانتظار";
    if (el.placeLogo)
      el.placeLogo.textContent = (name || "").trim().charAt(0) || "د";
    document.title = `${name} — دورك`;
  }

  function renderServices() {
    if (!el.servicesList) return;
    el.servicesList.innerHTML = "";
    if (!state.services.length) {
      el.servicesEmpty.hidden = false;
      return;
    }
    el.servicesEmpty.hidden = true;
    state.services.forEach((svc, i) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cust-service";
      btn.setAttribute("role", "listitem");
      btn.style.setProperty("--service-color", svc.color || "#E5482D");
      btn.dataset.serviceId = svc.id;
      btn.innerHTML = `
          <div class="cust-service__main">
            <div class="cust-service__name">${U.escapeHtml(
              svc.name || "خدمة"
            )}</div>
            <div class="cust-service__meta"><span>👥 بانتظار</span><span class="cust-service__wait" data-wait>—</span></div>
          </div>
          <span class="cust-service__arrow" aria-hidden="true">←</span>`;
      btn.addEventListener("click", () => selectService(svc));
      el.servicesList.appendChild(btn);
      loadServiceCount(svc, btn.querySelector("[data-wait]"));
    });
  }

  async function loadServiceCount(svc, node) {
    if (!node) return;
    if (state.demoMode) {
      node.textContent = "0";
      return;
    }
    try {
      const n = await Q().countWaiting(state.tenantId, svc.id);
      node.textContent = `${n}`;
    } catch (_) {
      node.textContent = "—";
    }
  }

  function selectService(svc) {
    state.selectedService = svc;
    if (el.serviceSummary) {
      const avg = svc.avgServiceMinutes || 8;
      el.serviceSummary.innerHTML = `
          <div class="cust-summary__row"><span class="cust-summary__label">الخدمة</span><span class="cust-summary__value">${U.escapeHtml(
            svc.name
          )}</span></div>
          <div class="cust-summary__row"><span class="cust-summary__label">مدة الخدمة التقديرية</span><span class="cust-summary__value">~${avg} دقيقة</span></div>`;
    }
    showStep("stepDetails");
    if (state.voiceOn)
      U.speak(`اخترت ${svc.name}. اكتب اسمك إن أردت ثم اضغط احصل على رقمي.`);
  }

  async function issueTicket(e) {
    if (e) e.preventDefault();
    if (!state.selectedService) {
      UI.toast("اختر خدمة أولًا", "error");
      return;
    }
    const name = (el.custName?.value || "").trim();
    const phone = (el.custPhone?.value || "").trim();

    UI.setBusy(el.issueBtn, true, "جارٍ إصدار رقمك...");

    try {
      let ticket;
      if (state.demoMode) {
        ticket = {
          id: "demo",
          displayNumber: "A-01",
          serviceName: state.selectedService.name,
          status: "waiting",
          peopleAheadAtCreate: 2,
        };
        await U.sleep(600);
      } else {
        ticket = await safe(
          Q().issueTicket({
            tenantId: state.tenantId,
            serviceId: state.selectedService.id,
            customer: { name, phone },
            source: "qr",
          }),
          15000
        );
      }

      state.ticket = ticket;
      state.service = state.selectedService;
      renderTicket(ticket);
      showStep("stepTicket");

      if (!state.demoMode) {
        subscribeToTicket(ticket.id);
        subscribeToQueue(ticket.serviceId);
      }

      UI.toast(`رقمك ${ticket.displayNumber}`, "success", 4000);
      if (state.voiceOn)
        U.speak(`تم إصدار تذكرتك. رقمك ${ticket.displayNumber}.`);
      U.vibrate([120, 60, 120]);
    } catch (err) {
      console.error("[issueTicket]", err);
      UI.toast(err.message || "تعذّر إصدار التذكرة", "error");
    } finally {
      UI.setBusy(el.issueBtn, false);
    }
  }

  function renderTicket(t) {
    if (!t) return;
    el.ticketNumber.textContent = t.displayNumber || "—";
    el.ticketService.textContent = t.serviceName || "—";
    let peopleAhead = t.peopleAheadAtCreate || 0;
    el.ticketAhead.textContent =
      peopleAhead === 0 ? "أنت التالي" : `${peopleAhead}`;
    el.ticketWait.textContent = `~${peopleAhead * 8} دقيقة`;

    if (t.status === "called") {
      el.calledBox.hidden = false;
      el.calledNumber.textContent = t.displayNumber;
    } else {
      el.calledBox.hidden = true;
    }
  }

  function subscribeToTicket(ticketId) {
    if (state.unsubTicket) state.unsubTicket();
    state.unsubTicket = Q().watchTicket(state.tenantId, ticketId, (t) => {
      if (!t) return;
      state.ticket = { ...state.ticket, ...t };
      renderTicket(state.ticket);
    });
  }

  function subscribeToQueue(serviceId) {
    if (state.unsubQueue) state.unsubQueue();
    state.unsubQueue = Q().watchServiceQueue(
      state.tenantId,
      serviceId,
      (data) => {
        state.queue = data;
      }
    );
  }

  function bindGlobalUI() {
    if (el.seniorToggle) {
      el.seniorToggle.addEventListener("click", () => {
        const next = UI.toggleSeniorMode();
        el.seniorToggle.setAttribute("aria-pressed", next ? "true" : "false");
      });
    }
    if (el.voiceToggle) {
      el.voiceToggle.addEventListener("click", () => {
        state.voiceOn = !state.voiceOn;
        el.voiceToggle.setAttribute(
          "aria-pressed",
          state.voiceOn ? "true" : "false"
        );
      });
    }
    if (el.backToServices)
      el.backToServices.addEventListener("click", () =>
        showStep("stepSelectService")
      );
    if (el.ticketForm) el.ticketForm.addEventListener("submit", issueTicket);
    if (el.skipDetailsBtn)
      el.skipDetailsBtn.addEventListener("click", issueTicket);
    if (el.refreshBtn)
      el.refreshBtn.addEventListener("click", () => location.reload());
  }

  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
