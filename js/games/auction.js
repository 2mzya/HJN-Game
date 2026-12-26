import { DATA, capitals, defaultsFor, schemaFor, pickIdx, timeFor, pick, esc, norm, ansOf, r2, clamp } from './common.js';

const PRESETS = [10, 25, 50, 75, 100];

export default {
  id: 'auction', icon: '💰', title: 'مزاد المخاطرة',
  desc: 'راهن بنسبة من نقاطك على سؤال صح أم خطأ: اربح مقدارها أو اخسره.',
  count: DATA.countries.length,
  defaults: defaultsFor(20), schema: schemaFor(),
  makeRound({ diff, gs, used, rng = Math.random }) {
    const idx = pickIdx('auction', DATA.countries.length, used, rng);
    const c = DATA.countries[idx];
    const truth = rng() < 0.5;
    const cap = truth ? c[1] : pick(capitals.filter(x => x !== c[1]), rng);
    return {
      id: 'auction:' + idx, actor: null, priv: null, time: timeFor(gs, diff, 20),
      pub: {
        prompt: 'عاصمة ' + c[0] + ' هي ' + cap + '.',
        sub: 'اختر نسبة من نقاطك تراهن بها، ثم قرر: صح أم خطأ؟',
        choices: ['صح', 'خطأ']
      },
      key: { answer: truth ? 'صح' : 'خطأ', explain: 'عاصمة ' + c[0] + ' هي ' + c[1] + '.' }
    };
  },
  mount(el, ctx) {
    const score = ctx.players?.[ctx.uid]?.score || 0;
    let pct = 25, done = false;
    el.innerHTML = '<div class="q">' + esc(ctx.pub?.prompt || '') + '<small>' + esc(ctx.pub?.sub || '') + '</small></div>' +
      '<p class="hint">نقاطك الحالية: <b>' + esc(score) + '</b> — كم بالمئة تراهن؟</p>' +
      '<div class="choices four hjn-pcts">' + PRESETS.map(p =>
        '<button type="button" data-p="' + p + '"' + (p === pct ? ' class="on"' : '') + '>' + p + '٪</button>').join('') + '</div>' +
      '<label>أو نسبة من اختيارك<input class="hjn-custom" type="number" min="0" max="100" placeholder="مثال: 40"></label>' +
      '<p class="hint hjn-wager"></p>' +
      '<div class="choices two"><button type="button" data-choice="صح">صح</button><button type="button" data-choice="خطأ">خطأ</button></div>' +
      '<p class="hint hjn-msg"></p>';
    const wager = el.querySelector('.hjn-wager'), msg = el.querySelector('.hjn-msg');
    const custom = el.querySelector('.hjn-custom');
    const pctBtns = [...el.querySelectorAll('[data-p]')];
    const choiceBtns = [...el.querySelectorAll('[data-choice]')];
    const base = Math.abs(score) || 100;
    const refresh = () => {
      pctBtns.forEach(b => b.classList.toggle('on', +b.dataset.p === pct));
      wager.textContent = 'رهانك: ' + pct + '٪ من نقاطك = ' + r2(pct / 100 * base) +
        ' نقطة. إن أصبت ربحت ضعفه، وإن أخطأت خسرته.';
    };
    pctBtns.forEach(b => b.onclick = () => { if (!done) { pct = +b.dataset.p; custom.value = ''; refresh(); } });
    custom.oninput = () => {
      const v = clamp(Math.round(+custom.value || 0), 0, 100);
      if (custom.value !== '') pct = v;
      refresh();
    };
    choiceBtns.forEach(b => b.onclick = () => {
      if (done) return;
      done = true;
      [...pctBtns, ...choiceBtns].forEach(x => x.disabled = true);
      custom.disabled = true;
      b.classList.add('on');
      msg.textContent = 'تم تسجيل رهانك ✔ بانتظار بقية اللاعبين…';
      Promise.resolve(ctx.submit({ pct, choice: b.dataset.choice })).catch(() => {
        done = false;
        [...pctBtns, ...choiceBtns].forEach(x => x.disabled = false);
        custom.disabled = false;
        msg.textContent = 'تعذر الإرسال، حاول مرة أخرى';
      });
    });
    refresh();
    return {
      update(st) {
        if (st?.answered && !done) {
          done = true;
          [...pctBtns, ...choiceBtns].forEach(x => x.disabled = true);
          custom.disabled = true;
          msg.textContent = 'تم تسجيل رهانك ✔ بانتظار بقية اللاعبين…';
        }
      },
      destroy() {}
    };
  },
  evaluate({ key, answers, uids, players, P }) {
    const results = {};
    for (const u of uids) {
      const a = ansOf(answers, u);
      if (!a || !a.v || typeof a.v !== 'object' || !a.v.choice) {
        results[u] = { correct: false, pts: 0, ans: '—', participated: false, rank: null };
        continue;
      }
      const pct = clamp(+a.v.pct || 0, 0, 100);
      const base = Math.abs(players?.[u]?.score || 0) || Math.abs(P.correct) || 100;
      const wager = pct / 100 * base;
      const correct = norm(a.v.choice) === norm(key?.answer);
      results[u] = {
        correct, participated: true, rank: null,
        pts: r2(correct ? 2 * wager : -wager),
        ans: a.v.choice + ' (رهان ' + pct + '٪)'
      };
    }
    const rows = Object.entries(results).filter(([, r]) => r.correct).sort((a, b) => b[1].pts - a[1].pts);
    rows.forEach(([u], i) => results[u].rank = i + 1);
    return { results, reveal: { answerText: key?.explain || '' } };
  }
};
