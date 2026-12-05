/* =========================================================
   DORAK — analytics.js
   حساب الإحصائيات والتقارير
   ========================================================= */

   (function () {
    "use strict";
    const D = window.DORAK || {};
    const U = window.DorakUtils || {};
    const STATUS = D.TICKET_STATUS || {
      WAITING: "waiting", CALLED: "called", IN_SERVICE: "in_service",
      COMPLETED: "completed", SKIPPED: "skipped", CANCELLED: "cancelled"
    };
  
    function parseTs(v) {
      if (!v) return null;
      if (v.toDate) return v.toDate();
      const d = new Date(v);
      return isNaN(d.getTime()) ? null : d;
    }
  
    function minutesBetween(a, b) {
      const da = parseTs(a), db = parseTs(b);
      if (!da || !db) return null;
      return Math.max(0, (db.getTime() - da.getTime()) / 60000);
    }
  
    function avg(arr) {
      const valid = arr.filter((x) => x != null && !isNaN(x));
      if (!valid.length) return 0;
      return valid.reduce((a, b) => a + b, 0) / valid.length;
    }
  
    function median(arr) {
      const valid = arr.filter((x) => x != null && !isNaN(x)).sort((a, b) => a - b);
      if (!valid.length) return 0;
      const mid = Math.floor(valid.length / 2);
      return valid.length % 2 ? valid[mid] : (valid[mid - 1] + valid[mid]) / 2;
    }
  
    function computeStats(tickets = []) {
      const total = tickets.length;
      const byStatus = {};
      Object.values(STATUS).forEach((s) => (byStatus[s] = 0));
      tickets.forEach((t) => {
        if (byStatus[t.status] == null) byStatus[t.status] = 0;
        byStatus[t.status]++;
      });
  
      const completed = tickets.filter((t) => t.status === STATUS.COMPLETED);
      const cancelled = tickets.filter((t) => t.status === STATUS.CANCELLED);
      const skipped = tickets.filter((t) => t.status === STATUS.SKIPPED);
  
      const waitTimes = tickets.filter((t) => t.calledAt).map((t) => minutesBetween(t.createdAt, t.calledAt));
      const serviceTimes = completed.map((t) => minutesBetween(t.startedAt, t.completedAt));
  
      return {
        total,
        waiting: byStatus[STATUS.WAITING] || 0,
        called: byStatus[STATUS.CALLED] || 0,
        inService: byStatus[STATUS.IN_SERVICE] || 0,
        completed: byStatus[STATUS.COMPLETED] || 0,
        cancelled: byStatus[STATUS.CANCELLED] || 0,
        skipped: byStatus[STATUS.SKIPPED] || 0,
        noShow: cancelled.length,
        avgWait: Math.round(avg(waitTimes)),
        medianWait: Math.round(median(waitTimes)),
        avgService: Math.round(avg(serviceTimes)),
        completionRate: total ? Math.round((completed.length / total) * 100) : 0,
        cancelRate: total ? Math.round((cancelled.length / total) * 100) : 0,
        skipRate: total ? Math.round((skipped.length / total) * 100) : 0,
        byStatus
      };
    }
  
    function byService(tickets = [], services = []) {
      const map = new Map();
      services.forEach((s) => map.set(s.id, { id: s.id, name: s.name, total: 0, completed: 0, waitTimes: [], serviceTimes: [] }));
      tickets.forEach((t) => {
        if (!map.has(t.serviceId)) {
          map.set(t.serviceId, { id: t.serviceId, name: t.serviceName || "—", total: 0, completed: 0, waitTimes: [], serviceTimes: [] });
        }
        const row = map.get(t.serviceId);
        row.total++;
        if (t.status === STATUS.COMPLETED) row.completed++;
        if (t.calledAt) {
          const w = minutesBetween(t.createdAt, t.calledAt);
          if (w != null) row.waitTimes.push(w);
        }
        if (t.startedAt && t.completedAt) {
          const s = minutesBetween(t.startedAt, t.completedAt);
          if (s != null) row.serviceTimes.push(s);
        }
      });
      return Array.from(map.values()).filter((r) => r.total > 0).map((r) => ({
        id: r.id, name: r.name, total: r.total, completed: r.completed,
        avgWait: Math.round(avg(r.waitTimes)), avgService: Math.round(avg(r.serviceTimes))
      })).sort((a, b) => b.total - a.total);
    }
  
    function byHour(tickets = []) {
      const hours = Array.from({ length: 24 }, (_, i) => ({ hour: i, count: 0 }));
      tickets.forEach((t) => {
        const d = parseTs(t.createdAt);
        if (!d) return;
        hours[d.getHours()].count++;
      });
      return hours;
    }
  
    function filterByRange(tickets = [], range = "today") {
      const now = new Date();
      let start;
      if (range === "today") { start = new Date(now); start.setHours(0, 0, 0, 0); }
      else if (range === "week") { start = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000); }
      else { start = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000); }
      return tickets.filter((t) => {
        const d = parseTs(t.createdAt);
        return d && d >= start;
      });
    }
  
    function toCSV(tickets = []) {
      const headers = ["displayNumber", "serviceName", "name", "phone", "status", "source", "createdAt", "calledAt", "completedAt"];
      const rows = tickets.map((t) => headers.map((h) => {
        const v = t[h] == null ? "" : String(t[h]);
        return `"${v.replace(/"/g, '""')}"`;
      }).join(","));
      return [headers.join(","), ...rows].join("\n");
    }
  
    function downloadCSV(filename, content) {
      const blob = new Blob(["\uFEFF" + content], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = filename;
      document.body.appendChild(a);
      a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  
    window.DorakAnalytics = {
      computeStats, byService, byHour, filterByRange, toCSV, downloadCSV, minutesBetween, avg, median
    };
  })();