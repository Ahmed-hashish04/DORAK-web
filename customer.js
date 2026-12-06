/* =========================================================
   DORAK — customer.js
   رحلة العميل الكاملة
   ========================================================= */

   (function () {
    "use strict";
  
    // Proxies: بتقرأ الـ globals وقت الاستخدام مش وقت التحميل
    const U = new Proxy({}, { get: (_, k) => (window.DorakUtils || {})[k] });
    const UI = new Proxy({}, { get: (_, k) => (window.DorakUI || {})[k] });
    const D = window.DORAK || {};
    const Q = () => window.DorakQueue;
    const FB = () => window.DorakFirebase;
  
    const state = {
      tenantId: null, tenant: null, services: [], selectedService: null,
      ticket: null, service: null, queue: { waiting: [], byStatus: {} },
      unsubQueue: null, unsubTicket: null, voiceOn: false,
      lastNearAlertAt: 0, demoTickTimer: null, demoMode: false
    };
  
    const $ = (id) => document.getElementById(id);
    const el = {};
  
    // ---------- helpers آمنة (ما تعتمدش على ui.js بالكامل) ----------
    const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const param = (name) => { try { return new URLSearchParams(window.location.search).get(name); } catch (_) { return null; } };
    const motionOn = () => { try { return !!(UI.Motion && UI.Motion.enabled() && window.gsap); } catch (_) { return false; } };
    const toast = (msg, type, ms) => { try { UI.toast?.(msg, type, ms); } catch (_) {} };
    const setBusy = (btn, on, label) => {
      try { UI.setBusy?.(btn, on, label); } catch (_) {}
      if (btn && !UI.setBusy) btn.disabled = !!on;
    };
    const safe = (p, ms = 12000) => Promise.race([
      Promise.resolve(p),
      new Promise((_, rej) => setTimeout(() => rej(new Error("timeout بعد " + ms + "ms")), ms))
    ]);
    const waitForFirebase = (ms = 10000) => new Promise((resolve, reject) => {
      const t0 = Date.now();
      (function check() {
        if (window.DorakFirebase && window.DorakFirebase.ready) return resolve();
        if (Date.now() - t0 > ms) return reject(new Error("Firebase غير مهيأ. راجع config.js واتصال الإنترنت."));
        setTimeout(check, 100);
      })();
    });
  
    function cacheDom() {
      el.bootLoader = $("bootLoader"); el.bootError = $("bootError");
      el.bootErrorMsg = $("bootErrorMsg"); el.main = $("mainContent");
      el.placeName = $("placeName"); el.placeSub = $("placeSub"); el.placeLogo = $("placeLogo");
      el.stepSelectService = $("stepSelectService"); el.stepDetails = $("stepDetails");
      el.stepTicket = $("stepTicket"); el.stepDone = $("stepDone"); el.stepCancelled = $("stepCancelled");
      el.servicesList = $("servicesList"); el.servicesEmpty = $("servicesEmpty");
      el.backToServices = $("backToServices"); el.ticketForm = $("ticketForm");
      el.custName = $("custName"); el.custPhone = $("custPhone");
      el.serviceSummary = $("serviceSummary"); el.issueBtn = $("issueBtn"); el.skipDetailsBtn = $("skipDetailsBtn");
      el.bigTicket = $("bigTicket"); el.ticketNumber = $("ticketNumber"); el.ticketService = $("ticketService");
      el.ticketAhead = $("ticketAhead"); el.ticketWait = $("ticketWait");
      el.ticketStatusBox = $("ticketStatusBox"); el.ticketStatusDot = $("ticketStatusDot"); el.ticketStatusText = $("ticketStatusText");
      el.progressWrap = $("progressWrap"); el.progressBar = $("progressBar");
      el.nearAlert = $("nearAlert"); el.calledBox = $("calledBox"); el.calledNumber = $("calledNumber");
      el.refreshBtn = $("refreshBtn"); el.cancelTicketBtn = $("cancelTicketBtn");
      el.newTicketBtn = $("newTicketBtn"); el.newTicketBtn2 = $("newTicketBtn2");
      el.seniorToggle = $("seniorToggle"); el.voiceToggle = $("voiceToggle"); el.helpFab = $("helpFab");
    }
  
    function showStep(name) {
      ["stepSelectService", "stepDetails", "stepTicket", "stepDone", "stepCancelled"].forEach((k) => {
        if (el[k]) el[k].hidden = k !== name;
      });
      if (motionOn() && el[name]) {
        try { window.gsap.fromTo(el[name], { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.45, ease: "power3.out" }); } catch (_) {}
      }
      let reduced = false;
      try { reduced = !!UI.prefersReducedMotion?.(); } catch (_) {}
      window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
    }
  
    async function boot() {
      cacheDom();
      try { bindGlobalUI(); } catch (e) { console.error("[customer] bindGlobalUI:", e); }
  
      const demo = param("demo") === "1";
      const senior = param("senior") === "1";
      if (senior) { try { UI.setSeniorMode?.(true); } catch (_) {} }
      const tenantParam = param("t");
      const serviceParam = param("s");
  
      if (demo || !tenantParam) { state.demoMode = true; setupDemo(); return; }
  
      try {
        await waitForFirebase(10000);
        await loadReal(tenantParam, serviceParam);
      } catch (err) {
        console.error("[customer boot]", err);
        showBootError(err.message || "تعذّر تحميل بيانات المكان.");
      }
    }
  
    function setupDemo() {
      state.tenantId = "demo";
      state.tenant = { name: "عيادة النور التخصصية", logoText: "ن", settings: {} };
      state.services = [
        { id: "srv_kashf_ahmed", name: "كشف د. أحمد", prefix: "K", avgServiceMinutes: 8, activeServers: 1, active: true, color: "#E5482D", displayOrder: 1 },
        { id: "srv_kashf_mohamed", name: "كشف د. محمد", prefix: "M", avgServiceMinutes: 10, activeServers: 1, active: true, color: "#3B5B8C", displayOrder: 2 },
        { id: "srv_reception", name: "الاستقبال والاستفسارات", prefix: "R", avgServiceMinutes: 4, activeServers: 2, active: true, color: "#1E7B5C", displayOrder: 3 },
        { id: "srv_lab", name: "سحب عينات", prefix: "S", avgServiceMinutes: 5, activeServers: 2, active: true, color: "#E8A317", displayOrder: 4 },
        { id: "srv_results", name: "استلام نتائج", prefix: "L", avgServiceMinutes: 3, activeServers: 1, active: true, color: "#8A8275", displayOrder: 5 }
      ];
      el.bootLoader.hidden = true; el.main.hidden = false;
      renderPlace(); renderServices(); showStep("stepSelectService");
      const serviceParam = param("s");
      if (serviceParam) {
        const found = state.services.find((s) => s.id === serviceParam);
        if (found) selectService(found);
      }
    }
  
    // تحميل الخدمات: الدالة الأصلية أولًا، ولو فاضية أو فشلت نقرأ مباشرة من Firestore
    async function fetchServices(tenantId) {
      let list = [];
      try {
        if (typeof Q()?.listActiveServices === "function") {
          list = (await safe(Q().listActiveServices(tenantId), 12000)) || [];
        }
      } catch (err) {
        console.warn("[customer] listActiveServices فشلت، هجرّب القراءة المباشرة:", err);
      }
      if (list.length) return list;
  
      // fallback: قراءة مباشرة. لو الـ Rules رافضة هيطلع الخطأ الحقيقي هنا
      const all = await safe(FB().getDocs(`tenants/${tenantId}/services`), 12000);
      return (all || [])
        .filter((s) => s.active !== false)
        .sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0));
    }
  
    async function loadReal(tenantId, serviceParam) {
      state.tenantId = tenantId;
      const tenant = await safe(
        typeof Q()?.getTenant === "function" ? Q().getTenant(tenantId) : FB().getDoc(`tenants/${tenantId}`),
        12000
      );
      if (!tenant) throw new Error("المكان غير موجود. تأكد من الرابط أو رمز QR.");
      state.tenant = tenant;
  
      try {
        state.services = await fetchServices(tenantId);
      } catch (err) {
        console.error("[customer] services:", err);
        const denied = err && (err.code === "permission-denied" || /permission/i.test(err.message || ""));
        if (denied) throw new Error("الـ Firestore Rules بتمنع قراءة الخدمات بدون تسجيل دخول.");
        state.services = [];
      }
  
      el.bootLoader.hidden = true; el.main.hidden = false;
      renderPlace(); renderServices(); showStep("stepSelectService");
      if (serviceParam) {
        const found = state.services.find((s) => s.id === serviceParam);
        if (found) selectService(found);
      }
    }
  
    function showBootError(msg) {
      el.bootLoader.hidden = true; el.bootError.hidden = false;
      if (el.bootErrorMsg) el.bootErrorMsg.textContent = msg;
      el.main.hidden = true;
    }
  
    function renderPlace() {
      const name = state.tenant?.name || "المكان";
      if (el.placeName) el.placeName.textContent = name;
      if (el.placeSub) el.placeSub.textContent = "دورك · تذكرة الانتظار";
      if (el.placeLogo) el.placeLogo.textContent = (name || "").trim().charAt(0) || "د";
      document.title = `${name} — دورك`;
    }
  
    function renderServices() {
      if (!el.servicesList) return;
      el.servicesList.innerHTML = "";
      if (!state.services.length) { el.servicesEmpty.hidden = false; return; }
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
            <div class="cust-service__name">${esc(svc.name || "خدمة")}</div>
            <div class="cust-service__meta"><span>👥 بانتظار</span><span class="cust-service__wait" data-wait>—</span></div>
          </div>
          <span class="cust-service__arrow" aria-hidden="true">←</span>`;
        btn.addEventListener("click", () => selectService(svc));
        el.servicesList.appendChild(btn);
        if (motionOn()) {
          try { window.gsap.from(btn, { opacity: 0, y: 12, duration: 0.4, delay: i * 0.05, ease: "power2.out" }); } catch (_) {}
        }
        loadServiceCount(svc, btn.querySelector("[data-wait]"));
      });
    }
  
    async function loadServiceCount(svc, node) {
      if (!node) return;
      if (state.demoMode) { node.textContent = `${Math.floor(Math.random() * 8) + 1}`; return; }
      try {
        if (typeof Q()?.countWaiting !== "function") { node.textContent = "—"; return; }
        const n = await safe(Q().countWaiting(state.tenantId, svc.id), 8000);
        node.textContent = `${n}`;
      } catch (_) { node.textContent = "—"; }
    }
  
    function selectService(svc) {
      state.selectedService = svc;
      if (el.serviceSummary) {
        const avg = svc.avgServiceMinutes || D.LIMITS?.DEFAULT_SERVICE_MINUTES || 8;
        el.serviceSummary.innerHTML = `
          <div class="cust-summary__row"><span class="cust-summary__label">الخدمة</span><span class="cust-summary__value">${esc(svc.name)}</span></div>
          <div class="cust-summary__row"><span class="cust-summary__label">مدة الخدمة التقديرية</span><span class="cust-summary__value">~${avg} دقيقة</span></div>`;
      }
      showStep("stepDetails");
      if (motionOn() && el.stepDetails) {
        try {
          window.gsap.from(el.stepDetails.querySelectorAll(".field, .cust-summary, .cust-submit, .cust-skip"), {
            opacity: 0, y: 12, duration: 0.4, stagger: 0.06, ease: "power2.out"
          });
        } catch (_) {}
      }
      if (state.voiceOn) U.speak?.(`اخترت ${svc.name}. اكتب اسمك إن أردت ثم اضغط احصل على رقمي.`);
    }
  
    async function issueTicket(e) {
      if (e && e.preventDefault) e.preventDefault();
      if (!state.selectedService) { toast("اختر خدمة أولًا", "error"); return; }
      const name = (el.custName?.value || "").trim();
      const phone = (el.custPhone?.value || "").trim();
      if (phone && U.isValidPhone && !U.isValidPhone(phone)) toast("رقم الهاتف غير صالح (اختياري). يمكنك تركه فارغًا.", "warn");
      setBusy(el.issueBtn, true, "جارٍ إصدار رقمك...");
      try {
        let ticket;
        if (state.demoMode) { ticket = createDemoTicket(name, phone); await new Promise((r) => setTimeout(r, 600)); }
        else {
          ticket = await safe(Q().issueTicket({
            tenantId: state.tenantId, serviceId: state.selectedService.id,
            customer: { name, phone }, source: D.TICKET_SOURCE?.QR || "qr"
          }), 15000);
        }
        state.ticket = ticket; state.service = state.selectedService;
        U.setStored?.(D.STORAGE_KEYS?.LAST_TICKET || "dorak_last_ticket", JSON.stringify({
          tenantId: state.tenantId, ticketId: ticket.id, serviceId: ticket.serviceId, at: Date.now()
        }));
        renderTicket(ticket); showStep("stepTicket"); animateTicketIn();
        if (!state.demoMode) { subscribeToTicket(ticket.id); subscribeToQueue(ticket.serviceId); }
        else startDemoTick();
        toast(`رقمك ${ticket.displayNumber}`, "success", 4000);
        if (state.voiceOn) U.speak?.(`تم إصدار تذكرتك. رقمك ${ticket.displayNumber}. يمكنك متابعة دورك الآن.`);
        U.vibrate?.([120, 60, 120]);
      } catch (err) {
        console.error("[issueTicket]", err);
        toast(err.message || "تعذّر إصدار التذكرة", "error");
      } finally { setBusy(el.issueBtn, false); }
    }
  
    function createDemoTicket(name, phone) {
      const prefix = state.selectedService.prefix || "A";
      const n = Math.floor(Math.random() * 40) + 5;
      const ahead = Math.floor(Math.random() * 6) + 1;
      return {
        id: "demo_" + Date.now(), tenantId: state.tenantId, serviceId: state.selectedService.id,
        serviceName: state.selectedService.name, prefix, number: n,
        displayNumber: U.formatTicketNumber ? U.formatTicketNumber(prefix, n) : `${prefix}-${n}`, name, phone,
        status: D.TICKET_STATUS?.WAITING || "waiting", source: "qr",
        dayKey: U.todayKey?.(), peopleAheadAtCreate: ahead, createdAt: new Date().toISOString()
      };
    }
  
    function startDemoTick() {
      stopDemoTick();
      let ahead = state.ticket.peopleAheadAtCreate;
      state.demoTickTimer = setInterval(() => {
        if (ahead > 0) ahead--;
        state.ticket.peopleAheadAtCreate = ahead;
        if (ahead <= 0 && state.ticket.status === "waiting") state.ticket.status = "called";
        renderTicket(state.ticket); checkNearTurn();
      }, 6000);
    }
    function stopDemoTick() { if (state.demoTickTimer) { clearInterval(state.demoTickTimer); state.demoTickTimer = null; } }
  
    function renderTicket(t) {
      if (!t) return;
      el.ticketNumber.textContent = t.displayNumber || `${t.prefix || "A"}-${t.number || "—"}`;
      el.ticketService.textContent = t.serviceName || "—";
      let peopleAhead = 0, waitMinutes = 0;
      if (state.demoMode) {
        peopleAhead = Math.max(0, Number(t.peopleAheadAtCreate) || 0);
        const avg = state.service?.avgServiceMinutes || 8;
        waitMinutes = U.estimateWaitMinutes ? U.estimateWaitMinutes({ peopleAhead, avgServiceMinutes: avg, activeServers: state.service?.activeServers || 1 }) : peopleAhead * avg;
      } else {
        const pos = Q().computePosition(t, state.queue?.waiting || [], state.service || {});
        peopleAhead = pos.peopleAhead; waitMinutes = pos.waitMinutes;
      }
      el.ticketAhead.textContent = peopleAhead === 0 ? "أنت التالي" : `${peopleAhead}`;
      el.ticketWait.textContent = `~${U.formatDuration ? U.formatDuration(waitMinutes) : waitMinutes + " د"}`;
      updateStatusUI(t.status); updateProgress(t.status, peopleAhead);
      checkNearTurn(peopleAhead); handleCalled(t);
    }
  
    function updateStatusUI(status) {
      const map = {
        waiting: { text: "في الانتظار", label: "waiting" },
        called: { text: "تم النداء — توجّه الآن", label: "called" },
        in_service: { text: "قيد الخدمة", label: "in_service" },
        completed: { text: "انتهت الخدمة", label: "completed" },
        skipped: { text: "تم التخطي", label: "skipped" },
        cancelled: { text: "ملغاة", label: "cancelled" }
      };
      const info = map[status] || map.waiting;
      el.ticketStatusBox.dataset.status = info.label;
      el.ticketStatusText.textContent = info.text;
    }
  
    function updateProgress(status, peopleAhead) {
      let pct = 0;
      if (status === "waiting") {
        const total = Math.max(1, state.queue?.byStatus?.waiting?.length || peopleAhead + 1);
        pct = Math.min(95, Math.max(10, ((total - peopleAhead) / total) * 100));
      } else if (status === "called" || status === "in_service" || status === "completed") pct = 100;
      el.progressBar.style.width = `${pct}%`;
    }
  
    function checkNearTurn(forcedAhead) {
      if (!state.ticket) return;
      const threshold = D.LIMITS?.NEAR_TURN_THRESHOLD || 3;
      let ahead = typeof forcedAhead === "number" ? forcedAhead
        : Q().computePosition(state.ticket, state.queue?.waiting || [], state.service || {}).peopleAhead;
      if (state.demoMode) ahead = Math.max(0, Number(state.ticket.peopleAheadAtCreate) || 0);
      const shouldAlert = ahead > 0 && ahead <= threshold && state.ticket.status === "waiting";
      el.nearAlert.hidden = !shouldAlert;
      if (shouldAlert) {
        const now = Date.now();
        const cooldown = D.LIMITS?.NEAR_TURN_COOLDOWN_MS || 60000;
        if (now - state.lastNearAlertAt > cooldown) {
          state.lastNearAlertAt = now;
          U.beep?.(720, 0.15, 0.12); U.vibrate?.([80, 50, 80]);
          if (state.voiceOn) U.speak?.(`اقترب دورك. متبقي أمامك ${ahead} أشخاص.`);
          if (motionOn()) { try { window.gsap.fromTo(el.nearAlert, { scale: 0.95 }, { scale: 1, duration: 0.4, ease: "back.out(1.6)" }); } catch (_) {} }
        }
      }
    }
  
    function handleCalled(t) {
      if (t.status === "called") {
        el.calledBox.hidden = false;
        el.calledNumber.textContent = t.displayNumber;
        if (state.voiceOn) {
          const key = "dorak_last_called_" + t.id;
          if (!U.getStored?.(key)) {
            U.setStored?.(key, "1");
            U.speak?.(`تم نداء رقمك ${t.displayNumber}. توجّه الآن.`);
            U.beep?.(980, 0.2, 0.15);
          }
        }
      } else el.calledBox.hidden = true;
      if (t.status === "completed") { showStep("stepDone"); cleanupSubs(); }
      if (t.status === "cancelled") { showStep("stepCancelled"); cleanupSubs(); }
    }
  
    function animateTicketIn() {
      if (!motionOn()) return;
      try {
        window.gsap.fromTo(el.bigTicket, { y: 40, opacity: 0, rotate: -2 }, { y: 0, opacity: 1, rotate: 0, duration: 0.8, ease: "back.out(1.4)" });
        window.gsap.fromTo(el.ticketNumber, { scale: 0.5, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.7, delay: 0.25, ease: "back.out(1.7)" });
      } catch (_) {}
    }
  
    function subscribeToTicket(ticketId) {
      cleanupTicketSub();
      state.unsubTicket = Q().watchTicket(state.tenantId, ticketId, (t) => {
        if (!t) return;
        state.ticket = { ...state.ticket, ...t };
        if (state.service && t.serviceId) {
          Q().getService(state.tenantId, t.serviceId).then((svc) => {
            if (svc) state.service = svc;
            renderTicket(state.ticket);
          }).catch(() => renderTicket(state.ticket));
        } else renderTicket(state.ticket);
      });
    }
  
    function subscribeToQueue(serviceId) {
      cleanupQueueSub();
      state.unsubQueue = Q().watchServiceQueue(state.tenantId, serviceId, (data) => {
        state.queue = data;
        if (state.ticket) renderTicket(state.ticket);
      });
    }
  
    function cleanupTicketSub() { if (state.unsubTicket) { state.unsubTicket(); state.unsubTicket = null; } }
    function cleanupQueueSub() { if (state.unsubQueue) { state.unsubQueue(); state.unsubQueue = null; } }
    function cleanupSubs() { cleanupTicketSub(); cleanupQueueSub(); stopDemoTick(); }
  
    async function onRefresh() {
      if (state.demoMode) { toast("وضع العرض: البيانات تتحدث تلقائيًا", "info"); return; }
      setBusy(el.refreshBtn, true, "جارٍ التحديث...");
      try {
        if (state.ticket) {
          const t = await safe(FB().getDoc(`tenants/${state.tenantId}/tickets/${state.ticket.id}`), 10000);
          if (t) {
            state.ticket = { ...state.ticket, ...t };
            if (t.serviceId) state.service = (await Q().getService(state.tenantId, t.serviceId)) || state.service;
            renderTicket(state.ticket);
          }
        }
        toast("تم التحديث", "success", 1500);
      } catch (err) { toast("تعذّر التحديث", "error"); }
      finally { setBusy(el.refreshBtn, false); }
    }
  
    async function onCancelTicket() {
      if (!state.ticket) return;
      const confirmed = await confirmModal({
        title: "إلغاء التذكرة؟", message: "سيتم إلغاء رقمك الحالي. يمكنك إصدار تذكرة جديدة لاحقًا.",
        confirmLabel: "نعم، إلغاء", cancelLabel: "تراجع"
      });
      if (!confirmed) return;
      try {
        if (state.demoMode) {
          state.ticket.status = "cancelled"; renderTicket(state.ticket); handleCalled(state.ticket); return;
        }
        await Q().cancelTicket(state.tenantId, state.ticket.id);
        toast("تم إلغاء التذكرة", "success");
      } catch (err) { toast(err.message || "تعذّر الإلغاء", "error"); }
    }
  
    function onNewTicket() {
      cleanupSubs(); state.ticket = null; state.service = null; state.selectedService = null;
      el.ticketForm.reset(); renderServices(); showStep("stepSelectService");
      U.removeStored?.(D.STORAGE_KEYS?.LAST_TICKET || "dorak_last_ticket");
    }
  
    function confirmModal({ title, message, confirmLabel = "تأكيد", cancelLabel = "إلغاء" }) {
      return new Promise((resolve) => {
        if (typeof UI.createModal !== "function") { resolve(window.confirm(message)); return; }
        const { close } = UI.createModal({
          title,
          content: `<p style="color:var(--ink-soft);line-height:1.7;">${esc(message)}</p>`,
          actions: [
            { label: cancelLabel, className: "btn--ghost", onClick: () => { close(); resolve(false); } },
            { label: confirmLabel, className: "btn--seal", onClick: () => { close(); resolve(true); } }
          ],
          onClose: () => resolve(false)
        });
      });
    }
  
    function bindGlobalUI() {
      // الفورم أولًا عشان ما يحصلش ريفريش مهما حصل بعد كده
      if (el.ticketForm) el.ticketForm.addEventListener("submit", issueTicket);
      if (el.skipDetailsBtn) el.skipDetailsBtn.addEventListener("click", (e) => { e.preventDefault(); issueTicket(); });
      if (el.backToServices) el.backToServices.addEventListener("click", () => { state.selectedService = null; showStep("stepSelectService"); });
      if (el.refreshBtn) el.refreshBtn.addEventListener("click", onRefresh);
      if (el.cancelTicketBtn) el.cancelTicketBtn.addEventListener("click", onCancelTicket);
      if (el.newTicketBtn) el.newTicketBtn.addEventListener("click", onNewTicket);
      if (el.newTicketBtn2) el.newTicketBtn2.addEventListener("click", onNewTicket);
  
      if (el.seniorToggle) {
        let on = false;
        try { on = !!UI.isSeniorMode?.(); } catch (_) {}
        el.seniorToggle.setAttribute("aria-pressed", on ? "true" : "false");
        if (el.helpFab) el.helpFab.hidden = !on;
        el.seniorToggle.addEventListener("click", () => {
          let next = false;
          try { next = !!UI.toggleSeniorMode?.(); } catch (e) { console.error("[customer] senior:", e); }
          el.seniorToggle.setAttribute("aria-pressed", next ? "true" : "false");
          if (el.helpFab) el.helpFab.hidden = !next;
        });
      }
      if (el.voiceToggle) {
        el.voiceToggle.setAttribute("aria-pressed", "false");
        el.voiceToggle.addEventListener("click", () => {
          state.voiceOn = !state.voiceOn;
          el.voiceToggle.setAttribute("aria-pressed", state.voiceOn ? "true" : "false");
          if (state.voiceOn) { U.speak?.("تم تفعيل القراءة الصوتية."); toast("القراءة الصوتية مفعّلة", "success"); }
          else { window.speechSynthesis?.cancel?.(); toast("تم إيقاف القراءة الصوتية", "info"); }
        });
      }
      if (el.helpFab) {
        el.helpFab.addEventListener("click", () => {
          const msg = state.ticket
            ? `تذكرتك رقم ${state.ticket.displayNumber}. أنت في ${state.ticket.status === "waiting" ? "الانتظار" : "الخدمة"}. اضغط تحديث الحالة لمعرفة آخر مستجدات.`
            : "اختر الخدمة أولًا ثم اضغط احصل على رقمي.";
          U.speak?.(msg); toast("جارٍ القراءة الصوتية...", "info", 1800);
        });
      }
      window.addEventListener("dorak:senior-mode", (e) => {
        if (e.detail?.on && state.voiceOn) U.speak?.("تم تفعيل وضع كبار السن. الخطوط أصبحت أكبر والأزرار أوضح.");
      });
    }
  
    async function tryResumeLastTicket() {
      const raw = U.getStored?.(D.STORAGE_KEYS?.LAST_TICKET || "dorak_last_ticket");
      if (!raw) return false;
      try {
        const data = JSON.parse(raw);
        if (!data.ticketId || !data.tenantId) return false;
        if (Date.now() - (data.at || 0) > 6 * 60 * 60 * 1000) return false;
        if (data.tenantId !== state.tenantId) return false;
        if (state.demoMode) return false;
        const t = await safe(FB().getDoc(`tenants/${data.tenantId}/tickets/${data.ticketId}`), 10000);
        if (!t) return false;
        if (!["waiting", "called", "in_service"].includes(t.status)) return false;
        state.ticket = t;
        state.service = (await Q().getService(data.tenantId, t.serviceId)) || null;
        renderTicket(t); showStep("stepTicket");
        subscribeToTicket(t.id); subscribeToQueue(t.serviceId);
        toast("تم استعادة تذكرتك الحالية", "info", 2600);
        return true;
      } catch (_) { return false; }
    }
  
    function init() {
      boot().then(async () => {
        if (!state.demoMode && state.tenantId && !el.main.hidden) await tryResumeLastTicket();
        window.addEventListener("beforeunload", cleanupSubs);
      }).catch((e) => console.error("[customer init]", e));
    }
  
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
    else init();
  })();