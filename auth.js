/* =========================================================
   DORAK — auth.js
   ========================================================= */

   (function () {
    "use strict";
    const D = window.DORAK || {};
    const U = window.DorakUtils || {};
  
    const ROLE_PERMISSIONS = {
      super_admin: ["*"],
      owner: ["tenant:manage", "staff:manage", "services:manage", "queue:manage", "queue:call", "queue:skip", "tickets:create", "reports:view", "settings:manage", "display:manage"],
      manager: ["staff:manage", "services:manage", "queue:manage", "queue:call", "queue:skip", "tickets:create", "reports:view", "display:manage"],
      staff: ["tickets:create", "queue:view", "queue:call"],
      doctor: ["queue:view", "queue:call", "queue:skip", "queue:complete"],
      viewer: ["queue:view", "display:view"]
    };
  
    const Auth = {
      _profile: null,
      _tenant: null,
      _listeners: new Set(),
  
      async loadProfile(uid) {
        if (!uid || !window.DorakFirebase?.ready) return null;
        const profile = await window.DorakFirebase.getDoc(`users/${uid}`);
        if (!profile) return null;
        if (profile.active === false) throw new Error("الحساب موقوف. راجع الإدارة.");
        this._profile = profile;
        if (profile.tenantId) {
          try { this._tenant = await window.DorakFirebase.getDoc(`tenants/${profile.tenantId}`); }
          catch (_) { this._tenant = null; }
        }
        this._emit();
        return profile;
      },
  
      async login(email, password) {
        if (!window.DorakFirebase?.ready) throw new Error("Firebase غير مهيأ. راجع js/config.js");
        const cred = await window.DorakFirebase.signIn(email.trim(), password);
        await this.loadProfile(cred.user.uid);
        return this._profile;
      },
  
      async logout() {
        if (!window.DorakFirebase?.ready) return;
        await window.DorakFirebase.signOut();
        this._profile = null;
        this._tenant = null;
        this._emit();
      },
  
      watch(callback) {
        if (!window.DorakFirebase?.ready) { callback(null, null); return () => {}; }
        return window.DorakFirebase.onAuthStateChanged(async (user) => {
          if (!user) {
            this._profile = null; this._tenant = null; this._emit();
            callback(null, null);
            return;
          }
          try {
            const profile = await this.loadProfile(user.uid);
            callback(user, profile);
          } catch (err) {
            console.error("[DORAK auth] loadProfile error:", err);
            callback(user, null);
          }
        });
      },
  
      async waitForSession() {
        if (!window.DorakFirebase?.ready) return null;
        return new Promise((resolve) => {
          const unsub = this.watch((user, profile) => {
            if (user) { unsub && unsub(); resolve(profile); }
            else { unsub && unsub(); resolve(null); }
          });
        });
      },
  
      isAuthed() { return !!this._profile; },
      current() { return this._profile; },
      tenant() { return this._tenant; },
      tenantId() { return this._profile?.tenantId || null; },
      role() { return this._profile?.role || null; },
  
      can(permission) {
        const role = this.role();
        if (!role) return false;
        const perms = ROLE_PERMISSIONS[role] || [];
        if (perms.includes("*")) return true;
        return perms.includes(permission);
      },
      require(permission) {
        if (!this.can(permission)) throw new Error("لا تملك صلاحية تنفيذ هذا الإجراء.");
      },
      hasService(serviceId) {
        const list = this._profile?.serviceIds;
        if (!Array.isArray(list) || list.length === 0) return true;
        return list.includes(serviceId);
      },
      async guard(redirectTo = "staff.html") {
        const profile = await this.waitForSession();
        if (!profile) {
          const next = encodeURIComponent(window.location.pathname.split("/").pop() + window.location.search);
          window.location.href = `${redirectTo}?next=${next}`;
          return null;
        }
        return profile;
      },
      _emit() {
        this._listeners.forEach((cb) => { try { cb(this._profile, this._tenant); } catch (_) {} });
      },
      onChange(cb) {
        this._listeners.add(cb);
        return () => this._listeners.delete(cb);
      }
    };
  
    window.DorakAuth = Auth;
  })();