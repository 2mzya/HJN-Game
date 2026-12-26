import { DATA, defaultsFor, schemaFor, pickIdx, timeFor, seeded, shuffle, distractors, ri, mountChoice, evalChoice, esc, toArr, startLocal } from './common.js';

export default {
  id: 'memory', icon: '🧠', title: 'الذاكرة',
  desc: 'احفظ الرموز التي تظهر ثم اختر ما رأيته من بين المشتتات.',
  count: DATA.emoji.length,
  defaults: defaultsFor(20), schema: schemaFor(),
  makeRound({ diff, gs, used, rng = Math.random }) {
    const idx = pickIdx('memory', DATA.emoji.length, used, rng);
    const r = seeded('memory:' + idx);
    const seq = shuffle(DATA.emoji, r).slice(0, 5);
    const answer = seq[ri(r, seq.length)];
    const others = distractors(r, DATA.emoji.filter(e => !seq.includes(e)), answer, 3);
    return {
      id: 'memory:' + idx, actor: null, priv: null, time: timeFor(gs, diff, 20, 10),
      pub: {
        prompt: 'احفظ هذه الرموز جيدًا', sub: 'ستختفي الرموز بعد لحظات، ثم اختر رمزًا رأيته.',
        seq, choices: shuffle([answer, ...others], rng)
      },
      key: { answer, explain: 'الرمز ' + answer + ' كان ضمن ما ظهر لك.' }
    };
  },
  mount(el, ctx) {
    const seq = toArr(ctx.pub?.seq);
    let inner = null, timer = 0, answered = false, shown = false;
    const showChoices = () => {
      if (shown) return;
      shown = true;
      inner = mountChoice(el, ctx, { prompt: 'أي رمز رأيته قبل قليل؟', sub: null });
      if (answered) inner.update({ answered: true });
    };
    const wait = startLocal(ctx) + 4200 - Date.now();
    if (wait <= 0) showChoices();
    else {
      el.innerHTML = '<div class="q">احفظ هذه الرموز جيدًا<small>ستختفي الرموز بعد لحظات، ثم اختر رمزًا رأيته.</small></div>' +
        '<div class="hjn-seq">' + seq.map(e => '<span>' + esc(e) + '</span>').join('') + '</div>';
      timer = setTimeout(showChoices, wait);
    }
    return {
      update(st) { if (st?.answered) { answered = true; inner?.update(st); } },
      destroy() { clearTimeout(timer); inner?.destroy?.(); }
    };
  },
  evaluate(args) { return evalChoice(args); }
};
