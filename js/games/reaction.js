import { reactionPrompts, defaultsFor, schemaFor, pickIdx, timeFor, esc, ansOf, r2, clamp, startLocal } from './common.js';

export default {
  id: 'reaction', icon: '👆', title: 'سرعة رد الفعل',
  desc: 'انتظر الإشارة الخضراء ثم اضغط بأسرع ما تستطيع. الضغط المبكر يخسرك الجولة.',
  count: reactionPrompts.length,
  defaults: defaultsFor(15), schema: schemaFor(),
  makeRound({ diff, gs, used, rng = Math.random }) {
    const idx = pickIdx('reaction', reactionPrompts.length, used, rng);
    const time = timeFor(gs, diff, 15, 8);
    const delayMs = Math.round(clamp(1200 + rng() * 2800, 800, Math.max(800, time * 1000 - 2500)));
    return {
      id: 'reaction:' + idx, actor: null, priv: null, time,
      pub: {
        prompt: 'استعد…',
        sub: 'الإشارة: ' + reactionPrompts[idx] + '. اضغط عندما تصبح خضراء فقط.',
        label: reactionPrompts[idx], delayMs
      },
      key: { answer: 'رد فعل سريع', explain: 'كلما كان رد فعلك أسرع زادت نقاطك.' }
    };
  },
  mount(el, ctx) {
    const readyAt = startLocal(ctx) + (ctx.pub?.delayMs || 2000);
    let done = false, ready = false, timer = 0;
    el.innerHTML = '<div class="q">سرعة رد الفعل<small>' + esc(ctx.pub?.sub || '') + '</small></div>' +
      '<button type="button" class="hjn-react">انتظر الأخضر…</button><p class="hint hjn-msg"></p>';
    const btn = el.querySelector('.hjn-react'), msg = el.querySelector('.hjn-msg');
    const arm = () => {
      if (done) return;
      ready = true;
      btn.classList.add('ready');
      btn.textContent = 'اضغط الآن!';
    };
    const wait = readyAt - Date.now();
    if (wait <= 0) arm(); else timer = setTimeout(arm, wait);
    btn.onclick = () => {
      if (done) return;
      done = true; btn.disabled = true; clearTimeout(timer);
      if (!ready && Date.now() < readyAt) {
        btn.textContent = 'ضغطت مبكرًا!';
        msg.textContent = 'تم تسجيل إجابتك ✔ بانتظار بقية اللاعبين…';
        Promise.resolve(ctx.submit({ early: true, ms: null })).catch(() => {});
        return;
      }
      const ms = Math.max(0, Math.round(Date.now() - readyAt));
      btn.textContent = ms + ' مللي ثانية';
      msg.textContent = 'تم تسجيل إجابتك ✔ بانتظار بقية اللاعبين…';
      Promise.resolve(ctx.submit({ early: false, ms })).catch(() => {});
    };
    return {
      update(st) { if (st?.answered && !done) { done = true; btn.disabled = true; clearTimeout(timer); } },
      destroy() { clearTimeout(timer); }
    };
  },
  evaluate({ key, answers, uids, P }) {
    const results = {};
    for (const u of uids) {
      const a = ansOf(answers, u);
      if (!a || !a.v || typeof a.v !== 'object') { results[u] = { correct: false, pts: 0, ans: '—', participated: false, rank: null }; continue; }
      if (a.v.early) {
        results[u] = { correct: false, pts: r2(P.wrong), ans: 'ضغطت مبكرًا', participated: true, rank: null };
        continue;
      }
      const ms = Math.max(0, +a.v.ms || 0);
      const factor = ms < 250 ? 2 : ms < 400 ? 1.5 : ms < 650 ? 1.1 : ms < 1000 ? 0.7 : 0.4;
      results[u] = {
        correct: ms < 1000, pts: r2(factor * P.correct), participated: true, rank: null,
        ans: ms + ' مللي ثانية'
      };
    }
    const rows = Object.entries(results).filter(([, r]) => r.correct)
      .sort((a, b) => (+ansOf(answers, a[0]).v.ms || 0) - (+ansOf(answers, b[0]).v.ms || 0));
    rows.forEach(([u], i) => results[u].rank = i + 1);
    return { results, reveal: { answerText: key?.explain || 'كلما كان رد فعلك أسرع زادت نقاطك.' } };
  }
};
