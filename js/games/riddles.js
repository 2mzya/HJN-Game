import { esc } from '../util.js';
import { BANK } from '../data/riddles.js';
import { canon, matchAny } from '../data/text.js';
import { pickItem, speedOrder, S } from './common.js';

const MULT = [1, 1.25, 1.5, 2];
export default {
  id: 'riddles', title: 'تحدي الألغاز', icon: '🧩', desc: 'حلّ اللغز قبل انتهاء الوقت؛ الألغاز الأصعب تمنح نقاطاً أكثر.',
  defaults: { time: 30, hints: true },
  schema: [S.time(30), S.rounds, S.difficulty, { k: 'hints', label: 'تلميح بعد نصف الوقت', type: 'bool' }],
  makeRound({ diff, gs, used, rng }) {
    const it = pickItem(BANK, diff, used, rng), w = canon(it.a).split(' ');
    return { id: it.id, pub: { q: it.q, tier: it.d, hint: gs.hints === false ? null : `الإجابة تبدأ بحرف «${w[0][0]}» وعدد كلماتها ${w.length}` }, key: { a: it.a, alts: it.alts, d: it.d }, time: +gs.time || 30 };
  },
  mount(el, ctx) {
    const half = (ctx.round.time || 30) * 500; let sent = false;
    el.innerHTML = `<div class="q"><small>مستوى ${'⭐'.repeat(ctx.pub.tier)}</small>${esc(ctx.pub.q)}</div><p class="hint" id="hn"></p>
      <div class="row"><input id="rv" maxlength="40" autocomplete="off" placeholder="إجابتك"><button id="go">إرسال</button></div><p class="hint" id="st"></p>`;
    const i = el.querySelector('#rv'), send = async () => { const v = i.value.trim(); if (!v || sent) return; sent = true; try { await ctx.submit(v); } catch (e) { sent = false; throw e; } };
    el.querySelector('#go').onclick = send; i.onkeydown = e => { if (e.key === 'Enter') send(); }; setTimeout(() => i.focus(), 50);
    return { update: st => { i.disabled = el.querySelector('#go').disabled = st.answered || sent;
      el.querySelector('#hn').textContent = ctx.pub.hint && st.remaining < half && !st.answered ? '💡 ' + ctx.pub.hint : '';
      el.querySelector('#st').textContent = st.answered ? 'تم إرسال إجابتك، بانتظار البقية...' : ''; } };
  },
  evaluate({ answers, key, uids, P }) {
    const results = {}, ok = uids.filter(u => answers[u] && matchAny(String(answers[u].v), [key.a, ...(key.alts || [])])), order = speedOrder(answers, ok), base = Math.round(P.correct * (MULT[(key.d || 1) - 1] || 1));
    for (const u of uids) { const a = answers[u]; if (!a) { results[u] = { correct: false, pts: 0, ans: '—' }; continue; }
      const i = order.indexOf(u); results[u] = i < 0 ? { correct: false, pts: P.wrong, ans: String(a.v) } : { correct: true, pts: base + (i === 0 ? Math.round(P.speed / 2) : 0), ans: String(a.v), rank: i + 1 }; }
    return { results, reveal: { answerText: key.a } };
  }
};
