import { TS } from './db.js';
import { tallyVotes, riskLimit, riskDelta, applyDelta, rankPlayers, pointsOf, DIFF_LABEL } from './scoring.js';
import { toArr } from './util.js';
import { mergeSettings } from './config.js';

export const T = { intro: 4000, voteResult: 4000, gameResult: 9000 };
export const sortedPlayers = room => Object.entries(room.players || {}).sort((a, b) => ((a[1].joinedAt || 0) - (b[1].joinedAt || 0)) || (a[0] < b[0] ? -1 : 1));
export const onlineUids = room => sortedPlayers(room).filter(([, p]) => p.online).map(([u]) => u);
export const gamesOf = room => toArr(room.games);
export const gameSettings = (room, g) => ({ ...g.defaults, ...(room.settings?.gameSettings?.[g.id] || {}) });
export const remainingMs = (room, now) => room.session?.paused ? room.session.pausedLeft || 0 : Math.max(0, (room.session?.phaseEnd || 0) - now);

export class Engine {
  constructor({ db, code, getRoom, games }) {
    Object.assign(this, { db, code, getRoom, games, busy: false, force: false, chat: [], chatRk: null, offChat: null });
  }
  c(p) { return `rooms/${this.code}/${p}`; }
  sx(p) { return `secrets/${this.code}/${p}`; }
  stop() { this.offChat?.(); this.offChat = null; }
  ev(up, room, type, text, uid = null) {
    if (room.settings?.notify?.[type] === false) return;
    up[this.c('events/' + this.db.newKey())] = { type, text, uid, ts: TS };
  }
  next() { this.force = true; }
  async pause() { const r = this.getRoom(), s = r.session; if (!s || s.paused || s.phase === 'finished') return;
    await this.db.update({ [this.c('session/paused')]: true, [this.c('session/pausedLeft')]: remainingMs(r, this.db.now()) }); }
  async resume() { const r = this.getRoom(), s = r.session; if (!s?.paused) return;
    await this.db.update({ [this.c('session/paused')]: false, [this.c('session/phaseEnd')]: this.db.now() + (s.pausedLeft || 0), [this.c('session/pausedLeft')]: null }); }
  async restartRound() {
    const r = this.getRoom(), s = r.session; if (!s || !['round', 'review'].includes(s.phase)) throw new Error('لا يمكن إعادة الجولة في هذه المرحلة');
    const now = this.db.now(); this.chat = []; this.chatRk = null;
    await this.startRound(r, s.gameIdx, s.roundNo, !!s.final, now, { [this.c('answered/' + s.rk)]: null, [this.c('revealed/' + s.rk)]: null, [this.c('rejected/' + s.rk)]: null,
      [this.sx('answers/' + s.rk)]: null, [this.c('chat/' + s.rk)]: null, [this.c('draw/' + s.rk)]: null });
  }
  async skipGame() {
    const r = this.getRoom(), s = r.session; if (!s || s.phase === 'finished') return;
    const up = {}; this.ev(up, r, 'gameStart', `تم تخطي لعبة ${this.games[gamesOf(r)[s.gameIdx]]?.title || ''}`);
    await this.gotoGame(r, s.gameIdx + 1, this.db.now(), up);
  }
  async endSession() { await this.finish(this.getRoom(), this.db.now()); }
  async resetToLobby() {
    const r = this.getRoom(), up = { [this.c('status')]: 'lobby', [this.c('session')]: null, [this.c('round')]: null, [this.c('history')]: null,
      [this.c('ledger')]: null, [this.c('settled')]: null, [this.c('used')]: null, [this.c('answered')]: null, [this.c('revealed')]: null,
      [this.c('rejected')]: null, [this.c('votes')]: null, [this.c('risk')]: null, [this.c('riskDone')]: null, [this.c('riskLimits')]: null,
      [this.c('gameResults')]: null, [this.c('summary')]: null, [this.c('endedAt')]: null, [this.c('chat')]: null, [this.c('draw')]: null,
      [this.sx('answers')]: null, [this.sx('key')]: null, [this.sx('private')]: null, [this.sx('risk')]: null };
    for (const [u] of sortedPlayers(r)) { up[this.c(`players/${u}/score`)] = 0; up[this.c(`players/${u}/ready`)] = false; }
    if (r.isPublic) up[`publicRooms/${this.code}`] = { name: r.name, hostName: r.players?.[r.hostId]?.name || '', count: Object.keys(r.players || {}).length, max: +r.maxPlayers || 8, ts: TS };
    await this.db.update(up);
  }
  async rejectAnswer(rk, key, on) { await this.db.set(this.c(`rejected/${rk}/${key}`), on ? true : null); }

  async start() {
    const r = this.getRoom(); if (r.status !== 'lobby') return;
    const gl = gamesOf(r); if (!gl.length) throw new Error('اختر لعبة واحدة على الأقل');
    const up = { [this.c('status')]: 'playing', [this.c('startedAt')]: TS }, now = this.db.now(), st = r.settings.startPoints;
    for (const [u] of sortedPlayers(r)) { up[this.c(`players/${u}/score`)] = st; up[this.c(`players/${u}/ready`)] = null; }
    up[this.c('session')] = { gameIdx: 0, phase: 'intro', phaseEnd: now + T.intro, ver: 1 };
    this.ev(up, r, 'gameStart', `بدأت اللعبة الأولى: ${this.games[gl[0]].title}`);
    up[`publicRooms/${this.code}`] = null;
    await this.db.update(up);
  }
  async gotoGame(room, gi, now, up = {}) {
    const gl = gamesOf(room);
    if (gi >= gl.length) return this.finish(room, now, up);
    up[this.c('session')] = { gameIdx: gi, phase: 'intro', phaseEnd: now + T.intro, ver: (room.session?.ver || 0) + 1 };
    up[this.c('round')] = null;
    this.ev(up, room, 'gameStart', `بدأت لعبة: ${this.games[gl[gi]].title}`);
    await this.db.update(up);
  }
  async finish(room, now, up = {}) {
    const ranks = rankPlayers(room.players);
    up[this.c('status')] = 'finished'; up[this.c('endedAt')] = TS;
    up[this.c('session')] = { ...(room.session || {}), phase: 'finished', paused: false, ver: (room.session?.ver || 0) + 1 };
    up[this.c('summary')] = { winners: Object.fromEntries(ranks.filter(r => r.rank === 1).map(r => [r.uid, true])), scores: Object.fromEntries(ranks.map(r => [r.uid, r.score])) };
    up[`publicRooms/${this.code}`] = null;
    this.ev(up, room, 'gameWin', ranks.length ? `🏆 الفائز بالجلسة: ${ranks.filter(r => r.rank === 1).map(r => r.name).join('، ')}` : 'انتهت الجلسة');
    await this.db.update(up);
  }

  async startRound(room, gi, n, final, now, extra = {}) {
    const gid = gamesOf(room)[gi], g = this.games[gid], gs = gameSettings(room, g), s = room.session || {};
    const diff = final ? (s.finalDiff || room.settings.baseDifficulty) : (gs.difficulty || room.settings.baseDifficulty || 'medium');
    const uids = sortedPlayers(room).map(([u]) => u), used = new Set(Object.keys(room.used?.[gi] || {}));
    for (const k of [...used]) used.add(k.replace(/_/g, ':'));
    for (const u of uids) for (const q of toArr(room.players?.[u]?.seen?.[gid])) used.add(String(q));
    const total = +gs.rounds || room.settings.roundsPerGame;
    const made = g.makeRound({ n, final, diff, gs, uids, onlineUids: onlineUids(room), used, rng: Math.random, totalRounds: total, settings: room.settings, players: room.players });
    const rk = final ? `${gi}_F` : `${gi}_${n}`, time = made.time || gs.time || room.settings.roundTime;
    const up = { ...extra, [this.c('round')]: { rk, gameId: gid, gi, n, final: !!final, diff, qid: made.id != null ? String(made.id) : null, data: made.pub || null, actor: made.actor || null, start: now, time },
      [this.c('session')]: { ...s, gameIdx: gi, phase: 'round', rk, roundNo: n, final: !!final, phaseEnd: now + time * 1000, paused: false, pausedLeft: null, ver: (s.ver || 0) + 1 },
      [this.sx('key/' + rk)]: made.key ?? true };
    if (made.id != null) up[this.c(`used/${gi}/${String(made.id).replace(/[.#$[\]/]/g, '_')}`)] = true;
    for (const [u, v] of Object.entries(made.priv || {})) up[this.sx(`private/${rk}/${u}`)] = v;
    this.chat = []; this.chatRk = null;
    await this.db.update(up);
  }
  watchChat(rk) {
    if (this.chatRk === rk) return; this.offChat?.(); this.chatRk = rk; this.chat = [];
    this.offChat = this.db.on(this.c('chat/' + rk), v => { this.chat = Object.entries(v || {}).sort((a, b) => (a[1].t - b[1].t) || (a[0] < b[0] ? -1 : 1)).map(([id, m]) => ({ id, ...m })); });
  }
  async tick() {
    if (this.busy) return; const room = this.getRoom();
    if (!room || room.hostId !== this.db.uid || room.status !== 'playing' || !room.session || room.session.paused) return;
    this.busy = true;
    try { await this.step(room, room.session, this.db.now()); } finally { this.busy = false; }
  }
  async step(room, s, now) {
    const st = room.settings, f = this.force, timeUp = now >= s.phaseEnd, auto = st.autoAdvance !== false;
    const gl = gamesOf(room), online = onlineUids(room);
    switch (s.phase) {
      case 'intro': if (timeUp || f) { this.force = false; await this.startRound(room, s.gameIdx, 1, false, now); } break;
      case 'round': {
        const rd = room.round; if (!rd) return; const g = this.games[rd.gameId], gs = gameSettings(room, g);
        this.watchChat(s.rk);
        const answered = Object.keys(room.answered?.[s.rk] || {});
        const early = g.isDone ? g.isDone({ round: rd, pub: rd.data, chat: this.chat, answered, online, gs, now, room }) : (online.length > 0 && online.every(u => answered.includes(u)));
        if (timeUp || early || f) { this.force = false; await this.endRound(room, s, now); }
        break; }
      case 'review': if (timeUp || f) { this.force = false; await this.settle(room, s, now, room.revealed?.[s.rk] || {}); } break;
      case 'reveal': if (f || (auto && timeUp)) { this.force = false; await this.afterReveal(room, s, now); } break;
      case 'vote': {
        const votes = room.votes?.[s.gameIdx] || {};
        if (timeUp || f || (online.length && online.every(u => votes[u]))) { this.force = false; await this.closeVote(room, s, now); }
        break; }
      case 'voteResult': if (timeUp || f) { this.force = false; await this.afterVoteResult(room, s, now); } break;
      case 'risk': {
        const done = room.riskDone?.[s.gameIdx] || {};
        if (timeUp || f || (online.length && online.every(u => done[u]))) { this.force = false; await this.closeRisk(room, s, now); }
        break; }
      case 'gameResult': if ((auto && timeUp) || f) { this.force = false; await this.gotoGame(room, s.gameIdx + 1, now); } break;
    }
  }
  async endRound(room, s, now) {
    const answers = (await this.db.get(this.sx('answers/' + s.rk))) || {}, g = this.games[room.round.gameId];
    if (g.review) {
      await this.db.update({ [this.c('revealed/' + s.rk)]: answers, [this.c('session')]: { ...s, phase: 'review', phaseEnd: now + room.settings.reviewTime * 1000, ver: s.ver + 1 } });
    } else await this.settle(room, s, now, answers);
  }
  async settle(room, s, now, answers) {
    const rd = room.round, rk = s.rk;
    if (room.settled?.[rk]) { await this.db.update({ [this.c('session')]: { ...s, phase: 'reveal', phaseEnd: now + room.settings.revealTime * 1000, ver: s.ver + 1 } }); return; }
    const g = this.games[rd.gameId], gs = gameSettings(room, g), st = room.settings, uids = sortedPlayers(room).map(([u]) => u);
    const key = await this.db.get(this.sx('key/' + rk));
    const ev = g.evaluate({ round: rd, pub: rd.data, key, answers, chat: this.chat, uids, players: room.players, gs, settings: st, P: pointsOf(st),
      rej: room.rejected?.[rk] || {}, strokes: null, room }) || { results: {} };
    const up = {}, hist = {}, before = rankPlayers(room.players), top = { u: null, d: -Infinity, tie: false };
    const final = !!rd.final, gi = rd.gi;
    const scores = Object.fromEntries(uids.map(u => [u, room.players[u].score || 0])), after = { ...scores };
    for (const u of uids) {
      const r = ev.results?.[u] || {}, answered = !!answers[u] || !!r.participated, correct = !!r.correct;
      const base = Math.round((r.pts ?? (correct ? st.pointsCorrect : answered ? st.pointsWrong : 0)) * 100) / 100;
      const wager = final ? Math.round((room.risk?.[gi]?.[u] || 0) * 100) / 100 : 0;
      const rdl = final ? riskDelta({ amount: wager, correct, answered, mode: st.riskMode, diff: rd.diff, mults: st.mults, noAnswerLoses: st.noAnswerLoses }) : 0;
      const s1 = applyDelta(scores[u], base, st.allowNegative), s2 = applyDelta(s1, rdl, st.allowNegative);
      after[u] = s2;
      up[this.c(`players/${u}/score`)] = s2;
      if (s1 - scores[u]) up[this.c(`ledger/${rk}_${u}_base`)] = { uid: u, delta: s1 - scores[u], kind: 'base', rk, gameId: rd.gameId, gi, final, reason: correct ? 'إجابة صحيحة' : answered ? 'إجابة خاطئة' : 'دون إجابة', ts: TS };
      if (final && wager) up[this.c(`ledger/${rk}_${u}_risk`)] = { uid: u, delta: s2 - s1, kind: 'risk', rk, gameId: rd.gameId, gi, final, reason: rdl >= 0 ? 'ربح مخاطرة' : 'خسارة مخاطرة', wager, ts: TS };
      hist[u] = { ans: r.ans ?? null, correct, answered, pts: s1 - scores[u], wager, risk: final && wager ? s2 - s1 : 0, rank: r.rank ?? null, t: answers[u]?.t ?? null };
      const gain = s2 - scores[u]; if (gain > top.d) { top.d = gain; top.u = u; top.tie = false; } else if (gain === top.d) top.tie = true;
    }
    const nm = u => room.players[u]?.name || '';
    if (g.id !== undefined) for (const u of uids) this.ev(up, room, 'answer', `${nm(u)} أجاب ${hist[u].correct ? 'إجابة صحيحة ✔' : 'إجابة خاطئة ✘'}`, u);
    this.ev(up, room, 'roundEnd', rd.final ? `انتهى التحدي النهائي في ${g.title}` : `انتهت الجولة ${rd.n} من ${g.title}`);
    if (top.u && top.d > 0 && !top.tie && uids.length > 1) this.ev(up, room, 'topRound', `${nm(top.u)} حقق أعلى نتيجة في الجولة (+${top.d})`, top.u);
    const afterRank = rankPlayers(Object.fromEntries(uids.map(u => [u, { ...room.players[u], score: after[u] }]))), bm = Object.fromEntries(before.map(r => [r.uid, r.score]));
    let ot = 0;
    for (const a of afterRank) for (const b of afterRank) if (ot < 3 && a.uid !== b.uid && bm[a.uid] < bm[b.uid] && a.score > b.score) { this.ev(up, room, 'overtake', `${nm(a.uid)} تجاوز ${nm(b.uid)} في الترتيب`, a.uid); ot++; }
    up[this.c('settled/' + rk)] = true;
    up[this.c('history/' + rk)] = { gameId: rd.gameId, gi, n: rd.n, final, diff: rd.diff, reveal: ev.reveal || null, results: hist };
    up[this.c('revealed/' + rk)] = Object.keys(answers).length ? Object.fromEntries(Object.entries(answers).map(([u, a]) => [u, a])) : null;
    up[this.c('session')] = { ...s, phase: 'reveal', phaseEnd: now + st.revealTime * 1000, paused: false, ver: s.ver + 1 };
    await this.db.update(up);
  }
  async afterReveal(room, s, now) {
    const rd = room.round, g = this.games[rd.gameId], gs = gameSettings(room, g), total = +gs.rounds || room.settings.roundsPerGame;
    if (rd.final) return this.gameResult(room, s, now);
    if (rd.n < total) return this.startRound(room, s.gameIdx, rd.n + 1, false, now);
    const st = room.settings;
    if (!st.finalRound) return this.gameResult(room, s, now);
    if (st.voting) return this.db.update({ [this.c('session')]: { ...s, phase: 'vote', phaseEnd: now + st.voteTime * 1000, ver: s.ver + 1 }, [this.c('votes/' + s.gameIdx)]: null });
    return this.enterFinalStage(room, s, now, st.baseDifficulty, {});
  }
  async closeVote(room, s, now) {
    const st = room.settings, t = tallyVotes(room.votes?.[s.gameIdx], st.tieRule), up = {};
    const c = t.counts, total = Object.values(c).reduce((a, b) => a + b, 0);
    this.ev(up, room, 'vote', total ? `نتيجة التصويت: ${Object.entries(c).filter(([, n]) => n).map(([d, n]) => `${DIFF_LABEL[d]} ${n}`).join('، ')}` : 'لم يصوّت أحد، تم اختيار المستوى المتوسط');
    this.ev(up, room, 'difficulty', `مستوى التحدي النهائي: ${DIFF_LABEL[t.winner]}${t.tie ? ' (حُسم التعادل)' : ''}`);
    up[this.c('session')] = { ...s, phase: 'voteResult', finalDiff: t.winner, voteCounts: c, voteTie: !!t.tie, phaseEnd: now + T.voteResult, ver: s.ver + 1 };
    await this.db.update(up);
  }
  async afterVoteResult(room, s, now) { await this.enterFinalStage(room, s, now, s.finalDiff, {}); }
  async enterFinalStage(room, s, now, diff, up) {
    const st = room.settings; s = { ...s, finalDiff: diff };
    if (!st.risk) return this.startRound({ ...room, session: s }, s.gameIdx, 1, true, now, up);
    const pct = st.riskPct?.[diff] ?? 20, lim = {};
    for (const [u, p] of sortedPlayers(room)) lim[u] = riskLimit(p.score, pct);
    up[this.c('riskLimits/' + s.gameIdx)] = lim; up[this.c('riskDone/' + s.gameIdx)] = null; up[this.sx('risk/' + s.gameIdx)] = null; up[this.c('risk/' + s.gameIdx)] = null;
    up[this.c('session')] = { ...s, phase: 'risk', riskPct: pct, phaseEnd: now + st.riskTime * 1000, ver: s.ver + 1 };
    await this.db.update(up);
  }
  async closeRisk(room, s, now) {
    const raw = (await this.db.get(this.sx('risk/' + s.gameIdx))) || {}, lim = room.riskLimits?.[s.gameIdx] || {}, up = {}, out = {};
    for (const [u] of sortedPlayers(room)) out[u] = Math.min(Math.max(0, Math.round((+raw[u] || 0) * 100) / 100), lim[u] || 0);
    up[this.c('risk/' + s.gameIdx)] = out;
    const lines = Object.entries(out).filter(([, a]) => a > 0).map(([u, a]) => `${room.players[u]?.name}: ${a}`);
    this.ev(up, room, 'risk', lines.length ? `تم إغلاق المخاطرة — ${lines.join('، ')}` : 'تم إغلاق المخاطرة — لم يخاطر أحد');
    await this.startRound({ ...room, risk: { ...room.risk, [s.gameIdx]: out } }, s.gameIdx, 1, true, now, up);
  }
  async gameResult(room, s, now) {
    const gi = s.gameIdx, gid = gamesOf(room)[gi], gain = {}, up = {};
    for (const l of Object.values(room.ledger || {})) if (l.gi === gi) gain[l.uid] = (gain[l.uid] || 0) + l.delta;
    for (const u of Object.keys(room.players || {})) gain[u] ||= 0;
    const best = Math.max(...Object.values(gain)), winners = Object.keys(gain).filter(u => gain[u] === best);
    up[this.c('gameResults/' + gi)] = { gameId: gid, gains: gain, winners: Object.fromEntries(winners.map(u => [u, true])), scores: Object.fromEntries(Object.entries(room.players).map(([u, p]) => [u, p.score || 0])) };
    if (winners.length) this.ev(up, room, 'gameWin', `🏆 فاز ${winners.map(u => room.players[u].name).join('، ')} بلعبة ${this.games[gid].title}`, winners[0]);
    up[this.c('session')] = { ...s, phase: 'gameResult', phaseEnd: now + T.gameResult, ver: s.ver + 1 };
    await this.db.update(up);
  }
}
