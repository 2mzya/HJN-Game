import { DATA } from "./data.js";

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
$("#soundBtn").addEventListener("click", () => { soundOn = !soundOn; store.set("hjn_sound", soundOn); syncSoundBtn(); beep(660); });
syncSoundBtn();
const how = $("#how");
$("#howBtn").addEventListener("click", () => { try { how.showModal(); } catch { how.setAttribute("open", ""); } });
$("#howClose").addEventListener("click", () => how.close());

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

function renderHome(filter = "") {
  cleanupTimers(); state = null;
  const best = store.get("hjn_best", {});
  const q = norm(filter);
  const list = GAMES.filter(g => !q || norm(g.title + " " + g.desc).includes(q));
  app.innerHTML =
    '<section class="hero"><div class="eyebrow">HJN · هجن</div>' +
    '<h1>العب بسرعة.<br><span class="gold">دون تعليق.</span></h1>' +
    '<p>19 لعبة عربية للفردي والجماعي على جهاز واحد وتحدي الرابط. كل لعبة ببيانات لا تقل عن 100 عنصر، والأسئلة لا تتكرر داخل الجلسة.</p>' +
    '<div class="stats"><div class="stat"><b>' + GAMES.length + '</b><span>لعبة</span></div>' +
    '<div class="stat"><b>' + totalData().toLocaleString("ar-EG") + '</b><span>عنصر بيانات</span></div>' +
    '<div class="stat"><b>100+</b><span>لكل لعبة على الأقل</span></div></div></section>' +
    '<div class="toolbar"><input class="search" id="search" type="search" placeholder="ابحث عن لعبة…" value="' + esc(filter) + '" aria-label="بحث عن لعبة">' +
    '<button id="randomGame" type="button">🎲 لعبة عشوائية</button></div>' +
    '<section class="grid">' + list.map(g =>
      '<button class="card" type="button" data-game="' + g.id + '"><span class="icon">' + g.icon + '</span><h3>' + esc(g.title) + '</h3><p>' + esc(g.desc) + '</p>' +
      '<span class="badge">' + g.count.toLocaleString("ar-EG") + ' عنصر بيانات</span>' +
      (best[g.id] ? '<span class="badge">أفضل نتيجة: ' + best[g.id] + '</span>' : '') + '</button>').join("") + '</section>' +
    (list.length ? '' : '<p class="muted">لا توجد لعبة مطابقة لبحثك.</p>');
  const search = $("#search");
  search.addEventListener("input", () => {
    const v = search.value, pos = search.selectionStart;
    renderHome(v);
    const s2 = $("#search"); s2.focus(); s2.setSelectionRange(pos, pos);
  });
  $("#randomGame").addEventListener("click", () => renderSetup(GAMES[Math.floor(Math.random() * GAMES.length)].id));
  app.querySelectorAll("[data-game]").forEach(b => b.addEventListener("click", () => renderSetup(b.dataset.game)));
  window.scrollTo({ top: 0 });
}

function renderSetup(gameId, presetSeed = "") {
  cleanupTimers();
  const g = gameById[gameId] || GAMES[0];
  const names = store.get("hjn_players", ["اللاعب 1", "اللاعب 2", "اللاعب 3", "اللاعب 4"]);
  app.innerHTML =
    '<section class="panel"><button class="ghost" id="back" type="button">→ كل الألعاب</button>' +
    '<h2>' + g.icon + ' ' + esc(g.title) + '</h2><p class="muted">' + esc(g.desc) + '</p>' +
    '<span class="badge">' + g.count.toLocaleString("ar-EG") + ' عنصر بيانات · لا تكرار داخل الجلسة</span>' +
    '<div class="field"><label for="rounds">عدد الجولات</label><select id="rounds"><option>5</option><option selected>10</option><option>15</option><option>20</option></select></div>' +
    '<div class="field"><label for="pcount">عدد اللاعبين على هذا الجهاز</label><select id="pcount"><option value="1">لاعب واحد</option><option value="2">لاعبان</option><option value="3">3 لاعبين</option><option value="4">4 لاعبين</option></select></div>' +
    '<div class="field"><label>أسماء اللاعبين</label><div class="players" id="players">' +
    names.map((n, i) => '<input data-player="' + i + '" maxlength="20" value="' + esc(n) + '" aria-label="اسم اللاعب ' + (i + 1) + '">').join("") + '</div></div>' +
    '<div class="field"><label for="speed">سرعة الوقت</label><select id="speed"><option value="1.5">مريحة</option><option value="1" selected>عادية</option><option value="0.7">سريعة</option></select></div>' +
    '<div class="row"><button class="primary" id="start" type="button">ابدأ اللعب</button>' +
    '<button id="challenge" type="button">🔗 نسخ رابط تحدي بنفس الأسئلة</button></div>' +
    '<p class="muted">في اللعب الجماعي يتناوب اللاعبون على الأسئلة على نفس الجهاز، وتظهر النتيجة النهائية للجميع.</p></section>';
  $("#back").addEventListener("click", () => renderHome());
  const seed = presetSeed || Math.random().toString(36).slice(2, 9);
  $("#challenge").addEventListener("click", async () => {
    const url = location.origin + location.pathname + "?game=" + g.id + "&seed=" + encodeURIComponent(seed);
    try { await navigator.clipboard.writeText(url); toast("تم نسخ رابط التحدي"); }
    catch { prompt("انسخ رابط التحدي:", url); }
  });
  $("#start").addEventListener("click", () => {
    const count = Number($("#pcount").value);
    const playerNames = [...app.querySelectorAll("[data-player]")].map((el, i) => el.value.trim() || "اللاعب " + (i + 1));
    store.set("hjn_players", playerNames);
    startGame(g.id, {
      rounds: Number($("#rounds").value),
      players: playerNames.slice(0, count),
      speed: Number($("#speed").value),
      seed
    });
  });
  window.scrollTo({ top: 0 });
}

function startGame(gameId, opts) {
  const g = gameById[gameId];
  const rng = makeRng(hashSeed(gameId + ":" + opts.seed));
  const deckSize = Math.max(opts.rounds * 3, 60);
  const deck = shuffled(rng, Array.from({ length: deckSize }, (_, i) => i));
  state = {
    game: g, rng, deck, round: 0, rounds: opts.rounds, speed: opts.speed, seed: opts.seed,
    players: opts.players.map(name => ({ name, score: 0, correct: 0, streak: 0 })),
    current: null, deadline: 0, duration: 0, answered: true, usedWords: new Set(), bid: 0
  };
  nextRound();
}

function currentPlayer() { return state.players[state.round % state.players.length]; }

function hudHtml() {
  const p = currentPlayer();
  return '<div class="hud"><span class="pill">الجولة <b>' + (state.round + 1) + ' / ' + state.rounds + '</b></span>' +
    '<span class="pill">الدور: <b>' + esc(p.name) + '</b></span>' +
    '<span class="pill">النقاط: <b>' + p.score + '</b></span>' +
    '<span class="pill">الوقت: <b id="timerText">–</b></span></div>' +
    '<div class="timerwrap"><div class="timerbar" id="timerBar"></div></div>';
}

function nextRound() {
  cleanupTimers();
  if (state.round >= state.rounds) return renderResult();
  const idx = state.deck[state.round];
  let q;
  try { q = state.game.make(state.rng, idx); }
  catch { q = { type: "choice", prompt: "سؤال احتياطي: ما عاصمة عُمان؟", answer: "مسقط", choices: ["مسقط", "الرياض", "الدوحة", "الكويت"], explain: "مسقط عاصمة عُمان." }; }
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
  $("#quit").addEventListener("click", () => renderHome());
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
  shell('<div class="prompt">كم تراهن؟</div><p class="sub">اختر رهانك أولًا، ثم سيظهر سؤال صح أم خطأ. الصح يضيف ضعف الرهان، والخطأ يخصم الرهان.</p>' +
    '<div class="choices">' + [50, 100, 200, 300].map(v => '<button class="choice" type="button" data-bid="' + v + '">' + v + ' نقطة</button>').join("") + '</div><div id="feedback"></div>');
  app.querySelectorAll("[data-bid]").forEach(b => b.addEventListener("click", () => {
    state.bid = Number(b.dataset.bid);
    cleanupTimers();
    state.duration = Math.round(15000 * state.speed);
    shell('<div class="prompt">' + esc(q.prompt) + '</div><p class="sub">رهانك: ' + state.bid + ' نقطة</p>' + choicesHtml(q) + '<div id="feedback"></div>');
    bindChoices(q);
    startTimer(() => finish(false, "انتهى الوقت"));
  }));
  startTimer(() => finish(false, "لم تراهن في الوقت"));
}

function finish(ok, given, btn = null, customPts = null) {
  if (!state || state.answered) return;
  state.answered = true;
  cleanupTimers();
  const q = state.current, p = currentPlayer();
  const left = Math.max(0, state.deadline - performance.now());
  let pts = 0;
  if (q.type === "auction") pts = ok ? state.bid * 2 : -state.bid;
  else if (customPts != null) pts = ok ? customPts : 0;
  else if (ok) pts = 100 + Math.round(50 * (state.duration ? Math.min(1, left / state.duration) : 0)) + Math.min(50, p.streak * 10);
  p.score = Math.max(0, p.score + pts);
  if (ok) { p.correct++; p.streak++; } else p.streak = 0;
  beep(ok ? 880 : 220, 0.12);
  app.querySelectorAll("[data-choice]").forEach(b => {
    b.disabled = true;
    if (norm(b.dataset.choice) === norm(q.answer)) b.classList.add("correct");
    else if (btn && b === btn) b.classList.add("wrong");
  });
  const fb = $("#feedback");
  if (fb) {
    fb.innerHTML = '<div class="feedback ' + (ok ? "ok" : "bad") + '"><b>' + (ok ? "✅ أحسنت، " + esc(p.name) + "!" : "❌ ليست الإجابة الصحيحة، " + esc(p.name)) + '</b>' +
      '<br>إجابتك: ' + esc(given) + '<br>' + esc(q.explain || ("الإجابة الصحيحة: " + q.answer)) +
      '<br>' + (pts >= 0 ? "+" : "") + pts + ' نقطة · مجموعك الآن ' + p.score + '</div>' +
      '<button class="primary" id="nextBtn" type="button">' + (state.round + 1 >= state.rounds ? "عرض النتيجة" : "السؤال التالي") + '</button>';
    $("#nextBtn").addEventListener("click", () => { state.round++; nextRound(); });
    $("#nextBtn").focus();
  }
  const t = $("#timerText"); if (t) t.textContent = "–";
}

function renderResult() {
  cleanupTimers();
  const sorted = [...state.players].sort((a, b) => b.score - a.score);
  const best = store.get("hjn_best", {});
  const top = sorted[0].score;
  if (!best[state.game.id] || top > best[state.game.id]) { best[state.game.id] = top; store.set("hjn_best", best); }
  const seed = state.seed, gameId = state.game.id;
  app.innerHTML = '<section class="panel"><div class="eyebrow">النتيجة النهائية</div>' +
    '<h2>' + state.game.icon + ' ' + esc(state.game.title) + '</h2>' +
    '<p class="muted">' + (state.players.length > 1 ? "الفائز: <b>" + esc(sorted[0].name) + "</b> بـ" + top + " نقطة." : "نتيجتك: <b>" + top + "</b> نقطة، وأجبت صحيحًا عن " + sorted[0].correct + " من " + state.rounds + ".") + '</p>' +
    '<div class="scoreboard">' + sorted.map((p, i) =>
      '<div class="scorerow' + (i === 0 ? " winner" : "") + '"><span>' + (i + 1) + '. ' + esc(p.name) + '</span><b>' + p.score + ' نقطة · ' + p.correct + ' صحيحة</b></div>').join("") + '</div>' +
    '<div class="row"><button class="primary" id="again" type="button">العب مجددًا</button>' +
    '<button id="shareResult" type="button">🔗 نسخ تحدي بنفس الأسئلة</button>' +
    '<button id="homeBtn" type="button">كل الألعاب</button></div></section>';
  $("#again").addEventListener("click", () => renderSetup(gameId));
  $("#homeBtn").addEventListener("click", () => renderHome());
  $("#shareResult").addEventListener("click", async () => {
    const url = location.origin + location.pathname + "?game=" + gameId + "&seed=" + encodeURIComponent(seed);
    const text = "تحديتك في " + state.game.title + " على HJN هجن. نتيجتي " + top + " نقطة، العب نفس الأسئلة: " + url;
    try { await navigator.clipboard.writeText(text); toast("تم نسخ التحدي"); }
    catch { prompt("انسخ التحدي:", text); }
  });
  beep(990, 0.18);
  window.scrollTo({ top: 0 });
}

window.addEventListener("error", () => {
  toast("حدث خطأ غير متوقع، أعدنا الواجهة للبداية");
  cleanupTimers();
});
const params = new URLSearchParams(location.search);
const startGameId = params.get("game"), startSeed = params.get("seed") || "";
if (startGameId && gameById[startGameId]) renderSetup(startGameId, startSeed);
else renderHome();
export { GAMES, gameById, totalData };
