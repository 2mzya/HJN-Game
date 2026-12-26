import { DATA, choiceGame, allEntries, capitals, cats, pick } from './common.js';

export default choiceGame({
  id: 'tf', icon: '✅', title: 'صح أم خطأ',
  desc: 'معلومات سريعة عن العواصم والتصنيفات. قرر قبل انتهاء الوقت.',
  count: DATA.countries.length + allEntries.length, time: 12,
  gen(idx, rng) {
    const truth = rng() < 0.5;
    if (idx < DATA.countries.length) {
      const c = DATA.countries[idx];
      const cap = truth ? c[1] : pick(capitals.filter(x => x !== c[1]), rng);
      return {
        prompt: 'عاصمة ' + c[0] + ' هي ' + cap + '.', choices: ['صح', 'خطأ'],
        answer: truth ? 'صح' : 'خطأ', explain: 'عاصمة ' + c[0] + ' هي ' + c[1] + '.'
      };
    }
    const e = allEntries[idx - DATA.countries.length];
    const shown = truth ? e.cat : pick(cats.map(c => c[0]).filter(c => c !== e.cat), rng);
    return {
      prompt: '«' + e.word + '» من فئة ' + shown + '.', choices: ['صح', 'خطأ'],
      answer: truth ? 'صح' : 'خطأ', explain: '«' + e.word + '» من فئة ' + e.cat + '.'
    };
  }
});
