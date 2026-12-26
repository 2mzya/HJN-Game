import { choiceGame, choicesOf, genSequence, seeded } from './common.js';

export default choiceGame({
  id: 'sequence', icon: '🔢', title: 'ماذا ينقص؟',
  desc: 'اكتشف نمط التسلسل العددي واختر الرقم التالي.',
  count: 160, time: 25,
  gen(idx, rng) {
    const s = genSequence(seeded('sequence:' + idx), idx);
    return {
      prompt: s.seq.join(' ، ') + ' ، ؟', sub: 'ما الرقم التالي في التسلسل؟',
      answer: String(s.ans),
      choices: choicesOf(rng, String(s.ans), [s.ans + 1, s.ans - 1, s.ans + 5, s.ans - 5, s.ans * 2].map(String)),
      explain: 'التسلسل الكامل: ' + [...s.seq, s.ans].join(' ، ') + '.'
    };
  }
});
