import { camelNames, defaultsFor, schemaFor, pickIdx, timeFor, seeded, shuffle, esc, toArr, ansOf, r2, clamp, deadlineLocal } from './common.js';

const FACTORS = [2.2, 1.6, 1.2, 0.8, 0.5, 0.3];

export default {
  id: 'camel', icon: '🐪', title: 'سباق الهجن',
  desc: 'اختر هجنك من 120 اسمًا، ثم شجعه بالضغط في الوقت المناسب ليتقدم.',
  count: camelNames.length,
  defaults: defaultsFor(30), schema: schemaFor(),
  makeRound({ diff, gs, used, rng = Math.random }) {
    const idx = pickIdx('camel', camelNames.length, used, rng);
    const racers = shuffle(camelNames, seeded('camel:' + idx)).slice(0, 6);
    const speeds = racers.map(() => Math.round((0.55 + rng() * 0.5) * 1000) / 1000);
    const fastest = racers[speeds.indexOf(Math.max(...speeds))];
    return {
      id: 'camel:' + idx, actor: null, priv: null, time: timeFor(gs, diff, 30, 12),
      pub: {
        prompt: 'اختر هجنك للسباق',
        sub: 'ثم اضغط زر التشجيع أثناء السباق لتمنحه دفعة. الإفراط في الضغط يتعبه.',
        racers, speeds
      },
      key: { answer: fastest, explain: 'الهجن الأسرع على الورق: ' + fastest + '، ومركز هجنك يحدد نقاطك.' }
    };
  },
  mount(el, ctx) {
    const racers = toArr(ctx.pub?.racers);
    const speeds = toArr(ctx.pub?.speeds).map(v => +v || 0.8);
    const deadline = deadlineLocal(ctx);
    let chosen = -1, done = false, raf = 0, timers = [];
    const later = (fn, ms) => { const t = setTimeout(fn, Math.max(0, ms)); timers.push(t); return t; };
    const submitPlace = (place, posArr) => {
      if (done) return;
      done = true;
      cancelAnimationFrame(raf);
      timers.forEach(clearTimeout);
      const order = posArr.map((p, i) => [p, i]).sort((a, b) => b[0] - a[0]);
      el.innerHTML = '<div class="q">انتهى السباق!<small>الفائز في سباقك: ' + esc(racers[order[0][1]]) +
        ' — هجنك ' + esc(racers[chosen]) + ' حل في المركز ' + place + '</small></div>' +
        '<p class="hint">تم تسجيل نتيجتك ✔ بانتظار بقية اللاعبين…</p>';
      Promise.resolve(ctx.submit({ camel: chosen, name: racers[chosen], place })).catch(() => {});
    };
    const runRace = pickIdxLocal => {
      if (done || chosen >= 0) return;
      chosen = pickIdxLocal;
      timers.forEach(clearTimeout); timers = [];
      el.innerHTML = '<div class="q">انطلق السباق!<small>هجنك: ' + esc(racers[chosen]) + ' ⭐ — اضغط تشجيع بذكاء</small></div>' +
        racers.map((r, i) => '<div class="hjn-lane"><small>' + esc(r) + (i === chosen ? ' ⭐' : '') +
          '</small><div class="hjn-finish"></div><span class="hjn-camel" data-camel="' + i + '" style="inset-inline-start:0">🐪</span></div>').join('') +
        '<button type="button" class="hjn-boost">📣 شجع هجنك</button><p class="hint hjn-msg"></p>';
      const spans = [...el.querySelectorAll('[data-camel]')];
      const msg = el.querySelector('.hjn-msg');
      const posArr = racers.map(() => 0);
      const remain = clamp((deadline - Date.now()) / 1000 - 0.7, 3, 11);
      const scale = 8.21 / remain;
      let boost = 0, boosts = 0, lastT = performance.now();
      el.querySelector('.hjn-boost').onclick = () => {
        boosts++;
        boost = boosts > 14 ? -0.25 : 0.55;
        if (boosts > 14) msg.textContent = 'أتعبت هجنك بالإفراط في التشجيع!';
      };
      const finish = () => {
        const order = posArr.map((p, i) => [p, i]).sort((a, b) => b[0] - a[0]);
        submitPlace(order.findIndex(([, i]) => i === chosen) + 1, posArr);
      };
      const step = now => {
        if (done) return;
        const dt = Math.min(50, now - lastT) / 1000;
        lastT = now;
        boost *= Math.pow(0.92, dt * 60);
        for (let i = 0; i < posArr.length; i++) {
          posArr[i] += ((speeds[i] || 0.8) + (i === chosen ? boost : 0) + (Math.random() - 0.5) * 0.25) * dt * 14 * scale;
          if (spans[i]) spans[i].style.insetInlineStart = Math.min(92, Math.max(0, posArr[i])) + '%';
        }
        if (Math.max(...posArr) >= 92) { finish(); return; }
        raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
      later(finish, deadline - Date.now() - 400);
    };
    el.innerHTML = '<div class="q">' + esc(ctx.pub?.prompt || 'اختر هجنك للسباق') +
      '<small>' + esc(ctx.pub?.sub || '') + '</small></div>' +
      '<div class="choices four">' + racers.map((r, i) =>
        '<button type="button" data-pick="' + i + '">🐪 ' + esc(r) + '</button>').join('') + '</div>' +
      '<p class="hint">إن لم تختر، سيبدأ السباق بهجنك الأول تلقائيًا.</p>';
    el.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => runRace(+b.dataset.pick));
    later(() => runRace(0), Math.min(8000, Math.max(1200, deadline - Date.now() - 6500)));
    return {
      update(st) {
        if (st?.answered && !done) {
          done = true;
          cancelAnimationFrame(raf);
          timers.forEach(clearTimeout);
        }
      },
      destroy() { cancelAnimationFrame(raf); timers.forEach(clearTimeout); }
    };
  },
  evaluate({ key, answers, uids, P }) {
    const results = {};
    for (const u of uids) {
      const a = ansOf(answers, u);
      if (!a || !a.v || typeof a.v !== 'object' || !a.v.place) {
        results[u] = { correct: false, pts: 0, ans: '—', participated: false, rank: null };
        continue;
      }
      const place = clamp(Math.round(+a.v.place) || 6, 1, 6);
      results[u] = {
        correct: place <= 3, participated: true, rank: null,
        pts: r2((FACTORS[place - 1] / 1.1) * P.correct),
        ans: 'المركز ' + place + (a.v.name ? ' — ' + a.v.name : '')
      };
    }
    const rows = Object.entries(results).filter(([, r]) => r.participated)
      .sort((a, b) => (+ansOf(answers, a[0]).v.place || 6) - (+ansOf(answers, b[0]).v.place || 6));
    rows.forEach(([u], i) => results[u].rank = i + 1);
    return { results, reveal: { answerText: key?.explain || '' } };
  }
};
