import { DATA, choiceGame, choicesOf } from './common.js';

export default choiceGame({
  id: 'riddles', icon: '🧩', title: 'تحدي الألغاز',
  desc: '130 لغزًا قصيرًا من الأشياء والطبيعة والبادية.',
  count: DATA.riddles.length, time: 20,
  gen(idx, rng) {
    const r = DATA.riddles[idx % DATA.riddles.length];
    return {
      prompt: r[1] + '، فما هو؟', answer: r[0],
      choices: choicesOf(rng, r[0], DATA.riddles.map(x => x[0])), explain: 'الإجابة: ' + r[0] + '.'
    };
  }
});
