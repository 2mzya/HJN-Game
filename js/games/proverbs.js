import { DATA, choiceGame, choicesOf } from './common.js';

export default choiceGame({
  id: 'proverbs', icon: '📜', title: 'أكمل المثل والقول',
  desc: '120 مثلًا وقولًا مشهورًا. أكمل الكلمة أو العبارة الناقصة.',
  count: DATA.proverbs.length, time: 18,
  gen(idx, rng) {
    const p = DATA.proverbs[idx % DATA.proverbs.length];
    return {
      prompt: 'أكمل: ' + p[0] + ' …', answer: p[1],
      choices: choicesOf(rng, p[1], DATA.proverbs.map(x => x[1])), explain: p[0] + ' ' + p[1] + '.'
    };
  }
});
