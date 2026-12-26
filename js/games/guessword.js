import { choiceGame, allEntries, cats, choicesOf, scramble } from './common.js';

export default choiceGame({
  id: 'guessword', icon: '💬', title: 'خمّن الكلمة',
  desc: 'كلمة سرية بتلميحات الفئة والحروف المبثرة والبداية والنهاية.',
  count: allEntries.length, time: 20,
  gen(idx, rng) {
    const e = allEntries[idx % allEntries.length];
    const clean = e.word.replace(/ /g, '');
    const words = cats.find(c => c[0] === e.cat)[1];
    const pool = words.filter(w => [...w.replace(/ /g, '')].sort().join('') !== [...clean].sort().join(''));
    return {
      prompt: 'كلمة من ' + e.cat + ': ' + [...scramble(rng, e.word)].join(' · '),
      sub: 'تبدأ بـ«' + clean[0] + '» وتنتهي بـ«' + clean[clean.length - 1] + '» وعدد حروفها ' + [...clean].length,
      answer: e.word, choices: choicesOf(rng, e.word, pool), explain: 'الكلمة هي ' + e.word + '.'
    };
  }
});
