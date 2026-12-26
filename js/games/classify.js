import { choiceGame, allEntries, cats, shuffle } from './common.js';

export default choiceGame({
  id: 'classify', icon: '🗂️', title: 'التصنيف السريع',
  desc: 'صنف الكلمة في فئتها الصحيحة: حيوانات، أطعمة، أشياء، طبيعة أو مهن.',
  count: allEntries.length, time: 12,
  gen(idx, rng) {
    const e = allEntries[idx % allEntries.length];
    return {
      prompt: '«' + e.word + '»', sub: 'إلى أي فئة ينتمي؟', answer: e.cat,
      choices: shuffle(cats.map(c => c[0]), rng), explain: '«' + e.word + '» من ' + e.cat + '.'
    };
  }
});
