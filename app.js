import { DATA } from "./data.js";
import { getDb, withTimeout, cleanCode, rid, bracketPairs, nextSlot, normalizePlaylist, playlistTotal, PROFILE_EMOJIS, PROFILE_COLORS, cleanProfileName, validAvatar, normalizeProfile, profileComplete, parsePoints, formatPoints, normalizeScoreSettings, applyPoints, riskPoints } from "./online.js";

const app = document.getElementById("app");
const toastEl = document.getElementById("toast");
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const norm = s => String(s ?? "").trim().toLowerCase().replace(/[ً-ٰٟ]/g, "").replace(/[إأآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/\s+/g, " ");
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};
let toastTimer = 0;
function toast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2600);
}
let soundOn = store.get("hjn_sound", false);
let audioCtx = null;
function beep(freq, dur = 0.09) {
  if (!soundOn) return;
  try {
    audioCtx ||= new (window.AudioContext || window.webkitAudioContext)();
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.frequency.value = freq; o.type = "sine";
    g.gain.setValueAtTime(0.08, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
    o.connect(g).connect(audioCtx.destination);
    o.start(); o.stop(audioCtx.currentTime + dur);
  } catch {}
}
function syncSoundBtn() {
  const b = $("#soundBtn");
  b.textContent = "الصوت: " + (soundOn ? "تشغيل" : "إيقاف");
  b.setAttribute("aria-pressed", String(soundOn));
}
$("#soundBtn").addEventListener("click", () => { soundOn = !soundOn; store.set("hjn_sound", soundOn); syncSoundBtn();
let theme = store.get("hjn_theme", "light") === "dark" ? "dark" : "light";
function applyTheme() {
  document.documentElement.dataset.theme = theme;
  const b = $("#themeBtn");
  if (b) { b.textContent = theme === "dark" ? "☀️ فاتح" : "🌙 ليلي"; b.setAttribute("aria-pressed", String(theme === "dark")); }
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#14100b" : "#fff8ec");
}
$("#themeBtn")?.addEventListener("click", () => { theme = theme === "dark" ? "light" : "dark"; store.set("hjn_theme", theme); applyTheme(); });
applyTheme(); beep(660); });
syncSoundBtn();
const how = $("#how");
$("#howBtn").addEventListener("click", () => { try { how.showModal(); } catch { how.setAttribute("open", ""); } });
$("#howClose").addEventListener("click", () => how.close());
let profile = normalizeProfile(store.get("hjn_profile", null), store.get("hjn_profile_name", ""));
let pendingIntent = null;
function saveProfileLocal() {
  store.set("hjn_profile", profile);
  store.set("hjn_profile_name", profile.name);
}
function avatarHtml(person, cls = "") {
  const obj = person && typeof person === "object" ? person : { name: person || "لاعب" };
  const color = PROFILE_COLORS.includes(obj.color) ? obj.color : PROFILE_COLORS[0];
  const avatar = validAvatar(obj.avatar) ? obj.avatar : "";
  const inner = avatar.startsWith("data:image/")
    ? '<img src="' + esc(avatar) + '" alt="">'
    : esc(avatar || cleanProfileName(obj.name).slice(0, 1) || "؟");
  return '<span class="avatar ' + cls + '" style="background:' + color + '" aria-hidden="true">' + inner + '</span>';
}
function playerLabel(person) {
  const obj = person && typeof person === "object" ? person : { name: person || "لاعب" };
  return '<span class="player-label">' + avatarHtml(obj, "sm") + '<span>' + esc(obj.name || "لاعب") + '</span></span>';
}
function updateProfileChip() {
  const chip = $("#profileChip");
  if (!chip) return;
  chip.innerHTML = avatarHtml(profile, "sm") + '<span>' + esc(profileComplete(profile) ? profile.name : "ملفي") + '</span>';
}
async function syncProfile() {
  try {
    await ensureDb();
    await withTimeout(db.set("profiles/" + db.uid, profile), 10000);
  } catch {}
}
function recordStats(delta) {
  const st = profile.stats;
  st.games += delta.games || 0;
  st.wins += delta.wins || 0;
  st.totalScore += delta.totalScore || 0;
  st.correct += delta.correct || 0;
  st.totalScore = applyPoints(st.totalScore, 0);
  if (delta.bestScore != null) st.bestScore = st.games - (delta.games || 0) <= 0 ? parsePoints(delta.bestScore, 0) : Math.max(st.bestScore, parsePoints(delta.bestScore, 0));
  profile.updatedAt = Date.now();
  saveProfileLocal();
  updateProfileChip();
  syncProfile();
}
function stepsHtml(step, solo = false) {
  const labels = solo ? ["ملفك الشخصي", "طريقة اللعب", "الإعدادات"] : ["ملفك الشخصي", "طريقة اللعب", "إنشاء أو انضمام", "الإعدادات"];
  return '<ol class="steps" aria-label="خطوات البدء">' + labels.map((label, i) =>
    '<li class="' + (i + 1 === step ? "active" : i + 1 < step ? "done" : "") + '"><b>' + (i + 1) + '</b><span>' + label + '</span></li>').join("") + '</ol>';
}

$("#profileChip")?.addEventListener("click", () => renderProfile());
$("#historyBtn")?.addEventListener("click", () => profileComplete(profile) ? renderHistory() : renderProfile());
updateProfileChip();

function getHistory() {
  const h = store.get("hjn_history", []);
  return Array.isArray(h) ? h.filter(x => x && typeof x === "object") : [];
}
function recordHistory(entry) {
  const h = getHistory();
  if (entry.id && h.some(x => x.id === entry.id)) return;
  h.unshift({ at: Date.now(), ...entry, review: Array.isArray(entry.review) ? entry.review.slice(0, 80) : [] });
  store.set("hjn_history", h.slice(0, 100));
}
function answerReviewHtml(review) {
  if (!Array.isArray(review) || !review.length) return "";
  return '<details class="review"><summary>📝 مراجعة الأسئلة والإجابات (' + review.length + ')</summary>' +
    review.map((r, i) => '<div class="review-row"><b>' + (i + 1) + ". " + esc(r.game || "") + " · " + esc(r.player || "") + '</b><br>' + esc(r.prompt || "") +
      '<br>إجابتك: ' + esc(r.given || "—") + ' · الصحيحة: <b>' + esc(r.answer || "—") + '</b> · ' + (r.ok ? "✅" : "❌") + ' ' +
      (Number(r.pts) >= 0 ? "+" : "") + formatPoints(r.pts || 0) + ' نقطة · المجموع ' + formatPoints(r.scoreAfter || 0) + '</div>').join("") + '</details>';
}
function achievementsHtml() {
  const h = getHistory(), st = profile.stats;
  const items = [
    ["🎮", "أول لعبة", st.games >= 1], ["🏅", "أول فوز", st.wins >= 1],
    ["🔥", "10 ألعاب", st.games >= 10], ["👑", "5 انتصارات", st.wins >= 5],
    ["🎲", "مخاطِر", h.some(x => x.risk)], ["🏆", "بطل بطولة", h.some(x => x.mode === "tournament" && x.winner === profile.name)],
    ["🧊", "تحت الصفر", h.some(x => Number(x.myScore) < 0)], ["🎯", "50 إجابة صحيحة", st.correct >= 50],
    ["💎", "1000 نقطة في لعبة", st.bestScore >= 1000]
  ];
  return '<h3>🏵️ إنجازاتي</h3><div class="achievements">' + items.map(([icon, label, got]) =>
    '<div class="achievement' + (got ? "" : " locked") + '"><span>' + icon + '</span><b>' + label + '</b><br><small>' + (got ? "تم ✅" : "لم يتحقق بعد") + '</small></div>').join("") + '</div>';
}
function leaderboardHtml() {
  const map = new Map();
  for (const e of getHistory()) for (const [i, pl] of (e.players || []).entries()) {
    const row = map.get(pl.name) || { name: pl.name, games: 0, wins: 0, total: 0 };
    row.games++; if (i === 0) row.wins++; row.total = applyPoints(row.total, pl.score || 0);
    map.set(pl.name, row);
  }
  const rows = [...map.values()].sort((a, b) => b.wins - a.wins || b.total - a.total).slice(0, 10);
  if (!rows.length) return "";
  return '<h3>🌟 لوحة الشرف على هذا الجهاز</h3><div class="scoreboard">' + rows.map((r, i) =>
    '<div class="scorerow' + (i === 0 ? " winner" : "") + '"><span>' + (i + 1) + ". " + esc(r.name) + '</span><b>' + r.wins + ' فوز · ' + formatPoints(r.total) + ' نقطة · ' + r.games + ' لعبة</b></div>').join("") + '</div>';
}
function renderHistory(filter = "all") {
  cleanupTimers(); cleanupRoomCtx(); cleanupTourCtx(); publicOff?.(); publicOff = null; state = null;
  if (!profileComplete(profile)) return renderProfile();
  const all = getHistory();
  const list = filter === "all" ? all : all.filter(x => x.mode === filter);
  const labels = { solo: "🎮 فردي", room: "👥 غرفة", tournament: "🏆 بطولة" };
  const avg = all.length ? applyPoints(0, all.reduce((n, x) => n + (Number(x.myScore) || 0), 0) / all.length) : 0;
  app.innerHTML = '<section class="panel online-panel"><button class="ghost" id="backModes" type="button">→ طريقة اللعب</button>' +
    '<h2>📜 السجل</h2><p class="muted">آخر نتائجك على هذا الجهاز، مع مراجعة الأسئلة والإجابات. النقاط قد تكون عشرية أو سالبة كما حددها المضيف.</p>' +
    '<div class="stats"><div class="stat"><b>' + all.length + '</b><span>نتيجة محفوظة</span></div>' +
    '<div class="stat"><b>' + profile.stats.wins + '</b><span>فوز</span></div>' +
    '<div class="stat"><b>' + formatPoints(avg) + '</b><span>متوسط نقاطك</span></div>' +
    '<div class="stat"><b>' + formatPoints(profile.stats.bestScore) + '</b><span>أفضل نتيجة</span></div></div>' +
    achievementsHtml() + leaderboardHtml() +
    '<div class="row history-filters">' + [["all", "الكل"], ["solo", labels.solo], ["room", labels.room], ["tournament", labels.tournament]].map(([k, label]) =>
      '<button type="button" data-filter="' + k + '"' + (filter === k ? ' class="active"' : "") + '>' + label + '</button>').join("") +
    '<button type="button" id="copyHistory">🔗 نسخ ملخص السجل</button>' +
    (all.length ? '<button type="button" id="clearHistory">🗑️ مسح السجل</button>' : "") + '</div>' +
    (list.length ? '<div class="scoreboard">' + list.map(e =>
      '<div class="scorerow history-entry"><span><b>' + esc(e.title || labels[e.mode] || "لعبة") + '</b><br><small>' +
      new Date(e.at).toLocaleString("ar", { dateStyle: "medium", timeStyle: "short" }) + " · " + (labels[e.mode] || "") +
      (e.risk ? " · 🎲 جولة مخاطرة" : "") + '<br>الفائز: <b>' + esc(e.winner || "—") + '</b></small>' + answerReviewHtml(e.review) + '</span>' +
      '<b>نقاطي: ' + formatPoints(e.myScore || 0) + '<br><small>' + (e.myCorrect || 0) + ' صحيحة</small></b></div>').join("") + '</div>'
      : '<p class="muted">لا توجد نتائج هنا بعد. العب أول لعبة وستظهر نتيجتك في السجل.</p>') + '</section>';
  $("#backModes").addEventListener("click", renderModes);
  app.querySelectorAll("[data-filter]").forEach(b => b.addEventListener("click", () => renderHistory(b.dataset.filter)));
  $("#copyHistory")?.addEventListener("click", async () => {
    const text = "سجل HJN هجن — " + profile.name + "\n" + all.slice(0, 20).map(e =>
      new Date(e.at).toLocaleDateString("ar") + " · " + (e.title || "") + " · نقاطي " + formatPoints(e.myScore || 0) + " · الفائز " + (e.winner || "—")).join("\n");
    try { await navigator.clipboard.writeText(text); toast("تم نسخ ملخص السجل"); } catch { prompt("انسخ ملخص السجل:", text); }
  });
  $("#clearHistory")?.addEventListener("click", () => {
    if (confirm("مسح كل السجل على هذا الجهاز؟")) { store.set("hjn_history", []); renderHistory(filter); }
  });
  window.scrollTo({ top: 0 });
}
function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function makeRng(seed) {
  let a = seed >>> 0 || 1;
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
const ri = (rng, n) => Math.floor(rng() * n);
function shuffled(rng, arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = ri(rng, i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function pick(rng, arr) { return arr[ri(rng, arr.length)]; }
function distractors(rng, pool, answer, n = 3) {
  const out = [], seen = new Set([norm(answer)]);
  let guard = 0;
  while (out.length < n && guard++ < 400) {
    const v = pick(rng, pool);
    if (!seen.has(norm(v))) { seen.add(norm(v)); out.push(v); }
  }
  return out;
}
function choiceQ(rng, base, pool) {
  const choices = shuffled(rng, [base.answer, ...distractors(rng, pool, base.answer)]);
  return { type: "choice", choices, ...base };
}
const cats = [
  ["حيوانات", DATA.animals], ["أطعمة ومشروبات", DATA.foods], ["أشياء وأدوات", DATA.objects],
  ["طبيعة وأماكن", DATA.nature], ["مهن وأشخاص", DATA.professions]
];
const allWords = cats.flatMap(([, w]) => w);
const capitals = DATA.countries.map(c => c[1]);
const countryNames = DATA.countries.map(c => c[0]);
const camelNames = DATA.camelA.flatMap(a => DATA.camelB.map(b => a + " " + b));
const letters = [..."ابتثجحخدذرزسشصضطظعغفقكلمنهوي"];
const dnaCats = ["حيوان", "جماد", "نبات", "بلد أو مدينة", "اسم شخص", "مهنة", "طعام", "لون أو صفة"];
const wordPrompts = [];
for (const ch of letters) {
  wordPrompts.push({ label: "كلمات تبدأ بحرف «" + ch + "»", test: w => norm(w).startsWith(norm(ch)) });
  wordPrompts.push({ label: "كلمات تنتهي بحرف «" + ch + "»", test: w => norm(w).endsWith(norm(ch)) });
  wordPrompts.push({ label: "كلمات تحتوي حرف «" + ch + "»", test: w => norm(w).includes(norm(ch)) });
}
for (let n = 3; n <= 8; n++) wordPrompts.push({ label: "كلمات من " + n + " حروف", test: w => [...norm(w).replace(/ /g, "")].length === n });
for (const ch of letters) wordPrompts.push({ label: "كلمات من 4 حروف تبدأ بحرف «" + ch + "»", test: w => norm(w).startsWith(norm(ch)) && [...norm(w).replace(/ /g, "")].length === 4 });
for (const ch of letters) wordPrompts.push({ label: "كلمات طويلة تحتوي حرف «" + ch + "»", test: w => norm(w).includes(norm(ch)) && [...norm(w).replace(/ /g, "")].length >= 5 });
const reactionPrompts = [];
for (const c of ["أخضر", "ذهبي", "أحمر", "أزرق", "بنفسجي", "برتقالي", "وردي", "سماوي", "أبيض", "أسود", "بني", "رمادي"])
  for (const s of ["دائرة", "مربع", "نجمة", "قلب", "مثلث", "هلال", "سهم", "ماسة", "سحابة", "شمس", "قمر", "برق"])
    reactionPrompts.push(c + " · " + s);

function genMath(rng, i) {
  const kind = i % 6;
  let a, b, expr, ans;
  if (kind === 0) { a = 7 + ri(rng, 180); b = 6 + ri(rng, 170); expr = a + " + " + b; ans = a + b; }
  else if (kind === 1) { a = 30 + ri(rng, 220); b = 5 + ri(rng, a - 10); expr = a + " − " + b; ans = a - b; }
  else if (kind === 2) { a = 3 + ri(rng, 15); b = 3 + ri(rng, 15); expr = a + " × " + b; ans = a * b; }
  else if (kind === 3) { b = 3 + ri(rng, 14); ans = 3 + ri(rng, 18); a = b * ans; expr = a + " ÷ " + b; }
  else if (kind === 4) { a = 4 + ri(rng, 20); expr = a + "²"; ans = a * a; }
  else { a = 5 + ri(rng, 60); b = 2 + ri(rng, 9); const c = 3 + ri(rng, 40); expr = a + " + " + b + " × " + c; ans = a + b * c; }
  return { expr, ans };
}
function genSequence(rng, i) {
  const kind = i % 5, start = 2 + ri(rng, 30), step = 2 + ri(rng, 12);
  let seq = [], ans;
  if (kind === 0) { seq = [0,1,2,3].map(k => start + step * k); ans = start + step * 4; }
  else if (kind === 1) { const r = 2 + ri(rng, 3); seq = [0,1,2,3].map(k => start * r ** k); ans = start * r ** 4; }
  else if (kind === 2) { seq = [0,1,2,3].map(k => (start + k) ** 2); ans = (start + 4) ** 2; }
  else if (kind === 3) { seq = [start, start + step]; for (let k = 2; k < 5; k++) seq.push(seq[k-1] + seq[k-2]); ans = seq.pop(); }
  else { seq = [0,1,2,3].map(k => start + step * k * (k + 1) / 2); ans = start + step * 10; }
  return { seq, ans };
}
function scramble(rng, word) {
  const chars = [...word.replace(/ /g, "")];
  for (let t = 0; t < 12; t++) {
    const s = shuffled(rng, chars).join("");
    if (s !== chars.join("")) return s;
  }
  return chars.reverse().join("");
}

const GAMES = [
  { id:"tf", icon:"✅", title:"صح أم خطأ", desc:"معلومات سريعة عن العواصم والتصنيفات. قرر قبل انتهاء الوقت.", count: DATA.countries.length * 2, time:12,
    make(rng, idx) {
      if (idx % 2 === 0) {
        const c = DATA.countries[idx % DATA.countries.length];
        const truth = rng() < 0.5;
        const cap = truth ? c[1] : pick(rng, capitals.filter(x => x !== c[1]));
        return { type:"choice", prompt:"عاصمة " + c[0] + " هي " + cap + ".", answer: truth ? "صح" : "خطأ", choices:["صح","خطأ"], explain:"عاصمة " + c[0] + " هي " + c[1] + "." };
      }
      const [cat, words] = cats[idx % cats.length];
      const word = words[Math.floor(idx / cats.length) % words.length];
      const truth = rng() < 0.5;
      const shownCat = truth ? cat : pick(rng, cats.map(c => c[0]).filter(c => c !== cat));
      return { type:"choice", prompt:"«" + word + "» من فئة " + shownCat + ".", answer: truth ? "صح" : "خطأ", choices:["صح","خطأ"], explain:"«" + word + "» من فئة " + cat + "." };
    } },
  { id:"speed", icon:"⚡", title:"من الأسرع؟", desc:"أسئلة خاطفة من العواصم والحساب والتصنيف. السرعة تصنع الفارق.", count: DATA.countries.length + 240, time:10,
    make(rng, idx) {
      const kind = idx % 3;
      if (kind === 0) { const c = DATA.countries[(idx * 7) % DATA.countries.length];
        return choiceQ(rng, { prompt:"ما عاصمة " + c[0] + "؟", answer:c[1], explain:"عاصمة " + c[0] + " هي " + c[1] + "." }, capitals); }
      if (kind === 1) { const m = genMath(rng, idx);
        return choiceQ(rng, { prompt:"ما ناتج " + m.expr + "؟", answer:String(m.ans), explain:m.expr + " = " + m.ans }, [String(m.ans+1),String(m.ans-1),String(m.ans+10),String(m.ans-10),String(m.ans+2)]); }
      const [cat, words] = cats[idx % cats.length];
      const word = words[(idx * 11) % words.length];
      return choiceQ(rng, { prompt:"إلى أي فئة ينتمي «" + word + "»؟", answer:cat, explain:"«" + word + "» من " + cat + "." }, cats.map(c => c[0]));
    } },
  { id:"capitals", icon:"🌍", title:"عواصم العالم", desc:"128 دولة وعاصمة. اختر العاصمة الصحيحة أو الدولة صاحبة العاصمة.", count: DATA.countries.length, time:15,
    make(rng, idx) {
      const c = DATA.countries[idx % DATA.countries.length];
      if (idx % 2 === 0) return choiceQ(rng, { prompt:"ما عاصمة " + c[0] + "؟", answer:c[1], explain:c[1] + " عاصمة " + c[0] + "." }, capitals);
      return choiceQ(rng, { prompt:c[1] + " عاصمة أي دولة؟", answer:c[0], explain:c[1] + " عاصمة " + c[0] + "." }, countryNames);
    } },
  { id:"riddles", icon:"🧩", title:"تحدي الألغاز", desc:"130 لغزًا قصيرًا من الأشياء والطبيعة والبادية.", count: DATA.riddles.length, time:20,
    make(rng, idx) {
      const r = DATA.riddles[idx % DATA.riddles.length];
      return choiceQ(rng, { prompt:r[1] + "، فما هو؟", answer:r[0], explain:"الإجابة: " + r[0] + "." }, DATA.riddles.map(x => x[0]));
    } },
  { id:"proverbs", icon:"📜", title:"أكمل المثل والقول", desc:"120 مثلًا وقولًا مشهورًا. أكمل الكلمة أو العبارة الناقصة.", count: DATA.proverbs.length, time:18,
    make(rng, idx) {
      const p = DATA.proverbs[idx % DATA.proverbs.length];
      return choiceQ(rng, { prompt:"أكمل: " + p[0] + " …", answer:p[1], explain:p[0] + " " + p[1] + "." }, DATA.proverbs.map(x => x[1]));
    } },
  { id:"whoami", icon:"🕵️", title:"من أنا؟", desc:"هويات من الحيوانات والمهن والأشياء والطبيعة، بتلميحات الفئة والحرف والطول.", count: allWords.length, time:20,
    make(rng, idx) {
      const [cat, words] = cats[idx % cats.length];
      const word = words[Math.floor(idx / cats.length) % words.length];
      const clean = word.replace(/ /g, "");
      const pool = words.filter(w => { const c = w.replace(/ /g, ""); return !(c[0] === clean[0] && c[c.length - 1] === clean[clean.length - 1] && [...c].length === [...clean].length); });
      return choiceQ(rng, { prompt:"أنا من فئة " + cat + "، أبدأ بحرف «" + clean[0] + "» وعدد حروفي " + [...clean].length + ". من أنا؟",
        sub:"الحرف الأخير: «" + clean[clean.length - 1] + "»", answer:word, explain:"أنا " + word + "." }, pool);
    } },
  { id:"guessword", icon:"💬", title:"خمّن الكلمة", desc:"كلمة سرية بتلميحات الفئة والحروف المبثرة والبداية والنهاية.", count: allWords.length, time:20,
    make(rng, idx) {
      const [cat, words] = cats[(idx + 2) % cats.length];
      const word = words[(idx * 13) % words.length];
      const clean = word.replace(/ /g, "");
      return choiceQ(rng, { prompt:"كلمة من " + cat + ": " + [...scramble(rng, word)].join(" · "),
        sub:"تبدأ بـ«" + clean[0] + "» وتنتهي بـ«" + clean[clean.length - 1] + "» وعدد حروفها " + [...clean].length,
        answer:word, explain:"الكلمة هي " + word + "." }, words.filter(w => [...w.replace(/ /g, "")].sort().join("") !== [...clean].sort().join("")));
    } },
  { id:"anagram", icon:"🔀", title:"حروف مبعثرة", desc:"رتب الحروف لتكوين الكلمة الصحيحة واكتبها بنفسك.", count: allWords.length, time:30,
    make(rng, idx) {
      const [cat, words] = cats[(idx + 1) % cats.length];
      const word = words[(idx * 17) % words.length];
      return { type:"text", prompt:[...scramble(rng, word)].join(" · "), sub:"كلمة من فئة " + cat + ". رتب الحروف واكتب الكلمة.",
        answer:word, accept:[word], explain:"الكلمة هي " + word + "." };
    } },
  { id:"memory", icon:"🧠", title:"الذاكرة", desc:"احفظ الرموز التي تظهر ثم اختر ما رأيته من بين المشتتات.", count: DATA.emoji.length, time:15,
    make(rng, idx) {
      const seq = shuffled(rng, DATA.emoji).slice(0, 5);
      const answer = seq[ri(rng, seq.length)];
      const others = distractors(rng, DATA.emoji, answer, 8).filter(e => !seq.includes(e)).slice(0, 3);
      return { type:"memory", prompt:"احفظ هذه الرموز جيدًا", seq, answer, choices:shuffled(rng, [answer, ...others]),
        explain:"الرمز " + answer + " كان ضمن ما ظهر لك." };
    } },
  { id:"draw", icon:"🎨", title:"الرسم والتخمين", desc:"ارسم الكلمة السرية على الشاشة، ثم يخمنها اللاعب التالي من الخيارات.", count: DATA.objects.length + DATA.animals.length + DATA.nature.length, time:60,
    make(rng, idx) {
      const pool = [...DATA.objects, ...DATA.animals, ...DATA.nature];
      const word = pool[(idx * 19) % pool.length];
      return choiceQ(rng, { type:"draw", prompt:"ارسم الكلمة السرية", word, answer:word,
        explain:"الكلمة التي رُسمت هي " + word + "." }, pool);
    } },
  { id:"dna", icon:"🔤", title:"حيوان جماد نبات", desc:"املأ الفئات بكلمات تبدأ بالحرف المختار قبل انتهاء الوقت.", count: letters.length * dnaCats.length, time:60,
    make(rng, idx) {
      const letter = letters[idx % letters.length];
      const chosen = shuffled(rng, dnaCats).slice(0, 4);
      return { type:"dna", prompt:"حرف «" + letter + "»", sub:"اكتب كلمة لكل فئة تبدأ بهذا الحرف. كل إجابة صحيحة تمنح نقاطًا.",
        letter, cats:chosen, answer:chosen.join("، "), explain:"الفئات كانت: " + chosen.join("، ") + " بحرف " + letter + "." };
    } },
  { id:"words", icon:"✍️", title:"تحدي الكلمات", desc:"اكتب أكبر عدد من الكلمات التي تطابق الشرط المعروض.", count: wordPrompts.length, time:45,
    make(rng, idx) {
      const p = wordPrompts[idx % wordPrompts.length];
      return { type:"words", prompt:p.label, sub:"اكتب الكلمات مفصولة بمسافة أو فاصلة. كل كلمة مطابقة وغير مكررة تمنح نقاطًا.",
        test:p.test, answer:p.label, explain:"الشرط كان: " + p.label + "." };
    } },
  { id:"math", icon:"➗", title:"حساب سريع", desc:"جمع وطرح وضرب وقسمة ومربعات وأولويات عمليات، بتوليد لا ينتهي.", count:240, time:15,
    make(rng, idx) {
      const m = genMath(rng, idx);
      return choiceQ(rng, { prompt:"ما ناتج " + m.expr + "؟", answer:String(m.ans), explain:m.expr + " = " + m.ans },
        [String(m.ans+1),String(m.ans-1),String(m.ans+10),String(m.ans-10),String(m.ans+3),String(Math.abs(m.ans-3))]);
    } },
  { id:"sequence", icon:"🔢", title:"ماذا ينقص؟", desc:"اكتشف نمط التسلسل العددي واختر الرقم التالي.", count:160, time:25,
    make(rng, idx) {
      const s = genSequence(rng, idx);
      return choiceQ(rng, { prompt:s.seq.join(" ، ") + " ، ؟", sub:"ما الرقم التالي في التسلسل؟", answer:String(s.ans),
        explain:"التسلسل الكامل: " + [...s.seq, s.ans].join(" ، ") + "." },
        [String(s.ans+1),String(s.ans-1),String(s.ans+5),String(s.ans-5),String(s.ans*2)]);
    } },
  { id:"classify", icon:"🗂️", title:"التصنيف السريع", desc:"صنف الكلمة في فئتها الصحيحة: حيوانات، أطعمة، أشياء، طبيعة أو مهن.", count: allWords.length, time:12,
    make(rng, idx) {
      const [cat, words] = cats[(idx + 3) % cats.length];
      const word = words[(idx * 23) % words.length];
      return { type:"choice", prompt:"«" + word + "»", sub:"إلى أي فئة ينتمي؟", answer:cat,
        choices:shuffled(rng, cats.map(c => c[0])), explain:"«" + word + "» من " + cat + "." };
    } },
  { id:"reaction", icon:"👆", title:"سرعة رد الفعل", desc:"انتظر الإشارة الخضراء ثم اضغط بأسرع ما تستطيع. الضغط المبكر يخسرك الجولة.", count: reactionPrompts.length, time:20,
    make(rng, idx) {
      return { type:"reaction", prompt:"استعد…", sub:"الإشارة: " + reactionPrompts[idx % reactionPrompts.length] + ". اضغط عندما تصبح خضراء فقط.",
        answer:"رد فعل سريع", explain:"كلما كان رد فعلك أسرع زادت نقاطك." };
    } },
  { id:"camel", icon:"🐪", title:"سباق الهجن", desc:"اختر هجنك من 120 اسمًا، ثم شجعه بالضغط في الوقت المناسب ليتقدم.", count: camelNames.length, time:30,
    make(rng, idx) {
      const racers = shuffled(rng, camelNames).slice(0, 6);
      return { type:"race", prompt:"اختر هجنك للسباق", racers, answer:racers[0],
        explain:"الفائز يحدد عند خط النهاية، ومركز هجنك يحدد نقاطك." };
    } },
  { id:"chain", icon:"🔗", title:"سلسلة الكلمات", desc:"اكتب كلمة تبدأ بآخر حرف من الكلمة المعروضة، دون تكرار.", count: allWords.length, time:25,
    make(rng, idx) {
      const word = allWords[(idx * 29) % allWords.length];
      const clean = word.replace(/ /g, "");
      const last = clean[clean.length - 1];
      const examples = allWords.filter(w => norm(w).startsWith(norm(last)) && norm(w) !== norm(word));
      return { type:"chain", prompt:"«" + word + "»", sub:"اكتب كلمة تبدأ بحرف «" + last + "»",
        letter:last, answer:examples[0] || "كلمة تبدأ بـ" + last, accept:examples,
        explain: examples.length ? "مثال صحيح: " + examples[0] + "." : "أي كلمة عربية تبدأ بـ" + last + " صحيحة." };
    } },
  { id:"auction", icon:"💰", title:"مزاد المخاطرة", desc:"راهن بنقاطك على سؤال صح أم خطأ: اربح ضعف رهانك أو اخسره.", count: DATA.countries.length * 2, time:20,
    make(rng, idx) {
      const c = DATA.countries[(idx * 31) % DATA.countries.length];
      const truth = rng() < 0.5;
      const cap = truth ? c[1] : pick(rng, capitals.filter(x => x !== c[1]));
      return { type:"auction", prompt:"عاصمة " + c[0] + " هي " + cap + ".", answer: truth ? "صح" : "خطأ",
        choices:["صح","خطأ"], explain:"عاصمة " + c[0] + " هي " + c[1] + "." };
    } }
];
const gameById = Object.fromEntries(GAMES.map(g => [g.id, g]));

let state = null;
let timerId = 0;
let rafId = 0;
let phaseTimeout = 0;

function cleanupTimers() {
  clearInterval(timerId); timerId = 0;
  cancelAnimationFrame(rafId); rafId = 0;
  clearTimeout(phaseTimeout); phaseTimeout = 0;
}
function totalData() { return DATA.countries.length + DATA.animals.length + DATA.foods.length + DATA.objects.length + DATA.nature.length + DATA.professions.length + DATA.proverbs.length + DATA.riddles.length + DATA.emoji.length + camelNames.length; }

function renderProfile(intent = null) {
  cleanupTimers(); cleanupRoomCtx(); cleanupTourCtx(); publicOff?.(); publicOff = null; state = null;
  if (intent) pendingIntent = intent;
  const draft = { ...profile, stats: { ...profile.stats } };
  let touched = false;
  const stats = draft.stats;
  app.innerHTML = '<section class="panel profile-panel">' + stepsHtml(1) +
    '<div class="eyebrow">أهلًا بك في هجن</div><h2>ملفك الشخصي أولًا</h2>' +
    '<p class="muted">اختر اسمك وصورتك مرة واحدة، وستظهر معك في الغرف والبطولات والنتائج.</p>' +
    '<div class="profile-editor"><div class="profile-preview" id="profilePreview">' + avatarHtml(draft, "xl") +
    '<b id="profilePreviewName">' + esc(draft.name || "اسمك هنا") + '</b>' +
    (stats.games ? '<small>' + stats.games + ' لعبة · ' + stats.wins + ' فوز · أفضل نتيجة ' + stats.bestScore + '</small>' : '<small>جاهز لأول لعبة؟</small>') + '</div>' +
    '<div class="profile-fields">' +
    '<div class="field"><label for="profileName">اسمك</label><input id="profileName" maxlength="20" autocomplete="nickname" placeholder="مثال: محمد" value="' + esc(draft.name) + '"></div>' +
    '<div class="field"><label>صورتك</label><div class="row">' +
    '<label class="file-btn" for="profilePhoto">📷 اختر صورة</label>' +
    '<input class="hidden" id="profilePhoto" type="file" accept="image/*">' +
    '<button type="button" id="removePhoto"' + (draft.avatarType === "photo" ? "" : " hidden") + '>إزالة الصورة</button></div>' +
    '<small class="muted">أو اختر رمزًا يعبر عنك:</small><div class="emoji-grid" role="group" aria-label="اختر رمزًا">' +
    PROFILE_EMOJIS.map(e => '<button type="button" class="emoji-choice' + (draft.avatar === e ? " selected" : "") + '" data-emoji="' + e + '" aria-label="رمز ' + e + '">' + e + '</button>').join("") + '</div></div>' +
    '<div class="field"><label>لون صورتك</label><div class="color-grid" role="group" aria-label="اختر لونًا">' +
    PROFILE_COLORS.map(c => '<button type="button" class="color-choice' + (draft.color === c ? " selected" : "") + '" data-color="' + c + '" style="background:' + c + '" aria-label="لون"></button>').join("") + '</div></div>' +
    '</div></div>' +
    '<div class="row profile-actions"><button class="primary big-btn" id="saveProfile" type="button">حفظ ومتابعة ←</button></div>' +
    '<p class="muted center">يُحفظ ملفك تلقائيًا لتلعب به في كل مرة.</p></section>';
  const refreshPreview = () => {
    $("#profilePreview").querySelector(".avatar").outerHTML = avatarHtml(draft, "xl");
    $("#profilePreviewName").textContent = draft.name || "اسمك هنا";
    $("#removePhoto").hidden = draft.avatarType !== "photo";
    app.querySelectorAll("[data-emoji]").forEach(b => b.classList.toggle("selected", draft.avatar === b.dataset.emoji));
    app.querySelectorAll("[data-color]").forEach(b => b.classList.toggle("selected", draft.color === b.dataset.color));
  };
  $("#profileName").addEventListener("input", e => { touched = true; draft.name = cleanProfileName(e.target.value); refreshPreview(); });
  $("#profileName").addEventListener("keydown", e => { if (e.key === "Enter") $("#saveProfile").click(); });
  app.querySelectorAll("[data-emoji]").forEach(b => b.addEventListener("click", () => {
    touched = true; draft.avatar = b.dataset.emoji; draft.avatarType = "emoji"; refreshPreview();
  }));
  app.querySelectorAll("[data-color]").forEach(b => b.addEventListener("click", () => {
    touched = true; draft.color = b.dataset.color; refreshPreview();
  }));
  $("#removePhoto").addEventListener("click", () => {
    touched = true; draft.avatar = "🐪"; draft.avatarType = "emoji"; refreshPreview();
  });
  $("#profilePhoto").addEventListener("change", async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    touched = true;
    try {
      draft.avatar = await photoToAvatar(file);
      draft.avatarType = "photo";
      refreshPreview();
      toast("أصبحت صورتك جاهزة 📷");
    } catch { toast("لم نستطع قراءة هذه الصورة، جرّب صورة أخرى"); }
    e.target.value = "";
  });
  $("#saveProfile").addEventListener("click", () => {
    draft.name = cleanProfileName($("#profileName").value);
    if (draft.name.length < 2) { toast("اكتب اسمك أولًا"); $("#profileName").focus(); return; }
    profile = normalizeProfile({ ...draft, updatedAt: Date.now() });
    saveProfileLocal();
    updateProfileChip();
    syncProfile();
    toast("تم حفظ ملفك يا " + profile.name + " ✅");
    const go = pendingIntent;
    pendingIntent = null;
    if (go?.room) openRoom(go.room);
    else if (go?.tournament) openTournament(go.tournament);
    else if (go?.solo) renderSoloSetup(go.solo, go.seed || "");
    else renderModes();
  });
  ensureDb().then(async () => {
    const remote = await withTimeout(db.get("profiles/" + db.uid), 8000).catch(() => null);
    if (!remote || touched || !$("#saveProfile")) return;
    const clean = normalizeProfile(remote);
    if (profileComplete(clean) && (clean.updatedAt > profile.updatedAt || !profileComplete(profile))) {
      profile = clean;
      saveProfileLocal();
      updateProfileChip();
      renderProfile();
    }
  }).catch(() => {});
  window.scrollTo({ top: 0 });
  if (!profileComplete(draft)) setTimeout(() => $("#profileName")?.focus(), 60);
}
async function photoToAvatar(file) {
  if (!file.type.startsWith("image/")) throw new Error("not image");
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = url;
    });
    for (const [size, quality] of [[192, 0.72], [144, 0.62], [112, 0.55]]) {
      const canvas = document.createElement("canvas");
      canvas.width = size; canvas.height = size;
      const ctx = canvas.getContext("2d");
      const side = Math.min(img.naturalWidth, img.naturalHeight);
      ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
      const data = canvas.toDataURL("image/jpeg", quality);
      if (data.length <= 48000) return data;
    }
    throw new Error("too large");
  } finally { URL.revokeObjectURL(url); }
}
function renderModes() {
  cleanupTimers(); cleanupRoomCtx(); cleanupTourCtx(); publicOff?.(); publicOff = null; state = null;
  if (!profileComplete(profile)) return renderProfile();
  history.replaceState(null, "", location.pathname);
  const st = profile.stats;
  app.innerHTML = '<section class="hero mode-hero"><div class="eyebrow">HJN · هجن</div>' +
    '<div class="profile-summary">' + avatarHtml(profile, "lg") + '<div><b>أهلًا، ' + esc(profile.name) + '</b>' +
    '<small>' + (st.games ? st.games + ' لعبة · ' + st.wins + ' فوز · ' + formatPoints(st.totalScore) + ' نقطة' : 'ملفك جاهز، اختر كيف تلعب') + '</small></div>' +
    '<button class="ghost" id="editProfile" type="button">تعديل الملف</button><button class="ghost" id="openHistory" type="button">📜 السجل</button>' +
    '<button class="ghost" id="dailyChallenge" type="button">📅 تحدي اليوم</button></div>' +
    stepsHtml(2) + '<h1>كيف تريد أن تلعب؟</h1><p>اختر طريقة اللعب، ثم اضبط إعداداتها كما تحب.</p></section>' +
    '<section class="mode-grid">' +
    '<button class="mode-card" type="button" data-mode="room"><span class="mode-icon">👥</span><h2>غرفة</h2><p>العب مع أصدقائك في نفس الوقت، واختر عدة ألعاب للغرفة الواحدة.</p><b>إنشاء أو انضمام ←</b></button>' +
    '<button class="mode-card" type="button" data-mode="tournament"><span class="mode-icon">🏆</span><h2>بطولة</h2><p>مواجهات إقصائية بين اللاعبين، والفائز يتأهل حتى النهائي.</p><b>إنشاء أو انضمام ←</b></button>' +
    '<button class="mode-card" type="button" data-mode="solo"><span class="mode-icon">🎮</span><h2>فردي</h2><p>العب وحدك أو مع لاعبين على نفس الجهاز، وتحدَّ أصدقاءك برابط.</p><b>اختر ألعابك ←</b></button>' +
    '</section>';
  $("#editProfile").addEventListener("click", () => renderProfile());
  $("#openHistory").addEventListener("click", () => renderHistory());
  $("#dailyChallenge").addEventListener("click", () => {
    const d = new Date(), seed = "daily-" + d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
    renderSoloSetup([GAMES[hashSeed(seed) % GAMES.length].id], seed);
    toast("📅 تحدي اليوم: نفس اللعبة والأسئلة طوال اليوم");
  });
  app.querySelectorAll("[data-mode]").forEach(b => b.addEventListener("click", () => {
    if (b.dataset.mode === "room") renderActionChoice("room");
    else if (b.dataset.mode === "tournament") renderActionChoice("tournament");
    else renderSoloSetup();
  }));
  window.scrollTo({ top: 0 });
}
function renderActionChoice(mode) {
  cleanupTimers(); state = null;
  if (!profileComplete(profile)) return renderProfile();
  const isRoom = mode === "room";
  app.innerHTML = '<section class="panel online-panel">' + stepsHtml(3) +
    '<button class="ghost" id="backModes" type="button">→ طريقة اللعب</button>' +
    '<h2>' + (isRoom ? "👥 غرفة مع الأصدقاء" : "🏆 بطولة") + '</h2><p class="muted">ماذا تريد أن تفعل؟</p>' +
    '<div class="mode-grid action-grid">' +
    '<button class="mode-card" type="button" id="chooseCreate"><span class="mode-icon">✨</span><h2>إنشاء ' + (isRoom ? "غرفة" : "بطولة") + '</h2><p>اختر الألعاب والنقاط وجولة المخاطرة، ثم ادعُ أصدقاءك بالرابط.</p><b>ابدأ الإنشاء ←</b></button>' +
    '<button class="mode-card" type="button" id="chooseJoin"><span class="mode-icon">🔑</span><h2>انضمام</h2><p>أدخل الرمز الذي أرسله لك المضيف' + (isRoom ? "، أو اختر غرفة عامة" : "") + '.</p><b>ادخل بالرمز ←</b></button></div></section>';
  $("#backModes").addEventListener("click", renderModes);
  $("#chooseCreate").addEventListener("click", () => isRoom ? renderRoomSetup("create") : renderTournamentSetup("create"));
  $("#chooseJoin").addEventListener("click", () => isRoom ? renderRoomSetup("join") : renderTournamentSetup("join"));
  window.scrollTo({ top: 0 });
}
function scoreSettingsHtml(prefix, raw) {
  const v = normalizeScoreSettings(raw);
  const num = (id, label, val, hint) => '<label>' + label + ' <input id="' + prefix + id + '" type="number" step="any" inputmode="decimal" value="' + formatPoints(val) + '" style="width:110px"><small class="muted"> ' + hint + '</small></label>';
  return '<div class="setup-box score-settings"><h3>⭐ النقاط والمخاطرة</h3>' +
    '<p class="muted">النقاط الابتدائية 0 افتراضيًا. يمكنك جعل أي قيمة عشرية أو سالبة، ويمكن أن تنزل نقاط اللاعب تحت الصفر.</p><div class="row">' +
    num("StartScore", "النقاط الابتدائية", v.startScore, "") +
    num("CorrectPoints", "نقاط الإجابة الصحيحة", v.correctPoints, "") +
    num("WrongPoints", "نقاط الإجابة الخاطئة", v.wrongPoints, "مثال: -25 أو -12.5") +
    '</div><div class="row" style="margin-top:10px"><label class="chip"><input type="checkbox" id="' + prefix + 'Risk" style="width:auto"' + (v.riskEnabled ? " checked" : "") + '> 🎲 جولة مخاطرة في النهاية</label>' +
    num("RiskMax", "أقصى رهان", v.riskMax, "0 = بلا حد") + '</div>' +
    '<p class="muted">في جولة المخاطرة يختار كل لاعب رهانه: الإجابة الصحيحة تضيف الرهان، والخاطئة تخصمه.</p></div>';
}
function readScoreSettings(prefix) {
  return normalizeScoreSettings({
    startScore: $("#" + prefix + "StartScore")?.value,
    correctPoints: $("#" + prefix + "CorrectPoints")?.value,
    wrongPoints: $("#" + prefix + "WrongPoints")?.value,
    riskEnabled: $("#" + prefix + "Risk")?.checked === true,
    riskMax: $("#" + prefix + "RiskMax")?.value
  });
}
function scoreSettingsSummary(raw) {
  const v = normalizeScoreSettings(raw);
  return "النقاط الابتدائية: <b>" + formatPoints(v.startScore) + "</b> · الصحيحة: <b>" + formatPoints(v.correctPoints) + "</b> · الخاطئة: <b>" + formatPoints(v.wrongPoints) + "</b>" +
    (v.riskEnabled ? " · 🎲 جولة مخاطرة في النهاية" + (v.riskMax ? " (أقصى رهان " + formatPoints(v.riskMax) + ")" : "") : "");
}
function renderRoomSetup(action = "create") {
  cleanupTimers(); state = null;
  if (!profileComplete(profile)) return renderProfile();
  const create = action !== "join";
  app.innerHTML = '<section class="panel online-panel">' + stepsHtml(4) +
    '<button class="ghost" id="backAction" type="button">→ إنشاء أو انضمام</button>' +
    (create
      ? '<h2>✨ إنشاء غرفة</h2><p class="muted">اختر عدة ألعاب واضبط النقاط كما تحب، ثم شارك الرابط مع أصدقائك. تستطيع تعديل كل الإعدادات لاحقًا في الغرفة وبين الجولات.</p>' +
        '<div class="setup-box"><div class="field"><label for="rname">اسم الغرفة</label><input id="rname" maxlength="30" value="غرفة ' + esc(profile.name) + '"></div>' +
        '<div class="field"><label>اختر الألعاب</label>' + gamePickerHtml("r", store.get("hjn_room_games", [GAMES[0].id])) + '</div>' +
        '<div class="row"><label>أسئلة لكل لعبة <select id="rrounds"><option>3</option><option>5</option><option selected>10</option><option>15</option><option>20</option></select></label>' +
        '<label>أقصى لاعبين <input id="rmax" type="number" min="2" max="50" value="8" style="width:80px"></label>' +
        '<label class="chip"><input type="checkbox" id="rpub" style="width:auto"> غرفة عامة</label></div></div>' +
        scoreSettingsHtml("r", store.get("hjn_room_score", null)) +
        '<div class="row" style="margin-top:14px"><button class="primary big-btn" id="createRoom" type="button">إنشاء الغرفة</button></div>'
      : '<h2>🔑 الانضمام إلى غرفة</h2><p class="muted">أدخل رمز الغرفة، أو اختر واحدة من الغرف العامة.</p>' +
        '<div class="setup-box"><div class="field"><label for="joinCode">رمز الغرفة</label><div class="row"><input id="joinCode" placeholder="مثال: AB12C" maxlength="6" style="text-transform:uppercase"><button class="primary" id="joinRoom" type="button">انضمام</button></div></div>' +
        '<h3>الغرف العامة الآن</h3><div id="pubRooms"><small class="muted">لحظة واحدة…</small></div></div>') +
    '</section>';
  $("#backAction").addEventListener("click", () => renderActionChoice("room"));
  bindRoomSetup(create);
  window.scrollTo({ top: 0 });
}
function renderTournamentSetup(action = "create") {
  cleanupTimers(); state = null;
  if (!profileComplete(profile)) return renderProfile();
  const create = action !== "join";
  app.innerHTML = '<section class="panel online-panel">' + stepsHtml(4) +
    '<button class="ghost" id="backAction" type="button">→ إنشاء أو انضمام</button>' +
    (create
      ? '<h2>✨ إنشاء بطولة</h2><p class="muted">اختر الألعاب والنقاط، ثم ادعُ اللاعبين بالرابط. تستطيع تعديل الإعدادات في ردهة البطولة وبين الأدوار.</p>' +
        '<div class="setup-box"><div class="field"><label for="tname">اسم البطولة</label><input id="tname" maxlength="30" value="بطولة ' + esc(profile.name) + '"></div>' +
        '<div class="field"><label>اختر ألعاب البطولة</label>' + gamePickerHtml("t", store.get("hjn_tour_games", [GAMES[0].id])) + '</div>' +
        '<div class="row"><label>أسئلة لكل لعبة <select id="trounds"><option>3</option><option selected>5</option><option>10</option></select></label>' +
        '<label>أقصى لاعبين <select id="tmax"><option>4</option><option selected>8</option><option>16</option></select></label></div></div>' +
        scoreSettingsHtml("t", store.get("hjn_tour_score", null)) +
        '<div class="row" style="margin-top:14px"><button class="primary big-btn" id="createTour" type="button">إنشاء البطولة</button></div>'
      : '<h2>🔑 الانضمام إلى بطولة</h2><p class="muted">أدخل رمز البطولة الذي أرسله لك المضيف.</p>' +
        '<div class="setup-box"><div class="field"><label for="tourCode">رمز البطولة</label><div class="row"><input id="tourCode" placeholder="مثال: AB12C" maxlength="6" style="text-transform:uppercase"><button class="primary" id="joinTour" type="button">انضمام</button></div></div>' +
        '<p class="muted">كل مواجهة تفتح غرفة لعب بين لاعبين، والفائز يتأهل تلقائيًا حتى النهائي وإعلان البطل.</p></div>') +
    '</section>';
  $("#backAction").addEventListener("click", () => renderActionChoice("tournament"));
  bindTournamentSetup(create);
  window.scrollTo({ top: 0 });
}
function renderHome() {
  if (profileComplete(profile)) renderModes();
  else renderProfile();
}

function renderSoloSetup(gameIds = null, presetSeed = "") {
  cleanupTimers(); state = null;
  if (!profileComplete(profile)) return renderProfile({ solo: gameIds, seed: presetSeed });
  const selected = Array.isArray(gameIds) && gameIds.length ? gameIds.filter(id => gameById[id])
    : typeof gameIds === "string" && gameById[gameIds] ? [gameIds]
    : store.get("hjn_solo_games", [GAMES[0].id]);
  const names = store.get("hjn_players", ["اللاعب 2", "اللاعب 3", "اللاعب 4"]);
  app.innerHTML = '<section class="panel online-panel">' + stepsHtml(3, true) +
    '<button class="ghost" id="backModes" type="button">→ طريقة اللعب</button>' +
    '<h2>🎮 لعب فردي</h2><p class="muted">اختر لعبة أو عدة ألعاب تُلعب بالترتيب، واضبط عدد الأسئلة واللاعبين على هذا الجهاز.</p>' +
    '<div class="field"><label>اختر الألعاب</label>' + gamePickerHtml("s", selected.length ? selected : [GAMES[0].id]) + '</div>' +
    '<div class="row"><label>أسئلة لكل لعبة <select id="srounds"><option>3</option><option>5</option><option selected>10</option><option>15</option><option>20</option></select></label>' +
    '<label>اللاعبون على هذا الجهاز <select id="pcount"><option value="1">أنا فقط</option><option value="2">لاعبان</option><option value="3">3 لاعبين</option><option value="4">4 لاعبين</option></select></label>' +
    '<label>سرعة الوقت <select id="speed"><option value="1.5">مريحة</option><option value="1" selected>عادية</option><option value="0.7">سريعة</option></select></label>' +
    '<button id="randomGame" type="button">🎲 اختر لي لعبة</button></div>' +
    '<div class="field" id="extraPlayers" hidden><label>أسماء اللاعبين الآخرين</label><div class="players">' +
    names.map((n, i) => '<input data-player="' + i + '" maxlength="20" value="' + esc(n) + '" aria-label="اسم اللاعب ' + (i + 2) + '">').join("") + '</div></div>' +
    '<p class="muted">أنت اللاعب الأول: ' + playerLabel(profile) + '</p>' + scoreSettingsHtml("s", store.get("hjn_solo_score", null)) +
    '<div class="row"><button class="primary big-btn" id="start" type="button">ابدأ اللعب</button>' +
    '<button id="challenge" type="button">🔗 نسخ رابط تحدي بنفس الأسئلة</button></div></section>';
  $("#backModes").addEventListener("click", renderModes);
  $("#srounds").value = String(store.get("hjn_solo_rounds", 10));
  bindGamePicker("s", "srounds", (ids, per) => { store.set("hjn_solo_games", ids); store.set("hjn_solo_rounds", per); });
  $("#pcount").addEventListener("change", e => { $("#extraPlayers").hidden = e.target.value === "1"; });
  $("#randomGame").addEventListener("click", () => renderSoloSetup([GAMES[Math.floor(Math.random() * GAMES.length)].id]));
  const seed = presetSeed || Math.random().toString(36).slice(2, 9);
  $("#challenge").addEventListener("click", async () => {
    const ids = pickedGameIds("s");
    const url = location.origin + location.pathname + "?games=" + ids.join(",") + "&seed=" + encodeURIComponent(seed);
    try { await navigator.clipboard.writeText(url); toast("تم نسخ رابط التحدي"); }
    catch { prompt("انسخ رابط التحدي:", url); }
  });
  $("#start").addEventListener("click", () => {
    const ids = pickedGameIds("s");
    if (!ids.length) return toast("اختر لعبة واحدة على الأقل");
    const count = Number($("#pcount").value);
    const extraNames = [...app.querySelectorAll("[data-player]")].map((el, i) => el.value.trim() || "اللاعب " + (i + 2));
    store.set("hjn_players", extraNames);
    const players = [{ name: profile.name, avatar: profile.avatar, color: profile.color },
      ...extraNames.slice(0, count - 1).map((name, i) => ({ name, avatar: PROFILE_EMOJIS[(i + 1) % PROFILE_EMOJIS.length], color: PROFILE_COLORS[(i + 1) % PROFILE_COLORS.length] }))];
    startGame(ids[0], {
      playlist: ids.map(gameId => ({ gameId, rounds: Number($("#srounds").value) })),
      rounds: ids.length * Number($("#srounds").value),
      players, speed: Number($("#speed").value), seed, scoreSettings: readScoreSettings("s")
    });
    store.set("hjn_solo_score", readScoreSettings("s"));
  });
  window.scrollTo({ top: 0 });
}
function renderSetup(gameId, presetSeed = "") { renderSoloSetup(gameId, presetSeed); }

function playlistFor(gameId, opts = {}) {
  const per = opts.roundsPerGame || opts.rounds || 10;
  const list = normalizePlaylist(opts.playlist || opts.gameIds || gameId, GAMES.map(g => g.id), gameId, per);
  return list.length ? list : [{ gameId: GAMES[0].id, rounds: Math.min(20, Math.max(1, Number(per) || 10)) }];
}
function setupSegment() {
  const seg = state.playlist[state.segment];
  state.game = gameById[seg.gameId];
  state.rounds = seg.rounds;
  state.round = 0;
  state.rng = makeRng(hashSeed(seg.gameId + ":" + state.seed + ":" + state.segment));
  const deckSize = Math.max(seg.rounds * 3, 60);
  state.deck = shuffled(state.rng, Array.from({ length: deckSize }, (_, i) => i));
  state.usedWords = new Set();
}
function startGame(gameId, opts) {
  const scoreSettings = normalizeScoreSettings(opts.scoreSettings || opts);
  const playlist = playlistFor(gameId, opts);
  if (scoreSettings.riskEnabled && !playlist.some(x => x.risk)) playlist.push({ gameId: "auction", rounds: 1, risk: true });
  state = {
    game: null, rng: null, deck: [], round: 0, rounds: playlist[0].rounds, speed: opts.speed || 1, seed: opts.seed,
    playlist, segment: 0, globalRound: 0, totalRounds: playlistTotal(playlist),
    players: opts.players.map(pl => { const o = pl && typeof pl === 'object' ? pl : { name: pl }; return { name: o.name || 'لاعب', avatar: o.avatar || '', color: o.color || '', score: parsePoints(opts.scores?.[o.name] ?? scoreSettings.startScore, scoreSettings.startScore), correct: 0, streak: 0 }; }), statsRecorded: false, scoreSettings,
    current: null, deadline: 0, duration: 0, answered: true, usedWords: new Set(), bid: 0,
    online: opts.online || null, meIndex: opts.meIndex || 0, blocked: new Set(opts.blocked || []), sessionSeen: new Set(), answerLog: []
  };
  setupSegment();
  nextRound();
}

function currentPlayer() { return state.online ? state.players[state.meIndex] : state.players[state.globalRound % state.players.length]; }

function hudHtml() {
  const p = currentPlayer();
  return '<div class="hud">' + (state.playlist.length > 1 ? '<span class="pill">اللعبة <b>' + (state.segment + 1) + ' / ' + state.playlist.length + '</b></span>' : '') +
    '<span class="pill">السؤال <b>' + (state.round + 1) + ' / ' + state.rounds + '</b></span>' +
    '<span class="pill">الدور: ' + playerLabel(p) + '</span>' +
    '<span class="pill">النقاط: <b>' + formatPoints(p.score) + '</b></span>' + (state.playlist[state.segment]?.risk ? '<span class="pill">🎲 جولة مخاطرة</span>' : '') +
    '<span class="pill">الوقت: <b id="timerText">–</b></span></div>' +
    '<div class="timerwrap"><div class="timerbar" id="timerBar"></div></div>';
}

function isLastQuestion() { return state.segment === state.playlist.length - 1 && state.round + 1 >= state.rounds; }
function advanceQuestion() { state.round++; state.globalRound++; nextRound(); }
function nextRound() {
  cleanupTimers();
  if (state.round >= state.rounds) {
    if (state.segment + 1 < state.playlist.length) {
      state.segment++;
      setupSegment();
      toast(state.playlist[state.segment]?.risk ? "🎲 جولة المخاطرة" : "اللعبة التالية: " + state.game.title);
    } else return renderResult();
  }
  let q = null;
  for (let attempt = 0; attempt < 80 && !q; attempt++) {
    const idx = state.deck[(state.round + attempt * 7) % state.deck.length] + attempt * 131;
    let cand;
    try { cand = state.game.make(state.rng, idx); } catch { cand = null; }
    if (!cand) continue;
    const fp = questionFingerprint(state.game.id, cand);
    if (state.sessionSeen.has(fp)) continue;
    if (!state.online && seenRecent(currentPlayer().name, state.game.id).includes(fp)) continue;
    if (state.online && state.blocked.has(fp)) continue;
    q = cand; q._fp = fp;
  }
  if (!q) q = { type: "choice", prompt: "سؤال احتياطي " + (state.round + 1) + ": ما عاصمة عُمان؟", answer: "مسقط", choices: ["مسقط", "الرياض", "الدوحة", "الكويت"], explain: "مسقط عاصمة عُمان.", _fp: "fallback:" + state.seed + ":" + state.round };
  state.sessionSeen.add(q._fp);
  recordSeen(currentPlayer().name, state.game.id, q._fp);
  state.current = q;
  state.answered = false;
  state.bid = 0;
  state.duration = Math.round((q.time || state.game.time || 20) * state.speed * 1000);
  renderQuestion();
}

function startTimer(onTimeout) {
  cleanupTimers();
  state.deadline = performance.now() + state.duration;
  const tick = () => {
    const left = Math.max(0, state.deadline - performance.now());
    const t = $("#timerText"), bar = $("#timerBar");
    if (t) t.textContent = Math.ceil(left / 1000) + " ث";
    if (bar) {
      bar.style.width = (state.duration ? left / state.duration * 100 : 0) + "%";
      bar.classList.toggle("low", left < 4000);
    }
    if (left <= 0) { cleanupTimers(); onTimeout(); }
  };
  tick();
  timerId = setInterval(tick, 100);
}
document.addEventListener("visibilitychange", () => {
  if (!state || state.answered) return;
  if (document.hidden) { state.pausedLeft = Math.max(0, state.deadline - performance.now()); clearInterval(timerId); timerId = 0; }
  else if (state.pausedLeft != null) {
    state.deadline = performance.now() + state.pausedLeft;
    state.pausedLeft = null;
    const left = state.deadline - performance.now();
    state.duration = Math.max(state.duration, left);
    timerId = setInterval(() => {
      const l = Math.max(0, state.deadline - performance.now());
      const t = $("#timerText"), bar = $("#timerBar");
      if (t) t.textContent = Math.ceil(l / 1000) + " ث";
      if (bar) bar.style.width = (l / state.duration * 100) + "%";
      if (l <= 0) { cleanupTimers(); finish(false, "انتهى الوقت"); }
    }, 100);
  }
});

function shell(inner) {
  app.innerHTML = '<section class="panel">' + hudHtml() +
    '<p class="qtitle">' + state.game.icon + ' ' + esc(state.game.title) + '</p>' + inner +
    '<div class="row"><button class="ghost" id="quit" type="button">إنهاء والعودة</button></div></section>';
  $("#quit").addEventListener("click", () => { if (state?.online) leaveRoom(true); else renderHome(); });
}

function renderQuestion() {
  const q = state.current;
  if (q.type === "choice") return renderChoice(q);
  if (q.type === "text" || q.type === "chain") return renderText(q);
  if (q.type === "memory") return renderMemory(q);
  if (q.type === "draw") return renderDraw(q);
  if (q.type === "dna") return renderDna(q);
  if (q.type === "words") return renderWords(q);
  if (q.type === "reaction") return renderReaction(q);
  if (q.type === "race") return renderRace(q);
  if (q.type === "auction") return renderAuction(q);
  renderChoice(q);
}

function choicesHtml(q) {
  return '<div class="choices">' + q.choices.map(c =>
    '<button class="choice" type="button" data-choice="' + esc(c) + '">' + esc(c) + '</button>').join("") + '</div>';
}
function bindChoices(q) {
  app.querySelectorAll("[data-choice]").forEach(b => b.addEventListener("click", () => {
    if (state.answered) return;
    finish(norm(b.dataset.choice) === norm(q.answer), b.dataset.choice, b);
  }));
}
function renderChoice(q) {
  shell('<div class="prompt">' + esc(q.prompt) + '</div>' + (q.sub ? '<p class="sub">' + esc(q.sub) + '</p>' : '') + choicesHtml(q) + '<div id="feedback"></div>');
  bindChoices(q);
  startTimer(() => finish(false, "انتهى الوقت"));
}
function renderText(q) {
  shell('<div class="prompt">' + esc(q.prompt) + '</div>' + (q.sub ? '<p class="sub">' + esc(q.sub) + '</p>' : '') +
    '<form class="answerbox" id="answerForm"><input id="answerInput" autocomplete="off" placeholder="اكتب إجابتك هنا" aria-label="إجابتك">' +
    '<button class="primary" type="submit">تأكيد</button></form><div id="feedback"></div>');
  const input = $("#answerInput"); input.focus();
  $("#answerForm").addEventListener("submit", e => {
    e.preventDefault();
    if (state.answered) return;
    const v = input.value.trim();
    if (!v) return toast("اكتب إجابة أولًا");
    let ok;
    if (q.type === "chain") {
      ok = norm(v).startsWith(norm(q.letter)) && [...norm(v).replace(/ /g, "")].length >= 3 && !state.usedWords.has(norm(v));
      if (ok) state.usedWords.add(norm(v));
    } else {
      ok = (q.accept || [q.answer]).some(a => norm(a) === norm(v));
    }
    finish(ok, v);
  });
  startTimer(() => finish(false, "انتهى الوقت"));
}
function renderMemory(q) {
  shell('<div class="prompt">' + esc(q.prompt) + '</div><div class="memory">' + q.seq.map(e => '<span>' + e + '</span>').join("") + '</div>' +
    '<p class="sub">ستختفي الرموز بعد لحظات، ثم اختر رمزًا رأيته.</p><div id="feedback"></div>');
  state.duration = 4200;
  startTimer(() => {
    if (state.answered) return;
    state.duration = Math.round(15000 * state.speed);
    shell('<div class="prompt">أي رمز رأيته قبل قليل؟</div>' + choicesHtml(q) + '<div id="feedback"></div>');
    bindChoices(q);
    startTimer(() => finish(false, "انتهى الوقت"));
  });
}
function renderDraw(q) {
  const solo = state.players.length === 1;
  shell('<div class="prompt">ارسم الكلمة السرية</div>' +
    '<p class="sub">' + (solo ? 'ارسم الكلمة ثم اضغط انتهيت لتخمن من الخيارات.' : 'الرسام فقط يضغط إظهار الكلمة، ثم يرسم، وبعدها يخمن اللاعب التالي.') + '</p>' +
    '<div class="row"><button id="revealWord" type="button">👁 إظهار الكلمة للرسام</button><b id="secretWord" class="hidden"></b></div>' +
    '<canvas class="draw" id="canvas" width="900" height="520" aria-label="لوحة الرسم"></canvas>' +
    '<div class="row"><button id="clearCanvas" type="button">مسح الرسم</button><button class="primary" id="doneDraw" type="button">انتهيت من الرسم</button></div><div id="feedback"></div>');
  const canvas = $("#canvas"), ctx = canvas.getContext("2d");
  ctx.lineWidth = 7; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = "#2b2115";
  let drawing = false, last = null, strokes = 0;
  const pos = e => {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * canvas.width / r.width, y: (e.clientY - r.top) * canvas.height / r.height };
  };
  canvas.addEventListener("pointerdown", e => { drawing = true; last = pos(e); canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener("pointermove", e => {
    if (!drawing) return;
    const p = pos(e);
    ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(p.x, p.y); ctx.stroke();
    last = p; strokes++;
  });
  const stop = () => { drawing = false; };
  canvas.addEventListener("pointerup", stop);
  canvas.addEventListener("pointercancel", stop);
  $("#clearCanvas").addEventListener("click", () => { ctx.clearRect(0, 0, canvas.width, canvas.height); strokes = 0; });
  $("#revealWord").addEventListener("click", () => {
    const el = $("#secretWord");
    el.textContent = q.word; el.classList.remove("hidden");
    phaseTimeout = setTimeout(() => { el.classList.add("hidden"); el.textContent = ""; }, 3500);
  });
  $("#doneDraw").addEventListener("click", () => {
    if (strokes < 3) return toast("ارسم شيئًا أولًا");
    cleanupTimers();
    const img = canvas.toDataURL("image/png");
    state.duration = Math.round(20000 * state.speed);
    shell('<div class="prompt">ما الذي رُسم؟</div><img alt="رسم اللاعب" src="' + img + '" style="width:100%;border-radius:18px;background:#fff8ec">' +
      choicesHtml(q) + '<div id="feedback"></div>');
    bindChoices(q);
    startTimer(() => finish(false, "انتهى الوقت"));
  });
  startTimer(() => finish(false, "انتهى وقت الرسم"));
}
function renderDna(q) {
  shell('<div class="prompt">' + esc(q.prompt) + '</div><p class="sub">' + esc(q.sub) + '</p>' +
    '<form id="dnaForm">' + q.cats.map((c, i) =>
      '<div class="field"><label>' + esc(c) + '</label><input data-dna="' + i + '" autocomplete="off" placeholder="كلمة تبدأ بـ' + esc(q.letter) + '"></div>').join("") +
    '<button class="primary" type="submit">تأكيد الإجابات</button></form><div id="feedback"></div>');
  const submit = () => {
    if (state.answered) return;
    const vals = [...app.querySelectorAll("[data-dna]")].map(el => el.value.trim());
    const seen = new Set();
    let hits = 0;
    for (const v of vals) {
      if (v && norm(v).startsWith(norm(q.letter)) && [...norm(v)].length >= 2 && !seen.has(norm(v))) { hits++; seen.add(norm(v)); }
    }
    finish(hits > 0, vals.filter(Boolean).join("، ") || "بدون إجابة", null, hits * 40);
  };
  $("#dnaForm").addEventListener("submit", e => { e.preventDefault(); submit(); });
  startTimer(submit);
}
function renderWords(q) {
  shell('<div class="prompt">' + esc(q.prompt) + '</div><p class="sub">' + esc(q.sub) + '</p>' +
    '<form id="wordsForm"><div class="field"><textarea id="wordsInput" rows="4" placeholder="مثال: كلمة كلمة كلمة"></textarea></div>' +
    '<button class="primary" type="submit">تأكيد</button></form><div id="feedback"></div>');
  const submit = () => {
    if (state.answered) return;
    const vals = $("#wordsInput").value.split(/[\s،,؛]+/).map(s => s.trim()).filter(Boolean);
    const seen = new Set(); let hits = 0;
    for (const v of vals) if (!seen.has(norm(v)) && q.test(v)) { hits++; seen.add(norm(v)); }
    finish(hits > 0, hits + " كلمة مطابقة", null, Math.min(hits, 10) * 25);
  };
  $("#wordsForm").addEventListener("submit", e => { e.preventDefault(); submit(); });
  startTimer(submit);
}
function renderReaction(q) {
  shell('<div class="prompt">سرعة رد الفعل</div><p class="sub">' + esc(q.sub) + '</p>' +
    '<button class="reaction" id="reactBtn" type="button">انتظر الأخضر…</button><div id="feedback"></div>');
  const btn = $("#reactBtn");
  const wait = 1200 + state.rng() * 2800;
  let readyAt = 0;
  phaseTimeout = setTimeout(() => {
    if (state.answered) return;
    btn.classList.add("ready"); btn.textContent = "اضغط الآن!";
    readyAt = performance.now();
    state.duration = 5000; startTimer(() => finish(false, "تأخرت كثيرًا"));
  }, wait);
  btn.addEventListener("click", () => {
    if (state.answered) return;
    if (!readyAt) return finish(false, "ضغطت مبكرًا");
    const ms = Math.round(performance.now() - readyAt);
    const pts = ms < 250 ? 200 : ms < 400 ? 150 : ms < 650 ? 110 : ms < 1000 ? 70 : 40;
    finish(true, ms + " مللي ثانية", null, pts);
  });
}
function renderRace(q) {
  shell('<div class="prompt">' + esc(q.prompt) + '</div><p class="sub">اختر هجنك، ثم اضغط زر التشجيع أثناء السباق لتمنحه دفعة. الإفراط في الضغط يتعبه.</p>' +
    '<div class="choices">' + q.racers.map((r, i) => '<button class="choice" type="button" data-camel="' + i + '">🐪 ' + esc(r) + '</button>').join("") + '</div><div id="feedback"></div>');
  app.querySelectorAll("[data-camel]").forEach(b => b.addEventListener("click", () => runRace(q, Number(b.dataset.camel))));
  startTimer(() => { if (!state.answered) runRace(q, 0); });
}
function runRace(q, chosen) {
  if (state.answered) return;
  cleanupTimers();
  state.duration = 20000;
  shell('<div class="prompt">انطلق السباق!</div><p class="sub">هجنك: <b>' + esc(q.racers[chosen]) + '</b>. اضغط تشجيع بذكاء.</p>' +
    '<div class="race">' + q.racers.map((r, i) =>
      '<div class="lane"><small>' + esc(r) + (i === chosen ? ' ⭐' : '') + '</small><div class="finish"></div><span id="camel' + i + '" style="inset-inline-start:0">🐪</span></div>').join("") + '</div>' +
    '<button class="primary" id="boost" type="button">📣 شجع هجنك</button><div id="feedback"></div>');
  const posArr = q.racers.map(() => 0);
  const speedArr = q.racers.map(() => 0.55 + state.rng() * 0.5);
  let boost = 0, boosts = 0, lastT = performance.now(), done = false;
  $("#boost").addEventListener("click", () => { boosts++; boost = boosts > 14 ? -0.25 : 0.55; });
  const step = now => {
    if (done || state.answered) return;
    const dt = Math.min(50, now - lastT) / 1000; lastT = now;
    boost *= 0.92;
    for (let i = 0; i < posArr.length; i++) {
      posArr[i] += (speedArr[i] + (i === chosen ? boost : 0) + (state.rng() - 0.5) * 0.25) * dt * 14;
      const el = document.getElementById("camel" + i);
      if (el) el.style.insetInlineStart = Math.min(92, posArr[i]) + "%";
    }
    if (Math.max(...posArr) >= 92) {
      done = true;
      const order = posArr.map((p, i) => [p, i]).sort((a, b) => b[0] - a[0]);
      const place = order.findIndex(([, i]) => i === chosen) + 1;
      const pts = [220, 160, 120, 80, 50, 30][place - 1] || 30;
      q.answer = q.racers[order[0][1]];
      q.explain = "الفائز: " + q.answer + ". هجنك " + q.racers[chosen] + " حل في المركز " + place + ".";
      finish(place <= 3, "المركز " + place, null, pts);
      return;
    }
    rafId = requestAnimationFrame(step);
  };
  rafId = requestAnimationFrame(step);
  phaseTimeout = setTimeout(() => {
    if (done || state.answered) return;
    done = true;
    const order = posArr.map((p, i) => [p, i]).sort((a, b) => b[0] - a[0]);
    const place = order.findIndex(([, i]) => i === chosen) + 1;
    q.answer = q.racers[order[0][1]];
    q.explain = "انتهى وقت السباق. المتصدر: " + q.answer + "، ومركز هجنك " + place + ".";
    finish(place <= 3, "المركز " + place, null, [220,160,120,80,50,30][place - 1] || 30);
  }, 18000);
}
function renderAuction(q) {
  const isRisk = !!state.playlist[state.segment]?.risk;
  const max = state.scoreSettings?.riskMax || 0;
  const presets = isRisk ? [10, 50, 100, 250].filter(v => !max || v <= max) : [50, 100, 200, 300];
  shell('<div class="prompt">' + (isRisk ? "🎲 جولة المخاطرة: كم تراهن؟" : "كم تراهن؟") + '</div><p class="sub">' +
    (isRisk ? "اختر رهانك بنفسك، ويمكن أن يكون عشريًا" + (max ? " حتى " + formatPoints(max) + " نقطة" : " بلا حد") + ". ثم يظهر سؤال صح أم خطأ: الصحيحة تضيف رهانك، والخاطئة تخصمه، حتى لو نزلت تحت الصفر."
      : "اختر رهانك أولًا، ثم سيظهر سؤال صح أم خطأ. الصح يضيف ضعف الرهان، والخطأ يخصم الرهان.") + '</p>' +
    '<div class="choices">' + presets.map(v => '<button class="choice" type="button" data-bid="' + v + '">' + formatPoints(v) + ' نقطة</button>').join("") + '</div>' +
    '<form class="answerbox" id="bidForm"><input id="bidInput" type="number" step="any" min="0" inputmode="decimal" placeholder="رهانك بنفسك، مثال: 37.5" aria-label="قيمة الرهان">' +
    '<button class="primary" type="submit">راهن بهذا المبلغ</button></form><div id="feedback"></div>');
  const placeBid = value => {
    let bid = Math.abs(parsePoints(value, 0));
    if (isRisk && max > 0) bid = Math.min(bid, max);
    if (!(bid > 0)) return toast("اكتب رهانًا أكبر من صفر");
    state.bid = bid;
    cleanupTimers();
    state.duration = Math.round(15000 * state.speed);
    shell('<div class="prompt">' + esc(q.prompt) + '</div><p class="sub">رهانك: ' + formatPoints(state.bid) + ' نقطة</p>' + choicesHtml(q) + '<div id="feedback"></div>');
    bindChoices(q);
    startTimer(() => finish(false, "انتهى الوقت"));
  };
  app.querySelectorAll("[data-bid]").forEach(b => b.addEventListener("click", () => placeBid(b.dataset.bid)));
  $("#bidForm").addEventListener("submit", e => { e.preventDefault(); placeBid($("#bidInput").value); });
  startTimer(() => finish(false, "لم تراهن في الوقت"));
}
function finish(ok, given, btn = null, customPts = null) {
  if (!state || state.answered) return;
  state.answered = true;
  cleanupTimers();
  const q = state.current, p = currentPlayer();
  const left = Math.max(0, state.deadline - performance.now());
  const cfg = normalizeScoreSettings(state.scoreSettings);
  const isRisk = !!state.playlist[state.segment]?.risk;
  let pts = 0;
  if (isRisk) pts = riskPoints(ok, state.bid, cfg.riskMax);
  else if (q.type === "auction") pts = ok ? state.bid * 2 : -state.bid;
  else if (customPts != null) pts = ok ? applyPoints(0, customPts * cfg.correctPoints / 100) : cfg.wrongPoints;
  else if (ok) pts = applyPoints(0, cfg.correctPoints + (50 * (state.duration ? Math.min(1, left / state.duration) : 0) + Math.min(50, p.streak * 10)) * Math.abs(cfg.correctPoints) / 100);
  else pts = cfg.wrongPoints;
  p.score = applyPoints(p.score, pts);
  if (ok) { p.correct++; p.streak++; } else p.streak = 0;
  state.answerLog.push({ player: p.name, game: isRisk ? "🎲 جولة المخاطرة" : state.game.title, prompt: q.prompt || q.word || state.game.title,
    given: String(given ?? ""), answer: String(q.answer ?? ""), ok, pts, scoreAfter: p.score });
  beep(ok ? 880 : 220, 0.12);
  app.querySelectorAll("[data-choice]").forEach(b => {
    b.disabled = true;
    if (norm(b.dataset.choice) === norm(q.answer)) b.classList.add("correct");
    else if (btn && b === btn) b.classList.add("wrong");
  });
  const fb = $("#feedback");
  if (fb) {
    fb.innerHTML = '<div class="feedback ' + (ok ? "ok" : "bad") + '"><b>' + playerLabel(p) + ' ' + (ok ? "✅ أحسنت!" : "❌ ليست الإجابة الصحيحة") + '</b>' +
      '<br>إجابتك: ' + esc(given) + '<br>' + esc(q.explain || ("الإجابة الصحيحة: " + q.answer)) +
      '<br>' + (pts >= 0 ? "+" : "") + formatPoints(pts) + ' نقطة · مجموعك الآن ' + formatPoints(p.score) + '</div>' +
      (state.online ? '<p class="sub" id="waitOthers">أُرسلت إجابتك. بانتظار بقية اللاعبين…</p>' : '<button class="primary" id="nextBtn" type="button">' + (isLastQuestion() ? "عرض النتيجة" : state.round + 1 >= state.rounds ? "اللعبة التالية" : "السؤال التالي") + '</button>');
    if (state.online) onlineAfterAnswer(ok, pts);
    else { $("#nextBtn").addEventListener("click", advanceQuestion); $("#nextBtn").focus(); }
  }
  const t = $("#timerText"); if (t) t.textContent = "–";
}

function renderResult() {
  cleanupTimers();
  if (state?.online) return renderOnlineResult();
  const sorted = [...state.players].sort((a, b) => b.score - a.score);
  if (!state.statsRecorded) {
    state.statsRecorded = true;
    const me = state.players[0];
    recordStats({ games: 1, wins: sorted[0] === me ? 1 : 0, totalScore: me.score, bestScore: me.score, correct: me.correct });
    recordHistory({ id: "solo:" + state.seed + ":" + state.totalRounds + ":" + me.score, mode: "solo",
      title: state.playlist.filter(x => !x.risk).map(x => gameById[x.gameId].title).join(" ← "),
      winner: sorted[0].name, myScore: me.score, myCorrect: me.correct, risk: state.playlist.some(x => x.risk),
      players: sorted.map(pl => ({ name: pl.name, score: pl.score, correct: pl.correct })), review: state.answerLog });
  }
  const best = store.get("hjn_best", {});
  const top = sorted[0].score;
  if (!best[state.game.id] || top > best[state.game.id]) { best[state.game.id] = top; store.set("hjn_best", best); }
  const seed = state.seed, gameId = state.playlist[0].gameId;
  const titles = state.playlist.map(x => gameById[x.gameId].icon + " " + gameById[x.gameId].title).join(" ← ");
  app.innerHTML = '<section class="panel"><div class="eyebrow">النتيجة النهائية</div>' +
    '<h2>' + esc(titles) + '</h2>' +
    '<p class="muted">' + (state.players.length > 1 ? "الفائز: <b>" + esc(sorted[0].name) + "</b> بـ" + formatPoints(top) + " نقطة." : "نتيجتك: <b>" + formatPoints(top) + "</b> نقطة، وأجبت صحيحًا عن " + sorted[0].correct + " من " + state.totalRounds + ".") + '</p>' +
    '<div class="scoreboard">' + sorted.map((p, i) =>
      '<div class="scorerow' + (i === 0 ? " winner" : "") + '"><span>' + (i + 1) + '. ' + playerLabel(p) + '</span><b>' + formatPoints(p.score) + ' نقطة · ' + p.correct + ' صحيحة</b></div>').join("") + '</div>' +
    '<div class="row"><button class="primary" id="again" type="button">العب مجددًا</button>' +
    '<button id="shareResult" type="button">🔗 نسخ تحدي بنفس الأسئلة</button>' +
    '<button id="homeBtn" type="button">طريقة اللعب</button><button id="historyBtn2" type="button">📜 السجل</button></div>' + answerReviewHtml(state.answerLog) + '</section>';
  $("#again").addEventListener("click", () => renderSoloSetup(state.playlist.map(x => x.gameId)));
  $("#homeBtn").addEventListener("click", () => renderHome());
  $("#historyBtn2").addEventListener("click", () => renderHistory());
  $("#shareResult").addEventListener("click", async () => {
    const url = location.origin + location.pathname + "?games=" + state.playlist.map(x => x.gameId).join(",") + "&seed=" + encodeURIComponent(seed);
    const text = "تحديتك في " + titles + " على HJN هجن. نتيجتي " + formatPoints(top) + " نقطة، العب نفس الأسئلة: " + url;
    try { await navigator.clipboard.writeText(text); toast("تم نسخ التحدي"); }
    catch { prompt("انسخ التحدي:", text); }
  });
  beep(990, 0.18);
  window.scrollTo({ top: 0 });
}

window.addEventListener("error", () => { cleanupTimers(); });
function questionFingerprint(gameId, q) {
  const raw = gameId + "|" + (q.prompt || "") + "|" + (q.sub || "") + "|" + (q.answer ?? "") + "|" + (q.word || "") + "|" + (q.letter || "") + "|" + (q.seq || []).join(",") + "|" + (q.racers || []).join(",") + "|" + (q.cats || []).join(",");
  let h = 5381;
  for (let i = 0; i < raw.length; i++) h = ((h << 5) + h + raw.charCodeAt(i)) >>> 0;
  return gameId + ":" + h.toString(36) + ":" + raw.length;
}
function seenKey(name, gameId) { return "hjn_seen_" + norm(name || "لاعب") + "_" + gameId; }
function seenRecent(name, gameId) { const a = store.get(seenKey(name, gameId), []); return Array.isArray(a) ? a.slice(-50) : []; }
function recordSeen(name, gameId, fp) {
  const a = store.get(seenKey(name, gameId), []);
  const list = Array.isArray(a) ? a.filter(x => x !== fp) : [];
  list.push(fp);
  store.set(seenKey(name, gameId), list.slice(-300));
}
let db = null;
let roomCtx = null;
let tourCtx = null;
let publicOff = null;
function profileName() { return profile.name || "لاعب"; }
async function ensureDb() {
  if (!db) db = await withTimeout(getDb(), 12000, "حاول مرة أخرى");
  return db;
}
function busy(btn, fn) {
  return async ev => {
    if (btn.disabled) return;
    btn.disabled = true;
    const old = btn.textContent;
    btn.textContent = "لحظة…";
    try { await fn(ev); }
    catch { toast("لم يتم الأمر، حاول مرة أخرى"); }
    finally { btn.disabled = false; btn.textContent = old; }
  };
}

function roomPlaylist(room) {
  return playlistFor(room?.gameId, { gameIds: room?.gameIds, playlist: room?.playlist, roundsPerGame: room?.roundsPerGame || room?.rounds || 10 });
}
function playlistTitles(playlist) { return playlist.map(x => gameById[x.gameId].icon + " " + gameById[x.gameId].title).join(" ← "); }
function gamePickerHtml(prefix, selectedIds) {
  const selected = new Set(selectedIds?.length ? selectedIds : [GAMES[0].id]);
  return '<div class="game-picker" id="' + prefix + 'Games" role="group" aria-label="اختر الألعاب">' +
    GAMES.map(g => '<label class="game-choice"><input type="checkbox" value="' + g.id + '"' + (selected.has(g.id) ? " checked" : "") + '><span>' + g.icon + " " + esc(g.title) + '</span></label>').join("") + '</div>' +
    '<div class="row picker-actions"><button type="button" data-pick-all="' + prefix + '">اختيار الكل</button>' +
    '<button type="button" data-pick-one="' + prefix + '">لعبة واحدة</button>' +
    '<span class="pill" id="' + prefix + 'Summary"></span></div>';
}
function pickedGameIds(prefix) {
  return [...app.querySelectorAll("#" + prefix + "Games input:checked")].map(x => x.value);
}
function bindGamePicker(prefix, roundsId, onChange) {
  const box = $("#" + prefix + "Games");
  if (!box) return;
  const update = changed => {
    let ids = pickedGameIds(prefix);
    if (!ids.length && changed) { changed.checked = true; ids = [changed.value]; toast("اختر لعبة واحدة على الأقل"); }
    const per = Number($("#" + roundsId)?.value || 10);
    const el = $("#" + prefix + "Summary");
    if (el) el.textContent = ids.length + (ids.length === 1 ? " لعبة" : " ألعاب") + " × " + per + " أسئلة = " + ids.length * per + " سؤالًا";
    onChange?.(ids, per);
  };
  box.querySelectorAll("input").forEach(x => x.addEventListener("change", () => update(x)));
  $("#" + roundsId)?.addEventListener("change", () => update());
  app.querySelector('[data-pick-all="' + prefix + '"]')?.addEventListener("click", () => {
    box.querySelectorAll("input").forEach(x => x.checked = true); update();
  });
  app.querySelector('[data-pick-one="' + prefix + '"]')?.addEventListener("click", () => {
    box.querySelectorAll("input").forEach((x, i) => x.checked = i === 0); update();
  });
  update();
}
function bindRoomSetup(create = true) {
  if (create) {
  $("#rrounds").value = String(store.get("hjn_room_rounds", 10));
  bindGamePicker("r", "rrounds", (ids, per) => { store.set("hjn_room_games", ids); store.set("hjn_room_rounds", per); });
  $("#createRoom").addEventListener("click", busy($("#createRoom"), async () => {
    await ensureDb(); syncProfile();
    let code; do code = rid(5); while (await withTimeout(db.get("rooms/" + code), 8000));
    const gameIds = pickedGameIds("r");
    if (!gameIds.length) return toast("اختر لعبة واحدة على الأقل");
    const roundsPerGame = Number($("#rrounds").value);
    const scoreSettings = readScoreSettings("r");
    store.set("hjn_room_score", scoreSettings);
    const room = { hostId: db.uid, name: $("#rname").value.trim() || "غرفة " + profileName(), isPublic: $("#rpub").checked,
      maxPlayers: Math.min(50, Math.max(2, Number($("#rmax").value) || 8)), status: "lobby", createdAt: db.now(),
      gameId: gameIds[0], gameIds, roundsPerGame, rounds: gameIds.length * roundsPerGame, ...scoreSettings,
      players: { [db.uid]: playerRecord(true, scoreSettings.startScore) } };
    await withTimeout(db.set("rooms/" + code, room), 10000);
    if (room.isPublic) await db.set("publicRooms/" + code, publicRecord(code, room)).catch(() => {});
    openRoom(code);
  }));
  } else {
  $("#joinRoom").addEventListener("click", busy($("#joinRoom"), async () => {
    const code = cleanCode($("#joinCode").value);
    if (!code) return toast("أدخل رمز الغرفة");
    await ensureDb();
    const room = await withTimeout(db.get("rooms/" + code), 8000);
    if (!room) return toast("لا توجد غرفة بهذا الرمز");
    openRoom(code);
  }));
  $("#joinCode").addEventListener("keydown", e => { if (e.key === "Enter") $("#joinRoom").click(); });
  ensureDb().then(watchPublic).catch(() => {
    const el = $("#pubRooms"); if (el) el.innerHTML = '<small class="muted">لا توجد غرف عامة الآن.</small>';
  });
  }
}
function bindTournamentSetup(create = true) {
  if (create) {
  $("#trounds").value = String(store.get("hjn_tour_rounds", 5));
  bindGamePicker("t", "trounds", (ids, per) => { store.set("hjn_tour_games", ids); store.set("hjn_tour_rounds", per); });
  $("#createTour").addEventListener("click", busy($("#createTour"), async () => {
    await ensureDb(); syncProfile();
    let code; do code = rid(5); while (await withTimeout(db.get("tournaments/" + code), 8000));
    const gameIds = pickedGameIds("t");
    if (!gameIds.length) return toast("اختر لعبة واحدة على الأقل");
    const roundsPerGame = Number($("#trounds").value);
    const scoreSettings = readScoreSettings("t");
    store.set("hjn_tour_score", scoreSettings);
    await withTimeout(db.set("tournaments/" + code, { hostId: db.uid, name: $("#tname").value.trim() || "بطولة هجن",
      gameId: gameIds[0], gameIds, roundsPerGame, rounds: gameIds.length * roundsPerGame, maxPlayers: Number($("#tmax").value), status: "lobby", createdAt: db.now(), ...scoreSettings,
      players: { [db.uid]: playerRecord(true, scoreSettings.startScore) } }), 10000);
    openTournament(code);
  }));
  } else {
  $("#joinTour").addEventListener("click", busy($("#joinTour"), async () => {
    const code = cleanCode($("#tourCode").value);
    if (!code) return toast("أدخل رمز البطولة");
    await ensureDb();
    const t = await withTimeout(db.get("tournaments/" + code), 8000);
    if (!t) return toast("لا توجد بطولة بهذا الرمز");
    openTournament(code);
  }));
  $("#tourCode").addEventListener("keydown", e => { if (e.key === "Enter") $("#joinTour").click(); });
  }
}
function playerRecord(host = false, startScore = 0) {
  return { name: profileName(), avatar: profile.avatar, color: profile.color, online: true, ready: host, score: parsePoints(startScore, 0), correct: 0, joinedAt: Date.now(), lastSeen: Date.now() };
}
function publicRecord(code, room) {
  const host = room.players?.[room.hostId] || {};
  return { name: room.name, hostName: host.name || "", hostAvatar: host.avatar || "", hostColor: host.color || "", count: Object.keys(room.players || {}).length,
    max: room.maxPlayers, gameId: room.gameId, gameIds: roomPlaylist(room).map(x => x.gameId), ts: Date.now() };
}
function watchPublic() {
  publicOff?.();
  publicOff = db.on("publicRooms", v => {
    const el = $("#pubRooms"); if (!el) return;
    const list = Object.entries(v || {}).filter(([, r]) => Date.now() - (r.ts || 0) < 120000 && r.count < r.max);
    el.innerHTML = list.length ? list.map(([c, r]) =>
      '<div class="scorerow"><span><b>' + esc(r.name) + "</b> (" + esc(c) + ")<br><small>المضيف: " + playerLabel({ name: r.hostName, avatar: r.hostAvatar, color: r.hostColor }) + " · " +
      esc((Array.isArray(r.gameIds) ? r.gameIds.length : Object.keys(r.gameIds || {}).length) > 1 ? ((Array.isArray(r.gameIds) ? r.gameIds.length : Object.keys(r.gameIds || {}).length) + " ألعاب") : (gameById[r.gameId]?.title || "")) + " · " + r.count + "/" + r.max + '</small></span><button type="button" data-pj="' + esc(c) + '">انضمام</button></div>').join("")
      : '<small class="muted">لا توجد غرف عامة الآن. أنشئ واحدة وفعّل «غرفة عامة».</small>';
    el.querySelectorAll("[data-pj]").forEach(b => b.addEventListener("click", () => openRoom(b.dataset.pj)));
  });
}
function cleanupRoomCtx() {
  if (!roomCtx) return;
  roomCtx.off?.(); roomCtx.ansOff?.(); clearInterval(roomCtx.hb); clearTimeout(roomCtx.waitTimer);
  roomCtx = null;
}
function cleanupTourCtx() {
  if (!tourCtx) return;
  tourCtx.off?.(); clearInterval(tourCtx.hb);
  tourCtx = null;
}
async function openRoom(code) {
  cleanupTimers(); cleanupTourCtx(); publicOff?.(); publicOff = null;
  if (!profileComplete(profile)) return renderProfile({ room: code });
  app.innerHTML = '<section class="panel"><h2>لحظة واحدة…</h2><p class="muted">نجهز غرفتك.</p></section>';
  try {
    await ensureDb();
    const room = await withTimeout(db.get("rooms/" + code), 10000);
    if (!room) { toast("لا توجد غرفة بهذا الرمز"); return renderHome(); }
    const players = room.players || {};
    if (!players[db.uid]) {
      if (room.tournamentId && room.matchPlayers && !room.matchPlayers[db.uid]) { toast("هذه غرفة مواجهة بطولة للاعبين محددين"); return renderHome(); }
      if (Object.keys(players).length >= (room.maxPlayers || 8)) { toast("الغرفة ممتلئة"); return renderHome(); }
      if (room.status === "playing") { toast("اللعبة بدأت بالفعل، انتظر الجولة التالية"); return renderHome(); }
      await withTimeout(db.set("rooms/" + code + "/players/" + db.uid, playerRecord(false, normalizeScoreSettings(room).startScore)), 10000);
    } else {
      await db.update({ ["rooms/" + code + "/players/" + db.uid + "/online"]: true,
        ["rooms/" + code + "/players/" + db.uid + "/name"]: profileName(),
        ["rooms/" + code + "/players/" + db.uid + "/avatar"]: profile.avatar,
        ["rooms/" + code + "/players/" + db.uid + "/color"]: profile.color,
        ["rooms/" + code + "/players/" + db.uid + "/lastSeen"]: Date.now() }).catch(() => {});
    }
    await db.onDisconnect("rooms/" + code + "/players/" + db.uid + "/online", false).catch(() => {});
    cleanupRoomCtx();
    roomCtx = { code, room: null, sig: "", startedSeed: "", hb: setInterval(() => {
      db.update({ ["rooms/" + code + "/players/" + db.uid + "/lastSeen"]: Date.now(),
        ["rooms/" + code + "/players/" + db.uid + "/online"]: true }).catch(() => {});
    }, 5000) };
    history.replaceState(null, "", location.pathname + "?room=" + code);
    roomCtx.off = db.on("rooms/" + code, r => onRoomUpdate(r));
  } catch {
    toast("لم نجد هذه الغرفة، تأكد من الرمز");
    renderHome();
  }
}
function roomSignature(room) {
  const p = Object.entries(room.players || {}).map(([u, x]) => [u, x.name, x.color || "", String(x.avatar || "").length, x.ready, x.online, x.score, x.correct, x.finishedAt || 0].join(":")).join(",");
  const cfg = normalizeScoreSettings(room);
  return [room.status, room.hostId, roomPlaylist(room).map(x => x.gameId).join(","), room.roundsPerGame || room.rounds, room.maxPlayers, room.name, room.isPublic, cfg.startScore, cfg.correctPoints, cfg.wrongPoints, cfg.riskEnabled, cfg.riskMax, room.play?.seed || "", p].join("|");
}
function onRoomUpdate(room) {
  if (!roomCtx) return;
  if (!room) { toast("أُغلقت الغرفة"); cleanupRoomCtx(); return renderHome(); }
  roomCtx.room = room;
  const me = room.players?.[db.uid];
  if (!me) { toast("تمت إزالتك من الغرفة"); cleanupRoomCtx(); return renderHome(); }
  if (room.status === "playing" && room.play && roomCtx.startedSeed !== room.play.seed) {
    roomCtx.startedSeed = room.play.seed;
    return startOnlineGame(room);
  }
  if (state?.online && state.online.code === roomCtx.code && room.status === "playing" && !state.online.finishedMe) return;
  const sig = roomSignature(room);
  if (sig === roomCtx.sig && room.status !== "finished") return;
  roomCtx.sig = sig;
  const active = document.activeElement;
  if (room.status === "lobby" && room.hostId === db.uid && active?.closest?.(".game-picker, .score-settings, #hostRounds, #hostMax, #hostName, #hostPublic")) {
    clearTimeout(roomCtx.renderTimer);
    roomCtx.renderTimer = setTimeout(() => { if (roomCtx?.room?.status === "lobby" && !state?.online) renderLobby(roomCtx.room); }, 1600);
    return;
  }
  if (state?.online && state.online.finishedMe) return renderOnlineResult();
  renderLobby(room);
}
function renderLobby(room) {
  cleanupTimers();
  const code = roomCtx.code;
  const isHost = room.hostId === db.uid;
  const players = Object.entries(room.players || {}).sort((a, b) => (a[1].joinedAt || 0) - (b[1].joinedAt || 0));
  const readyCount = players.filter(([, p]) => p.ready).length;
  const playlist = roomPlaylist(room);
  const seenGames = {};
  for (const x of playlist) seenGames[x.gameId] = seenRecent(profileName(), x.gameId);
  db.update({ ["rooms/" + code + "/players/" + db.uid + "/seen50"]: seenRecent(profileName(), playlist[0].gameId),
    ["rooms/" + code + "/players/" + db.uid + "/seenGames"]: seenGames }).catch(() => {});
  if (isHost && room.isPublic) db.set("publicRooms/" + code, publicRecord(code, room)).catch(() => {});
  app.innerHTML = '<section class="panel"><div class="eyebrow">غرفة ' + (room.tournamentId ? "مواجهة بطولة" : "") + '</div>' +
    "<h2>" + esc(room.name) + '</h2><p class="muted">شارك الرابط مع أصدقائك، واضغط «أنا جاهز» عندما تستعد.</p>' +
    '<div class="row"><span class="pill">الرمز: <b dir="ltr">' + esc(code) + '</b></span>' +
    '<button id="copyRoom" type="button">🔗 نسخ رابط الدعوة</button>' +
    '<span class="pill">الجاهزون: <b>' + readyCount + "/" + players.length + "</b></span></div>" +
    '<div class="scoreboard">' + players.map(([u, p]) =>
      '<div class="scorerow"><span>' + (p.online ? "🟢" : "⚪") + " " + playerLabel(p) + (u === room.hostId ? " 👑 المضيف" : "") + (u === db.uid ? " (أنت)" : "") +
      "</span><b>" + (p.ready ? "جاهز ✅" : "ينتظر…") + (isHost && u !== db.uid ? ' <button type="button" data-kick="' + esc(u) + '">إزالة</button>' : "") + "</b></div>").join("") + "</div>" +
    (isHost ? '<div class="setup-box"><h3>⚙️ إعدادات المضيف</h3><p class="muted">عدّل ما تريد قبل البدء أو بين الجولات، وستصل التغييرات للجميع.</p>' +
      '<div class="field"><label for="hostName">اسم الغرفة</label><input id="hostName" maxlength="30" value="' + esc(room.name) + '"></div>' +
      '<div class="field"><label>اختر الألعاب</label>' + gamePickerHtml("host", playlist.map(x => x.gameId)) + "</div>" +
      '<div class="row"><label>أسئلة لكل لعبة <select id="hostRounds">' + [3, 5, 10, 15, 20].map(n => '<option' + (n === playlist[0].rounds ? " selected" : "") + ">" + n + "</option>").join("") + "</select></label>" +
      '<label>أقصى لاعبين <input id="hostMax" type="number" min="2" max="50" value="' + room.maxPlayers + '" style="width:80px"></label>' +
      '<label class="chip"><input type="checkbox" id="hostPublic" style="width:auto"' + (room.isPublic ? " checked" : "") + '> غرفة عامة</label></div></div>' +
      scoreSettingsHtml("host", room)
      : '<p class="muted">الألعاب: <b>' + esc(playlistTitles(playlist)) + "</b><br>" + playlist[0].rounds + " أسئلة لكل لعبة · المجموع " + playlistTotal(playlist) + " سؤالًا<br>" + scoreSettingsSummary(room) + "</p>") +
    '<div class="row" style="margin-top:14px">' +
    '<button id="readyBtn" type="button">' + (room.players[db.uid].ready ? "إلغاء الجاهزية" : "أنا جاهز ✅") + "</button>" +
    (isHost ? '<button class="primary" id="startRoom" type="button">ابدأ اللعب للجميع</button>' : '<span class="muted">بانتظار المضيف لبدء اللعب…</span>') +
    '<button id="leaveRoom" type="button">مغادرة الغرفة</button></div>' +
    '<p class="muted">يلعب الجميع الألعاب المختارة بالترتيب، ونفس الأسئلة في نفس الوقت.</p></section>';
  $("#copyRoom").addEventListener("click", async () => {
    const url = location.origin + location.pathname + "?room=" + code;
    try { await navigator.clipboard.writeText(url); toast("تم نسخ رابط الغرفة"); } catch { prompt("انسخ رابط الغرفة:", url); }
  });
  $("#readyBtn").addEventListener("click", busy($("#readyBtn"), async () => {
    await withTimeout(db.set("rooms/" + code + "/players/" + db.uid + "/ready", !room.players[db.uid].ready), 8000);
  }));
  $("#leaveRoom").addEventListener("click", () => leaveRoom(false));
  app.querySelectorAll("[data-kick]").forEach(b => b.addEventListener("click", busy(b, async () => {
    await withTimeout(db.remove("rooms/" + code + "/players/" + b.dataset.kick), 8000);
  })));
  if (isHost) {
    let saveTimer = 0;
    const saveSettings = () => { clearTimeout(saveTimer); saveTimer = setTimeout(saveSettingsNow, 500); };
    const saveSettingsNow = async () => {
      const gameIds = pickedGameIds("host");
      if (!gameIds.length) return;
      const roundsPerGame = Number($("#hostRounds").value);
      const cfg = readScoreSettings("host");
      const updates = { ["rooms/" + code + "/name"]: $("#hostName").value.trim() || room.name,
        ["rooms/" + code + "/isPublic"]: $("#hostPublic").checked,
        ["rooms/" + code + "/gameId"]: gameIds[0],
        ["rooms/" + code + "/gameIds"]: gameIds,
        ["rooms/" + code + "/roundsPerGame"]: roundsPerGame,
        ["rooms/" + code + "/rounds"]: gameIds.length * roundsPerGame,
        ["rooms/" + code + "/maxPlayers"]: Math.min(50, Math.max(2, Number($("#hostMax").value) || 8)) };
      for (const [k, v] of Object.entries(cfg)) updates["rooms/" + code + "/" + k] = v;
      await db.update(updates).catch(() => toast("لم تُحفظ التغييرات، حاول مرة أخرى"));
      if ($("#hostPublic").checked) db.set("publicRooms/" + code, publicRecord(code, { ...room, name: updates["rooms/" + code + "/name"], gameIds, maxPlayers: updates["rooms/" + code + "/maxPlayers"] })).catch(() => {});
      else db.remove("publicRooms/" + code).catch(() => {});
    };
    bindGamePicker("host", "hostRounds", saveSettings);
    ["#hostMax", "#hostName", "#hostPublic", "#hostStartScore", "#hostCorrectPoints", "#hostWrongPoints", "#hostRisk", "#hostRiskMax"].forEach(sel => $(sel)?.addEventListener("change", saveSettings));
    $("#startRoom").addEventListener("click", busy($("#startRoom"), async () => {
      const fresh = await withTimeout(db.get("rooms/" + code), 8000);
      const ps = Object.entries(fresh.players || {}).filter(([, p]) => p.online);
      if (ps.length < 2) return toast("ادعُ لاعبًا آخر أولًا بمشاركة رابط الغرفة");
      const freshPlaylist = roomPlaylist(fresh);
      const blocked = [...new Set(ps.flatMap(([, p]) => [
        ...(Array.isArray(p.seen50) ? p.seen50 : Object.values(p.seen50 || {})),
        ...Object.values(p.seenGames || {}).flatMap(v => Array.isArray(v) ? v : Object.values(v || {}))
      ]))].slice(0, 4000);
      const seed = Date.now().toString(36) + rid(4);
      const cfg = normalizeScoreSettings(fresh);
      const updates = { ["rooms/" + code + "/status"]: "playing",
        ["rooms/" + code + "/play"]: { seed, gameId: freshPlaylist[0].gameId, gameIds: freshPlaylist.map(x => x.gameId),
          roundsPerGame: freshPlaylist[0].rounds, rounds: playlistTotal(freshPlaylist), startedAt: Date.now(), blocked, ...cfg },
        ["rooms/" + code + "/answers"]: null };
      for (const [u] of ps) {
        updates["rooms/" + code + "/players/" + u + "/score"] = cfg.startScore;
        updates["rooms/" + code + "/players/" + u + "/correct"] = 0;
        updates["rooms/" + code + "/players/" + u + "/finishedAt"] = null;
      }
      await withTimeout(db.update(updates), 10000);
      db.remove("publicRooms/" + code).catch(() => {});
    }));
  }
  window.scrollTo({ top: 0 });
}
function startOnlineGame(room) {
  const play = room.play;
  const entries = Object.entries(room.players || {}).sort((a, b) => (a[1].joinedAt || 0) - (b[1].joinedAt || 0));
  const meIndex = Math.max(0, entries.findIndex(([u]) => u === db.uid));
  const playlist = playlistFor(play.gameId, { gameIds: play.gameIds, roundsPerGame: play.roundsPerGame || play.rounds });
  startGame(play.gameId, { playlist, rounds: playlistTotal(playlist), scoreSettings: normalizeScoreSettings(play), players: entries.map(([, p]) => ({ name: p.name, avatar: p.avatar, color: p.color })), speed: 1, seed: play.seed,
    online: { code: roomCtx.code, uids: entries.map(([u]) => u), tournamentId: room.tournamentId || null, matchId: room.matchId || null },
    meIndex, blocked: Array.isArray(play.blocked) ? play.blocked : Object.values(play.blocked || {}) });
}
async function onlineAfterAnswer(ok, pts) {
  const code = state.online.code, round = state.globalRound, me = currentPlayer();
  try {
    await withTimeout(db.update({
      ["rooms/" + code + "/answers/" + round + "/" + db.uid]: { ok, pts, at: Date.now() },
      ["rooms/" + code + "/players/" + db.uid + "/score"]: me.score,
      ["rooms/" + code + "/players/" + db.uid + "/correct"]: me.correct
    }), 10000);
  } catch { toast("لم تصل إجابتك، تابع اللعب"); }
  let advanced = false;
  const advance = () => {
    if (advanced || !state?.online || state.globalRound !== round) return;
    advanced = true;
    roomCtx?.ansOff?.();
    advanceQuestion();
  };
  roomCtx.ansOff?.();
  roomCtx.ansOff = db.on("rooms/" + code + "/answers/" + round, answers => {
    const done = Object.keys(answers || {}).length;
    const room = roomCtx?.room;
    const active = room ? Object.values(room.players || {}).filter(p => p.online && Date.now() - (p.lastSeen || 0) < 25000).length : done;
    const el = $("#waitOthers");
    if (el) el.textContent = "أجاب " + done + " من " + Math.max(active, done) + " لاعبين…";
    if (done >= Math.max(1, active)) setTimeout(advance, 900);
  });
  clearTimeout(roomCtx.waitTimer);
  roomCtx.waitTimer = setTimeout(advance, 25000);
  const fb = $("#feedback");
  if (fb && !$("#skipWait")) {
    const b = document.createElement("button");
    b.id = "skipWait"; b.type = "button"; b.textContent = "التالي دون انتظار";
    b.addEventListener("click", advance);
    fb.appendChild(b);
  }
}
function renderOnlineResult() {
  const code = state.online.code, me = currentPlayer();
  state.online.finishedMe = true;
  const gameTitle = playlistTitles(state.playlist), seed = state.seed;
  if (!state.online.resultWritten) {
    state.online.resultWritten = true;
    recordStats({ games: 1, totalScore: me.score, bestScore: me.score, correct: me.correct });
    db.update({ ["rooms/" + code + "/players/" + db.uid + "/score"]: me.score,
      ["rooms/" + code + "/players/" + db.uid + "/correct"]: me.correct,
      ["rooms/" + code + "/players/" + db.uid + "/finishedAt"]: Date.now() }).catch(() => {});
  }
  const draw = room => {
    if (!room || !roomCtx) return;
    const players = Object.entries(room.players || {}).sort((a, b) => (b[1].score || 0) - (a[1].score || 0));
    const allDone = players.every(([, p]) => p.finishedAt || !p.online);
    if (allDone && room.hostId === db.uid && room.status !== "finished") {
      db.set("rooms/" + code + "/status", "finished").catch(() => {});
    }
    if (allDone && players[0][0] === db.uid && state?.online && !state.online.winRecorded) {
      state.online.winRecorded = true;
      recordStats({ wins: 1 });
    }
    if (allDone && room.tournamentId) proposeTournamentResult(room).catch(() => {});
    if (allDone && state?.online && !state.online.historyRecorded) {
      state.online.historyRecorded = true;
      recordHistory({ id: "room:" + code + ":" + state.seed, mode: room.tournamentId ? "tournament" : "room",
        title: gameTitle, winner: players[0][1].name, myScore: me.score, myCorrect: me.correct,
        risk: state.playlist.some(x => x.risk),
        players: players.map(([, pl]) => ({ name: pl.name, score: pl.score || 0, correct: pl.correct || 0 })), review: state.answerLog });
    }
    app.innerHTML = '<section class="panel"><div class="eyebrow">نتيجة الغرفة</div><h2>' + esc(gameTitle) + "</h2>" +
      '<p class="muted">' + (allDone ? "الفائز: <b>" + esc(players[0][1].name) + "</b> بـ" + formatPoints(players[0][1].score || 0) + " نقطة." : "بانتظار انتهاء بقية اللاعبين… تتحدث النتيجة مباشرة.") + "</p>" +
      '<div class="scoreboard">' + players.map(([u, p], i) =>
        '<div class="scorerow' + (i === 0 && allDone ? " winner" : "") + '"><span>' + (i + 1) + ". " + playerLabel(p) + (u === db.uid ? " (أنت)" : "") +
        "</span><b>" + formatPoints(p.score || 0) + " نقطة · " + (p.correct || 0) + " صحيحة" + (p.finishedAt ? "" : " · يلعب…") + "</b></div>").join("") + "</div>" +
      '<div class="row">' + (room.hostId === db.uid ? '<button class="primary" id="rematch" type="button">تعديل الإعدادات وجولة جديدة</button>' : "") +
      (room.tournamentId ? '<button id="backTour" type="button">العودة إلى البطولة</button>' : "") +
      '<button id="leaveRoom2" type="button">مغادرة الغرفة</button><button id="historyBtn3" type="button">📜 السجل</button></div>' + answerReviewHtml(state.answerLog) + '</section>';
    $("#leaveRoom2").addEventListener("click", () => leaveRoom(false));
    $("#historyBtn3").addEventListener("click", () => { cleanupRoomCtx(); state = null; renderHistory(); });
    const bt = $("#backTour");
    if (bt) bt.addEventListener("click", () => { const tid = room.tournamentId; cleanupRoomCtx(); state = null; openTournament(tid); });
    const rm = $("#rematch");
    if (rm) rm.addEventListener("click", busy(rm, async () => {
      const updates = { ["rooms/" + code + "/status"]: "lobby", ["rooms/" + code + "/play"]: null, ["rooms/" + code + "/answers"]: null };
      for (const [u] of players) {
        updates["rooms/" + code + "/players/" + u + "/score"] = normalizeScoreSettings(room).startScore;
        updates["rooms/" + code + "/players/" + u + "/correct"] = 0;
        updates["rooms/" + code + "/players/" + u + "/finishedAt"] = null;
        updates["rooms/" + code + "/players/" + u + "/ready"] = u === db.uid;
      }
      roomCtx.startedSeed = ""; roomCtx.sig = "";
      state = null;
      await withTimeout(db.update(updates), 10000);
    }));
  };
  draw(roomCtx.room);
}
async function leaveRoom(quitGame) {
  const code = roomCtx?.code, room = roomCtx?.room;
  cleanupRoomCtx(); cleanupTimers(); state = null;
  history.replaceState(null, "", location.pathname);
  if (code && db) {
    try {
      const fresh = room || await withTimeout(db.get("rooms/" + code), 6000);
      const others = Object.entries(fresh?.players || {}).filter(([u]) => u !== db.uid)
        .sort((a, b) => (a[1].joinedAt || 0) - (b[1].joinedAt || 0));
      if (!others.length) {
        await db.remove("publicRooms/" + code).catch(() => {});
        await db.remove("rooms/" + code).catch(() => {});
      } else {
        const updates = { ["rooms/" + code + "/players/" + db.uid]: null };
        if (fresh.hostId === db.uid) updates["rooms/" + code + "/hostId"] = others[0][0];
        await db.update(updates).catch(() => {});
      }
    } catch {}
  }
  renderHome();
}
async function openTournament(code) {
  cleanupTimers(); cleanupRoomCtx(); publicOff?.(); publicOff = null;
  if (!profileComplete(profile)) return renderProfile({ tournament: code });
  app.innerHTML = '<section class="panel"><h2>لحظة واحدة…</h2><p class="muted">نجهز بطولتك.</p></section>';
  try {
    await ensureDb();
    const t = await withTimeout(db.get("tournaments/" + code), 10000);
    if (!t) { toast("لا توجد بطولة بهذا الرمز"); return renderHome(); }
    if (!t.players?.[db.uid]) {
      if (t.status !== "lobby") { toast("البطولة بدأت بالفعل"); return renderHome(); }
      if (Object.keys(t.players || {}).length >= (t.maxPlayers || 8)) { toast("البطولة ممتلئة"); return renderHome(); }
      await withTimeout(db.set("tournaments/" + code + "/players/" + db.uid, playerRecord(false, normalizeScoreSettings(t).startScore)), 10000);
    } else {
      await db.update({ ["tournaments/" + code + "/players/" + db.uid + "/online"]: true,
        ["tournaments/" + code + "/players/" + db.uid + "/name"]: profileName(),
        ["tournaments/" + code + "/players/" + db.uid + "/avatar"]: profile.avatar,
        ["tournaments/" + code + "/players/" + db.uid + "/color"]: profile.color,
        ["tournaments/" + code + "/players/" + db.uid + "/lastSeen"]: Date.now() }).catch(() => {});
    }
    await db.onDisconnect("tournaments/" + code + "/players/" + db.uid + "/online", false).catch(() => {});
    cleanupTourCtx();
    tourCtx = { code, t: null, sig: "", hb: setInterval(() => {
      db.update({ ["tournaments/" + code + "/players/" + db.uid + "/lastSeen"]: Date.now(),
        ["tournaments/" + code + "/players/" + db.uid + "/online"]: true }).catch(() => {});
    }, 5000) };
    history.replaceState(null, "", location.pathname + "?tournament=" + code);
    tourCtx.off = db.on("tournaments/" + code, v => {
      if (!tourCtx) return;
      if (!v) { toast("أُغلقت البطولة"); cleanupTourCtx(); return renderHome(); }
      tourCtx.t = v;
      const cfg = normalizeScoreSettings(v);
      const sig = JSON.stringify([v.status, v.hostId, v.name, v.champion || "", roomPlaylist(v).map(x => x.gameId), v.roundsPerGame, v.maxPlayers, cfg,
        Object.entries(v.players || {}).map(([u, p]) => u + p.name + (p.color || "") + String(p.avatar || "").length + p.ready + p.online),
        Object.entries(v.matches || {}).map(([m, x]) => m + (x.p1 || "") + (x.p2 || "") + (x.winner || "") + (x.roomCode || "") + x.status)]);
      if (sig === tourCtx.sig) return;
      tourCtx.sig = sig;
      const active = document.activeElement;
      if (v.hostId === db.uid && v.status !== "finished" && active?.closest?.(".game-picker, .score-settings, #thostRounds, #thostMax, #thostName")) {
        clearTimeout(tourCtx.renderTimer);
        tourCtx.renderTimer = setTimeout(() => { if (tourCtx?.t) renderTournament(tourCtx.t); }, 1600);
        return;
      }
      renderTournament(v);
    });
  } catch { toast("لم نجد هذه البطولة، تأكد من الرمز"); renderHome(); }
}
function tourPlayerName(t, uid) { return uid ? playerLabel(t.players?.[uid] || { name: "لاعب" }) : "بانتظار الفائز"; }
function renderTournament(t) {
  const code = tourCtx.code, isHost = t.hostId === db.uid;
  const players = Object.entries(t.players || {}).sort((a, b) => (a[1].joinedAt || 0) - (b[1].joinedAt || 0));
  const matches = Object.entries(t.matches || {}).sort((a, b) => (a[1].round - b[1].round) || (a[1].slot - b[1].slot));
  const roundsCount = matches.length ? Math.max(...matches.map(([, m]) => m.round)) + 1 : 0;
  let bracket = "";
  for (let r = 0; r < roundsCount; r++) {
    bracket += "<h3>" + (r === roundsCount - 1 ? "النهائي" : "الدور " + (r + 1)) + '</h3><div class="scoreboard">' +
      matches.filter(([, m]) => m.round === r).map(([mid, m]) => {
        const mine = m.p1 === db.uid || m.p2 === db.uid;
        const canPlay = mine && m.p1 && m.p2 && !m.winner;
        return '<div class="scorerow"><span>' + tourPlayerName(t, m.p1) + " ⚔️ " + tourPlayerName(t, m.p2) +
          (m.winner ? "<br><small>الفائز: <b>" + tourPlayerName(t, m.winner) + "</b></small>" : "") + "</span><b>" +
          (canPlay ? '<button type="button" data-match="' + esc(mid) + '">' + (m.roomCode ? "دخول غرفة المواجهة" : "فتح غرفة المواجهة") + "</button>"
            : m.winner ? "انتهت ✅" : m.p1 && m.p2 ? "جارية…" : "بانتظار") + "</b></div>";
      }).join("") + "</div>";
  }
  if (t.champion === db.uid && !store.get("hjn_tour_win_" + code, false)) {
    store.set("hjn_tour_win_" + code, true);
    recordStats({ wins: 1 });
  }
  if (t.champion && !store.get("hjn_tour_history_" + code, false)) {
    store.set("hjn_tour_history_" + code, true);
    recordHistory({ id: "tournament:" + code, mode: "tournament", title: t.name,
      winner: t.players?.[t.champion]?.name || "البطل", myScore: t.players?.[db.uid]?.score || 0,
      myCorrect: t.players?.[db.uid]?.correct || 0, risk: normalizeScoreSettings(t).riskEnabled,
      players: players.map(([, pl]) => ({ name: pl.name, score: pl.score || 0, correct: pl.correct || 0 })), review: [] });
  }
  app.innerHTML = '<section class="panel"><div class="eyebrow">بطولة</div><h2>🏆 ' + esc(t.name) + "</h2>" +
    '<div class="row"><span class="pill">الرمز: <b dir="ltr">' + esc(code) + '</b></span><button id="copyTour" type="button">🔗 نسخ رابط البطولة</button>' +
    '<span class="pill">الألعاب: <b>' + esc(playlistTitles(roomPlaylist(t))) + '</b></span><span class="pill">اللاعبون: <b>' + players.length + "/" + t.maxPlayers + "</b></span></div>" +
    (t.champion ? '<div class="feedback ok"><b>🏆 بطل البطولة: ' + tourPlayerName(t, t.champion) + "</b></div>" : "") +
    '<div class="scoreboard">' + players.map(([u, p]) =>
      '<div class="scorerow"><span>' + (p.online ? "🟢" : "⚪") + " " + playerLabel(p) + (u === t.hostId ? " 👑 المضيف" : "") + (u === db.uid ? " (أنت)" : "") +
      "</span><b>" + (p.ready ? "جاهز ✅" : "ينتظر…") + "</b></div>").join("") + "</div>" +
    bracket +
    (isHost && t.status !== "finished" ? '<div class="setup-box"><h3>⚙️ إعدادات المضيف</h3><p class="muted">عدّل قبل البدء أو بين الأدوار؛ المواجهات الجديدة تستخدم أحدث إعدادات.</p>' +
      '<div class="field"><label for="thostName">اسم البطولة</label><input id="thostName" maxlength="30" value="' + esc(t.name) + '"></div>' +
      '<div class="field"><label>اختر الألعاب</label>' + gamePickerHtml("thost", roomPlaylist(t).map(x => x.gameId)) + '</div>' +
      '<div class="row"><label>أسئلة لكل لعبة <select id="thostRounds">' + [3, 5, 10, 15, 20].map(n => '<option' + (n === roomPlaylist(t)[0].rounds ? " selected" : "") + '>' + n + '</option>').join("") + '</select></label>' +
      '<label>أقصى لاعبين <select id="thostMax">' + [4, 8, 16].map(n => '<option' + (n === t.maxPlayers ? " selected" : "") + '>' + n + '</option>').join("") + '</select></label></div></div>' +
      scoreSettingsHtml("thost", t)
      : '<p class="muted">' + scoreSettingsSummary(t) + '</p>') +
    '<div class="row" style="margin-top:14px">' +
    (t.status === "lobby" ? '<button id="tourReady" type="button">' + (t.players[db.uid]?.ready ? "إلغاء الجاهزية" : "أنا جاهز ✅") + "</button>" : "") +
    (isHost && t.status === "lobby" ? '<button class="primary" id="startTour" type="button">بدء البطولة وإنشاء المواجهات</button>' : "") +
    '<button id="leaveTour" type="button">مغادرة البطولة</button></div>' +
    '<p class="muted">كل مواجهة تفتح غرفة لعب بين اللاعبين، والفائز يتأهل تلقائيًا للدور التالي حتى النهائي.</p></section>';
  $("#copyTour").addEventListener("click", async () => {
    const url = location.origin + location.pathname + "?tournament=" + code;
    try { await navigator.clipboard.writeText(url); toast("تم نسخ رابط البطولة"); } catch { prompt("انسخ رابط البطولة:", url); }
  });
  const tr = $("#tourReady");
  if (tr) tr.addEventListener("click", busy(tr, async () => {
    await withTimeout(db.set("tournaments/" + code + "/players/" + db.uid + "/ready", !t.players[db.uid].ready), 8000);
  }));
  const st = $("#startTour");
  if (st) st.addEventListener("click", busy(st, async () => {
    const fresh = await withTimeout(db.get("tournaments/" + code), 8000);
    const ids = Object.keys(fresh.players || {});
    if (ids.length < 2) return toast("تحتاج لاعبين اثنين على الأقل لبدء البطولة");
    const shuffledIds = ids.sort(() => Math.random() - 0.5);
    let size = 2; while (size < shuffledIds.length) size *= 2;
    const slots = [...shuffledIds, ...Array(size - shuffledIds.length).fill(null)];
    const matchesObj = {};
    const totalRounds = Math.log2(size);
    for (let r = 0; r < totalRounds; r++) {
      const count = size / Math.pow(2, r + 1);
      for (let s = 0; s < count; s++) {
        matchesObj["m_" + r + "_" + s] = { round: r, slot: s, p1: r === 0 ? slots[s * 2] : null, p2: r === 0 ? slots[s * 2 + 1] : null, status: "waiting" };
      }
    }
    await withTimeout(db.update({ ["tournaments/" + code + "/matches"]: matchesObj, ["tournaments/" + code + "/status"]: "playing" }), 10000);
    for (const [mid, m] of Object.entries(matchesObj)) {
      if (m.round === 0 && m.p1 && !m.p2) await advanceWinner(code, mid, m, m.p1);
      if (m.round === 0 && !m.p1 && m.p2) await advanceWinner(code, mid, m, m.p2);
    }
  }));
  app.querySelectorAll("[data-match]").forEach(b => b.addEventListener("click", busy(b, async () => {
    await joinMatch(code, b.dataset.match);
  })));
  if (isHost && t.status !== "finished") {
    let saveTimer = 0;
    const saveSettings = () => { clearTimeout(saveTimer); saveTimer = setTimeout(async () => {
      const gameIds = pickedGameIds("thost");
      if (!gameIds.length) return;
      const roundsPerGame = Number($("#thostRounds").value);
      const updates = { ["tournaments/" + code + "/name"]: $("#thostName").value.trim() || t.name,
        ["tournaments/" + code + "/gameId"]: gameIds[0],
        ["tournaments/" + code + "/gameIds"]: gameIds,
        ["tournaments/" + code + "/roundsPerGame"]: roundsPerGame,
        ["tournaments/" + code + "/rounds"]: gameIds.length * roundsPerGame,
        ["tournaments/" + code + "/maxPlayers"]: Number($("#thostMax").value) };
      for (const [k, v] of Object.entries(readScoreSettings("thost"))) updates["tournaments/" + code + "/" + k] = v;
      await db.update(updates).catch(() => toast("لم تُحفظ التغييرات، حاول مرة أخرى"));
    }, 500); };
    bindGamePicker("thost", "thostRounds", saveSettings);
    ["#thostName", "#thostMax", "#thostStartScore", "#thostCorrectPoints", "#thostWrongPoints", "#thostRisk", "#thostRiskMax"].forEach(sel => $(sel)?.addEventListener("change", saveSettings));
  }
  $("#leaveTour").addEventListener("click", async () => {
    const c = code, host = t.hostId === db.uid;
    cleanupTourCtx();
    history.replaceState(null, "", location.pathname);
    try {
      const others = players.filter(([u]) => u !== db.uid);
      if (!others.length) await db.remove("tournaments/" + c).catch(() => {});
      else {
        const updates = { ["tournaments/" + c + "/players/" + db.uid]: null };
        if (host) updates["tournaments/" + c + "/hostId"] = others[0][0];
        await db.update(updates).catch(() => {});
      }
    } catch {}
    renderHome();
  });
  window.scrollTo({ top: 0 });
}
async function joinMatch(tid, mid) {
  const t = await withTimeout(db.get("tournaments/" + tid), 8000);
  const m = t?.matches?.[mid];
  if (!m) return toast("المواجهة غير موجودة");
  if (m.roomCode) { cleanupTourCtx(); return openRoom(m.roomCode); }
  let code; do code = rid(5); while (await withTimeout(db.get("rooms/" + code), 8000));
  const cfg = normalizeScoreSettings(t);
  await withTimeout(db.set("rooms/" + code, { hostId: db.uid, name: t.name + " — مواجهة", isPublic: false,
    maxPlayers: 2, status: "lobby", createdAt: Date.now(), gameId: t.gameId, gameIds: roomPlaylist(t).map(x => x.gameId),
    roundsPerGame: roomPlaylist(t)[0].rounds, rounds: playlistTotal(roomPlaylist(t)), ...cfg,
    tournamentId: tid, matchId: mid, matchPlayers: { [m.p1]: true, [m.p2]: true },
    players: { [db.uid]: playerRecord(true, cfg.startScore) } }), 10000);
  const won = await db.tx("tournaments/" + tid + "/matches/" + mid + "/roomCode", v => v ? undefined : code).catch(() => false);
  if (!won) {
    const existing = await db.get("tournaments/" + tid + "/matches/" + mid + "/roomCode").catch(() => null);
    await db.remove("rooms/" + code).catch(() => {});
    cleanupTourCtx();
    return openRoom(existing || code);
  }
  await db.set("tournaments/" + tid + "/matches/" + mid + "/status", "live").catch(() => {});
  cleanupTourCtx();
  openRoom(code);
}
async function advanceWinner(tid, mid, m, winner) {
  const t = await withTimeout(db.get("tournaments/" + tid), 8000);
  const totalRounds = Math.max(...Object.values(t.matches || {}).map(x => x.round)) + 1;
  const updates = { ["tournaments/" + tid + "/matches/" + mid + "/winner"]: winner,
    ["tournaments/" + tid + "/matches/" + mid + "/status"]: "done" };
  if (m.round >= totalRounds - 1) {
    updates["tournaments/" + tid + "/champion"] = winner;
    updates["tournaments/" + tid + "/status"] = "finished";
  } else {
    const nextMid = "m_" + (m.round + 1) + "_" + nextSlot(m.slot);
    updates["tournaments/" + tid + "/matches/" + nextMid + "/" + (m.slot % 2 === 0 ? "p1" : "p2")] = winner;
  }
  await withTimeout(db.update(updates), 10000);
}
async function proposeTournamentResult(room) {
  const tid = room.tournamentId, mid = room.matchId;
  const t = await withTimeout(db.get("tournaments/" + tid), 8000);
  const m = t?.matches?.[mid];
  if (!m || m.winner) return;
  const p1 = room.players?.[m.p1], p2 = room.players?.[m.p2];
  if (!p1?.finishedAt || !p2?.finishedAt) return;
  const winner = (p1.score || 0) === (p2.score || 0)
    ? ((p1.correct || 0) >= (p2.correct || 0) ? m.p1 : m.p2)
    : ((p1.score || 0) > (p2.score || 0) ? m.p1 : m.p2);
  const won = await db.tx("tournaments/" + tid + "/matches/" + mid + "/winner", v => v ? undefined : winner).catch(() => false);
  if (won) await advanceWinner(tid, mid, m, winner);
}

const params = new URLSearchParams(location.search);
const startGames = (params.get("games") || params.get("game") || "").split(",").map(x => x.trim()).filter(id => gameById[id]);
const startSeed = params.get("seed") || "";
const roomParam = cleanCode(params.get("room")), tourParam = cleanCode(params.get("tournament") || params.get("t"));
if (roomParam) renderProfile({ room: roomParam });
else if (tourParam) renderProfile({ tournament: tourParam });
else if (startGames.length) renderProfile({ solo: startGames, seed: startSeed });
else renderProfile();
export { GAMES, gameById, totalData };
