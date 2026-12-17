// الرسم والتخمين — الرسام يرسم الكلمة السرية والآخرون يخمّنون.
// أمان التخمين: نصوص التخمين مخزّنة في chat العام (يراها تقنياً أي عميل يقرأ قاعدة البيانات)،
// لكن الواجهة لا تعرض تخمين غيرك إلا بعد أن يعلّمه متصفح الرسام (يعرف الكلمة) بـ hint=no، وتخميناً صحيحاً يظهر كـ«خمّن إجابة صحيحة!».
import { esc, norm, pick } from '../util.js';
import { BANK } from '../data/draw.js';
import { pickItem, S, addStyle } from './common.js';

const strip = s => norm(s).replace(/^ال(?=.)/, '').replace(/\s+/g, '');
const same = (a, b) => strip(a) === strip(b) && strip(a).length > 0;
const COLORS = ['#111111', '#e53935', '#1e88e5', '#43a047', '#fdd835', '#8e24aa'];
const CSS = `.dcv{display:block;width:100%;max-width:600px;aspect-ratio:3/2;background:#fff;border:2px solid #888;border-radius:8px;touch-action:none;margin:.4rem auto}
.tools{display:flex;flex-wrap:wrap;gap:.3rem;justify-content:center}.sw{width:30px;height:30px;border-radius:50%;border:3px solid transparent;padding:0}.sw.on{border-color:#888}
.gl{max-height:160px;overflow:auto}.gl div{padding:.15rem 0}`;
const paint = (c2, s, W, H) => {
  if (s.c === 'clear') { c2.clearRect(0, 0, W, H); return; }
  const pts = String(s.p || '').split(' ').filter(Boolean).map(x => x.split(',').map(Number)); if (!pts.length) return;
  c2.strokeStyle = s.c === 'e' ? '#fff' : s.c; c2.fillStyle = c2.strokeStyle; c2.lineWidth = +s.w || 4; c2.lineCap = c2.lineJoin = 'round';
  const X = p => p[0] / 1000 * W, Y = p => p[1] / 1000 * H;
  if (pts.length === 1) { c2.beginPath(); c2.arc(X(pts[0]), Y(pts[0]), c2.lineWidth / 2, 0, 7); c2.fill(); return; }
  c2.beginPath(); c2.moveTo(X(pts[0]), Y(pts[0])); for (const p of pts.slice(1)) c2.lineTo(X(p), Y(p)); c2.stroke();
};

export default {
  id: 'draw', title: 'الرسم والتخمين', icon: '🎨', desc: 'ارسم الكلمة السرية ليخمّنها الآخرون بسرعة.',
  defaults: { time: 90 },
  schema: [S.time(90), S.rounds, S.difficulty],
  makeRound({ n, final, diff, gs, uids, onlineUids, used, rng }) {
    const it = pickItem(BANK, diff, used, rng), pool = onlineUids?.length ? onlineUids : uids, actor = final ? pick(pool, rng) : pool[(n - 1) % pool.length];
    return { id: it.id, pub: { len: [...it.w.replace(/\s/g, '')].length }, key: { w: it.w }, priv: { [actor]: it.w }, actor, time: +gs.time };
  },
  isDone({ round, chat, key, online }) {
    const guessers = online.filter(u => u !== round.actor); if (!guessers.length) return false;
    const ok = new Set(chat.filter(m => m.kind === 'g' && m.uid !== round.actor && same(m.text, key?.w)).map(m => m.uid));
    return guessers.every(u => ok.has(u));
  },
  mount(el, ctx) {
    addStyle('draw', CSS);
    const actor = ctx.isActor, W = 600, H = 400;
    el.innerHTML = `<div class="q">${actor ? `ارسم: <b class="big">${esc(ctx.priv)}</b>` : `الكلمة من ${ctx.pub.len} أحرف`}</div>
      ${actor ? `<div class="tools">${COLORS.map((c, i) => `<button class="sw ${i ? '' : 'on'}" data-c="${c}" style="background:${c}"></button>`).join('')}
        <button data-w="4" class="on">رفيع</button><button data-w="10">سميك</button><button data-c="e">ممحاة</button><button id="clr">مسح الكل</button></div>` : ''}
      <canvas class="dcv" width="${W}" height="${H}"></canvas>
      <section><div class="gl" id="gl"></div>${actor ? '<p class="hint">الآخرون يخمّنون...</p>' : '<label>تخمينك<input id="gi" maxlength="30" autocomplete="off"></label><button id="gb">خمّن</button>'}</section>`;
    const cv = el.querySelector('canvas'), c2 = cv.getContext('2d'); let color = COLORS[0], width = 4, drawing = false, buf = [], fresh = 0, timer = null, seen = new Set(), first = true;
    const pos = e => { const r = cv.getBoundingClientRect(); return [Math.round(Math.min(1000, Math.max(0, (e.clientX - r.left) / r.width * 1000))), Math.round(Math.min(1000, Math.max(0, (e.clientY - r.top) / r.height * 1000)))]; };
    const flush = () => { if (fresh > 0) { const p = buf.map(x => x.join(',')).join(' '); ctx.draw({ c: color, w: width, p }); buf = buf.slice(-1); fresh = 0; } };
    if (actor) {
      el.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { color = b.dataset.c; if (color === 'e') width = Math.max(width, 18); el.querySelectorAll('[data-c]').forEach(x => x.classList.toggle('on', x === b)); });
      el.querySelectorAll('[data-w]').forEach(b => b.onclick = () => { width = +b.dataset.w; el.querySelectorAll('[data-w]').forEach(x => x.classList.toggle('on', x === b)); });
      el.querySelector('#clr').onclick = () => { c2.clearRect(0, 0, W, H); ctx.draw({ c: 'clear', w: 0, p: '0,0' }); };
      const stroke = a => { c2.strokeStyle = color === 'e' ? '#fff' : color; c2.lineWidth = width; c2.lineCap = 'round'; c2.beginPath(); c2.moveTo(a[0] / 1000 * W, a[1] / 1000 * H); };
      cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); drawing = true; const p = pos(e); buf = [p]; fresh = 1; paint(c2, { c: color, w: width, p: p.join(',') }, W, H); timer = setInterval(flush, 150); };
      cv.onpointermove = e => { if (!drawing) return; const p = pos(e), q = buf[buf.length - 1]; buf.push(p); fresh++; stroke(q); c2.lineTo(p[0] / 1000 * W, p[1] / 1000 * H); c2.stroke(); };
      const end = () => { if (!drawing) return; drawing = false; clearInterval(timer); flush(); buf = []; };
      cv.onpointerup = cv.onpointercancel = end;
    } else {
      const gi = el.querySelector('#gi'), go = async () => { const v = gi.value.trim(); if (!v) return; gi.value = ''; await ctx.say('g', v); };
      el.querySelector('#gb').onclick = go; gi.onkeydown = e => e.key === 'Enter' && go();
    }
    const marked = new Set();
    return { update: st => {
      const strokes = [...(st.strokes || [])].sort((a, b) => a.id < b.id ? -1 : 1);
      if (!actor || first) for (const s of strokes) if (!seen.has(s.id)) { seen.add(s.id); paint(c2, s, W, H); }
      first = false;
      const chat = st.chat || [], hints = {}; chat.filter(m => m.kind === 'hint' && m.ref).forEach(h => hints[h.ref] = h.text);
      if (actor) for (const m of chat) if (m.kind === 'g' && !hints[m.id] && !marked.has(m.id)) { marked.add(m.id); ctx.say('hint', same(m.text, ctx.priv) ? 'ok' : 'no', { ref: m.id }).catch(() => marked.delete(m.id)); }
      const nm = u => esc(st.room?.players?.[u]?.name || '');
      el.querySelector('#gl').innerHTML = chat.filter(m => m.kind === 'g').map(m => {
        const h = hints[m.id], mine = m.uid === ctx.uid;
        const t = actor ? esc(m.text) + (h === 'ok' ? ' ✔' : '') : mine ? esc(m.text) + (h === 'ok' ? ' ✔ أصبت!' : '') : h === 'ok' ? 'خمّن إجابة صحيحة!' : h === 'no' ? esc(m.text) : '…';
        return `<div><b>${nm(m.uid)}:</b> ${t}</div>`; }).join('');
      const done = !actor && chat.some(m => m.kind === 'g' && m.uid === ctx.uid && hints[m.id] === 'ok'), gi = el.querySelector('#gi');
      if (gi) { gi.disabled = done; el.querySelector('#gb').disabled = done; }
    } };
  },
  evaluate({ round, key, chat, uids, P }) {
    const A = round?.actor, end = (round?.start || 0) + ((round?.time || 0) + 2) * 1000, W = key?.w, results = {};
    const gs = (chat || []).filter(m => m.kind === 'g' && m.uid !== A && (!round?.start || m.t <= end));
    const first = {}; for (const m of gs) if (!first[m.uid] && same(m.text, W)) first[m.uid] = m;
    const order = Object.keys(first).sort((a, b) => first[a].t - first[b].t), guessers = uids.filter(u => u !== A).length || 1;
    for (const u of uids) {
      if (u === A) { const c = order.length; results[u] = { correct: c > 0, pts: Math.min(c * P.correct, 2 * P.correct), ans: c ? `خمّن ${c} لاعب` : 'لم يخمّن أحد', participated: true }; continue; }
      const i = order.indexOf(u);
      results[u] = i < 0 ? { correct: false, pts: 0, ans: '—', participated: true }
        : { correct: true, pts: P.correct + Math.round(P.correct * .5 * (1 - i / guessers)) + (i === 0 ? P.speed : 0), ans: first[u].text, rank: i + 1, participated: true };
    }
    return { results, reveal: { answerText: W || '', guessed: order.length } };
  }
};
