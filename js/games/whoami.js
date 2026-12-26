import { choiceGame, allEntries, cats, choicesOf } from './common.js';

export default choiceGame({
  id: 'whoami', icon: '🕵️', title: 'من أنا؟',
  desc: 'هويات من الحيوانات والمهن والأشياء والطبيعة، بتلميحات الفئة والحرف والطول.',
  count: allEntries.length, time: 20,
  gen(idx, rng) {
    const e = allEntries[idx % allEntries.length];
    const clean = e.word.replace(/ /g, '');
    const words = cats.find(c => c[0] === e.cat)[1];
    const pool = words.filter(w => {
      const c = w.replace(/ /g, '');
      return !(c[0] === clean[0] && c[c.length - 1] === clean[clean.length - 1] && [...c].length === [...clean].length);
    });
    return {
      prompt: 'أنا من فئة ' + e.cat + '، أبدأ بحرف «' + clean[0] + '» وعدد حروفي ' + [...clean].length + '. من أنا؟',
      sub: 'الحرف الأخير: «' + clean[clean.length - 1] + '»',
      answer: e.word, choices: choicesOf(rng, e.word, pool), explain: 'أنا ' + e.word + '.'
    };
  }
});
