import { DATA, choiceGame, allEntries, capitals, cats, choicesOf, genMath, mathChoices, seeded } from './common.js';

export default choiceGame({
  id: 'speed', icon: '⚡', title: 'من الأسرع؟',
  desc: 'أسئلة خاطفة من العواصم والحساب والتصنيف. السرعة تصنع الفارق.',
  count: 384, time: 10,
  gen(idx, rng) {
    const kind = idx % 3, sub = Math.floor(idx / 3);
    if (kind === 0) {
      const c = DATA.countries[sub % DATA.countries.length];
      return {
        prompt: 'ما عاصمة ' + c[0] + '؟', answer: c[1],
        choices: choicesOf(rng, c[1], capitals), explain: 'عاصمة ' + c[0] + ' هي ' + c[1] + '.'
      };
    }
    if (kind === 1) {
      const m = genMath(seeded('speed:' + idx), sub);
      return {
        prompt: 'ما ناتج ' + m.expr + '؟', answer: String(m.ans),
        choices: mathChoices(rng, m.ans), explain: m.expr + ' = ' + m.ans
      };
    }
    const e = allEntries[(sub * 11) % allEntries.length];
    return {
      prompt: 'إلى أي فئة ينتمي «' + e.word + '»؟', answer: e.cat,
      choices: choicesOf(rng, e.cat, cats.map(c => c[0])), explain: '«' + e.word + '» من ' + e.cat + '.'
    };
  }
});
