/* =========================================================
   DORAK — firebase.js
   تهيئة Firebase + خدمات مشتركة
   ========================================================= */

   import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
   import {
     getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut,
     setPersistence, browserLocalPersistence
   } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
   import {
     getFirestore, collection, doc, getDoc, getDocs, setDoc, addDoc,
     updateDoc, deleteDoc, query, where, orderBy, limit, onSnapshot,
     serverTimestamp, runTransaction, writeBatch, increment, Timestamp
   } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
   
   function initFirebase() {
     if (!window.firebaseConfig) {
       console.error("[DORAK] firebaseConfig غير موجود. تأكد من تحميل config.js أولًا.");
       return null;
     }
     const app = getApps().length ? getApp() : initializeApp(window.firebaseConfig);
     const auth = getAuth(app);
     const db = getFirestore(app);
     setPersistence(auth, browserLocalPersistence).catch(() => {});
     return { app, auth, db };
   }
   
   const fb = initFirebase();
   
   const DorakFirebase = {
     ready: !!fb,
     app: fb?.app || null,
     auth: fb?.auth || null,
     db: fb?.db || null,
   
     onAuthStateChanged: (cb) => fb?.auth ? onAuthStateChanged(fb.auth, cb) : (() => {})(),
     signIn: (email, password) => fb?.auth ? signInWithEmailAndPassword(fb.auth, email, password) : Promise.reject(new Error("Firebase غير مهيأ")),
     signOut: () => fb?.auth ? signOut(fb.auth) : Promise.resolve(),
     currentUser: () => fb?.auth?.currentUser || null,
   
     docRef: (path) => fb?.db ? doc(fb.db, path) : null,
     colRef: (path) => fb?.db ? collection(fb.db, path) : null,
   
     async getDoc(path) {
       if (!fb?.db) return null;
       const snap = await getDoc(doc(fb.db, path));
       return snap.exists() ? { id: snap.id, ...snap.data() } : null;
     },
     async getDocs(path, constraints = []) {
       if (!fb?.db) return [];
       const q = constraints.length ? query(collection(fb.db, path), ...constraints) : collection(fb.db, path);
       const snap = await getDocs(q);
       return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
     },
     async setDoc(path, data, merge = true) {
       if (!fb?.db) throw new Error("Firebase غير مهيأ");
       return setDoc(doc(fb.db, path), data, { merge });
     },
     async addDoc(path, data) {
       if (!fb?.db) throw new Error("Firebase غير مهيأ");
       return addDoc(collection(fb.db, path), data);
     },
     async updateDoc(path, data) {
       if (!fb?.db) throw new Error("Firebase غير مهيأ");
       return updateDoc(doc(fb.db, path), data);
     },
     async deleteDoc(path) {
       if (!fb?.db) throw new Error("Firebase غير مهيأ");
       return deleteDoc(doc(fb.db, path));
     },
     onDoc(path, cb, onError) {
       if (!fb?.db) return () => {};
       return onSnapshot(doc(fb.db, path), (snap) => {
         cb(snap.exists() ? { id: snap.id, ...snap.data() } : null);
       }, onError || (() => {}));
     },
     onCollection(path, cb, constraints = [], onError) {
       if (!fb?.db) return () => {};
       const q = constraints.length ? query(collection(fb.db, path), ...constraints) : collection(fb.db, path);
       return onSnapshot(q, (snap) => {
         cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
       }, onError || (() => {}));
     },
     async runTransaction(fn) {
       if (!fb?.db) throw new Error("Firebase غير مهيأ");
       return runTransaction(fb.db, fn);
     },
     helpers: {
       Timestamp, serverTimestamp, increment, where, orderBy, limit,
       writeBatch: () => fb?.db ? writeBatch(fb.db) : null
     }
   };
   
   window.DorakFirebase = DorakFirebase;
   export default DorakFirebase;