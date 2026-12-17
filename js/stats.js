// إحصائيات اللاعبين داخل غرفة واحدة (تُشتق من history/ledger/gameResults ولا تُخزَّن عالمياً)
import { toArr } from './util.js';
export const rkOrder = rk => { const [g, n] = rk.split('_'); return +g * 1000 + (n === 'F' ? 999 : +n); };
export const orderedHistory = room => Object.entries(room.history || {}).sort((a, b) => rkOrder(a[0]) - rkOrder(b[0])).map(([rk, h]) => ({ rk, ...h }));

export function computeRoomStats(room) {
  const S = {}, hist = orderedHistory(room), ensure = u => S[u] ||= { uid: u, name: room.players?.[u]?.name || '', gained: 0, lost: 0, wins: 0, correct: 0, wrong: 0, pct: 0,
    roundWins: 0, wagered: 0, riskWon: 0, riskLost: 0, bestRisk: 0, perGame: {}, bestGame: null, early: 0, late: 0, improvement: 0, log: [] };
  for (const u of Object.keys(room.players || {})) ensure(u);
  const nr = hist.length, half = Math.floor(nr / 2);
  hist.forEach((h, i) => {
    const gains = Object.fromEntries(Object.entries(h.results || {}).map(([u, r]) => [u, (r.pts || 0) + (r.risk || 0)])), best = Math.max(...Object.values(gains), 0);
    for (const [u, r] of Object.entries(h.results || {})) {
      const s = ensure(u), g = gains[u], pg = s.perGame[h.gameId] ||= { gain: 0, correct: 0, total: 0 };
      if (g > 0) s.gained += g; else s.lost += -g;
      if (r.correct) s.correct++; else s.wrong++;
      if (best > 0 && g === best) s.roundWins++;
      pg.gain += g; pg.total++; if (r.correct) pg.correct++;
      if (r.wager) { s.wagered += r.wager; if (r.risk > 0) { s.riskWon += r.risk; s.bestRisk = Math.max(s.bestRisk, r.risk); } else s.riskLost += -r.risk; }
      (i < half || nr < 2 ? (s.early += g) : (s.late += g));
      s.log.push({ rk: h.rk, gameId: h.gameId, n: h.n, final: !!h.final, diff: h.diff, ans: r.ans, correct: !!r.correct, pts: r.pts || 0, wager: r.wager || 0, risk: r.risk || 0 });
    }
  });
  for (const gr of Object.values(room.gameResults || {})) for (const u of Object.keys(gr.winners || {})) ensure(u).wins++;
  for (const s of Object.values(S)) {
    const n = s.correct + s.wrong; s.pct = n ? Math.round(100 * s.correct / n) : 0; s.improvement = s.late - s.early;
    s.bestGame = Object.entries(s.perGame).sort((a, b) => b[1].gain - a[1].gain)[0]?.[0] || null;
  }
  return S;
}
export function leaderboards(room, S = computeRoomStats(room), gameId = null) {
  const arr = Object.values(S), sc = u => room.players?.[u]?.score || 0, by = (f, filt = () => true) => arr.filter(filt).sort((a, b) => f(b) - f(a)).map(s => ({ uid: s.uid, name: s.name, value: f(s) }));
  return {
    score: by(s => sc(s.uid)), wins: by(s => s.wins), accuracy: by(s => s.pct, s => s.correct + s.wrong > 0),
    bestRisk: by(s => s.bestRisk, s => s.bestRisk > 0), improvement: by(s => s.improvement, s => Object.keys(S).length && (s.early || s.late)),
    game: gameId ? by(s => s.perGame[gameId]?.gain || 0, s => s.perGame[gameId]) : []
  };
}
