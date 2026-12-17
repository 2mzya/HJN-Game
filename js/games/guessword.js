import { esc } from '../util.js';
import { BANK, CATS } from '../data/guessword.js';
import { canon, hash, leaks } from '../data/text.js';
import { pickItem, S } from './common.js';

const maxH = gs => +gs?.maxHints || 5, maxG = gs => +gs?.maxGuesses || 5;
const isRight = (text, key) => canon(text) === canon(key.w);
export default {
  id: 'guessword', title: 'خمّن الكلمة', icon: '💬', desc: 'لاعب يلمّح للكلمة السرية دون ذكرها، والبقية يخمّنون.',
  defaults: { time: 75, maxHints: 5, maxGuesses: 5, category: 'all' },
  schema: [S.time(75), S.rounds, S.difficulty, { k: 'maxHints', label: 'أقصى عدد تلميحات', type: 'number', min: 1, max: 10 }, { k: 'maxGuesses', label: 'أقصى تخمينات لكل لاعب', type: 'number', min: 1, max: 10 },
    { k: 'category', label: 'الفئة', type: 'select', options: [['all', 'الكل'], ...CATS.map(c => [c, c])] }],
  makeRound({ n, final, diff, gs, uids, onlineUids, used, rng }) {
    const pool = onlineUids?.length ? onlineUids : uids, actor = final ? pool[Math.floor(rng() * pool.length)] : pool[(n - 1) % pool.length];
    const it = pickItem(BANK, diff, used, rng, x => !gs.category || gs.category === 'all' || x.c === gs.category);
    // pub.h بصمة الكلمة: تتيح للمحرك إنهاء الجولة مبكراً وإخفاء نص التخمين الصحيح في الواجهة (التخمينات تُكتب في chat العام تقنياً).
    return { id: it.id, actor, pub: { cat: it.c, h: hash(canon(it.w)), maxHints: maxH(gs) }, key: { w: it.w }, priv: { [actor]: it.w }, time: +gs.time || 75 };
  },
  isDone({ round, pub, chat, online }) {
    const g = online.filter(u => u !== round.actor); if (!g.length) return false;
    return g.every(u => chat.some(m => m.kind === 'g' && m.uid === u && hash(canon(m.text)) === pub.h));
  },
  mount(el, ctx) {
    const { pub, isActor, priv: word, uid, gs } = ctx, H = maxH(gs), G = maxG(gs); let lastKey = '';
    el.innerHTML = (isActor ? `<div class="q"><small>كلمتك السرية (${esc(pub.cat)})</small><span class="big">${esc(word)}</span></div><p class="hint">لمّح دون ذكر الكلمة أو جذرها. تبقّى لك <b id="left"></b> تلميحات</p>`
      : `<div class="q"><small>فئة الكلمة</small>${esc(pub.cat)}</div><p class="hint">خمّن الكلمة من التلميحات. محاولاتك المتبقية: <b id="left"></b></p>`)
      + `<div id="feed" class="feed"></div><div class="row"><input id="tx" maxlength="40" autocomplete="off" placeholder="${isActor ? 'اكتب تلميحة' : 'اكتب تخمينك'}"><button id="go">إرسال</button></div><p class="hint" id="st"></p>`;
    const tx = el.querySelector('#tx'), go = el.querySelector('#go'), st = el.querySelector('#st'); let busy = false, used = 0, solved = false;
    const send = async () => { const v = tx.value.trim(); if (!v || busy) return;
      if (isActor) { if (used >= H) return; if (leaks(v, word)) { st.textContent = 'التلميحة تكشف الكلمة! جرّب صياغة أخرى.'; return; } }
      else if (solved || used >= G) return;
      busy = true; try { await ctx.say(isActor ? 'hint' : 'g', v); tx.value = ''; st.textContent = ''; } finally { busy = false; } };
    go.onclick = send; tx.onkeydown = e => { if (e.key === 'Enter') send(); };
    return { update: st2 => {
      const chat = st2.chat || [], pl = st2.room?.players || {}, nm = u => pl[u]?.name || '';
      const hints = chat.filter(m => m.kind === 'hint' && m.uid === ctx.round.actor), mine = chat.filter(m => m.kind === 'g' && m.uid === uid);
      solved = mine.some(m => hash(canon(m.text)) === pub.h); used = isActor ? hints.length : mine.length;
      const key = chat.map(m => m.id).join();
      if (key !== lastKey) { lastKey = key;
        el.querySelector('#feed').innerHTML = chat.filter(m => m.kind === 'hint' || m.kind === 'g').map(m => m.kind === 'hint' ? `<div class="row">💡 <b>${esc(nm(m.uid))}</b>: ${esc(m.text)}</div>`
          : hash(canon(m.text)) === pub.h ? `<div class="row">✔ <b>${esc(nm(m.uid))}</b> خمّن إجابة صحيحة!</div>` : `<div class="row"><b>${esc(nm(m.uid))}</b>: ${esc(m.text)}</div>`).join(''); }
      el.querySelector('#left').textContent = isActor ? Math.max(0, H - used) : solved ? '✔' : Math.max(0, G - used);
      tx.disabled = go.disabled = isActor ? used >= H : solved || used >= G;
      if (solved) el.querySelector('#st').textContent = 'أحسنت! خمّنت الكلمة 🎉';
    } };
  },
  evaluate({ round, key, chat, uids, gs, P }) {
    const results = {}, actor = round.actor, H = maxH(gs), G = maxG(gs), msgs = chat || [];
    const hintMsgs = msgs.filter(m => m.kind === 'hint' && m.uid === actor), valid = [], bad = [];
    for (const m of hintMsgs) { if (leaks(m.text, key.w)) bad.push(m); else if (valid.length < H) valid.push(m); }
    const validIds = new Set(valid.map(m => m.id)), solvers = [];
    for (const u of uids) {
      if (u === actor) continue;
      const mine = msgs.filter(m => m.kind === 'g' && m.uid === u).slice(0, G), hit = mine.find(m => isRight(m.text, key));
      if (!hit) { results[u] = { correct: false, pts: mine.length ? P.wrong : 0, ans: mine.length ? mine[mine.length - 1].text : '—', participated: mine.length > 0 }; continue; }
      const before = msgs.slice(0, msgs.indexOf(hit)).filter(m => validIds.has(m.id)).length;
      solvers.push({ u, idx: msgs.indexOf(hit) });
      results[u] = { correct: true, pts: P.correct + Math.round(P.speed * (H - Math.min(before, H)) / H), ans: hit.text, participated: true };
    }
    solvers.sort((a, b) => a.idx - b.idx).forEach((s, i) => results[s.u].rank = i + 1);
    if (actor && uids.includes(actor)) results[actor] = { correct: solvers.length > 0, participated: true, ans: valid.length ? `${valid.length} تلميحات` : 'بلا تلميحات',
      pts: Math.min(solvers.length * P.correct, 2 * P.correct) - bad.length * Math.round(P.correct / 4) };
    return { results, reveal: { answerText: key.w, hints: valid.map(m => m.text) } };
  }
};
