import { choiceGame, genMath, mathChoices, seeded } from './common.js';

export default choiceGame({
  id: 'math', icon: '➗', title: 'حساب سريع',
  desc: 'جمع وطرح وضرب وقسمة ومربعات وأولويات عمليات، بتوليد لا ينتهي.',
  count: 240, time: 15,
  gen(idx, rng) {
    const m = genMath(seeded('math:' + idx), idx);
    return {
      prompt: 'ما ناتج ' + m.expr + '؟', answer: String(m.ans),
      choices: mathChoices(rng, m.ans), explain: m.expr + ' = ' + m.ans
    };
  }
});
