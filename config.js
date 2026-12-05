/* =========================================================
   DORAK — config.js
   إعدادات Firebase + الثوابت العامة + مخطط البيانات
   ========================================================= */
const firebaseConfig = {
  apiKey: "AIzaSyAISkAcIXr9n8d6NtSV3lZ-PEkir-glYdI",
  authDomain: "dorak-50f5f.firebaseapp.com",
  projectId: "dorak-50f5f",
  storageBucket: "dorak-50f5f.firebasestorage.app",
  messagingSenderId: "429609106053",
  appId: "1:429609106053:web:2fbba8e534e833d575c7ec",
  measurementId: "G-YCWHER2JTC",
};
const DORAK = Object.freeze({
  APP_NAME: "DORAK",
  APP_NAME_AR: "دورك",
  VERSION: "1.0.0",

  COLLECTIONS: Object.freeze({
    TENANTS: "tenants",
    USERS: "users",
    SERVICES: "services",
    QUEUES: "queues",
    TICKETS: "tickets",
    COUNTERS: "counters",
    AUDIT: "audit_logs",
    SETTINGS: "settings",
  }),

  TICKET_STATUS: Object.freeze({
    WAITING: "waiting",
    CALLED: "called",
    IN_SERVICE: "in_service",
    COMPLETED: "completed",
    SKIPPED: "skipped",
    CANCELLED: "cancelled",
  }),

  STATUS_TRANSITIONS: Object.freeze({
    waiting: ["called", "cancelled", "skipped"],
    called: ["in_service", "skipped", "cancelled", "waiting"],
    in_service: ["completed", "skipped"],
    completed: [],
    skipped: ["waiting"],
    cancelled: ["waiting"],
  }),

  TICKET_SOURCE: Object.freeze({
    QR: "qr",
    MANUAL: "manual",
    RECEPTION: "reception",
  }),

  ROLES: Object.freeze({
    SUPER_ADMIN: "super_admin",
    OWNER: "owner",
    MANAGER: "manager",
    STAFF: "staff",
    DOCTOR: "doctor",
    VIEWER: "viewer",
  }),

  LIMITS: Object.freeze({
    NEAR_TURN_THRESHOLD: 3,
    DEFAULT_SERVICE_MINUTES: 8,
    MAX_TICKET_NAME_LENGTH: 60,
    MAX_TICKET_PHONE_LENGTH: 20,
    NEAR_TURN_COOLDOWN_MS: 60000,
    RATE_LIMIT_PER_MINUTE: 10,
  }),

  STORAGE_KEYS: Object.freeze({
    SENIOR_MODE: "dorak_senior_mode",
    REDUCE_MOTION: "dorak_reduce_motion",
    LAST_TICKET: "dorak_last_ticket",
    DEMO_MODE: "dorak_demo_mode",
  }),

  ROUTES: Object.freeze({
    HOME: "index.html",
    CUSTOMER: "customer.html",
    STAFF: "staff.html",
    ADMIN: "admin.html",
    DISPLAY: "display.html",
  }),

  COLORS: Object.freeze({
    PAPER: "#F5F0E6",
    PAPER_2: "#EBE4D6",
    INK: "#1C1B19",
    SEAL: "#E5482D",
    SUCCESS: "#1E7B5C",
    AMBER: "#E8A317",
    BLUE: "#3B5B8C",
  }),
});

const DorakUtils = {
  todayKey(d = new Date()) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  },
  startOfDay(d = new Date()) {
    const x = new Date(d);
    x.setHours(0, 0, 0, 0);
    return x;
  },
  formatTicketNumber(prefix, n) {
    return `${prefix}-${String(n).padStart(3, "0")}`;
  },
  servicePrefix(serviceName, fallback = "A") {
    if (!serviceName) return fallback;
    const cleaned = serviceName.trim();
    const map = { كشف: "K", استقبال: "R", سحب: "S", استلام: "L", تحاليل: "T" };
    for (const key of Object.keys(map)) {
      if (cleaned.includes(key)) return map[key];
    }
    return cleaned[0] && /[A-Za-z\u0600-\u06FF]/.test(cleaned[0])
      ? cleaned[0]
      : fallback;
  },
  formatDuration(minutes) {
    if (minutes == null || isNaN(minutes)) return "—";
    const m = Math.max(0, Math.round(minutes));
    if (m === 0) return "أقل من دقيقة";
    if (m === 1) return "دقيقة واحدة";
    if (m === 2) return "دقيقتان";
    if (m < 60) return `${m} دقيقة`;
    const h = Math.floor(m / 60);
    const r = m % 60;
    const hTxt = h === 1 ? "ساعة" : h === 2 ? "ساعتان" : `${h} ساعات`;
    return r ? `${hTxt} و${r} د` : hTxt;
  },
  formatNumber(n) {
    if (n == null || isNaN(n)) return "—";
    return Number(n).toLocaleString("ar-EG");
  },
  escapeHtml(str) {
    if (str == null) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  },
  sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  },
  shortId(len = 8) {
    const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
    let out = "";
    for (let i = 0; i < len; i++)
      out += chars[Math.floor(Math.random() * chars.length)];
    return out;
  },
  isValidPhone(phone) {
    if (!phone) return false;
    const cleaned = String(phone).replace(/[^\d+]/g, "");
    return (
      /^(\+?20)?1[0-2,5]\d{8}$/.test(cleaned) || /^\+?\d{8,15}$/.test(cleaned)
    );
  },
  beep(frequency = 880, duration = 0.18, volume = 0.15) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = frequency;
      gain.gain.value = volume;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + duration);
      osc.onended = () => ctx.close();
    } catch (_) {}
  },
  vibrate(pattern = [80, 40, 80]) {
    if (navigator.vibrate) navigator.vibrate(pattern);
  },
  speak(text, lang = "ar-EG") {
    try {
      if (!window.speechSynthesis) return;
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = lang;
      u.rate = 0.95;
      window.speechSynthesis.speak(u);
    } catch (_) {}
  },
  isValidTransition(from, to) {
    const allowed = DORAK.STATUS_TRANSITIONS[from];
    return Array.isArray(allowed) && allowed.includes(to);
  },
  estimateWaitMinutes({ peopleAhead, avgServiceMinutes, activeServers }) {
    const avg = Math.max(
      1,
      Number(avgServiceMinutes) || DORAK.LIMITS.DEFAULT_SERVICE_MINUTES
    );
    const servers = Math.max(1, Number(activeServers) || 1);
    const ahead = Math.max(0, Number(peopleAhead) || 0);
    return Math.round((ahead * avg) / servers);
  },
  getStored(key, fallback = null) {
    try {
      const v = localStorage.getItem(key);
      return v == null ? fallback : v;
    } catch (_) {
      return fallback;
    }
  },
  setStored(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (_) {}
  },
  removeStored(key) {
    try {
      localStorage.removeItem(key);
    } catch (_) {}
  },
};

window.DORAK = DORAK;
window.DorakUtils = DorakUtils;
window.firebaseConfig = firebaseConfig;
