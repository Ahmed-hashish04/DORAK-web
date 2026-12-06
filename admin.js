/* =========================================================
   DORAK — admin.js
   لوحة الإدارة
   ========================================================= */

(function () {
  "use strict";

  // Proxies: بتقرأ الـ globals وقت الاستخدام مش وقت التحميل (حل مشكلة تحميل الملفات)
  const U = new Proxy({}, { get: (_, k) => (window.DorakUtils || {})[k] });
  const UI = new Proxy({}, { get: (_, k) => (window.DorakUI || {})[k] });
  const Auth = () => window.DorakAuth;
  const Q = () => window.DorakQueue;
  const FB = () => window.DorakFirebase;
  const Analytics = () => window.DorakAnalytics;

  const state = {
    tenantId: null,
    services: [],
    users: [],
    tickets: [],
    auditLogs: [],
    reportRange: "today",
    view: "overview",
    unsubTickets: null,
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

    // ننتظر Firebase يجهز ونربط الفورم
    const checkFb = setInterval(() => {
      if (window.DorakFirebase && window.DorakFirebase.ready) {
        clearInterval(checkFb);
        if (!el.loginForm.dataset.bound) {
          el.loginForm.dataset.bound = "true";
          bindAuth();
        }
      }
    }, 100);

    // مراقبة حالة الدخول (لو المستخدم مسجل دخول بالفعل)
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
    el.connectionStatus = $("connectionStatus");
    el.adminStats = $("adminStats");
    el.overviewQueues = $("overviewQueues");
    el.hourlyChart = $("hourlyChart");
    el.refreshOverview = $("refreshOverview");
    el.adminQueueFilter = $("adminQueueFilter");
    el.adminWaitingList = $("adminWaitingList");
    el.adminCalledList = $("adminCalledList");
    el.adminServiceList = $("adminServiceList");
    el.adminWaitingCount = $("adminWaitingCount");
    el.adminCalledCount = $("adminCalledCount");
    el.adminServiceCount = $("adminServiceCount");
    el.servicesTable = $("servicesTable");
    el.addServiceBtn = $("addServiceBtn");
    el.teamTable = $("teamTable");
    el.inviteUserBtn = $("inviteUserBtn");
    el.reportRange = $("reportRange");
    el.reportStats = $("reportStats");
    el.reportByService = $("reportByService");
    el.statusBreakdown = $("statusBreakdown");
    el.exportReportBtn = $("exportReportBtn");
    el.qrGrid = $("qrGrid");
    el.printQrBtn = $("printQrBtn");
    el.settingsForm = $("settingsForm");
    el.setPlaceName = $("setPlaceName");
    el.setTenantId = $("setTenantId");
    el.hoursForm = $("hoursForm");
    el.openHour = $("openHour");
    el.closeHour = $("closeHour");
    el.auditTable = $("auditTable");
    el.refreshAudit = $("refreshAudit");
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
        console.log("[DORAK] 1) signIn...");
        const cred = await safe(FB().signIn(email, password), 15000);

        console.log("[DORAK] 2) loadProfile...");
        const profile = await safe(Auth().loadProfile(cred.user.uid), 15000);
        if (!profile)
          throw new Error("لم يتم العثور على ملفك في قاعدة البيانات.");

        console.log("[DORAK] 3) enterApp...");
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
    if (entered) return; // منع الاستدعاء المزدوج

    const allowed = ["owner", "manager", "super_admin"];
    if (!allowed.includes(profile.role)) {
      await Auth().logout();
      showAuthError("هذا الحساب لا يملك صلاحية دخول الإدارة.");
      return;
    }

    state.tenantId = profile.tenantId;
    if (!state.tenantId) {
      showAuthError("الحساب غير مرتبط بمكان.");
      return;
    }

    entered = true;
    setScreen(true); // فتح اللوحة فورًا

    try {
      el.userName.textContent = profile.name || profile.email || "—";
      el.userRole.textContent = roleLabel(profile.role);
      el.userAvatar.textContent = (profile.name || profile.email || "?")
        .trim()
        .charAt(0);
      el.tenantName.textContent = Auth().tenant()?.name || "—";
    } catch (e) {
      console.error("[DORAK] header error:", e);
    }

    // الداتا بتتحمل في الخلفية، ومش بتعطّل الدخول
    loadAll()
      .then(() => {
        try {
          subscribeTickets();
        } catch (e) {
          console.error("[DORAK] subscribe error:", e);
        }
      })
      .catch((e) => console.error("[DORAK] loadAll error:", e));
  }

  function roleLabel(role) {
    return (
      {
        owner: "مالك",
        manager: "مدير",
        super_admin: "مسؤول النظام",
        staff: "استقبال",
        doctor: "طبيب",
        viewer: "مشاهد",
      }[role] || role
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
    if (view === "reports") renderReports();
    if (view === "qr") renderQRs();
    if (view === "audit") loadAuditLogs();
  }

  function bindGlobal() {
    el.refreshOverview?.addEventListener("click", () => {
      loadAll();
    });
    el.reportRange?.addEventListener("change", () => {
      state.reportRange = el.reportRange.value;
      renderReports();
    });
    el.exportReportBtn?.addEventListener("click", exportReport);
    el.addServiceBtn?.addEventListener("click", () => openServiceModal());
    el.inviteUserBtn?.addEventListener("click", openInviteModal);
    el.printQrBtn?.addEventListener("click", () => window.print());
    el.refreshAudit?.addEventListener("click", loadAuditLogs);
    el.settingsForm?.addEventListener("submit", saveSettings);
    el.hoursForm?.addEventListener("submit", saveHours);
    el.adminQueueFilter?.addEventListener("change", () => renderQueues());
  }

  async function loadAll() {
    if (!state.tenantId) return;
    const step = async (name, fn) => {
      try {
        await safe(fn(), 10000);
        console.log("[DORAK] تم تحميل:", name);
      } catch (e) {
        console.error("[DORAK] فشل أو تعليق في:", name, e);
      }
    };
    await Promise.all([
      step("services", loadServices),
      step("users", loadUsers),
      step("tickets", loadTickets),
      step("settings", loadSettings),
    ]);
    [
      renderOverview,
      renderQueues,
      renderServicesTable,
      renderTeamTable,
    ].forEach((fn) => {
      try {
        fn();
      } catch (e) {
        console.error("[DORAK] render error في:", fn.name, e);
      }
    });
  }

  async function loadServices() {
    try {
      const all = await FB().getDocs(`tenants/${state.tenantId}/services`);
      state.services = all.sort(
        (a, b) => (a.displayOrder || 0) - (b.displayOrder || 0)
      );
    } catch (err) {
      console.error("[DORAK] services:", err);
      state.services = [];
    }
  }

  async function loadUsers() {
    try {
      const H = FB().helpers;
      state.users = await FB().getDocs("users", [
        H.where("tenantId", "==", state.tenantId),
      ]);
    } catch (err) {
      console.error("[DORAK] users:", err);
      state.users = [];
    }
  }

  async function loadTickets() {
    try {
      const H = FB().helpers;
      const dayKey = U.todayKey();
      state.tickets = await FB().getDocs(`tenants/${state.tenantId}/tickets`, [
        H.where("dayKey", "==", dayKey),
      ]);
    } catch (err) {
      console.error("[DORAK] tickets:", err);
      state.tickets = [];
    }
  }

  async function loadSettings() {
    try {
      const tenant = await Q().getTenant(state.tenantId);
      if (tenant) {
        el.setPlaceName.value = tenant.name || "";
        el.setTenantId.value = state.tenantId;
        if (tenant.settings?.workingHours) {
          el.openHour.value = tenant.settings.workingHours.open || "09:00";
          el.closeHour.value = tenant.settings.workingHours.close || "21:00";
        }
      }
    } catch (err) {
      console.error("[DORAK] settings:", err);
    }
  }

  function subscribeTickets() {
    if (state.unsubTickets) state.unsubTickets();
    const H = FB().helpers;
    const dayKey = U.todayKey();
    state.unsubTickets = FB().onCollection(
      `tenants/${state.tenantId}/tickets`,
      (tickets) => {
        state.tickets = tickets;
        try {
          renderOverview();
          renderQueues();
          if (state.view === "reports") renderReports();
        } catch (e) {
          console.error("[DORAK] snapshot render error:", e);
        }
      },
      [H.where("dayKey", "==", dayKey)],
      (err) => console.error("[DORAK] tickets snapshot:", err)
    );
  }

  function renderOverview() {
    const stats = Analytics().computeStats(state.tickets);
    el.adminStats.innerHTML = [
      statCard("تذاكر اليوم", stats.total, "", ""),
      statCard("منتظرون", stats.waiting, "", "amber"),
      statCard("اكتملت", stats.completed, "", "success"),
      statCard("ملغاة", stats.cancelled, "", "seal"),
      statCard("متوسط الانتظار", stats.avgWait, "د", ""),
      statCard("نسبة الإنجاز", stats.completionRate, "%", "success"),
    ].join("");
    el.overviewQueues.innerHTML = "";
    state.services.forEach((svc) => {
      const list = state.tickets.filter((t) => t.serviceId === svc.id);
      const waiting = list.filter((t) => t.status === "waiting").length;
      const called = list.filter((t) => t.status === "called").length;
      const inService = list.filter((t) => t.status === "in_service").length;
      const row = document.createElement("div");
      row.className = "overview-queue";
      row.innerHTML = `
          <div><div class="overview-queue__name">${U.escapeHtml(
            svc.name
          )}</div><div class="overview-queue__meta">~${
        svc.avgServiceMinutes || 8
      } د · ${svc.activeServers || 1} كاونتر</div></div>
          <div class="overview-queue__stats">
            <span title="منتظر" style="color:var(--amber)">● ${waiting}</span>
            <span title="نداء" style="color:var(--blue)">● ${called}</span>
            <span title="قيد الخدمة" style="color:var(--success)">● ${inService}</span>
          </div>`;
      el.overviewQueues.appendChild(row);
    });
    const hours = Analytics().byHour(state.tickets);
    const max = Math.max(1, ...hours.map((h) => h.count));
    el.hourlyChart.innerHTML = "";
    hours.forEach((h) => {
      const bar = document.createElement("div");
      bar.className = "hourly-bar";
      bar.style.height = `${(h.count / max) * 100}%`;
      bar.setAttribute("data-hour", String(h.hour).padStart(2, "0"));
      bar.title = `${h.hour}:00 — ${h.count}`;
      el.hourlyChart.appendChild(bar);
    });
  }

  function statCard(label, value, unit = "", variant = "") {
    return `<div class="stat-card ${
      variant ? "stat-card--" + variant : ""
    }"><span class="stat-card__label">${label}</span><span class="stat-card__value">${U.formatNumber(
      value
    )}${unit ? `<small>${unit}</small>` : ""}</span></div>`;
  }

  function renderQueues() {
    const select = el.adminQueueFilter;
    if (select.options.length <= 1) {
      state.services.forEach((s) => {
        const o = document.createElement("option");
        o.value = s.id;
        o.textContent = s.name;
        select.appendChild(o);
      });
    }
    const filter = select.value;
    const list = filter
      ? state.tickets.filter((t) => t.serviceId === filter)
      : state.tickets;
    const waiting = list.filter((t) => t.status === "waiting");
    const called = list.filter((t) => t.status === "called");
    const inService = list.filter((t) => t.status === "in_service");
    el.adminWaitingCount.textContent = waiting.length;
    el.adminCalledCount.textContent = called.length;
    el.adminServiceCount.textContent = inService.length;
    renderQueueList(el.adminWaitingList, waiting, "waiting");
    renderQueueList(el.adminCalledList, called, "called");
    renderQueueList(el.adminServiceList, inService, "in_service");
  }

  function renderQueueList(container, tickets, kind) {
    container.innerHTML = "";
    if (!tickets.length) {
      container.appendChild(
        UI.emptyState({ icon: "—", title: "لا يوجد", text: "" })
      );
      return;
    }
    tickets.forEach((t) => {
      const item = document.createElement("article");
      item.className = "queue-item";
      if (kind === "called") item.classList.add("queue-item--called");
      if (kind === "in_service") item.classList.add("queue-item--in-service");
      item.innerHTML = `
          <div class="queue-item__top"><span class="queue-item__num">${U.escapeHtml(
            t.displayNumber
          )}</span><span class="queue-item__service">${U.escapeHtml(
        t.serviceName || ""
      )}</span></div>
          ${
            t.name
              ? `<div class="queue-item__name">${U.escapeHtml(t.name)}</div>`
              : ""
          }`;
      container.appendChild(item);
    });
  }

  function renderServicesTable() {
    el.servicesTable.innerHTML = "";
    if (!state.services.length) {
      el.servicesTable.innerHTML = `<tr><td colspan="6" style="text-align:center;padding:32px;color:var(--ink-mute);">لا توجد خدمات. أضف خدمة جديدة.</td></tr>`;
      return;
    }
    state.services.forEach((svc) => {
      const tr = document.createElement("tr");
      tr.innerHTML = `
          <td>${U.escapeHtml(svc.name)}</td>
          <td><code>${U.escapeHtml(svc.prefix || "—")}</code></td>
          <td>${svc.avgServiceMinutes || 8} د</td>
          <td>${svc.activeServers || 1}</td>
          <td><span class="badge ${
            svc.active ? "badge--done" : "badge--skipped"
          }">${svc.active ? "نشطة" : "موقوفة"}</span></td>
          <td><button class="btn btn--ghost" data-action="edit" data-id="${
            svc.id
          }">تعديل</button><button class="btn btn--ghost" data-action="toggle" data-id="${
        svc.id
      }">${svc.active ? "إيقاف" : "تفعيل"}</button></td>`;
      tr.querySelector('[data-action="edit"]').addEventListener("click", () =>
        openServiceModal(svc)
      );
      tr.querySelector('[data-action="toggle"]').addEventListener("click", () =>
        toggleService(svc)
      );
      el.servicesTable.appendChild(tr);
    });
  }

  function openServiceModal(svc = null) {
    if (svc && svc instanceof Event) svc = null;
    const isEdit = !!svc;
    const content = document.createElement("div");
    content.innerHTML = `
        <div class="field"><label>اسم الخدمة</label><input type="text" id="svcName" maxlength="60" value="${
          isEdit ? U.escapeHtml(svc.name) : ""
        }" /></div>
        <div class="field"><label>البادئة (حرف)</label><input type="text" id="svcPrefix" maxlength="2" value="${
          isEdit ? U.escapeHtml(svc.prefix || "A") : "A"
        }" /></div>
        <div class="field"><label>مدة الخدمة (دقائق)</label><input type="number" id="svcAvg" min="1" max="120" value="${
          isEdit ? svc.avgServiceMinutes || 8 : 8
        }" /></div>
        <div class="field"><label>عدد الكاونترات/الأطباء</label><input type="number" id="svcServers" min="1" max="20" value="${
          isEdit ? svc.activeServers || 1 : 1
        }" /></div>`;
    const { close } = UI.createModal({
      title: isEdit ? "تعديل خدمة" : "خدمة جديدة",
      content,
      actions: [
        { label: "إلغاء", className: "btn--ghost", onClick: () => close() },
        {
          label: isEdit ? "حفظ" : "إضافة",
          className: "btn--seal",
          onClick: async () => {
            const name = content.querySelector("#svcName").value.trim();
            if (!name) {
              UI.toast("أدخل اسم الخدمة", "warn");
              return;
            }
            const data = {
              name,
              prefix:
                content
                  .querySelector("#svcPrefix")
                  .value.trim()
                  .toUpperCase() || "A",
              avgServiceMinutes:
                Number(content.querySelector("#svcAvg").value) || 8,
              activeServers:
                Number(content.querySelector("#svcServers").value) || 1,
              active: isEdit ? svc.active !== false : true,
              displayOrder: isEdit
                ? svc.displayOrder || 0
                : state.services.length,
              updatedAt: new Date().toISOString(),
            };
            try {
              if (isEdit)
                await FB().updateDoc(
                  `tenants/${state.tenantId}/services/${svc.id}`,
                  data
                );
              else
                await FB().addDoc(`tenants/${state.tenantId}/services`, {
                  ...data,
                  createdAt: new Date().toISOString(),
                  color: "#E5482D",
                });
              UI.toast(isEdit ? "تم الحفظ" : "تمت الإضافة", "success");
              close();
              await loadServices();
              renderServicesTable();
            } catch (err) {
              UI.toast(err.message || "تعذّر الحفظ", "error");
            }
          },
        },
      ],
    });
  }

  async function toggleService(svc) {
    try {
      await FB().updateDoc(`tenants/${state.tenantId}/services/${svc.id}`, {
        active: svc.active === false ? true : false,
      });
      await loadServices();
      renderServicesTable();
      UI.toast("تم التحديث", "success");
    } catch (err) {
      UI.toast(err.message || "تعذّر", "error");
    }
  }

  function renderTeamTable() {
    el.teamTable.innerHTML = "";
    if (!state.users.length) {
      el.teamTable.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:32px;color:var(--ink-mute);">لا يوجد أعضاء بعد.</td></tr>`;
      return;
    }
    state.users.forEach((u) => {
      const tr = document.createElement("tr");
      tr.innerHTML = `
          <td>${U.escapeHtml(u.name || "—")}</td>
          <td><code>${U.escapeHtml(u.email || "—")}</code></td>
          <td>${roleLabel(u.role)}</td>
          <td><span class="badge ${
            u.active !== false ? "badge--done" : "badge--cancelled"
          }">${u.active !== false ? "نشط" : "موقوف"}</span></td>
          <td><button class="btn btn--ghost" data-act="toggle" data-uid="${
            u.uid || u.id
          }">${u.active !== false ? "إيقاف" : "تفعيل"}</button></td>`;
      tr.querySelector('[data-act="toggle"]').addEventListener("click", () =>
        toggleUser(u)
      );
      el.teamTable.appendChild(tr);
    });
  }

  async function toggleUser(u) {
    try {
      const uid = u.uid || u.id;
      await FB().updateDoc(`users/${uid}`, {
        active: u.active === false ? true : false,
      });
      await loadUsers();
      renderTeamTable();
      UI.toast("تم التحديث", "success");
    } catch (err) {
      UI.toast(err.message || "تعذّر", "error");
    }
  }

  function openInviteModal() {
    const content = document.createElement("div");
    content.innerHTML = `
        <p style="color:var(--ink-soft);font-size:13.5px;line-height:1.7;margin-bottom:16px;">لإنشاء عضوية جديدة، أضف المستخدم في Firebase Authentication أولًا (أو أرسل دعوة)، ثم عيّن دوره ومكانه هنا.</p>
        <div class="field"><label>UID المستخدم</label><input type="text" id="invUid" dir="ltr" placeholder="من Firebase Authentication" /></div>
        <div class="field"><label>الاسم</label><input type="text" id="invName" maxlength="60" /></div>
        <div class="field"><label>البريد</label><input type="email" id="invEmail" dir="ltr" /></div>
        <div class="field"><label>الدور</label><select id="invRole"><option value="staff">استقبال</option><option value="doctor">طبيب</option><option value="manager">مدير</option><option value="viewer">مشاهد</option></select></div>`;
    const { close } = UI.createModal({
      title: "دعوة عضو",
      content,
      actions: [
        { label: "إلغاء", className: "btn--ghost", onClick: () => close() },
        {
          label: "إضافة",
          className: "btn--seal",
          onClick: async () => {
            const uid = content.querySelector("#invUid").value.trim();
            const name = content.querySelector("#invName").value.trim();
            const email = content.querySelector("#invEmail").value.trim();
            const role = content.querySelector("#invRole").value;
            if (!uid || !email) {
              UI.toast("UID والبريد مطلوبان", "warn");
              return;
            }
            try {
              await FB().setDoc(
                `users/${uid}`,
                {
                  uid,
                  name,
                  email,
                  role,
                  tenantId: state.tenantId,
                  active: true,
                  createdAt: new Date().toISOString(),
                },
                true
              );
              UI.toast("تمت الإضافة", "success");
              close();
              await loadUsers();
              renderTeamTable();
            } catch (err) {
              UI.toast(err.message || "تعذّر", "error");
            }
          },
        },
      ],
    });
  }

  function renderReports() {
    const tickets = Analytics().filterByRange(state.tickets, state.reportRange);
    const stats = Analytics().computeStats(tickets);
    el.reportStats.innerHTML = [
      statCard("إجمالي", stats.total, "", ""),
      statCard("اكتملت", stats.completed, "", "success"),
      statCard("ملغاة", stats.cancelled, "", "seal"),
      statCard("متوسط الانتظار", stats.avgWait, "د", ""),
      statCard("متوسط الخدمة", stats.avgService, "د", ""),
      statCard("نسبة الإنجاز", stats.completionRate, "%", "success"),
    ].join("");
    const bySvc = Analytics().byService(tickets, state.services);
    el.reportByService.innerHTML = "";
    if (!bySvc.length) {
      el.reportByService.innerHTML = `<tr><td colspan="4" style="text-align:center;padding:24px;color:var(--ink-mute);">لا بيانات</td></tr>`;
    } else {
      bySvc.forEach((r) => {
        const tr = document.createElement("tr");
        tr.innerHTML = `<td>${U.escapeHtml(r.name)}</td><td>${
          r.total
        }</td><td>${r.avgWait} د</td><td>${r.avgService} د</td>`;
        el.reportByService.appendChild(tr);
      });
    }
    const s = stats.byStatus || {};
    const rows = [
      { key: "waiting", label: "منتظر", color: "#E8A317" },
      { key: "called", label: "نداء", color: "#E5482D" },
      { key: "in_service", label: "قيد الخدمة", color: "#3B5B8C" },
      { key: "completed", label: "اكتمل", color: "#1E7B5C" },
      { key: "skipped", label: "تخطي", color: "#8A8275" },
      { key: "cancelled", label: "ملغاة", color: "#B3261E" },
    ];
    const total = stats.total || 1;
    el.statusBreakdown.innerHTML = rows
      .map((r) => {
        const val = s[r.key] || 0;
        const pct = Math.round((val / total) * 100);
        return `<div class="status-row"><span class="status-row__label">${r.label}</span><div class="status-row__bar"><div class="status-row__fill" style="width:${pct}%;background:${r.color}"></div></div><span class="status-row__value">${val}</span></div>`;
      })
      .join("");
  }

  function exportReport() {
    const tickets = Analytics().filterByRange(state.tickets, state.reportRange);
    const csv = Analytics().toCSV(tickets);
    Analytics().downloadCSV(`dorak-report-${U.todayKey()}.csv`, csv);
    UI.toast("تم تصدير CSV", "success");
  }

  function renderQRs() {
    el.qrGrid.innerHTML = "";
    if (!state.services.length) {
      el.qrGrid.appendChild(
        UI.emptyState({ icon: "▣", title: "لا خدمات", text: "أضف خدمة أولًا." })
      );
      return;
    }
    const base =
      window.location.origin +
      window.location.pathname.replace(/admin\.html$/, "customer.html");
    state.services.forEach((svc) => {
      const url = `${base}?t=${encodeURIComponent(
        state.tenantId
      )}&s=${encodeURIComponent(svc.id)}`;
      const card = document.createElement("div");
      card.className = "qr-card";
      const canvasWrap = document.createElement("div");
      canvasWrap.className = "qr-card__canvas";
      const link = document.createElement("div");
      link.className = "qr-card__link";
      link.textContent = url;
      const name = document.createElement("div");
      name.className = "qr-card__name";
      name.textContent = svc.name;
      card.append(canvasWrap, name, link);
      el.qrGrid.appendChild(card);
      generateQR(canvasWrap, url, 160);
    });
  }

  async function generateQR(container, text, size = 160) {
    try {
      const img = document.createElement("img");
      img.src = `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&data=${encodeURIComponent(
        text
      )}`;
      img.alt = "QR";
      img.loading = "lazy";
      img.onerror = () => {
        container.innerHTML = `<div style="text-align:center;font-size:11px;color:var(--ink-mute);padding:8px;">تعذّر توليد QR<br>${U.escapeHtml(
          text.slice(0, 30)
        )}...</div>`;
      };
      container.appendChild(img);
    } catch (_) {
      container.textContent = "—";
    }
  }

  async function saveSettings(e) {
    e.preventDefault();
    try {
      await FB().updateDoc(`tenants/${state.tenantId}`, {
        name: el.setPlaceName.value.trim(),
        updatedAt: new Date().toISOString(),
      });
      el.tenantName.textContent = el.setPlaceName.value.trim();
      UI.toast("تم الحفظ", "success");
    } catch (err) {
      UI.toast(err.message || "تعذّر", "error");
    }
  }

  async function saveHours(e) {
    e.preventDefault();
    try {
      await FB().setDoc(
        `tenants/${state.tenantId}`,
        {
          settings: {
            workingHours: {
              open: el.openHour.value,
              close: el.closeHour.value,
            },
          },
          updatedAt: new Date().toISOString(),
        },
        true
      );
      UI.toast("تم حفظ ساعات العمل", "success");
    } catch (err) {
      UI.toast(err.message || "تعذّر", "error");
    }
  }

  async function loadAuditLogs() {
    try {
      const H = FB().helpers;
      state.auditLogs = await FB().getDocs(
        `tenants/${state.tenantId}/audit_logs`,
        [H.orderBy("at", "desc"), H.limit(100)]
      );
      renderAudit();
    } catch (err) {
      el.auditTable.innerHTML = `<tr><td colspan="4" style="text-align:center;padding:24px;color:var(--ink-mute);">تعذّر تحميل السجل</td></tr>`;
    }
  }

  function renderAudit() {
    el.auditTable.innerHTML = "";
    if (!state.auditLogs.length) {
      el.auditTable.innerHTML = `<tr><td colspan="4" style="text-align:center;padding:24px;color:var(--ink-mute);">لا يوجد سجل بعد</td></tr>`;
      return;
    }
    state.auditLogs.forEach((log) => {
      const tr = document.createElement("tr");
      tr.innerHTML = `<td><code>${U.escapeHtml(
        log.type || "—"
      )}</code></td><td>${U.escapeHtml(
        describeLog(log)
      )}</td><td>${U.escapeHtml(log.by || "—")}</td><td>${UI.formatTime(
        log.at
      )}</td>`;
      el.auditTable.appendChild(tr);
    });
  }

  function describeLog(log) {
    if (log.type === "ticket_status_change")
      return `تذكرة ${log.ticketId?.slice(0, 8) || ""}: ${log.from} → ${
        log.to
      }`;
    return JSON.stringify(log).slice(0, 80);
  }

  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", init);
  else init();
})();
