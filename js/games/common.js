import { DATA } from '../data/banks.js';
import { esc, norm, shuffle, pick, clamp, num, toArr } from '../util.js';

export { DATA, esc, norm, shuffle, pick, clamp, num, toArr };

export const cats = [
  ['حيوانات', DATA.animals], ['أطعمة ومشروبات', DATA.foods], ['أشياء وأدوات', DATA.objects],
  ['طبيعة وأماكن', DATA.nature], ['مهن وأشخاص', DATA.professions]
];
export const allEntries = cats.flatMap(([cat, words]) => words.map(word => ({ cat, word })));
export const allWords = allEntries.map(e => e.word);
export const capitals = DATA.countries.map(c => c[1]);
export const countryNames = DATA.countries.map(c => c[0]);
export const camelNames = DATA.camelA.flatMap(a => DATA.camelB.map(b => a + ' ' + b));
export const letters = [...'ابتثجحخدذرزسشصضطظعغفقكلمنهوي'];
export const dnaCats = ['حيوان', 'جماد', 'نبات', 'بلد أو مدينة', 'اسم شخص', 'مهنة', 'طعام', 'لون أو صفة'];
export const drawPool = [...DATA.objects, ...DATA.animals, ...DATA.nature];

export const wordPrompts = [];
for (const ch of letters) {
  wordPrompts.push({ label: 'كلمات تبدأ بحرف «' + ch + '»', cond: { kind: 'starts', ch } });
  wordPrompts.push({ label: 'كلمات تنتهي بحرف «' + ch + '»', cond: { kind: 'ends', ch } });
  wordPrompts.push({ label: 'كلمات تحتوي حرف «' + ch + '»', cond: { kind: 'contains', ch } });
}
for (let n = 3; n <= 8; n++) wordPrompts.push({ label: 'كلمات من ' + n + ' حروف', cond: { kind: 'len', n } });
for (const ch of letters) wordPrompts.push({ label: 'كلمات من 4 حروف تبدأ بحرف «' + ch + '»', cond: { kind: 'startsLen', ch, n: 4 } });
for (const ch of letters) wordPrompts.push({ label: 'كلمات طويلة تحتوي حرف «' + ch + '»', cond: { kind: 'containsLong', ch, n: 5 } });

export const reactionPrompts = [];
for (const c of ['أخضر', 'ذهبي', 'أحمر', 'أزرق', 'بنفسجي', 'برتقالي', 'وردي', 'سماوي', 'أبيض', 'أسود', 'بني', 'رمادي'])
  for (const s of ['دائرة', 'مربع', 'نجمة', 'قلب', 'مثلث', 'هلال', 'سهم', 'ماسة', 'سحابة', 'شمس', 'قمر', 'برق'])
    reactionPrompts.push(c + ' · ' + s);

export function condTest(cond, w) {
  if (!cond || !w) return false;
  const v = norm(w), len = [...v.replace(/ /g, '')].length, ch = norm(cond.ch || '');
  if (cond.kind === 'starts') return v.startsWith(ch);
  if (cond.kind === 'ends') return v.endsWith(ch);
  if (cond.kind === 'contains') return v.includes(ch);
  if (cond.kind === 'len') return len === cond.n;
  if (cond.kind === 'startsLen') return v.startsWith(ch) && len === cond.n;
  if (cond.kind === 'containsLong') return v.includes(ch) && len >= (cond.n || 5);
  return false;
}

export const S = {
  time: () => ({ k: 'time', label: 'مدة الجولة (ثانية)', type: 'number', min: 5, max: 180 }),
  rounds: () => ({ k: 'rounds', label: 'عدد الجولات (فارغ = إعداد الغرفة)', type: 'number', min: 1, max: 30 }),
  difficulty: () => ({ k: 'difficulty', label: 'الصعوبة', type: 'diff' })
};
export const schemaFor = () => [S.time(), S.rounds(), S.difficulty()];
export const defaultsFor = time => ({ time });

const DIFF_FACTOR = { easy: 1.3, medium: 1, hard: 0.75, impossible: 0.5 };
export function timeFor(gs, diff, def, min = 5) {
  const base = num(gs?.time, def) || def;
  return clamp(Math.round(base * (DIFF_FACTOR[diff] ?? 1)), min, 300);
}

export function seeded(str) {
  let h = 2166136261;
  const s = String(str);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  let a = h >>> 0 || 1;
  return () => {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
export const ri = (rng, n) => Math.floor(rng() * n);

export function pickIdx(id, count, used, rng = Math.random) {
  const seen = used instanceof Set ? used : new Set(used || []);
  for (let t = 0; t < 80; t++) {
    const i = ri(rng, count);
    if (!seen.has(id + ':' + i)) return i;
  }
  const start = ri(rng, count);
  for (let k = 0; k < count; k++) {
    const i = (start + k) % count;
    if (!seen.has(id + ':' + i)) return i;
  }
  return ri(rng, count);
}

export function distractors(rng, pool, answer, n = 3) {
  const out = [], seen = new Set([norm(answer)]);
  let guard = 0;
  while (out.length < n && guard++ < 600) {
    const v = pick(pool, rng);
    if (v != null && !seen.has(norm(v))) { seen.add(norm(v)); out.push(v); }
  }
  return out;
}
export const choicesOf = (rng, answer, pool, n = 3) => shuffle([answer, ...distractors(rng, pool, answer, n)], rng);

export function scramble(rng, word) {
  const chars = [...String(word).replace(/ /g, '')];
  for (let t = 0; t < 12; t++) {
    const s = shuffle(chars, rng).join('');
    if (s !== chars.join('')) return s;
  }
  return chars.reverse().join('');
}

export function genMath(rng, i) {
  const kind = ((i % 6) + 6) % 6;
  let a, b, expr, ans;
  if (kind === 0) { a = 7 + ri(rng, 180); b = 6 + ri(rng, 170); expr = a + ' + ' + b; ans = a + b; }
  else if (kind === 1) { a = 30 + ri(rng, 220); b = 5 + ri(rng, a - 10); expr = a + ' − ' + b; ans = a - b; }
  else if (kind === 2) { a = 3 + ri(rng, 15); b = 3 + ri(rng, 15); expr = a + ' × ' + b; ans = a * b; }
  else if (kind === 3) { b = 3 + ri(rng, 14); ans = 3 + ri(rng, 18); a = b * ans; expr = a + ' ÷ ' + b; }
  else if (kind === 4) { a = 4 + ri(rng, 20); expr = a + '²'; ans = a * a; }
  else { a = 5 + ri(rng, 60); b = 2 + ri(rng, 9); const c = 3 + ri(rng, 40); expr = a + ' + ' + b + ' × ' + c; ans = a + b * c; }
  return { expr, ans };
}
export const mathChoices = (rng, ans) =>
  choicesOf(rng, String(ans), [ans + 1, ans - 1, ans + 10, ans - 10, ans + 3, Math.abs(ans - 3), ans + 2].map(String));

export function genSequence(rng, i) {
  const kind = ((i % 5) + 5) % 5, start = 2 + ri(rng, 30), step = 2 + ri(rng, 12);
  let seq = [], ans;
  if (kind === 0) { seq = [0, 1, 2, 3].map(k => start + step * k); ans = start + step * 4; }
  else if (kind === 1) { const r = 2 + ri(rng, 3); seq = [0, 1, 2, 3].map(k => start * r ** k); ans = start * r ** 4; }
  else if (kind === 2) { seq = [0, 1, 2, 3].map(k => (start + k) ** 2); ans = (start + 4) ** 2; }
  else if (kind === 3) { seq = [start, start + step]; for (let k = 2; k < 5; k++) seq.push(seq[k - 1] + seq[k - 2]); ans = seq.pop(); }
  else { seq = [0, 1, 2, 3].map(k => start + step * k * (k + 1) / 2); ans = start + step * 10; }
  return { seq, ans };
}

export const r2 = v => Math.round((+v || 0) * 100) / 100;
export const ansOf = (answers, u) => answers?.[u] || null;
export const valOf = (answers, u) => ansOf(answers, u)?.v;
export function speedFrac(round, t) {
  const start = +round?.start, time = +round?.time;
  if (!start || !time || !t) return 0;
  return clamp((start + time * 1000 - t) / (time * 1000), 0, 1);
}
export function rankBy(results, answers, keyFn) {
  const rows = Object.entries(results).filter(([, r]) => r.correct)
    .sort((a, b) => keyFn(a[0], a[1]) - keyFn(b[0], b[1]) || (ansOf(answers, a[0])?.t || 0) - (ansOf(answers, b[0])?.t || 0));
  rows.forEach(([u], i) => results[u].rank = i + 1);
  for (const r of Object.values(results)) if (r.rank === undefined) r.rank = null;
  return results;
}

export function evalChoice({ round, key, answers, uids, P }, answer = key?.answer) {
  const results = {};
  for (const u of uids) {
    const a = ansOf(answers, u);
    if (!a || a.v == null || a.v === '') { results[u] = { correct: false, pts: 0, ans: '—', participated: false, rank: null }; continue; }
    const correct = norm(a.v) === norm(answer);
    results[u] = {
      correct, participated: true, ans: String(a.v),
      pts: r2(correct ? P.correct + P.speed * speedFrac(round, a.t) : P.wrong), rank: null
    };
  }
  rankBy(results, answers, () => 0);
  return { results, reveal: { answerText: key?.explain || String(answer ?? '') } };
}

export function choiceGame({ id, title, icon, desc, count, time, gen }) {
  return {
    id, title, icon, desc, count,
    defaults: defaultsFor(time), schema: schemaFor(),
    makeRound({ diff, gs, used, rng = Math.random }) {
      const idx = pickIdx(id, count, used, rng);
      const q = gen(idx, rng);
      return {
        id: id + ':' + idx, actor: null, priv: null, time: timeFor(gs, diff, time),
        pub: { prompt: q.prompt, sub: q.sub || null, choices: q.choices },
        key: { answer: q.answer, explain: q.explain || q.answer }
      };
    },
    mount(el, ctx) { return mountChoice(el, ctx); },
    evaluate(args) { return evalChoice(args); }
  };
}

export function addStyle(id, css) {
  if (typeof document === 'undefined' || document.getElementById('hjn-' + id)) return;
  const s = document.createElement('style');
  s.id = 'hjn-' + id; s.textContent = css;
  document.head.appendChild(s);
}
addStyle('games', [
  '.hjn-seq{display:flex;gap:10px;justify-content:center;flex-wrap:wrap;font-size:52px;padding:18px 6px}',
  '.hjn-seq span{background:var(--soft,#f3e7cf);border-radius:18px;padding:8px 14px}',
  '.hjn-canvas{width:100%;height:auto;background:#fffdf7;border:2px solid var(--line,#ddd);border-radius:18px;touch-action:none;display:block}',
  '.hjn-sw{width:44px;height:44px;border-radius:50%;padding:0;border:3px solid transparent}',
  '.hjn-sw.on{border-color:var(--ink,#333);transform:scale(1.12)}',
  '.hjn-react{width:100%;min-height:190px;font-size:30px;border-radius:24px;background:#b03a2e;color:#fff}',
  '.hjn-react.ready{background:#229954}',
  '.hjn-lane{position:relative;height:52px;border-bottom:2px dashed var(--line,#ccc);overflow:hidden}',
  '.hjn-lane small{position:absolute;inset-inline-start:4px;top:2px}',
  '.hjn-lane .hjn-camel{position:absolute;bottom:0;font-size:34px;transition:none}',
  '.hjn-lane .hjn-finish{position:absolute;inset-inline-end:6px;top:0;bottom:0;width:4px;background:repeating-linear-gradient(#333 0 8px,#fff 8px 16px)}',
  '.hjn-grid{display:grid;gap:8px;margin:10px 0}',
  '.hjn-cell{text-align:center;min-height:52px;border-radius:14px}',
  '.hjn-cell.rej{opacity:.45;text-decoration:line-through;background:#c0392b;color:#fff}',
  '.hjn-area{width:100%;padding:12px 16px;font:inherit;background:var(--bg,#fff);color:var(--ink,#222);border:1px solid var(--line,#ccc);border-radius:14px;box-sizing:border-box}',
  '.hjn-boost{width:100%;min-height:76px;font-size:24px;border-radius:20px}',
  '.choices button.on{background:var(--main,#b8860b);color:#fff}'
].join('\n'));

export const startLocal = ctx => (ctx.round?.start || Date.now()) - (ctx.offset || 0);
export const deadlineLocal = ctx => startLocal(ctx) + (ctx.round?.time || ctx.gs?.time || 30) * 1000;

export function mountChoice(el, ctx, opts = {}) {
  const pub = ctx.pub || {};
  const choices = toArr(opts.choices || pub.choices);
  let done = false, picked = null;
  el.innerHTML = '<div class="q">' + esc(opts.prompt ?? pub.prompt ?? '') +
    ((opts.sub ?? pub.sub) ? '<small>' + esc(opts.sub ?? pub.sub) + '</small>' : '') + '</div>' +
    '<div class="choices ' + (choices.length <= 2 ? 'two' : 'four') + '">' +
    choices.map((c, i) => '<button type="button" data-i="' + i + '">' + esc(c) + '</button>').join('') +
    '</div><p class="hint hjn-msg"></p>';
  const btns = [...el.querySelectorAll('[data-i]')];
  const msg = el.querySelector('.hjn-msg');
  const lock = () => btns.forEach((b, i) => { b.disabled = true; b.classList.toggle('on', i === picked); });
  btns.forEach((b, i) => b.onclick = () => {
    if (done) return;
    done = true; picked = i; lock();
    msg.textContent = 'تم تسجيل إجابتك ✔ بانتظار بقية اللاعبين…';
    Promise.resolve(ctx.submit(choices[i])).catch(() => { msg.textContent = 'تعذر الإرسال، حاول مرة أخرى'; done = false; btns.forEach(x => x.disabled = false); });
  });
  return {
    update(st) { if (st?.answered && !done) { done = true; lock(); msg.textContent = 'تم تسجيل إجابتك ✔ بانتظار بقية اللاعبين…'; } },
    destroy() {}
  };
}

export function mountText(el, ctx, opts = {}) {
  const pub = ctx.pub || {};
  let done = false;
  el.innerHTML = '<div class="q">' + esc(opts.prompt ?? pub.prompt ?? '') +
    ((opts.sub ?? pub.sub) ? '<small>' + esc(opts.sub ?? pub.sub) + '</small>' : '') + '</div>' +
    '<div class="row"><input class="hjn-in" autocomplete="off" placeholder="' + esc(opts.placeholder || 'اكتب إجابتك هنا') + '" aria-label="إجابتك">' +
    '<button type="button" class="hjn-go">' + esc(opts.btn || 'تأكيد') + '</button></div><p class="hint hjn-msg"></p>';
  const input = el.querySelector('.hjn-in'), go = el.querySelector('.hjn-go'), msg = el.querySelector('.hjn-msg');
  const send = () => {
    if (done) return;
    const v = input.value.trim();
    if (!v) { msg.textContent = 'اكتب إجابة أولًا'; input.focus(); return; }
    done = true; input.disabled = true; go.disabled = true;
    msg.textContent = 'تم تسجيل إجابتك ✔ بانتظار بقية اللاعبين…';
    Promise.resolve(ctx.submit(opts.transform ? opts.transform(v) : v))
      .catch(() => { done = false; input.disabled = false; go.disabled = false; msg.textContent = 'تعذر الإرسال، حاول مرة أخرى'; });
  };
  go.onclick = send;
  input.onkeydown = e => { if (e.key === 'Enter') send(); };
  setTimeout(() => { try { input.focus(); } catch {} }, 50);
  return {
    update(st) { if (st?.answered && !done) { done = true; input.disabled = true; go.disabled = true; msg.textContent = 'تم تسجيل إجابتك ✔ بانتظار بقية اللاعبين…'; } },
    destroy() {}
  };
}

export function mountFields(el, ctx, opts = {}) {
  const pub = ctx.pub || {};
  const fields = opts.fields || [];
  let done = false;
  el.innerHTML = '<div class="q">' + esc(opts.prompt ?? pub.prompt ?? '') +
    ((opts.sub ?? pub.sub) ? '<small>' + esc(opts.sub ?? pub.sub) + '</small>' : '') + '</div>' +
    fields.map((f, i) => '<label>' + esc(f.label) + '<input data-f="' + i + '" autocomplete="off" placeholder="' + esc(f.placeholder || '') + '"></label>').join('') +
    '<button type="button" class="hjn-go" style="width:100%">' + esc(opts.btn || 'تأكيد الإجابات') + '</button><p class="hint hjn-msg"></p>';
  const inputs = [...el.querySelectorAll('[data-f]')], go = el.querySelector('.hjn-go'), msg = el.querySelector('.hjn-msg');
  const send = () => {
    if (done) return;
    done = true; inputs.forEach(x => x.disabled = true); go.disabled = true;
    msg.textContent = 'تم تسجيل إجاباتك ✔ بانتظار بقية اللاعبين…';
    Promise.resolve(ctx.submit(inputs.map(x => x.value.trim())))
      .catch(() => { done = false; inputs.forEach(x => x.disabled = false); go.disabled = false; msg.textContent = 'تعذر الإرسال، حاول مرة أخرى'; });
  };
  go.onclick = send;
  inputs.forEach((x, i) => x.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); (inputs[i + 1] || go).focus(); if (i === inputs.length - 1) send(); } });
  return {
    update(st) { if (st?.answered && !done) { done = true; inputs.forEach(x => x.disabled = true); go.disabled = true; msg.textContent = 'تم تسجيل إجاباتك ✔ بانتظار بقية اللاعبين…'; } },
    destroy() {}
  };
}

export function mountArea(el, ctx, opts = {}) {
  const pub = ctx.pub || {};
  let done = false;
  el.innerHTML = '<div class="q">' + esc(opts.prompt ?? pub.prompt ?? '') +
    ((opts.sub ?? pub.sub) ? '<small>' + esc(opts.sub ?? pub.sub) + '</small>' : '') + '</div>' +
    '<textarea class="hjn-area" rows="4" placeholder="' + esc(opts.placeholder || 'اكتب هنا') + '" aria-label="إجابتك"></textarea>' +
    '<button type="button" class="hjn-go" style="width:100%">' + esc(opts.btn || 'تأكيد') + '</button><p class="hint hjn-msg"></p>';
  const area = el.querySelector('.hjn-area'), go = el.querySelector('.hjn-go'), msg = el.querySelector('.hjn-msg');
  go.onclick = () => {
    if (done) return;
    done = true; area.disabled = true; go.disabled = true;
    msg.textContent = 'تم تسجيل إجابتك ✔ بانتظار بقية اللاعبين…';
    Promise.resolve(ctx.submit(opts.transform ? opts.transform(area.value) : area.value.trim()))
      .catch(() => { done = false; area.disabled = false; go.disabled = false; msg.textContent = 'تعذر الإرسال، حاول مرة أخرى'; });
  };
  return {
    update(st) { if (st?.answered && !done) { done = true; area.disabled = true; go.disabled = true; msg.textContent = 'تم تسجيل إجابتك ✔ بانتظار بقية اللاعبين…'; } },
    destroy() {}
  };
}

export function mountGrid(el, ctx, opts = {}) {
  const headers = opts.headers ? toArr(opts.headers) : null;
  let rej = {}, revealed = null, lastSig = '';
  const render = () => {
    const sig = JSON.stringify([revealed, rej, ctx.isHost]);
    if (sig === lastSig) return;
    lastSig = sig;
    const players = ctx.players || {};
    const uids = Object.keys(players).length ? Object.keys(players) : Object.keys(revealed || {});
    let html = '';
    if (!revealed || !Object.keys(revealed).length) html = '<p class="hint">لا إجابات لمراجعتها.</p>';
    for (const u of uids) {
      const vals = toArr(revealed?.[u]?.v);
      html += '<div class="row"><span><b>' + esc(players[u]?.name || 'لاعب') + '</b></span></div>';
      if (headers) {
        html += '<div class="hjn-grid" style="grid-template-columns:repeat(auto-fit,minmax(120px,1fr))">' +
          headers.map((h, i) => {
            const v = vals[i] || '', key = u + ':' + i;
            return '<button type="button" class="hjn-cell' + (rej[key] ? ' rej' : '') + '" data-k="' + esc(key) + '"' +
              (ctx.isHost && v ? '' : ' disabled') + '><small>' + esc(h) + '</small><br>' + esc(v || '—') + '</button>';
          }).join('') + '</div>';
      } else {
        html += '<div class="hjn-grid" style="grid-template-columns:repeat(auto-fit,minmax(110px,1fr))">' +
          (vals.length ? vals.map((v, i) => {
            const key = u + ':' + i;
            return '<button type="button" class="hjn-cell' + (rej[key] ? ' rej' : '') + '" data-k="' + esc(key) + '"' +
              (ctx.isHost && v ? '' : ' disabled') + '>' + esc(v || '—') + '</button>';
          }).join('') : '<p class="hint">دون إجابة</p>') + '</div>';
      }
    }
    el.innerHTML = html;
    el.querySelectorAll('[data-k]').forEach(b => b.onclick = () => {
      if (!ctx.isHost) return;
      const k = b.dataset.k, on = !rej[k];
      rej = { ...rej, [k]: on || undefined };
      if (!on) delete rej[k];
      lastSig = ''; render();
      Promise.resolve(ctx.reject(k, on)).catch(() => {});
    });
  };
  render();
  return {
    update(st) { revealed = st?.revealed || revealed; rej = { ...(st?.rej || {}) }; render(); },
    destroy() {}
  };
}
