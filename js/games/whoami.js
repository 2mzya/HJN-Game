// من أنا؟ — لعبة أدوار: صاحب الدور يسأل أسئلة نعم/لا ويجيب الآخرون، ثم يخمّن هويته.
import { esc, norm, pick } from '../util.js';
import { BANK } from '../data/whoami.js';
import { pickItem, S, addStyle } from './common.js';

const strip = s => norm(s).replace(/^ال(?=.)/, '').replace(/\s+/g, '');
export const matches = (text, alts) => { const t = strip(text), toks = norm(text).split(' ').map(strip);
  return t.length >= 2 && (alts || []).some(a => { const x = strip(a); return t === x || toks.includes(x) || (x.length >= 4 && t.includes(x)); }); };
const CSS = `.qa{display:flex;justify-content:space-between;gap:.5rem;align-items:center;padding:.4rem 0;border-bottom:1px solid #8884}.qa .tally{white-space:nowrap}
.ans button{margin:0 .15rem}.fin{color:#d9a400}`;
const altsOf = key => Object.values(key?.alts || {});

export default {
  id: 'whoami', title: 'من أنا؟', icon: '🕵️', desc: 'لاعب واحد لا يعرف هويته، يسأل بنعم/لا والبقية يجيبون حتى يخمّنها.',
  defaults: { time: 120, guesses: 3, maxQ: 10 },
  schema: [S.time(120), S.rounds, S.difficulty, { k: 'guesses', label: 'عدد محاولات التخمين', type: 'number', min: 1, max: 6 }, { k: 'maxQ', label: 'أقصى عدد أسئلة', type: 'number', min: 3, max: 30 }],
  makeRound({ n, final, diff, gs, uids, onlineUids, used, rng }) {
    const it = pickItem(BANK, diff, used, rng), pool = onlineUids?.length ? onlineUids : uids, actor = final ? pick(pool, rng) : pool[(n - 1) % pool.length];
    const priv = {}; for (const u of uids) if (u !== actor) priv[u] = it.name;
    return { id: it.id, pub: { cat: it.c }, key: { name: it.name, alts: it.alts }, priv, actor, time: +gs.time };
  },
  isDone({ chat, key, round, gs }) {
    const fin = chat.filter(m => m.kind === 'final' && m.uid === round.actor).slice(0, +gs.guesses || 3);
    return fin.some(m => matches(m.text, altsOf(key))) || fin.length >= (+gs.guesses || 3);
  },
  mount(el, ctx) {
    addStyle('whoami', CSS);
    const G = +ctx.gs.guesses || 3, MQ = +ctx.gs.maxQ || 10, actor = ctx.isActor;
    el.innerHTML = `<div class="q"><small>${esc(ctx.pub.cat)}</small>${actor ? 'أنت صاحب الدور: اكتشف هويتك بالأسئلة (نعم/لا)' : `الهوية السرية: <b class="big">${esc(ctx.priv)}</b>`}</div>
      <section id="log"></section><p class="hint" id="cnt"></p>` + (actor ? `<section><label>سؤالك<input id="qi" maxlength="80" placeholder="هل أنا إنسان؟"></label><button id="ask">اسأل</button>
      <label>تخمينك النهائي<input id="gi" maxlength="40"></label><button id="fin">خمّن</button></section>` : '');
    const log = el.querySelector('#log'), cnt = el.querySelector('#cnt'); let last = { qs: 0, fs: 0 };
    const go = async (kind, inp) => { const v = inp.value.trim(); if (!v) return; inp.value = ''; await ctx.say(kind, v); };
    if (actor) { const qi = el.querySelector('#qi'), gi = el.querySelector('#gi');
      el.querySelector('#ask').onclick = () => go('q', qi); el.querySelector('#fin').onclick = () => go('final', gi);
      qi.onkeydown = e => e.key === 'Enter' && go('q', qi); gi.onkeydown = e => e.key === 'Enter' && go('final', gi); }
    log.onclick = async e => { const b = e.target.closest('[data-ref]'); if (b) { b.disabled = true; await ctx.say('ans', b.dataset.a, { ref: b.dataset.ref }); } };
    return { update: st => {
      const chat = st.chat || [], qs = chat.filter(m => m.kind === 'q' && m.uid === ctx.round.actor), fs = chat.filter(m => m.kind === 'final' && m.uid === ctx.round.actor);
      const L = { y: 'نعم', n: 'لا', m: 'ربما' };
      log.innerHTML = qs.map((q, i) => { const as = chat.filter(m => m.kind === 'ans' && m.ref === q.id), t = { y: 0, n: 0, m: 0 }; as.forEach(a => t[a.text] !== undefined && t[a.text]++);
        const top = Object.entries(t).sort((a, b) => b[1] - a[1])[0], mine = as.some(a => a.uid === ctx.uid);
        return `<div class="qa"><span>${i + 1}. ${esc(q.text)}</span><span class="tally">${as.length ? `<b>${L[top[0]]}</b> (نعم ${t.y} / لا ${t.n} / ربما ${t.m})` : '…'}</span>
          ${!actor && !mine ? `<span class="ans">${['y', 'n', 'm'].map(a => `<button data-ref="${esc(q.id)}" data-a="${a}">${L[a]}</button>`).join('')}</span>` : ''}</div>`; }).join('')
        + fs.map(f => `<div class="qa fin"><span>تخمين: ${esc(f.text)}</span>${!actor && matches(f.text, [ctx.priv]) ? '<span>✔</span>' : ''}</div>`).join('');
      cnt.textContent = `الأسئلة: ${qs.length}/${MQ} — محاولات التخمين: ${fs.length}/${G}`;
      if (actor) { el.querySelector('#ask').disabled = qs.length >= MQ; el.querySelector('#qi').disabled = qs.length >= MQ; el.querySelector('#fin').disabled = fs.length >= G; el.querySelector('#gi').disabled = fs.length >= G; }
    } };
  },
  evaluate({ round, key, chat, uids, gs, P }) {
    const alts = altsOf(key), A = round?.actor, G = +gs?.guesses || 3, MQ = +gs?.maxQ || 10, results = {};
    const fin = (chat || []).filter(m => m.kind === 'final' && m.uid === A).slice(0, G), hit = fin.find(m => matches(m.text, alts));
    const qBefore = (chat || []).filter(m => m.kind === 'q' && m.uid === A && (!hit || m.t <= hit.t)).slice(0, MQ).length;
    const solved = !!hit, factor = Math.max(.4, (MQ - qBefore) / MQ);
    for (const u of uids) results[u] = u === A
      ? { correct: solved, pts: solved ? Math.round(P.correct * factor) : 0, ans: solved ? `خمّن: ${hit.text}` : fin.length ? `أخطأ: ${fin[fin.length - 1].text}` : 'لم يخمّن', participated: true }
      : { correct: solved, pts: solved ? Math.round(P.correct / 2) : 0, ans: solved ? 'ساعد في الحل' : '—', participated: true };
    return { results, reveal: { answerText: key?.name || '', questions: qBefore, solved } };
  }
};
