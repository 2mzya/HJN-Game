import { sleep } from './util.js';
export const TS = { '.sv': 'timestamp' };

export function plain(v) {
  if (v === undefined || v === null) return null;
  if (Array.isArray(v)) { const o = {}; v.forEach((x, i) => { const n = plain(x); if (n !== null) o[i] = n; }); return Object.keys(o).length ? o : null; }
  if (typeof v === 'object') { if ('.sv' in v) return v; const o = {}; for (const k in v) { const n = plain(v[k]); if (n !== null) o[k] = n; } return Object.keys(o).length ? o : null; }
  return v;
}
const parts = p => String(p).split('/').filter(Boolean);
const clone = v => v == null ? null : JSON.parse(JSON.stringify(v));

export class Hub {
  constructor({ clock = () => Date.now(), persist = false, key = 'hjn_local_db' } = {}) {
    this.clock = clock; this.data = {}; this.subs = new Set(); this.persist = persist && typeof localStorage !== 'undefined'; this.key = key;
    if (this.persist) {
      try { this.data = JSON.parse(localStorage.getItem(key)) || {}; } catch {}
      addEventListener('storage', e => { if (e.key === key) { try { this.data = JSON.parse(e.newValue) || {}; } catch { this.data = {}; } this.notify(); } });
    }
  }
  get(path) { let n = this.data; for (const k of parts(path)) { if (n == null || typeof n !== 'object') return null; n = n[k]; } return n === undefined ? null : clone(n); }
  _put(path, val) {
    const ps = parts(path); if (!ps.length) { this.data = val || {}; return; }
    const stack = [this.data]; let n = this.data;
    for (let i = 0; i < ps.length - 1; i++) { if (val === null && (n[ps[i]] == null || typeof n[ps[i]] !== 'object')) return; n = n[ps[i]] = (n[ps[i]] != null && typeof n[ps[i]] === 'object') ? n[ps[i]] : {}; stack.push(n); }
    if (val === null) delete n[ps[ps.length - 1]]; else n[ps[ps.length - 1]] = val;
    for (let i = ps.length - 2; i >= 0; i--) if (!Object.keys(stack[i + 1]).length) delete stack[i][ps[i]]; else break;
  }
  _stamp(v) { if (v && typeof v === 'object') { if (v['.sv']) return this.clock(); const o = {}; for (const k in v) o[k] = this._stamp(v[k]); return o; } return v; }
  write(path, val, silent) { this._put(path, this._stamp(clone(plain(val)))); if (!silent) { this.save(); this.notify(); } }
  save() { if (this.persist) try { localStorage.setItem(this.key, JSON.stringify(this.data)); } catch {} }
  notify() { for (const s of [...this.subs]) s.check(); }
}
class Sub { constructor(hub, path, cb) { this.hub = hub; this.path = path; this.cb = cb; this.last = undefined; hub.subs.add(this); queueMicrotask(() => this.check()); }
  check() { if (!this.hub.subs.has(this)) return; const v = this.hub.get(this.path), j = JSON.stringify(v); if (j !== this.last) { this.last = j; this.cb(v); } }
  off() { this.hub.subs.delete(this); } }

export function createLocalDb(hub, uid) {
  let keySeq = 0; const disc = [];
  const db = {
    kind: 'local', uid, hub,
    get: async p => hub.get(p),
    set: async (p, v) => hub.write(p, v),
    remove: async p => hub.write(p, null),
    update: async o => { for (const [k, v] of Object.entries(o)) hub.write(k, v, true); hub.save(); hub.notify(); },
    newKey: () => hub.clock().toString(36).padStart(9, '0') + (keySeq++).toString(36).padStart(3, '0') + Math.random().toString(36).slice(2, 5),
    push: async (p, v) => { const k = db.newKey(); hub.write(p + '/' + k, v); return k; },
    on: (p, cb) => { const s = new Sub(hub, p, cb); return () => s.off(); },
    onDisconnect: async (p, v) => { disc.push([p, v]); },
    now: () => hub.clock(),
    tx: async (p, fn) => { const r = fn(hub.get(p)); if (r === undefined) return false; hub.write(p, r); return true; },
    disconnect: () => { for (const [p, v] of disc) hub.write(p, v, true); hub.save(); hub.notify(); }
  };
  if (typeof addEventListener !== 'undefined' && hub.persist) addEventListener('pagehide', () => db.disconnect());
  return db;
}

async function createFirebaseDb(cfg) {
  const base = 'https://www.gstatic.com/firebasejs/10.12.2/firebase-';
  const [A, D, U] = await Promise.all(['app', 'database', 'auth'].map(m => import(base + m + '.js')));
  const fb = A.initializeApp(cfg), auth = U.getAuth(fb);
  await auth.authStateReady();
  if (!auth.currentUser) await U.signInAnonymously(auth);
  const db = D.getDatabase(fb), r = p => D.ref(db, p); let offset = 0;
  D.onValue(r('.info/serverTimeOffset'), s => offset = s.val() || 0);
  return {
    kind: 'firebase', uid: auth.currentUser.uid,
    get: async p => (await D.get(r(p))).val(),
    set: (p, v) => D.set(r(p), plain(v)),
    remove: p => D.remove(r(p)),
    update: o => D.update(D.ref(db), Object.fromEntries(Object.entries(o).map(([k, v]) => [k, plain(v)]))),
    newKey: () => D.push(D.ref(db)).key,
    push: async (p, v) => { const k = D.push(r(p)); await D.set(k, plain(v)); return k.key; },
    on: (p, cb) => D.onValue(r(p), s => cb(s.val())),
    onDisconnect: (p, v) => D.onDisconnect(r(p)).set(v),
    now: () => Date.now() + offset,
    tx: async (p, fn) => (await D.runTransaction(r(p), fn)).committed
  };
}

let hubSingleton, dbPromise;
export const localMode = () => { try { return new URLSearchParams(location.search).get('local') === '1' || sessionStorage.getItem('hjn_local') === '1'; } catch { return false; } };
export const setLocalMode = on => { try { on ? sessionStorage.setItem('hjn_local', '1') : sessionStorage.removeItem('hjn_local'); } catch {} };
export function getDb() {
  return dbPromise ||= (async () => {
    if (localMode()) {
      setLocalMode(true);
      let uid = sessionStorage.getItem('hjn_local_uid'); if (!uid) { uid = 'L' + Math.random().toString(36).slice(2, 10); sessionStorage.setItem('hjn_local_uid', uid); }
      return createLocalDb(hubSingleton ||= new Hub({ persist: true }), uid);
    }
    const cfg = window.__FIREBASE_CONFIG__;
    const local = () => { let uid = sessionStorage.getItem('hjn_local_uid'); if (!uid) { uid = 'L' + Math.random().toString(36).slice(2, 10); sessionStorage.setItem('hjn_local_uid', uid); }
      return createLocalDb(hubSingleton ||= new Hub({ persist: true }), uid); };
    if (!cfg || !cfg.apiKey || String(cfg.apiKey).startsWith('__')) return local();
    try { return await Promise.race([createFirebaseDb(cfg), sleep(9000).then(() => { throw new Error('timeout'); })]); }
    catch { return local(); }
  })().catch(e => { dbPromise = null; throw e; });
}
