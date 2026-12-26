import { letters, dnaCats, defaultsFor, schemaFor, pickIdx, timeFor, seeded, shuffle, mountFields, mountGrid, norm, ansOf, toArr, r2 } from './common.js';

export default {
  id: 'dna', icon: '🔤', title: 'حيوان جماد نبات',
  desc: 'املأ الفئات بكلمات تبدأ بالحرف المختار قبل انتهاء الوقت.',
  count: letters.length * dnaCats.length, review: true,
  defaults: defaultsFor(60), schema: schemaFor(),
  makeRound({ diff, gs, used, rng = Math.random }) {
    const count = letters.length * dnaCats.length;
    const idx = pickIdx('dna', count, used, rng);
    const letter = letters[idx % letters.length];
    const chosen = shuffle(dnaCats, seeded('dna:' + idx)).slice(0, 4);
    return {
      id: 'dna:' + idx, actor: null, priv: null, time: timeFor(gs, diff, 60, 20),
      pub: {
        prompt: 'حرف «' + letter + '»',
        sub: 'اكتب كلمة لكل فئة تبدأ بهذا الحرف. كل إجابة صحيحة تمنح نقاطًا.',
        letter, cats: chosen
      },
      key: {
        answer: chosen.join('، '), letter, cats: chosen,
        explain: 'الفئات كانت: ' + chosen.join('، ') + ' بحرف ' + letter + '.'
      }
    };
  },
  mount(el, ctx) {
    const letter = ctx.pub?.letter || '';
    return mountFields(el, ctx, {
      fields: toArr(ctx.pub?.cats).map(c => ({ label: c, placeholder: 'كلمة تبدأ بـ' + letter }))
    });
  },
  mountReview(el, ctx) { return mountGrid(el, ctx, { headers: toArr(ctx.pub?.cats) }); },
  evaluate({ pub, key, answers, uids, P, rej }) {
    const letter = key?.letter || pub?.letter || '';
    const cats = toArr(key?.cats || pub?.cats);
    const results = {};
    for (const u of uids) {
      const a = ansOf(answers, u);
      if (!a) { results[u] = { correct: false, pts: 0, ans: '—', participated: false, rank: null }; continue; }
      const vals = toArr(a.v).map(v => String(v ?? '').trim());
      const seen = new Set();
      let hits = 0;
      vals.forEach((v, i) => {
        if (v && !rej?.[u + ':' + i] && norm(v).startsWith(norm(letter)) &&
          [...norm(v).replace(/ /g, '')].length >= 2 && !seen.has(norm(v))) {
          hits++; seen.add(norm(v));
        }
      });
      results[u] = {
        correct: hits >= Math.ceil(cats.length / 2), participated: true, rank: null,
        pts: r2(cats.length ? hits / cats.length * P.correct : 0),
        ans: vals.filter(Boolean).join('، ') || '—'
      };
    }
    const rows = Object.entries(results).filter(([, r]) => r.participated).sort((a, b) => b[1].pts - a[1].pts);
    rows.forEach(([u], i) => { if (results[u].pts > 0) results[u].rank = i + 1; });
    return { results, reveal: { answerText: key?.explain || '' } };
  }
};
