export const cleanCode = v => String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
export const rid = (n = 5) => Array.from({ length: n }, () => "ABCDEFGHJKMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 31)]).join("");
export function withTimeout(promise, ms = 10000, label = "حاول مرة أخرى") {
  return Promise.race([Promise.resolve(promise), new Promise((_, rej) => setTimeout(() => rej(new Error(label)), ms))]);
}
export function bracketPairs(ids) {
  const pairs = [];
  for (let i = 0; i < ids.length; i += 2) pairs.push([ids[i], ids[i + 1] || null]);
  return pairs;
}
export function nextSlot(slot) { return Math.floor(slot / 2); }
export function normalizePlaylist(input, validIds, fallbackId, roundsPerGame = 10) {
  const valid = new Set(validIds || []);
  const raw = Array.isArray(input) ? input : input && typeof input === "object" ? Object.values(input) : [input];
  const out = [], seen = new Set();
  const per = Math.min(20, Math.max(1, Number(roundsPerGame) || 10));
  for (const item of raw) {
    const id = typeof item === "string" ? item : item?.gameId || item?.id;
    if (id && valid.has(id) && !seen.has(id)) {
      seen.add(id);
      out.push({ gameId: id, rounds: Math.min(20, Math.max(1, Number(item?.rounds) || per)) });
    }
  }
  if (!out.length && fallbackId && valid.has(fallbackId)) out.push({ gameId: fallbackId, rounds: per });
  return out;
}
export function playlistTotal(playlist) { return (playlist || []).reduce((n, x) => n + (Number(x.rounds) || 0), 0); }
const parts = p => String(p).split("/").filter(Boolean);
const clone = v => v == null ? null : JSON.parse(JSON.stringify(v));
function plain(v) {
  if (v === undefined || v === null) return null;
  if (Array.isArray(v)) { const o = {}; v.forEach((x, i) => { const n = plain(x); if (n !== null) o[i] = n; }); return Object.keys(o).length ? o : null; }
  if (typeof v === "object") { const o = {}; for (const k in v) { const n = plain(v[k]); if (n !== null) o[k] = n; } return Object.keys(o).length ? o : null; }
  return v;
}
class LocalHub {
  constructor(key = "hjn_local_db_v3") {
    this.key = key; this.subs = new Set(); this.data = {};
    try { this.data = JSON.parse(localStorage.getItem(key)) || {}; } catch {}
    this.bc = null;
    try { this.bc = new BroadcastChannel("hjn_local_v3"); this.bc.onmessage = () => this.reload(); } catch {}
    addEventListener("storage", e => { if (e.key === key) this.reload(); });
  }
  reload() { try { this.data = JSON.parse(localStorage.getItem(this.key)) || {}; } catch { this.data = {}; } this.notify(); }
  get(path) { let n = this.data; for (const k of parts(path)) { if (n == null || typeof n !== "object") return null; n = n[k]; } return n === undefined ? null : clone(n); }
  put(path, val) {
    const ps = parts(path); if (!ps.length) { this.data = val || {}; return; }
    let n = this.data;
    for (let i = 0; i < ps.length - 1; i++) n = n[ps[i]] = (n[ps[i]] && typeof n[ps[i]] === "object") ? n[ps[i]] : {};
    if (val === null) delete n[ps[ps.length - 1]]; else n[ps[ps.length - 1]] = val;
  }
  write(path, val) {
    this.reloadSilent();
    this.put(path, clone(plain(val)));
    try { localStorage.setItem(this.key, JSON.stringify(this.data)); } catch {}
    try { this.bc?.postMessage("x"); } catch {}
    this.notify();
  }
  reloadSilent() { try { this.data = JSON.parse(localStorage.getItem(this.key)) || {}; } catch {} }
  notify() { for (const s of [...this.subs]) s.check(); }
}
class Sub {
  constructor(hub, path, cb) { this.hub = hub; this.path = path; this.cb = cb; this.last = undefined; hub.subs.add(this); queueMicrotask(() => this.check()); }
  check() { if (!this.hub.subs.has(this)) return; const v = this.hub.get(this.path), j = JSON.stringify(v); if (j !== this.last) { this.last = j; try { this.cb(v); } catch {} } }
  off() { this.hub.subs.delete(this); }
}
function localUid() {
  let uid = null;
  try { uid = sessionStorage.getItem("hjn_uid"); if (!uid) { uid = "L" + Math.random().toString(36).slice(2, 10); sessionStorage.setItem("hjn_uid", uid); } } catch { uid = "L" + Math.random().toString(36).slice(2, 10); }
  return uid;
}
function createLocalDb() {
  const hub = new LocalHub();
  const disc = [];
  const db = {
    kind: "local", uid: localUid(),
    get: async p => hub.get(p),
    set: async (p, v) => hub.write(p, v),
    remove: async p => hub.write(p, null),
    update: async o => { for (const [k, v] of Object.entries(o)) hub.write(k, v); },
    on: (p, cb) => { const s = new Sub(hub, p, cb); return () => s.off(); },
    onDisconnect: async (p, v) => { disc.push([p, v]); },
    now: () => Date.now(),
    tx: async (p, fn) => { hub.reloadSilent(); const r = fn(hub.get(p)); if (r === undefined) return false; hub.write(p, r); return true; }
  };
  addEventListener("pagehide", () => { for (const [p, v] of disc) hub.write(p, v); });
  return db;
}
async function createFirebaseDb(cfg) {
  const base = "https://www.gstatic.com/firebasejs/10.12.2/firebase-";
  const [A, D, U] = await withTimeout(Promise.all(["app", "database", "auth"].map(m => import(base + m + ".js"))), 8000, "حاول مرة أخرى");
  const fb = A.initializeApp(cfg), auth = U.getAuth(fb);
  await withTimeout(auth.authStateReady(), 8000);
  if (!auth.currentUser) await withTimeout(U.signInAnonymously(auth), 8000, "حاول مرة أخرى");
  const db = D.getDatabase(fb), r = p => D.ref(db, p);
  let offset = 0;
  D.onValue(r(".info/serverTimeOffset"), s => { offset = s.val() || 0; }, () => {});
  return {
    kind: "firebase", uid: auth.currentUser.uid,
    get: async p => (await withTimeout(D.get(r(p)), 10000)).val(),
    set: (p, v) => withTimeout(D.set(r(p), plain(v)), 10000),
    remove: p => withTimeout(D.remove(r(p)), 10000),
    update: o => withTimeout(D.update(D.ref(db), Object.fromEntries(Object.entries(o).map(([k, v]) => [k, plain(v)]))), 10000),
    on: (p, cb) => D.onValue(r(p), s => { try { cb(s.val()); } catch {} }, () => {}),
    onDisconnect: (p, v) => D.onDisconnect(r(p)).set(v),
    now: () => Date.now() + offset,
    tx: async (p, fn) => (await withTimeout(D.runTransaction(r(p), fn), 10000)).committed
  };
}
let dbPromise = null;
export function getDb() {
  dbPromise ||= (async () => {
    const cfg = typeof window !== "undefined" ? window.__FIREBASE_CONFIG__ : null;
    const real = cfg && cfg.apiKey && !String(cfg.apiKey).startsWith("__") && cfg.databaseURL && !String(cfg.databaseURL).startsWith("__");
    if (!real) return createLocalDb();
    try { return await createFirebaseDb(cfg); }
    catch { return createLocalDb(); }
  })();
  return dbPromise;
}
export function resetDb() { dbPromise = null; }
export const PROFILE_EMOJIS = ["🐪","🦅","🦁","🐎","⭐","🌙","🔥","💎","👑","🎯","🚀","🌴"];
export const PROFILE_COLORS = ["#e0aa4e","#43c98a","#5aa9e6","#ef6b6b","#b388ff","#ff9f68","#4dd0c4","#f48fb1"];
export function cleanProfileName(v) { return String(v || "").replace(/\s+/g, " ").trim().slice(0, 20); }
export function validAvatar(v) {
  if (typeof v !== "string" || !v || v.length > 50000) return false;
  if (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v)) return true;
  return PROFILE_EMOJIS.includes(v);
}
export function normalizeProfile(raw, legacyName = "") {
  const p = raw && typeof raw === "object" ? raw : {};
  const stats = p.stats && typeof p.stats === "object" ? p.stats : {};
  const num = v => Math.max(0, Math.floor(Number(v) || 0));
  return {
    name: cleanProfileName(p.name || legacyName),
    avatar: validAvatar(p.avatar) ? p.avatar : "🐪",
    avatarType: typeof p.avatar === "string" && p.avatar.startsWith("data:image/") ? "photo" : "emoji",
    color: PROFILE_COLORS.includes(p.color) ? p.color : PROFILE_COLORS[0],
    createdAt: num(p.createdAt) || Date.now(),
    updatedAt: num(p.updatedAt),
    stats: { games: num(stats.games), wins: num(stats.wins), totalScore: parsePoints(stats.totalScore, 0), bestScore: parsePoints(stats.bestScore, 0), correct: num(stats.correct) }
  };
}
export function profileComplete(p) { return cleanProfileName(p?.name).length >= 2; }
export function parsePoints(v, fallback = 0) {
  if (v === null || v === undefined || String(v).trim() === "") return fallback;
  const n = Number(String(v).replace(",", "."));
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.min(100000, Math.max(-100000, n)) * 100) / 100;
}
export function formatPoints(v) {
  const n = Math.round((Number(v) || 0) * 100) / 100;
  return Object.is(n, -0) ? "0" : String(n);
}
export function normalizeScoreSettings(raw = {}) {
  const o = raw && typeof raw === "object" ? raw : {};
  return {
    startScore: parsePoints(o.startScore, 0),
    correctPoints: parsePoints(o.correctPoints, 100),
    wrongPoints: parsePoints(o.wrongPoints, 0),
    riskEnabled: o.riskEnabled === true,
    riskMax: Math.abs(parsePoints(o.riskMax, 500))
  };
}
export function applyPoints(score, pts) {
  return Math.round(((Number(score) || 0) + (Number(pts) || 0)) * 100) / 100;
}
export function riskPoints(ok, wager, riskMax = 0) {
  let w = Math.abs(parsePoints(wager, 0));
  const max = Math.abs(parsePoints(riskMax, 0));
  if (max > 0) w = Math.min(w, max);
  return ok ? w : -w;
}
