/* =========================================================
   DORAK — landing.js
   حركات الصفحة الرئيسية + قائمة الموبايل
   ========================================================= */

   (function () {
    "use strict";
    const UI = window.DorakUI;
    const U = window.DorakUtils || {};
  
    function initHeaderScroll() {
      const header = document.getElementById("lpHeader");
      if (!header) return;
      const onScroll = () => { header.classList.toggle("is-scrolled", window.scrollY > 8); };
      onScroll();
      window.addEventListener("scroll", onScroll, { passive: true });
    }
  
    function initMobileMenu() {
      const btn = document.getElementById("lpMenuToggle");
      const nav = document.getElementById("lpMobileNav");
      if (!btn || !nav) return;
      btn.addEventListener("click", () => {
        const open = nav.classList.toggle("is-open");
        btn.setAttribute("aria-expanded", open ? "true" : "false");
        btn.setAttribute("aria-label", open ? "إغلاق القائمة" : "فتح القائمة");
      });
      nav.querySelectorAll("a").forEach((a) => {
        a.addEventListener("click", () => {
          nav.classList.remove("is-open");
          btn.setAttribute("aria-expanded", "false");
        });
      });
    }
  
    function initReveals() {
      if (!UI?.Motion) return;
      UI.Motion.revealAll(".lp-hero [data-reveal]");
      UI.Motion.revealOnScroll(".lp-section [data-reveal]");
    }
  
    function initHeroTicketAnim() {
      const ticket = document.getElementById("heroTicket");
      const numberEl = document.getElementById("heroTicketNumber");
      if (!ticket) return;
  
      if (UI?.Motion?.enabled()) {
        const gsap = window.gsap;
        gsap.from(ticket, { y: 40, rotate: 8, opacity: 0, duration: 1.1, ease: "back.out(1.4)", delay: 0.15 });
        gsap.to(ticket, { rotate: 2.5, duration: 4, yoyo: true, repeat: -1, ease: "sine.inOut", delay: 1.4 });
      }
  
      if (numberEl) {
        const samples = ["A-024", "A-025", "A-026", "A-027"];
        let i = 0;
        setInterval(() => {
          i = (i + 1) % samples.length;
          if (UI?.Motion?.pulse) {
            numberEl.textContent = samples[i];
            UI.Motion.pulse(numberEl, 1.08);
          } else numberEl.textContent = samples[i];
        }, 4200);
      }
    }
  
    function initYear() {
      const y = document.getElementById("lpYear");
      if (y) y.textContent = String(new Date().getFullYear());
    }
  
    function initSmoothAnchors() {
      document.querySelectorAll('a[href^="#"]').forEach((a) => {
        a.addEventListener("click", (e) => {
          const id = a.getAttribute("href");
          if (!id || id === "#") return;
          const target = document.querySelector(id);
          if (!target) return;
          e.preventDefault();
          target.scrollIntoView({ behavior: UI?.prefersReducedMotion() ? "auto" : "smooth", block: "start" });
        });
      });
    }
  
    function initDemoLink() {
      const tryBtn = document.getElementById("heroTryBtn");
      if (!tryBtn) return;
      if (!window.DorakFirebase?.ready) {
        const href = new URL(tryBtn.getAttribute("href"), window.location.href);
        href.searchParams.set("demo", "1");
        tryBtn.setAttribute("href", href.toString());
      }
    }
  
    function init() {
      initHeaderScroll();
      initMobileMenu();
      initYear();
      initSmoothAnchors();
      initDemoLink();
      const startMotion = () => { initReveals(); initHeroTicketAnim(); };
      if (window.gsap) startMotion();
      else window.addEventListener("load", startMotion);
    }
  
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
    else init();
  })(); 