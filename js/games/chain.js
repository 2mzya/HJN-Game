import { allEntries, allWords, defaultsFor, schemaFor, pickIdx, timeFor, mountText, norm, ansOf, r2, speedFrac, rankBy } from './common.js';

export default {
  id: 'chain', icon: '🔗', title: 'سلسلة الكلمات',
  desc: 'اكتب كلمة تبدأ بآخر حرف من الكلمة المعروضة، دون تكرار.',
  count: allEntries.length,
  defaults: defaultsFor(25), schema: schemaFor(),
  makeRound({ diff, gs, used, rng = Math.random }) {
    const idx = pickIdx('chain', allEntries.length, used, rng);
    const word = allEntries[idx].word;
    const clean = word.replace(/ /g, '');
    const letter = clean[clean.length - 1];
    const example = allWords.find(w => norm(w).startsWith(norm(letter)) && norm(w) !== norm(word));
    return {
      id: 'chain:' + idx, actor: null, priv: null, time: timeFor(gs, diff, 25),
      pub: { prompt: '«' + word + '»', sub: 'اكتب كلمة تبدأ بحرف «' + letter + '»', letter },
      key: {
        answer: example || 'كلمة تبدأ بـ' + letter, letter,
        explain: example ? 'مثال صحيح: ' + example + '.' : 'أي كلمة تبدأ بـ' + letter + ' صحيحة.'
      }
    };
  },
  mount(el, ctx) { return mountText(el, ctx, { placeholder: 'اكتب كلمتك هنا' }); },
  evaluate({ round, pub, key, answers, uids, P }) {
    const letter = key?.letter || pub?.letter || '';
    const counts = {};
    for (const u of uids) {
      const v = ansOf(answers, u)?.v;
      if (v) counts[norm(v)] = (counts[norm(v)] || 0) + 1;
    }
    const results = {};
    for (const u of uids) {
      const a = ansOf(answers, u);
      if (!a || !String(a.v || '').trim()) { results[u] = { correct: false, pts: 0, ans: '—', participated: false, rank: null }; continue; }
      const v = String(a.v).trim();
      const correct = norm(v).startsWith(norm(letter)) && [...norm(v).replace(/ /g, '')].length >= 3;
      let pts = correct ? P.correct + P.speed * speedFrac(round, a.t) : P.wrong;
      if (correct && counts[norm(v)] > 1) pts = pts / 2;
      results[u] = { correct, pts: r2(pts), ans: v, participated: true, rank: null };
    }
    rankBy(results, answers, () => 0);
    return { results, reveal: { answerText: key?.explain || '' } };
  }
};
