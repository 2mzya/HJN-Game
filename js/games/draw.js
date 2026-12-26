import { drawPool, defaultsFor, schemaFor, pickIdx, timeFor, choicesOf, esc, toArr, norm, ansOf, r2, speedFrac, mountChoice } from './common.js';

const COLORS = ['#2b2115', '#c0392b', '#2471a3', '#229954', '#b7950b', '#7d3c98'];
const WIDTHS = [3, 7, 13];

export default {
  id: 'draw', icon: '🎨', title: 'الرسم والتخمين',
  desc: 'ارسم الكلمة السرية على الشاشة، ويخمنها بقية اللاعبين من الخيارات أثناء الرسم.',
  count: drawPool.length,
  defaults: defaultsFor(60), schema: schemaFor(),
  makeRound({ n, final, diff, gs, uids, onlineUids, used, rng = Math.random }) {
    const idx = pickIdx('draw', drawPool.length, used, rng);
    const word = drawPool[idx];
    const pool = (onlineUids && onlineUids.length ? onlineUids : uids) || [];
    const actor = pool.length ? (final ? pool[Math.floor(rng() * pool.length)] : pool[((n || 1) - 1) % pool.length]) : null;
    return {
      id: 'draw:' + idx, actor, time: timeFor(gs, diff, 60, 15),
      priv: actor ? { [actor]: { word } } : null,
      pub: {
        prompt: 'ما الذي يُرسم؟', sub: 'عدد حروف الكلمة: ' + [...word.replace(/ /g, '')].length,
        len: [...word.replace(/ /g, '')].length, choices: choicesOf(rng, word, drawPool)
      },
      key: { answer: word, explain: 'الكلمة التي رُسمت هي ' + word + '.' }
    };
  },
  mount(el, ctx) {
    const word = typeof ctx.priv === 'string' ? ctx.priv : ctx.priv?.word;
    const solo = Object.keys(ctx.players || {}).length <= 1;
    const canDraw = ctx.isActor || solo;
    el.innerHTML =
      (canDraw
        ? '<div class="q">ارسم: ' + esc(word || 'كلمتك السرية') + '<small>بقية اللاعبين يخمنون من الخيارات أثناء رسمك</small></div>'
        : '<div class="q">ما الذي يُرسم؟<small>' + esc(ctx.pub?.sub || '') + ' — اختر من الخيارات أسفل اللوحة</small></div>') +
      '<canvas class="hjn-canvas" width="900" height="560" aria-label="لوحة الرسم"></canvas>' +
      (canDraw
        ? '<div class="row hjn-tools">' + COLORS.map((c, i) => '<button type="button" class="hjn-sw' + (i === 0 ? ' on' : '') + '" data-c="' + c + '" style="background:' + c + '" aria-label="لون"></button>').join('') +
          WIDTHS.map((w, i) => '<button type="button" data-w="' + w + '"' + (i === 1 ? ' class="on"' : '') + '>' + ['رفيع', 'متوسط', 'عريض'][i] + '</button>').join('') +
          '<button type="button" data-clear="1">مسح الرسم</button></div>'
        : '') +
      '<div class="hjn-guess"></div>';
    const canvas = el.querySelector('.hjn-canvas');
    const g = canvas.getContext('2d');
    g.lineCap = 'round'; g.lineJoin = 'round';
    let color = COLORS[0], width = WIDTHS[1], drawing = false, last = null, buffer = [], lastSent = 0, rendered = 0;
    const drawSeg = (c, w, pts) => {
      if (!pts.length) return;
      g.strokeStyle = c; g.lineWidth = Math.max(1, w * canvas.width);
      g.beginPath();
      g.moveTo(pts[0][0] * canvas.width, pts[0][1] * canvas.height);
      if (pts.length === 1) g.lineTo(pts[0][0] * canvas.width + 0.1, pts[0][1] * canvas.height + 0.1);
      for (const p of pts.slice(1)) g.lineTo(p[0] * canvas.width, p[1] * canvas.height);
      g.stroke();
    };
    const flush = force => {
      if (!buffer.length) return;
      const now = Date.now();
      if (!force && now - lastSent < 90 && buffer.length < 14) return;
      const pts = buffer;
      buffer = [pts[pts.length - 1]];
      lastSent = now;
      Promise.resolve(ctx.draw({ c: color, w: width / canvas.width, p: pts })).catch(() => {});
    };
    const pos = e => {
      const r = canvas.getBoundingClientRect();
      return [Math.round((e.clientX - r.left) / r.width * 1000) / 1000, Math.round((e.clientY - r.top) / r.height * 1000) / 1000];
    };
    if (canDraw) {
      canvas.addEventListener('pointerdown', e => {
        drawing = true; last = pos(e); buffer = [last];
        try { canvas.setPointerCapture(e.pointerId); } catch {}
        drawSeg(color, width / canvas.width, [last]);
      });
      canvas.addEventListener('pointermove', e => {
        if (!drawing) return;
        const p = pos(e);
        drawSeg(color, width / canvas.width, [last, p]);
        last = p; buffer.push(p); flush(false);
      });
      const stop = () => { if (drawing) { drawing = false; flush(true); buffer = []; } };
      canvas.addEventListener('pointerup', stop);
      canvas.addEventListener('pointercancel', stop);
      el.querySelectorAll('[data-c]').forEach(b => b.onclick = () => {
        color = b.dataset.c;
        el.querySelectorAll('[data-c]').forEach(x => x.classList.toggle('on', x === b));
      });
      el.querySelectorAll('[data-w]').forEach(b => b.onclick = () => {
        width = +b.dataset.w;
        el.querySelectorAll('[data-w]').forEach(x => x.classList.toggle('on', x === b));
      });
      el.querySelector('[data-clear]').onclick = () => {
        g.clearRect(0, 0, canvas.width, canvas.height);
        Promise.resolve(ctx.draw({ clear: true, c: '#00000000', w: 0, p: [] })).catch(() => {});
      };
    }
    let guesser = null;
    if (!ctx.isActor || solo) {
      guesser = mountChoice(el.querySelector('.hjn-guess'), ctx, { prompt: 'اختر الكلمة التي تُرسم', sub: null });
    }
    return {
      update(st) {
        guesser?.update(st);
        const strokes = st?.strokes || [];
        if (strokes.length < rendered) { rendered = 0; g.clearRect(0, 0, canvas.width, canvas.height); }
        for (let i = rendered; i < strokes.length; i++) {
          const s = strokes[i];
          if (s.clear || s.c === '#00000000') { g.clearRect(0, 0, canvas.width, canvas.height); continue; }
          const pts = toArr(s.p).map(pt => Array.isArray(pt) ? pt : (pt && pt.x !== undefined ? [pt.x, pt.y] : toArr(pt)));
          drawSeg(s.c || COLORS[0], s.w || WIDTHS[1] / canvas.width, pts);
        }
        rendered = strokes.length;
      },
      destroy() { guesser?.destroy?.(); }
    };
  },
  isDone({ round, answered, online }) {
    const done = new Set(answered || []);
    const guessers = (online || []).filter(u => u !== round?.actor);
    if (!guessers.length) return done.has(round?.actor);
    return guessers.every(u => done.has(u));
  },
  evaluate({ round, key, answers, uids, P }) {
    const answer = key?.answer;
    const actor = round?.actor;
    const results = {};
    let correctCount = 0, firstT = Infinity;
    for (const u of uids) {
      if (u === actor) continue;
      const a = ansOf(answers, u);
      if (a && norm(a.v) === norm(answer)) { correctCount++; if ((a.t || 0) < firstT) firstT = a.t || 0; }
    }
    for (const u of uids) {
      const a = ansOf(answers, u);
      if (u === actor && uids.length > 1) {
        results[u] = {
          correct: correctCount > 0, participated: true, ans: String(answer ?? '—'), rank: null,
          pts: r2(Math.min(2 * P.correct, correctCount * P.correct))
        };
        continue;
      }
      if (!a || a.v == null || a.v === '') { results[u] = { correct: false, pts: 0, ans: '—', participated: false, rank: null }; continue; }
      const correct = norm(a.v) === norm(answer);
      results[u] = {
        correct, participated: true, ans: String(a.v), rank: null,
        pts: r2(correct ? P.correct + P.speed * speedFrac(round, a.t) + ((a.t || 0) === firstT ? P.speed : 0) : P.wrong)
      };
    }
    const rows = Object.entries(results).filter(([u, r]) => r.correct && u !== actor)
      .sort((a, b) => (ansOf(answers, a[0])?.t || 0) - (ansOf(answers, b[0])?.t || 0));
    rows.forEach(([u], i) => results[u].rank = i + 1);
    if (actor && results[actor]?.correct) results[actor].rank = 1;
    return { results, reveal: { answerText: key?.explain || String(answer ?? '') } };
  }
};
