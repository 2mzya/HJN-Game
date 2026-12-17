import { esc } from '../util.js';
import { BANK, CATS } from '../data/tf.js';
import { pickItem, S } from './common.js';

export default {
  id: 'tf', title: 'صح أم خطأ', icon: '✅', desc: 'اقرأ المعلومة وقرّر هل هي صحيحة أم خاطئة.',
  defaults: { time: 15, category: 'all' },
  schema: [S.time(15), S.rounds, S.difficulty, { k: 'category', label: 'التصنيف', type: 'select', options: [['all', 'الكل'], ...CATS.map(c => [c, c])] }],
  makeRound({ diff, gs, used, rng }) {
    const q = pickItem(BANK, diff, used, rng, x => gs.category === 'all' || !gs.category || x.c === gs.category);
    return { id: q.id, pub: { q: q.q, cat: q.c }, key: { a: q.a }, time: +gs.time };
  },
  // mount: يُستدعى مرة لكل جولة؛ يعيد {update(st)} حيث st = {answered, remaining, room, chat}
  mount(el, ctx) {
    el.innerHTML = `<div class="q"><small>${esc(ctx.pub.cat)}</small>${esc(ctx.pub.q)}</div>
      <div class="choices two"><button data-v="1" class="ok">صح ✔</button><button data-v="0" class="no">خطأ ✘</button></div><p class="hint" id="st"></p>`;
    let chosen = null;
    el.querySelectorAll('[data-v]').forEach(b => b.onclick = async () => { chosen = b.dataset.v === '1'; await ctx.submit(chosen); });
    return { update: st => {
      el.querySelectorAll('[data-v]').forEach(b => { b.disabled = st.answered; b.classList.toggle('on', st.answered && chosen !== null && (b.dataset.v === '1') === chosen); });
      el.querySelector('#st').textContent = st.answered ? 'تم إرسال إجابتك، بانتظار البقية...' : '';
    } };
  },
  evaluate({ answers, key, uids, P }) {
    const results = {};
    for (const u of uids) { const a = answers[u];
      results[u] = !a ? { correct: false, pts: 0, ans: '—' } : { correct: a.v === key.a, pts: a.v === key.a ? P.correct : P.wrong, ans: a.v ? 'صح' : 'خطأ' }; }
    return { results, reveal: { answerText: key.a ? 'صح ✔' : 'خطأ ✘' } };
  }
};
