// تحدي الكلمات — اكتب عدة كلمات تطابق شرطاً (حرف بداية/نهاية/طول/احتواء)
import { esc, norm, toArr, pick } from '../util.js';
import { S } from './common.js';
import { analyze, scoreRows, mountFields, mountGrid, strip } from './dna.js';

const START = [...'ابتجحدرسشعفكلمنهوي'], BASE = [...'ابتثجحخدرزسشطعغفقكلمنهوي'], ENDS = [...'نرلمتيهاد'], MID = [...'اتحدرسعلمنوي'];
const PAIRS = [['م', 'ن'], ['ك', 'ب'], ['ب', 'ن'], ['ش', 'ر'], ['ج', 'ل'], ['ح', 'ر'], ['ق', 'ل'], ['ت', 'ح'], ['م', 'ل'], ['ن', 'ر'], ['ع', 'ب'], ['ف', 'ل']];
const core = w => strip(w);
export const testCond = (w, c) => { const n = core(w), a = norm(c.a || ''), b = norm(c.b || '');
  switch (c.type) {
    case 'start': return n.startsWith(a);
    case 'end': return n.endsWith(a);
    case 'contains': return n.includes(a);
    case 'len': return n.length === +c.n;
    case 'startLen': return n.startsWith(a) && n.length === +c.n;
    case 'startEnd': return n.length > 1 && n.startsWith(a) && n.endsWith(b);
  } return false; };
export const condText = c => ({ start: `كلمات تبدأ بحرف «${c.a}»`, end: `كلمات تنتهي بحرف «${c.a}»`, contains: `كلمات تحتوي على حرف «${c.a}»`,
  len: `كلمات من ${c.n} أحرف بالضبط`, startLen: `كلمات تبدأ بحرف «${c.a}» وطولها ${c.n} أحرف`, startEnd: `كلمات تبدأ بحرف «${c.a}» وتنتهي بحرف «${c.b}»` }[c.type] || '');
const COUNT_DELTA = { easy: -2, medium: 0, hard: 1, impossible: 2 };
const validFor = cond => w => /\s/.test(w.trim()) ? 'أكثر من كلمة' : norm(w).length < 3 ? 'أقل من 3 أحرف' : testCond(w, cond) ? null : 'لا تطابق الشرط';

export default {
  id: 'words', title: 'تحدي الكلمات', icon: '⚡', desc: 'اكتب أكبر عدد من الكلمات الصحيحة التي تطابق الشرط المعروض.',
  review: true,
  defaults: { time: 45, count: 5, dupMode: 'half' },
  schema: [S.time(45), S.rounds, S.difficulty, { k: 'count', label: 'عدد الكلمات (للمستوى المتوسط)', type: 'number', min: 2, max: 10 },
    { k: 'dupMode', label: 'الكلمة المكررة بين اللاعبين', type: 'select', options: [['half', 'نصف النقاط'], ['zero', 'صفر'], ['full', 'كاملة']] }],
  makeRound({ diff, gs, used, rng }) {
    const mk = () => {
      if (diff === 'easy') return { type: 'start', a: pick(START, rng) };
      if (diff === 'medium') { const t = pick(['start', 'end', 'contains', 'len'], rng);
        return t === 'start' ? { type: t, a: pick(BASE, rng) } : t === 'end' ? { type: t, a: pick(ENDS, rng) } : t === 'contains' ? { type: t, a: pick(MID, rng) } : { type: t, n: 4 }; }
      if (diff === 'hard') return { type: 'startLen', a: pick(START, rng), n: pick([4, 5], rng) };
      const [a, b] = pick(PAIRS, rng); return { type: 'startEnd', a, b };
    };
    let cond, id, tries = 0; do { cond = mk(); id = `${cond.type}:${cond.a || ''}${cond.b || ''}${cond.n || ''}`; } while (used.has(id) && ++tries < 30);
    const count = Math.max(2, (+gs.count || 5) + (COUNT_DELTA[diff] ?? 0));
    return { id, pub: { cond, text: condText(cond), count }, key: { cond }, time: Math.max(10, Math.round((+gs.time || 45) * (diff === 'impossible' ? .8 : 1))) };
  },
  mount(el, ctx) { return mountFields(el, ctx, { labels: Array.from({ length: ctx.pub.count }, (_, i) => `كلمة ${i + 1}`), head: `<div class="q">${esc(ctx.pub.text)}</div>` }); },
  mountReview(el, ctx) { return mountGrid(el, ctx, { labels: Array.from({ length: ctx.pub.count }, (_, i) => `كلمة ${i + 1}`), validate: validFor(ctx.pub.cond), dupScope: 'all', head: `<div class="q">${esc(ctx.pub.text)}</div>` }); },
  evaluate({ pub, answers, uids, gs, P, rej }) {
    const n = +pub?.count || 0, cond = pub?.cond || {}, vals = {};
    for (const u of uids) if (answers[u]) vals[u] = Array.from({ length: n }, (_, i) => answers[u].v?.[i] ?? '');
    const an = analyze({ uids, vals, count: n, validate: validFor(cond), rej: rej || {}, dupScope: 'all' }), results = {}, per = Math.round(P.correct / (n || 1));
    for (const u of uids) {
      if (!an[u]) { results[u] = { correct: false, pts: 0, ans: '—' }; continue; }
      const { pts, valid } = scoreRows(an[u], per, Math.round(P.wrong / (n || 1)), gs?.dupMode);
      results[u] = { correct: n > 0 && valid >= Math.ceil(n * .6), pts, ans: an[u].map(c => c.w || '—').join('، '), participated: true };
    }
    return { results, reveal: { answerText: pub?.text || '' } };
  }
};
