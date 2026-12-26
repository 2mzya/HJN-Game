import { allEntries, defaultsFor, schemaFor, pickIdx, timeFor, scramble, mountText, evalChoice } from './common.js';

export default {
  id: 'anagram', icon: '🔀', title: 'حروف مبعثرة',
  desc: 'رتب الحروف لتكوين الكلمة الصحيحة واكتبها بنفسك.',
  count: allEntries.length,
  defaults: defaultsFor(30), schema: schemaFor(),
  makeRound({ diff, gs, used, rng = Math.random }) {
    const idx = pickIdx('anagram', allEntries.length, used, rng);
    const e = allEntries[idx];
    return {
      id: 'anagram:' + idx, actor: null, priv: null, time: timeFor(gs, diff, 30),
      pub: {
        prompt: [...scramble(rng, e.word)].join(' · '),
        sub: 'كلمة من فئة ' + e.cat + '. رتب الحروف واكتب الكلمة.'
      },
      key: { answer: e.word, explain: 'الكلمة هي ' + e.word + '.' }
    };
  },
  mount(el, ctx) { return mountText(el, ctx, { placeholder: 'اكتب الكلمة هنا' }); },
  evaluate(args) { return evalChoice(args); }
};
