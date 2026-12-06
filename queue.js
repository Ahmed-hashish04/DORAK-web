/* =========================================================
   DORAK — queue.js
   منطق الطابور الأساسي
   ========================================================= */

(function () {
  "use strict";

  // قراءة وقت الاستخدام مش وقت التحميل
  const D = new Proxy({}, { get: (_, k) => (window.DORAK || {})[k] });
  const U = new Proxy({}, { get: (_, k) => (window.DorakUtils || {})[k] });
  const FB = () => window.DorakFirebase;

  const STATUS = D.TICKET_STATUS || {
    WAITING: "waiting",
    CALLED: "called",
    IN_SERVICE: "in_service",
    COMPLETED: "completed",
    SKIPPED: "skipped",
    CANCELLED: "cancelled",
  };

  async function issueTicket({
    tenantId,
    serviceId,
    customer = {},
    source = "qr",
  }) {
    if (!FB()?.ready) throw new Error("Firebase غير مهيأ");
    if (!tenantId || !serviceId) throw new Error("بيانات ناقصة لإصدار التذكرة");

    const dayKey = U.todayKey();
    const counterPath = `tenants/${tenantId}/counters/${serviceId}_${dayKey}`;

    const service = await FB().getDoc(
      `tenants/${tenantId}/services/${serviceId}`
    );
    if (!service || service.active === false)
      throw new Error("الخدمة غير متاحة حاليًا");

    const prefix = service.prefix || U.servicePrefix(service.name, "A");
    const waitingNow = await countWaiting(tenantId, serviceId);
    const peopleAheadAtCreate = Math.max(0, waitingNow);
    const ticketId = U.shortId(12) + Date.now().toString(36);
    const ticketPath = `tenants/${tenantId}/tickets/${ticketId}`;

    const result = await FB().runTransaction(async (tx) => {
      const counterRef = FB().docRef(counterPath);
      const counterSnap = await tx.get(counterRef);
      const last = counterSnap.exists()
        ? Number(counterSnap.data().lastNumber) || 0
        : 0;
      const nextNumber = last + 1;

      const displayNumber = U.formatTicketNumber(prefix, nextNumber);

      tx.set(
        counterRef,
        {
          serviceId,
          dayKey,
          lastNumber: nextNumber,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );

      const ticketData = {
        tenantId,
        serviceId,
        serviceName: service.name || "",
        prefix,
        number: nextNumber,
        displayNumber,
        name: (customer.name || "").slice(
          0,
          D.LIMITS?.MAX_TICKET_NAME_LENGTH || 60
        ),
        phone: (customer.phone || "").slice(
          0,
          D.LIMITS?.MAX_TICKET_PHONE_LENGTH || 20
        ),
        status: STATUS.WAITING,
        source,
        dayKey,
        peopleAheadAtCreate,
        createdAt: new Date().toISOString(),
        calledAt: null,
        startedAt: null,
        completedAt: null,
        skippedAt: null,
        calledBy: null,
        counterId: null,
      };
      tx.set(FB().docRef(ticketPath), ticketData);
      return { id: ticketId, ...ticketData };
    });

    return result;
  }

  async function countWaiting(tenantId, serviceId) {
    if (!FB()?.ready) return 0;
    const H = FB().helpers;
    const dayKey = U.todayKey();
    try {
      const list = await FB().getDocs(`tenants/${tenantId}/tickets`, [
        H.where("serviceId", "==", serviceId),
        H.where("dayKey", "==", dayKey),
        H.where("status", "==", STATUS.WAITING),
      ]);
      return list.length;
    } catch (_) {
      return 0;
    }
  }

  function watchServiceQueue(tenantId, serviceId, callback) {
    if (!FB()?.ready) return () => {};
    const H = FB().helpers;
    const dayKey = U.todayKey();
    return FB().onCollection(
      `tenants/${tenantId}/tickets`,
      (tickets) => {
        const sorted = tickets.sort((a, b) =>
          (a.createdAt || "") < (b.createdAt || "") ? -1 : 1
        );
        const byStatus = {
          waiting: sorted.filter((t) => t.status === STATUS.WAITING),
          called: sorted.filter((t) => t.status === STATUS.CALLED),
          in_service: sorted.filter((t) => t.status === STATUS.IN_SERVICE),
          completed: sorted.filter((t) => t.status === STATUS.COMPLETED),
          skipped: sorted.filter((t) => t.status === STATUS.SKIPPED),
          cancelled: sorted.filter((t) => t.status === STATUS.CANCELLED),
        };
        // إصلاح: customer.js بيقرأ state.queue.waiting
        callback({ tickets: sorted, byStatus, waiting: byStatus.waiting });
      },
      [H.where("serviceId", "==", serviceId), H.where("dayKey", "==", dayKey)],
      (err) => console.error("[queue watch]", err)
    );
  }

  function watchTicket(tenantId, ticketId, callback) {
    if (!FB()?.ready) return () => {};
    return FB().onDoc(`tenants/${tenantId}/tickets/${ticketId}`, callback);
  }

  function computePosition(ticket, waitingList, service) {
    if (!ticket) return { peopleAhead: 0, waitMinutes: 0, totalWaiting: 0 };
    const list = waitingList || [];
    const idx = list.findIndex((t) => t.id === ticket.id);
    const peopleAhead = idx >= 0 ? idx : 0;
    const totalWaiting = list.length;
    const avg =
      Number(service?.avgServiceMinutes) ||
      D.LIMITS?.DEFAULT_SERVICE_MINUTES ||
      8;
    const servers = Math.max(1, Number(service?.activeServers) || 1);
    const waitMinutes = U.estimateWaitMinutes({
      peopleAhead,
      avgServiceMinutes: avg,
      activeServers: servers,
    });
    return { peopleAhead, waitMinutes, totalWaiting };
  }

  async function updateTicketStatus(
    tenantId,
    ticketId,
    nextStatus,
    extra = {}
  ) {
    if (!FB()?.ready) throw new Error("Firebase غير مهيأ");
    const path = `tenants/${tenantId}/tickets/${ticketId}`;
    const current = await FB().getDoc(path);
    if (!current) throw new Error("التذكرة غير موجودة");
    const from = current.status;
    if (from === nextStatus) return current;
    if (!U.isValidTransition(from, nextStatus))
      throw new Error(`انتقال غير مسموح: ${from} → ${nextStatus}`);
    const patch = { status: nextStatus, ...extra };
    if (nextStatus === STATUS.CALLED) patch.calledAt = new Date().toISOString();
    if (nextStatus === STATUS.IN_SERVICE)
      patch.startedAt = new Date().toISOString();
    if (nextStatus === STATUS.COMPLETED)
      patch.completedAt = new Date().toISOString();
    if (nextStatus === STATUS.SKIPPED)
      patch.skippedAt = new Date().toISOString();
    await FB().updateDoc(path, patch);
    try {
      await FB().addDoc(`tenants/${tenantId}/audit_logs`, {
        type: "ticket_status_change",
        ticketId,
        from,
        to: nextStatus,
        at: new Date().toISOString(),
        by: window.DorakAuth?.current()?.uid || "anonymous",
      });
    } catch (_) {}
    return { ...current, ...patch };
  }

  async function callNext(tenantId, serviceId, { counterId = null } = {}) {
    if (!FB()?.ready) throw new Error("Firebase غير مهيأ");
    const dayKey = U.todayKey();
    const H = FB().helpers;
    const waiting = await FB().getDocs(`tenants/${tenantId}/tickets`, [
      H.where("serviceId", "==", serviceId),
      H.where("dayKey", "==", dayKey),
      H.where("status", "==", STATUS.WAITING),
    ]);
    if (waiting.length === 0) throw new Error("لا يوجد عملاء في الانتظار");
    waiting.sort((a, b) =>
      (a.createdAt || "") < (b.createdAt || "") ? -1 : 1
    );
    const next = waiting[0];
    return updateTicketStatus(tenantId, next.id, STATUS.CALLED, {
      calledBy: window.DorakAuth?.current()?.uid || null,
      counterId,
    });
  }

  async function recallTicket(tenantId, ticketId) {
    if (!FB()?.ready) throw new Error("Firebase غير مهيأ");
    const path = `tenants/${tenantId}/tickets/${ticketId}`;
    const t = await FB().getDoc(path);
    if (!t) throw new Error("التذكرة غير موجودة");
    if (t.status !== STATUS.CALLED)
      throw new Error("لا يمكن إعادة نداء تذكرة ليست في حالة النداء");
    await FB().updateDoc(path, {
      calledAt: new Date().toISOString(),
      recallCount: (t.recallCount || 0) + 1,
    });
    return true;
  }

  async function cancelTicket(tenantId, ticketId) {
    if (!FB()?.ready) throw new Error("Firebase غير مهيأ");
    const path = `tenants/${tenantId}/tickets/${ticketId}`;
    const t = await FB().getDoc(path);
    if (!t) throw new Error("التذكرة غير موجودة");
    if ([STATUS.COMPLETED, STATUS.IN_SERVICE].includes(t.status))
      throw new Error("لا يمكن إلغاء تذكرة قيد الخدمة أو منتهية");
    if (t.status === STATUS.CANCELLED) return true;
    return updateTicketStatus(tenantId, ticketId, STATUS.CANCELLED, {
      cancelledAt: new Date().toISOString(),
    });
  }

  async function getService(tenantId, serviceId) {
    return FB()?.getDoc(`tenants/${tenantId}/services/${serviceId}`);
  }
  async function getTenant(tenantId) {
    return FB()?.getDoc(`tenants/${tenantId}`);
  }

  // إصلاح: قراءة كل الخدمات وفلترة active !== false، وبدون بلع الأخطاء
  async function listActiveServices(tenantId) {
    const all = await FB().getDocs(`tenants/${tenantId}/services`);
    return all
      .filter((s) => s.active !== false)
      .sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0));
  }

  window.DorakQueue = {
    issueTicket,
    countWaiting,
    watchServiceQueue,
    watchTicket,
    computePosition,
    updateTicketStatus,
    callNext,
    recallTicket,
    cancelTicket,
    getService,
    getTenant,
    listActiveServices,
    STATUS,
  };
})();
