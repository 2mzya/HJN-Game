import { DATA, choiceGame, capitals, countryNames, choicesOf } from './common.js';

export default choiceGame({
  id: 'capitals', icon: '🌍', title: 'عواصم العالم',
  desc: '128 دولة وعاصمة. اختر العاصمة الصحيحة أو الدولة صاحبة العاصمة.',
  count: DATA.countries.length, time: 15,
  gen(idx, rng) {
    const c = DATA.countries[idx % DATA.countries.length];
    if (idx % 2 === 0) return {
      prompt: 'ما عاصمة ' + c[0] + '؟', answer: c[1],
      choices: choicesOf(rng, c[1], capitals), explain: c[1] + ' عاصمة ' + c[0] + '.'
    };
    return {
      prompt: c[1] + ' عاصمة أي دولة؟', answer: c[0],
      choices: choicesOf(rng, c[0], countryNames), explain: c[1] + ' عاصمة ' + c[0] + '.'
    };
  }
});
