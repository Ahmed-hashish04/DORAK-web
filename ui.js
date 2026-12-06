/* =========================================================
   DORAK — ui.js
   أدوات واجهة مشتركة
   ========================================================= */

   (function () {
    "use strict";
  
    // قراءة وقت الاستخدام مش وقت التحميل
    const D = new Proxy({}, { get: (_, k) => (window.DORAK || {})[k] });
    const U = new Proxy({}, { get: (_, k) => (window.DorakUtils || {})[k] });
  
    const KEY_SENIOR = () => D.STORAGE_KEYS?.SENIOR_MODE || "dorak_senior_mode";
    const KEY_MOTION = () => D.STORAGE_KEYS?.REDUCE_MOTION || "dorak_reduce_motion";
    const getStored = (k) => { try { return U.getStored ? U.getStored(k) : localStorage.getItem(k); } catch (_) { return null; } };
    const setStored = (k, v) => { try { if (U.setStored) U.setStored(k, v); else localStorage.setItem(k, v); } catch (_) {} };
    const escHtml = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  
    function ensureToastStack() {
      let stack = document.querySelector(".toast-stack");
      if (!stack) {
        stack = document.createElement("div");
        stack.className = "toast-stack";
        stack.setAttribute("role", "status");
        stack.setAttribute("aria-live", "polite");
        document.body.appendChild(stack);
      }
      return stack;
    }
  
    function toast(message, type = "info", duration = 3200) {
      const stack = ensureToastStack();
      const el = document.createElement("div");
      el.className = "toast" + (type !== "info" ? ` toast--${type}` : "");
      el.textContent = message;
      stack.appendChild(el);
      setTimeout(() => {
        el.style.transition = "opacity .25s, transform .25s";
        el.style.opacity = "0";
        el.style.transform = "translateY(10px)";
        setTimeout(() => el.remove(), 260);
      }, duration);
    }
  
    function createModal({ title = "", content = "", actions = [], onClose } = {}) {
      const backdrop = document.createElement("div");
      backdrop.className = "modal-backdrop";
      backdrop.setAttribute("role", "dialog");
      backdrop.setAttribute("aria-modal", "true");
  
      const modal = document.createElement("div");
      modal.className = "modal";
  
      const head = document.createElement("div");
      head.className = "modal__head";
      const h = document.createElement("h3");
      h.className = "modal__title";
      h.textContent = title;
      const closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "modal__close";
      closeBtn.setAttribute("aria-label", "إغلاق");
      closeBtn.textContent = "✕";
      head.append(h, closeBtn);
  
      const body = document.createElement("div");
      body.className = "modal__body";
      if (typeof content === "string") body.innerHTML = content;
      else if (content instanceof Node) body.appendChild(content);
  
      const foot = document.createElement("div");
      foot.className = "modal__foot";
      foot.style.cssText = "display:flex;gap:8px;justify-content:flex-end;margin-top:24px;flex-wrap:wrap;";
  
      let closed = false;
      function close() {
        if (closed) return;
        closed = true;
        document.removeEventListener("keydown", onKey);
        backdrop.classList.remove("is-open");
        setTimeout(() => {
          backdrop.remove();
          if (typeof onClose === "function") onClose();
        }, 240);
      }
      function onKey(e) { if (e.key === "Escape") close(); }
  
      actions.forEach((a) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "btn " + (a.className || "btn--ink");
        b.textContent = a.label;
        b.addEventListener("click", () => { if (typeof a.onClick === "function") a.onClick({ close }); });
        foot.appendChild(b);
      });
  
      modal.append(head, body, foot);
      backdrop.appendChild(modal);
      document.body.appendChild(backdrop);
      requestAnimationFrame(() => backdrop.classList.add("is-open"));
  
      closeBtn.addEventListener("click", close);
      backdrop.addEventListener("click", (e) => { if (e.target === backdrop) close(); });
      document.addEventListener("keydown", onKey);
      return { close, backdrop, modal, body };
    }
  
    function isSeniorMode() { return getStored(KEY_SENIOR()) === "1"; }
    function setSeniorMode(on) {
      document.body.classList.toggle("senior-mode", !!on);
      setStored(KEY_SENIOR(), on ? "1" : "0");
      document.documentElement.setAttribute("data-senior", on ? "1" : "0");
      window.dispatchEvent(new CustomEvent("dorak:senior-mode", { detail: { on: !!on } }));
    }
    function toggleSeniorMode() {
      const next = !isSeniorMode();
      setSeniorMode(next);
      toast(next ? "تم تفعيل وضع كبار السن" : "تم إيقاف وضع كبار السن", "success");
      return next;
    }
  
    function prefersReducedMotion() {
      const stored = getStored(KEY_MOTION());
      if (stored === "1") return true;
      if (stored === "0") return false;
      return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    }
    function applyMotionPreference() {
      const reduce = prefersReducedMotion();
      document.body.classList.toggle("reduce-motion", reduce);
      document.documentElement.setAttribute("data-reduce-motion", reduce ? "1" : "0");
      if (window.gsap) {
        if (reduce) window.gsap.globalTimeline.timeScale(1000);
        else window.gsap.globalTimeline.timeScale(1);
      }
      return reduce;
    }
    function setReduceMotion(on) {
      setStored(KEY_MOTION(), on ? "1" : "0");
      applyMotionPreference();
      toast(on ? "تم تقليل الحركة" : "تم تفعيل الحركة", "success");
    }
  
    function emptyState({ icon = "🗂", title = "لا يوجد شيء هنا", text = "" } = {}) {
      const wrap = document.createElement("div");
      wrap.className = "empty-state";
      wrap.innerHTML = `
        <div class="empty-state__icon" aria-hidden="true">${escHtml(icon)}</div>
        <div class="empty-state__title">${escHtml(title)}</div>
        <div class="empty-state__text">${escHtml(text)}</div>
      `;
      return wrap;
    }
  
    // إصلاح: لو اتنادى busy مرتين ما نحفظش نص "جارٍ..." كنص أصلي
    function setBusy(btn, busy, busyText = "جارٍ...") {
      if (!btn) return;
      if (busy) {
        if (!btn.dataset.busy) {
          btn.dataset.originalText = btn.textContent;
          btn.dataset.busy = "1";
        }
        btn.textContent = busyText;
        btn.disabled = true;
      } else {
        if (btn.dataset.originalText) btn.textContent = btn.dataset.originalText;
        delete btn.dataset.busy;
        btn.disabled = false;
      }
    }
  
    const Motion = {
      enabled() { return !!window.gsap && !prefersReducedMotion(); },
      revealAll(selector = "[data-reveal]") {
        const els = document.querySelectorAll(selector);
        if (!els.length) return;
        if (!this.enabled()) {
          els.forEach((el) => { el.style.opacity = "1"; el.style.transform = "none"; });
          return;
        }
        window.gsap.from(els, { y: 24, opacity: 0, duration: 0.7, ease: "power3.out", stagger: 0.08, clearProps: "transform,opacity" });
      },
      revealOnScroll(selector = "[data-reveal]", trigger = null) {
        if (!this.enabled() || !window.ScrollTrigger) { this.revealAll(selector); return; }
        window.gsap.registerPlugin(window.ScrollTrigger);
        document.querySelectorAll(selector).forEach((el) => {
          window.gsap.from(el, {
            y: 30, opacity: 0, duration: 0.8, ease: "power3.out",
            scrollTrigger: { trigger: trigger || el, start: "top 88%", once: true }
          });
        });
      },
      fadeIn(el, opts = {}) {
        if (!el) return;
        if (!this.enabled()) { el.style.opacity = "1"; return; }
        window.gsap.fromTo(el, { opacity: 0, y: opts.y ?? 12 }, { opacity: 1, y: 0, duration: opts.duration ?? 0.5, ease: "power3.out", ...opts });
      },
      fadeOut(el, opts = {}) {
        if (!el) return;
        if (!this.enabled()) { el.style.opacity = "0"; return; }
        return window.gsap.to(el, { opacity: 0, y: opts.y ?? -8, duration: opts.duration ?? 0.35, ease: "power2.in" });
      },
      pulse(el, scale = 1.06) {
        if (!el || !this.enabled()) return;
        window.gsap.fromTo(el, { scale: 1 }, { scale, duration: 0.22, yoyo: true, repeat: 1, ease: "power2.inOut" });
      },
      numberFlip(el, from, to, duration = 0.7) {
        if (!el) return;
        if (!this.enabled()) { el.textContent = String(to); return; }
        const obj = { v: Number(from) || 0 };
        window.gsap.to(obj, { v: Number(to) || 0, duration, ease: "power2.out", onUpdate: () => { el.textContent = Math.round(obj.v); } });
      }
    };
  
    function formatTime(ts) {
      if (!ts) return "—";
      const d = ts.toDate ? ts.toDate() : (ts instanceof Date ? ts : new Date(ts));
      if (isNaN(d.getTime())) return "—";
      return d.toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" });
    }
    function formatDate(ts) {
      if (!ts) return "—";
      const d = ts.toDate ? ts.toDate() : (ts instanceof Date ? ts : new Date(ts));
      if (isNaN(d.getTime())) return "—";
      return d.toLocaleDateString("ar-EG", { year: "numeric", month: "long", day: "numeric" });
    }
    function param(name, fallback = null) {
      try {
        const v = new URL(window.location.href).searchParams.get(name);
        return v == null ? fallback : v;
      } catch (_) { return fallback; }
    }
    function setParam(name, value) {
      try {
        const url = new URL(window.location.href);
        if (value == null) url.searchParams.delete(name);
        else url.searchParams.set(name, value);
        window.history.replaceState({}, "", url.toString());
      } catch (_) {}
    }
  
    function init() {
      if (isSeniorMode()) document.body.classList.add("senior-mode");
      applyMotionPreference();
      if (window.matchMedia) {
        const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
        mq.addEventListener && mq.addEventListener("change", applyMotionPreference);
      }
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
    else init();
  
    window.DorakUI = {
      toast, createModal, isSeniorMode, setSeniorMode, toggleSeniorMode,
      prefersReducedMotion, setReduceMotion, applyMotionPreference,
      emptyState, setBusy, Motion, formatTime, formatDate, param, setParam
    };
  })();