import { wordPrompts, condTest, defaultsFor, schemaFor, pickIdx, timeFor, mountArea, mountGrid, norm, ansOf, toArr, r2 } from './common.js';

export default {
  id: 'words', icon: '✍️', title: 'تحدي الكلمات',
  desc: 'اكتب أكبر عدد من الكلمات التي تطابق الشرط المعروض.',
  count: wordPrompts.length, review: true,
  defaults: defaultsFor(45), schema: schemaFor(),
  makeRound({ diff, gs, used, rng = Math.random }) {
    const idx = pickIdx('words', wordPrompts.length, used, rng);
    const p = wordPrompts[idx];
    return {
      id: 'words:' + idx, actor: null, priv: null, time: timeFor(gs, diff, 45, 15),
      pub: {
        prompt: p.label,
        sub: 'اكتب الكلمات مفصولة بمسافة أو فاصلة. كل كلمة مطابقة وغير مكررة تمنح نقاطًا.',
        cond: p.cond
      },
      key: { answer: p.label, cond: p.cond, explain: 'الشرط كان: ' + p.label + '.' }
    };
  },
  mount(el, ctx) {
    return mountArea(el, ctx, {
      placeholder: 'مثال: كلمة كلمة كلمة',
      transform: v => v.split(/[\s،,؛]+/).map(s => s.trim()).filter(Boolean)
    });
  },
  mountReview(el, ctx) { return mountGrid(el, ctx, {}); },
  evaluate({ pub, key, answers, uids, P, rej }) {
    const cond = key?.cond || pub?.cond;
    const results = {};
    for (const u of uids) {
      const a = ansOf(answers, u);
      if (!a) { results[u] = { correct: false, pts: 0, ans: '—', participated: false, rank: null }; continue; }
      const vals = (Array.isArray(a.v) || (a.v && typeof a.v === 'object') ? toArr(a.v) : String(a.v || '').split(/[\s،,؛]+/))
        .map(v => String(v ?? '').trim()).filter(Boolean);
      const seen = new Set();
      let hits = 0;
      vals.forEach((v, i) => {
        if (!rej?.[u + ':' + i] && !seen.has(norm(v)) && condTest(cond, v)) { hits++; seen.add(norm(v)); }
      });
      results[u] = {
        correct: hits >= 3, participated: true, rank: null,
        pts: r2(Math.min(hits, 10) / 10 * P.correct),
        ans: vals.join('، ') || '—'
      };
    }
    const rows = Object.entries(results).filter(([, r]) => r.participated).sort((a, b) => b[1].pts - a[1].pts);
    rows.forEach(([u], i) => { if (results[u].pts > 0) results[u].rank = i + 1; });
    return { results, reveal: { answerText: key?.explain || '' } };
  }
};
