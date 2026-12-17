import { esc, shuffle } from '../util.js';
import { BANK, CATS } from '../data/proverbs.js';
import { canon } from '../data/text.js';
import { pickItem, S } from './common.js';

// تطابق تام، أو احتواء التكملة كاملة، أو ≥80% من كلمات التكملة (للتكملات متعددة الكلمات)
export function proverbOk(v, key) {
  const c = canon(v); if (!c) return false;
  const acc = [key.a, ...(key.alts || [])].map(canon).filter(Boolean);
  if (acc.includes(c) || acc.some(a => (' ' + c + ' ').includes(' ' + a + ' '))) return true;
  const R = acc[0].split(' '), A = new Set(c.split(' '));
  return R.length > 1 && R.filter(w => A.has(w)).length / R.length >= 0.8;
}
export default {
  id: 'proverbs', title: 'أكمل المثل', icon: '📜', desc: 'أكمل المثل أو القول المشهور من بدايته.',
  defaults: { time: 25, category: 'all', mode: 'auto' },
  schema: [S.time(25), S.rounds, S.difficulty,
    { k: 'category', label: 'الفئة', type: 'select', options: [['all', 'الكل'], ...CATS.map(c => [c, c])] },
    { k: 'mode', label: 'طريقة الإجابة', type: 'select', options: [['auto', 'تلقائي (اختيار للسهل والمتوسط)'], ['text', 'كتابة'], ['choice', 'اختيار من متعدد']] }],
  makeRound({ diff, gs, used, rng }) {
    const it = pickItem(BANK, diff, used, rng, x => !gs.category || gs.category === 'all' || x.c === gs.category);
    const mode = gs.mode === 'text' || gs.mode === 'choice' ? gs.mode : (diff === 'easy' || diff === 'medium' ? 'choice' : 'text'), pub = { s: it.s, cat: it.c, mode };
    if (mode === 'choice') {
      const others = shuffle(BANK.filter(x => canon(x.r) !== canon(it.r)), rng), same = others.filter(x => x.c === it.c), pool = [...same, ...others.filter(x => x.c !== it.c)];
      const ds = []; for (const x of pool) { if (ds.length === 3) break; if (!ds.some(d => canon(d) === canon(x.r))) ds.push(x.r); }
      pub.options = shuffle([it.r, ...ds], rng);
    }
    return { id: it.id, pub, key: { a: it.r, alts: it.alts }, time: +gs.time || 25 };
  },
  mount(el, ctx) {
    const p = ctx.pub; let sent = false;
    el.innerHTML = `<div class="q"><small>${esc(p.cat)}</small>${esc(p.s)} <b>...</b></div>` + (p.mode === 'choice'
      ? `<div class="choices">${p.options.map((o, i) => `<button data-i="${i}">${esc(o)}</button>`).join('')}</div>`
      : `<div class="row"><input id="pv" maxlength="60" autocomplete="off" placeholder="أكمل المثل"><button id="go">إرسال</button></div>`) + '<p class="hint" id="st"></p>';
    const send = async v => { if (sent || !String(v).trim()) return; sent = true; try { await ctx.submit(String(v).trim()); } catch (e) { sent = false; throw e; } };
    if (p.mode === 'choice') el.querySelectorAll('[data-i]').forEach(b => b.onclick = async () => { await send(p.options[+b.dataset.i]); b.classList.add('on'); });
    else { const i = el.querySelector('#pv'); el.querySelector('#go').onclick = () => send(i.value); i.onkeydown = e => { if (e.key === 'Enter') send(i.value); }; setTimeout(() => i.focus(), 50); }
    return { update: st => { el.querySelectorAll('button,input').forEach(b => b.disabled = st.answered || sent); el.querySelector('#st').textContent = st.answered ? 'تم إرسال إجابتك، بانتظار البقية...' : ''; } };
  },
  evaluate({ answers, key, uids, P }) {
    const results = {};
    for (const u of uids) { const a = answers[u]; if (!a) { results[u] = { correct: false, pts: 0, ans: '—' }; continue; }
      const ok = proverbOk(a.v, key); results[u] = { correct: ok, pts: ok ? P.correct : P.wrong, ans: String(a.v) }; }
    return { results, reveal: { answerText: key.a } };
  }
};
