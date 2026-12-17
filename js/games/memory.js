import { esc, shuffle, toArr } from '../util.js';
import { addStyle } from './common.js';
import { EMOJI, WORDS } from '../data/memory.js';

const COUNT = { easy: 4, medium: 6, hard: 9, impossible: 12 }, SHOW = { easy: 6, medium: 6, hard: 5, impossible: 4 };
const CSS = `.mem-grid{display:flex;flex-wrap:wrap;gap:.6rem;justify-content:center;margin:1rem 0}.mem-card{min-width:4.2rem;padding:.8rem 1rem;border:2px solid currentColor;border-radius:.8rem;font-size:1.6rem;text-align:center}
.mem-opts{display:flex;flex-wrap:wrap;gap:.5rem;justify-content:center;margin:1rem 0}.mem-opts button{font-size:1.3rem;min-width:4rem}`;

export default {
  id: 'memory', title: 'الذاكرة', icon: '🧠', desc: 'احفظ العناصر التي تظهر ثم اخترها من بين مشتتات بعد أن تختفي.',
  defaults: { kind: 'mix', showTime: 0, pickTime: 15 },
  schema: [{ k: 'showTime', label: 'مدة العرض بالثواني (0 = حسب الصعوبة)', type: 'number', min: 0, max: 30 }, { k: 'pickTime', label: 'مدة الاختيار (ثانية)', type: 'number', min: 5, max: 90 }, S_rounds(), S_diff(),
    { k: 'kind', label: 'نوع العناصر', type: 'select', options: [['mix', 'رموز وكلمات'], ['emoji', 'رموز فقط'], ['words', 'كلمات فقط']] }],
  makeRound({ diff, gs, rng }) {
    const n = COUNT[diff] || 6, kind = gs.kind === 'emoji' || gs.kind === 'words' ? gs.kind : rng() < 0.5 ? 'emoji' : 'words', pool = shuffle(kind === 'emoji' ? EMOJI : WORDS, rng);
    const items = pool.slice(0, n), options = shuffle([...items, ...pool.slice(n, 2 * n)], rng), showMs = (+gs.showTime > 0 ? +gs.showTime : SHOW[diff] || 6) * 1000;
    // ملاحظة: العناصر تظهر في pub (الغاية من اللعبة عرضها)؛ الغش بفحص الشبكة ممكن تقنياً.
    return { pub: { items, options, showMs, kind }, key: { items }, time: showMs / 1000 + (+gs.pickTime || 15) };
  },
  mount(el, ctx) {
    addStyle('memory', CSS);
    const { items, options, showMs, kind } = ctx.pub, sel = new Set(), now = () => Date.now() + (ctx.offset || 0), cls = kind === 'emoji' ? '' : ' style="font-size:1.1rem"';
    el.innerHTML = `<div id="mshow"><p class="hint" id="cd"></p><div class="mem-grid">${items.map(i => `<div class="mem-card"${cls}>${esc(i)}</div>`).join('')}</div></div>
      <div id="mpick" hidden><p class="hint">اختر كل ما رأيته (${items.length} عناصر) ثم اضغط إرسال</p><div class="mem-opts">${options.map((o, i) => `<button data-i="${i}">${esc(o)}</button>`).join('')}</div>
      <p><button id="go">إرسال</button> <span class="hint" id="st"></span></p></div>`;
    let answered = false, sending = false;
    const send = async () => { if (answered || sending || !sel.size) return; sending = true; try { await ctx.submit([...sel]); } catch (e) { sending = false; throw e; } };
    el.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { if (answered) return; const o = options[+b.dataset.i]; sel.has(o) ? sel.delete(o) : sel.add(o); b.classList.toggle('on', sel.has(o)); });
    el.querySelector('#go').onclick = send;
    const tick = () => { const left = showMs - (now() - ctx.round.start), showing = left > 0;
      el.querySelector('#mshow').hidden = !showing; el.querySelector('#mpick').hidden = showing;
      if (showing) el.querySelector('#cd').textContent = `تذكّر! تختفي العناصر بعد ${Math.ceil(left / 1000)} ث`; };
    tick(); const iv = setInterval(tick, 200);
    return { destroy: () => clearInterval(iv), update: st => { answered = st.answered;
      el.querySelectorAll('button').forEach(b => b.disabled = answered);
      el.querySelector('#st').textContent = answered ? 'تم إرسال إجابتك، بانتظار البقية...' : '';
      if (!answered && st.remaining < 1200 && sel.size && now() - ctx.round.start > showMs) send().catch(() => {}); } };
  },
  evaluate({ answers, key, uids, P }) {
    const results = {}, set = new Set(toArr(key.items)), n = set.size;
    for (const u of uids) { const a = answers[u]; if (!a) { results[u] = { correct: false, pts: 0, ans: '—' }; continue; }
      const ch = [...new Set(toArr(a.v).map(String))], c = ch.filter(x => set.has(x)).length, w = ch.length - c;
      results[u] = { correct: c === n && w === 0, pts: Math.round(Math.max(0, (c - w) / n) * P.correct), ans: ch.join('، ') || '—' }; }
    return { results, reveal: { answerText: toArr(key.items).join('، ') } };
  }
};
function S_rounds() { return { k: 'rounds', label: 'عدد الجولات (فارغ = إعداد الغرفة)', type: 'number', min: 1, max: 30 }; }
function S_diff() { return { k: 'difficulty', label: 'مستوى الجولات العادية', type: 'diff' }; }
