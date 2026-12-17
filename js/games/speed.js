import { esc } from '../util.js';
import { KNOW } from '../data/speed.js';
import { canon, matchAny, numOf } from '../data/text.js';
import { pickItem, speedOrder, S } from './common.js';

const ri = (rng, a, b) => a + Math.floor(rng() * (b - a + 1));
function genMath(t, rng) {
  let expr, ans, k = ri(rng, 0, 2);
  if (t === 1) { const a = ri(rng, 2, 20), b = ri(rng, 1, 20); if (k) { expr = `${Math.max(a, b)} - ${Math.min(a, b)}`; ans = Math.abs(a - b); } else { expr = `${a} + ${b}`; ans = a + b; } }
  else if (t === 2) { if (k === 0) { const a = ri(rng, 2, 12), b = ri(rng, 2, 12); expr = `${a} × ${b}`; ans = a * b; } else if (k === 1) { const a = ri(rng, 20, 99), b = ri(rng, 10, 99); expr = `${a} + ${b}`; ans = a + b; } else { const a = ri(rng, 50, 150), b = ri(rng, 10, 49); expr = `${a} - ${b}`; ans = a - b; } }
  else if (t === 3) { if (k === 0) { const a = ri(rng, 12, 30), b = ri(rng, 3, 9); expr = `${a} × ${b}`; ans = a * b; } else if (k === 1) { const a = ri(rng, 2, 9), b = ri(rng, 2, 9), c = ri(rng, 3, 9); expr = `(${a} + ${b}) × ${c}`; ans = (a + b) * c; } else { const a = ri(rng, 100, 500), b = ri(rng, 100, 400), c = ri(rng, 10, 99); expr = `${a} + ${b} - ${c}`; ans = a + b - c; } }
  else { if (k === 0) { const a = ri(rng, 13, 49), b = ri(rng, 11, 29); expr = `${a} × ${b}`; ans = a * b; } else if (k === 1) { const a = ri(rng, 100, 999), b = ri(rng, 100, 999), c = ri(rng, 100, 999); expr = `${a} + ${b} + ${c}`; ans = a + b + c; } else { const a = ri(rng, 11, 25), b = ri(rng, 6, 15), c = ri(rng, 20, 99); expr = `${a} × ${b} + ${c}`; ans = a * b + c; } }
  return { id: 'm:' + expr, expr, a: String(ans) };
}
const right = (v, key) => { if (v == null) return false; if (key.num) return numOf(v) === numOf(key.a); return matchAny(String(v), [key.a, ...(key.alts || [])]); };

export default {
  id: 'speed', title: 'من الأسرع؟', icon: '⚡', desc: 'أجب بأسرع ما تستطيع: أول إجابة صحيحة تنال أعلى النقاط.',
  defaults: { time: 20, mode: 'mix' },
  schema: [S.time(20), S.rounds, S.difficulty, { k: 'mode', label: 'نوع الأسئلة', type: 'select', options: [['mix', 'حساب ومعرفة'], ['math', 'حساب ذهني'], ['know', 'معرفة عامة']] }],
  makeRound({ diff, gs, used, rng }) {
    const t = { easy: 1, medium: 2, hard: 3, impossible: 4 }[diff] || 2, mode = gs.mode || 'mix';
    if (mode === 'math' || (mode === 'mix' && rng() < 0.5)) {
      let m, i = 0; do m = genMath(t, rng); while (used.has(m.id) && ++i < 25);
      return { id: m.id, pub: { q: 'ما ناتج', expr: m.expr, kind: 'math' }, key: { a: m.a, num: true }, time: +gs.time || 20 };
    }
    const q = pickItem(KNOW, diff, used, rng);
    return { id: q.id, pub: { q: q.q, kind: 'know' }, key: { a: q.a, alts: q.alts, num: numOf(q.a) !== null }, time: +gs.time || 20 };
  },
  mount(el, ctx) {
    el.innerHTML = `<div class="q">${esc(ctx.pub.q)}${ctx.pub.expr ? ` <bdi dir="ltr" class="big">${esc(ctx.pub.expr)}</bdi> ؟` : ''}</div>
      <div class="row"><input id="sp" maxlength="40" autocomplete="off" placeholder="اكتب إجابتك"><button id="go">إرسال</button></div><p class="hint" id="st"></p>`;
    const inp = el.querySelector('#sp'), go = el.querySelector('#go'); let sent = false;
    const send = async () => { const v = inp.value.trim(); if (!v || sent) return; sent = true; go.disabled = inp.disabled = true; try { await ctx.submit(v); } catch (e) { sent = false; go.disabled = inp.disabled = false; throw e; } };
    go.onclick = send; inp.onkeydown = e => { if (e.key === 'Enter') send(); }; setTimeout(() => inp.focus(), 50);
    return { update: st => { inp.disabled = go.disabled = st.answered || sent; el.querySelector('#st').textContent = st.answered ? 'تم إرسال إجابتك ⚡' : ''; } };
  },
  evaluate({ answers, key, uids, P }) {
    const results = {}, ok = uids.filter(u => right(answers[u]?.v, key)), order = speedOrder(answers, ok);
    for (const u of uids) { const a = answers[u];
      if (!a) { results[u] = { correct: false, pts: 0, ans: '—' }; continue; }
      const i = order.indexOf(u);
      results[u] = i < 0 ? { correct: false, pts: P.wrong, ans: String(a.v) } : { correct: true, pts: P.correct + (i === 0 ? P.speed : i === 1 ? Math.round(P.speed / 2) : 0), ans: String(a.v), rank: i + 1 }; }
    return { results, reveal: { answerText: key.a, first: order[0] || null } };
  }
};
