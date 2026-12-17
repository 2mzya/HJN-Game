// حيوان جماد نبات — فئات متعددة، حرف عشوائي، تقييم آلي نمطي، ومرحلة مراجعة يتحكم بها المستضيف.
// ملاحظة: يُصدّر أيضاً analyze/scoreRows/mountFields/mountGrid لتستعملها لعبة words.js.
import { esc, norm, toArr, avatar, pick } from '../util.js';
import { S, addStyle } from './common.js';

export const strip = s => norm(s).replace(/^ال(?=.)/, '');
const at = (v, i) => v?.[i] ?? '';
const CSS = `.fld{display:block;margin:.4rem 0}.fld input{width:100%}.gridc{display:flex;flex-wrap:wrap;gap:.4rem}
.cell{padding:.35rem .6rem;border-radius:8px;border:1px solid #888;background:transparent;color:inherit;cursor:default;font:inherit}
.cell small{display:block;opacity:.7;font-size:.7em}.cell.ok{border-color:#2e9e5b;background:#2e9e5b22}.cell.dup{border-color:#d9a400;background:#d9a40022}
.cell.invalid,.cell.rejected{border-color:#d33;background:#d3333322;text-decoration:line-through}.cell.empty{opacity:.45}.cell.host{cursor:pointer}`;

// يحلّل إجابات اللاعبين: كل خانة -> {w,state: empty|invalid|rejected|dup|ok, why}
// validate(word,i,arr) تعيد سبب الرفض أو null. dupScope: 'index' (داخل الفئة نفسها) أو 'all'
export function analyze({ uids, vals, count, validate, rej = {}, dupScope = 'index' }) {
  const out = {};
  for (const u of uids) { const arr = vals[u]; if (!arr) continue;
    out[u] = Array.from({ length: count }, (_, i) => {
      const w = String(arr[i] ?? '').trim(); if (!w) return { w, state: 'empty' };
      const bad = validate(w, i, arr); if (bad) return { w, state: 'invalid', why: bad };
      for (let j = 0; j < i; j++) if (String(arr[j] ?? '').trim() && strip(arr[j]) === strip(w)) return { w, state: 'invalid', why: 'مكررة عندك' };
      if (rej[`${u}_${i}`]) return { w, state: 'rejected', why: 'رفضها المستضيف' };
      return { w, state: 'ok' }; }); }
  const groups = {};
  for (const row of Object.values(out)) row.forEach((c, i) => { if (c.state === 'ok') (groups[(dupScope === 'index' ? i + ':' : '') + strip(c.w)] ||= []).push(c); });
  for (const g of Object.values(groups)) if (g.length > 1) g.forEach(c => { c.state = 'dup'; c.why = 'مكررة مع لاعب آخر'; });
  return out;
}
// per: نقاط الخانة الفريدة، wrongEach: خصم/نقاط كل خانة غير صالحة غير فارغة
export function scoreRows(row, per, wrongEach, dupMode = 'half') {
  const f = { half: .5, zero: 0, full: 1 }[dupMode] ?? .5; let pts = 0, valid = 0;
  for (const c of row) { if (c.state === 'ok') { pts += per; valid++; } else if (c.state === 'dup') { pts += Math.round(per * f); valid++; } else if (c.state === 'invalid' || c.state === 'rejected') pts += wrongEach; }
  return { pts, valid };
}

// حقول الإدخال: opts = {labels, head(html), minLen}
export function mountFields(el, ctx, { labels, head = '' }) {
  addStyle('fields', CSS);
  el.innerHTML = `${head}<section>${labels.map((l, i) => `<label class="fld">${esc(l)}<input data-i="${i}" maxlength="25" autocomplete="off"></label>`).join('')}
    <button id="stop" disabled>قف</button><p class="hint" id="st"></p></section>`;
  const inputs = [...el.querySelectorAll('[data-i]')], btn = el.querySelector('#stop'), msg = el.querySelector('#st'); let sent = false;
  const values = () => inputs.map(x => x.value.trim()), complete = () => values().every(v => v && !/\s/.test(v));
  const send = async () => { if (sent) return; sent = true; inputs.forEach(x => x.disabled = true); btn.disabled = true;
    try { await ctx.submit(values()); } catch (e) { sent = false; inputs.forEach(x => x.disabled = false); } };
  inputs.forEach((x, i) => { x.oninput = () => btn.disabled = sent || !complete(); x.onkeydown = e => { if (e.key === 'Enter') (inputs[i + 1] || btn).focus(); }; });
  btn.onclick = send;
  return { update: st => {
    if (st.answered) { sent = true; inputs.forEach(x => x.disabled = true); btn.disabled = true; }
    else if (!sent && st.remaining <= 700) send();
    msg.textContent = sent || st.answered ? 'تم إرسال إجاباتك، بانتظار البقية...' : 'اكتب كلمة واحدة في كل خانة، ثم «قف» أو انتظر انتهاء الوقت.'; } };
}
// شبكة المراجعة: opts={labels, validate, dupScope, count}
export function mountGrid(el, ctx, { labels, validate, dupScope = 'index', head = '' }) {
  addStyle('fields', CSS); let cur = null;
  el.onclick = e => { const b = e.target.closest('[data-k]'); if (!b || !ctx.isHost || !cur) return; ctx.reject(b.dataset.k, !cur.rej[b.dataset.k]); };
  return { update: st => {
    cur = { rej: st.rej || {} }; const players = Object.entries(st.room?.players || {}).sort((a, b) => (a[1].joinedAt || 0) - (b[1].joinedAt || 0)), rev = st.revealed || {};
    const uids = players.map(([u]) => u), vals = {};
    for (const u of uids) if (rev[u]) vals[u] = labels.map((_, i) => at(rev[u].v, i));
    const an = analyze({ uids, vals, count: labels.length, validate, rej: cur.rej, dupScope });
    el.innerHTML = `${head}<p class="hint">${ctx.isHost ? 'اضغط على أي إجابة لرفضها أو إعادة قبولها قبل احتساب النقاط.' : 'المستضيف يراجع الإجابات...'}</p>` +
      players.map(([u, p]) => `<section><div class="row">${avatar(p)}<b>${esc(p.name)}</b>${an[u] ? '' : ' <small>(لم يرسل)</small>'}</div><div class="gridc">${(an[u] || []).map((c, i) =>
        `<button class="cell ${c.state} ${ctx.isHost ? 'host' : ''}" ${ctx.isHost && c.w ? `data-k="${esc(u)}_${i}"` : ''}><small>${esc(labels[i])}</small>${esc(c.w || '—')}${c.why ? `<small>${esc(c.why)}</small>` : ''}</button>`).join('')}</div></section>`).join('');
  } };
}

const DEF_CATS = 'اسم,حيوان,نبات,جماد,بلاد';
const BASE = [...'ابتثجحخدرزسشطعغفقكلمنهوي'], COMMON = [...'ابتجحدرسشعفكلمنهوي'], RARE = [...'ثخزطغقف'];
const NCATS = { easy: 3, medium: 4, hard: 5, impossible: 5 };
export const cats = s => String(s || DEF_CATS).split(/[,،]/).map(x => x.trim()).filter(Boolean);
const validFor = L => w => { const n = norm(w), l = norm(L);
  if (/\s/.test(w.trim())) return 'أكثر من كلمة';
  if (n.length < 2) return 'قصيرة جداً';
  return n.startsWith(l) || strip(w).startsWith(l) ? null : 'لا تبدأ بالحرف'; };

export default {
  id: 'dna', title: 'حيوان جماد نبات', icon: '🔤', desc: 'املأ الفئات بكلمات تبدأ بالحرف المختار قبل انتهاء الوقت. الكلمة الفريدة تساوي نقاطاً أكثر.',
  review: true,
  defaults: { time: 60, categories: DEF_CATS, dupMode: 'half' },
  schema: [S.time(60), S.rounds, S.difficulty, { k: 'categories', label: 'الفئات (مفصولة بفواصل)', type: 'text' },
    { k: 'dupMode', label: 'الكلمة المكررة بين اللاعبين', type: 'select', options: [['half', 'نصف النقاط'], ['zero', 'صفر'], ['full', 'كاملة']] }],
  makeRound({ diff, gs, used, rng }) {
    const all = cats(gs.categories), cs = all.slice(0, Math.min(NCATS[diff] || 4, all.length)), pool0 = diff === 'impossible' ? RARE : diff === 'easy' ? COMMON : BASE;
    const pool = pool0.filter(l => !used.has(l)), L = pick(pool.length ? pool : pool0, rng);
    return { id: L, pub: { letter: L, cats: cs }, key: { l: L }, time: Math.max(10, Math.round((+gs.time || 60) * (diff === 'impossible' ? .7 : 1))) };
  },
  mount(el, ctx) { return mountFields(el, ctx, { labels: toArr(ctx.pub.cats), head: `<span class="big">${esc(ctx.pub.letter)}</span>` }); },
  mountReview(el, ctx) { return mountGrid(el, ctx, { labels: toArr(ctx.pub.cats), validate: validFor(ctx.pub.letter), head: `<span class="big">${esc(ctx.pub.letter)}</span>` }); },
  evaluate({ pub, answers, uids, gs, P, rej }) {
    const labels = toArr(pub?.cats), n = labels.length, validate = validFor(pub?.letter || ''), vals = {};
    for (const u of uids) if (answers[u]) vals[u] = labels.map((_, i) => at(answers[u].v, i));
    const an = analyze({ uids, vals, count: n, validate, rej: rej || {}, dupScope: 'index' }), results = {};
    for (const u of uids) {
      if (!an[u]) { results[u] = { correct: false, pts: 0, ans: '—' }; continue; }
      const { pts, valid } = scoreRows(an[u], P.correct, P.wrong, gs?.dupMode);
      results[u] = { correct: n > 0 && valid >= Math.ceil(n * .6), pts, ans: an[u].map(c => c.w || '—').join('، '), participated: true };
    }
    return { results, reveal: { answerText: `الحرف: ${pub?.letter}`, letter: pub?.letter } };
  }
};
