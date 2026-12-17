// منطق البطولات النقي (بلا متصفح ولا قاعدة بيانات) — قابل للاختبار في Node
import { toArr, shuffle } from './util.js';

export const MODES = { points: 'نقاط تراكمية', knockout: 'خروج المغلوب', groups: 'مجموعات', mixed: 'مختلط (مجموعات ثم خروج المغلوب)' };
export const DEFAULT_MP = { win: 3, draw: 1, loss: 0 };
export const mpOf = s => ({ ...DEFAULT_MP, ...(s?.matchPoints || {}) });
const GN = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

// ترتيب البذور القياسي (1 ضد الأخير...) لحجم قوة 2
export function seedOrder(size) { let s = [1]; while (s.length < size) { const n = s.length * 2; s = s.flatMap(x => [x, n + 1 - x]); } return s; }
// مجموعات متوازنة (توزيع متعرج)
export function generateGroups(uids, groupSize) {
  const n = uids.length, count = Math.max(1, Math.ceil(n / Math.max(2, groupSize))), gs = Array.from({ length: count }, (_, i) => ({ name: GN[i] || 'G' + (i + 1), players: [] }));
  uids.forEach((u, i) => { const r = Math.floor(i / count), c = i % count; gs[r % 2 ? count - 1 - c : c].players.push(u); });
  return gs;
}
// دوري كامل بطريقة الدائرة؛ يعيد [{round,a,b}]
export function roundRobin(uids) {
  const p = [...uids]; if (p.length % 2) p.push(null); const n = p.length, out = [];
  for (let r = 0; r < n - 1; r++) { for (let i = 0; i < n / 2; i++) { const a = p[i], b = p[n - 1 - i]; if (a && b) out.push({ round: r + 1, a, b }); } p.splice(1, 0, p.pop()); }
  return out;
}
// الدور الأول من شجرة خروج المغلوب مع bye؛ uids مرتبة بحسب البذر. يعيد [{slot,a,b,bye}] بطول size/2
export function generateBracket(uids) {
  let size = 2; while (size < uids.length) size *= 2;
  const seeds = seedOrder(size), at = s => uids[s - 1] ?? null, out = [];
  for (let i = 0; i < size / 2; i++) { const a = at(seeds[2 * i]), b = at(seeds[2 * i + 1]); out.push({ slot: i, a, b, bye: !a || !b }); }
  return out;
}
// الدور التالي من نتائج الدور السابق (مصفوفة مواجهات بها slot وresult.winner). null إن كان النهائي
export function advanceBracket(prev) {
  const ms = [...prev].sort((a, b) => a.slot - b.slot); if (ms.length <= 1) return null;
  const out = []; for (let i = 0; i < ms.length; i += 2) out.push({ slot: i / 2, a: ms[i].result?.winner ?? null, b: ms[i + 1]?.result?.winner ?? null });
  return out;
}
export const stageName = count => count === 1 ? 'النهائي' : count === 2 ? 'نصف النهائي' : count === 4 ? 'ربع النهائي' : `دور الـ${count * 2}`;
// نتيجة مواجهة من الدرجات: winner=null و draw=true عند التعادل على الصدارة
export function resultFromScores(scores, uids) {
  const sc = Object.fromEntries(uids.map(u => [u, +scores?.[u] || 0])), max = Math.max(...Object.values(sc)), top = uids.filter(u => sc[u] === max);
  return { scores: sc, winner: top.length === 1 ? top[0] : null, draw: top.length > 1, tops: top };
}
export const matchUids = m => m.order ? toArr(m.order) : Object.keys(m.players || {});
const KEYS = { mp: r => r.mp, wins: r => r.wins, diff: r => r.diff, pf: r => r.pf };
// الترتيب: matches = مواجهات معتمدة (result). criteria سلسلة معايير. لا تُحسم التعادلات آلياً (tied=true)
export function standings(uids, matches, { mp = DEFAULT_MP, criteria = ['mp', 'wins', 'diff', 'pf'] } = {}) {
  const R = Object.fromEntries(uids.map(u => [u, { uid: u, played: 0, wins: 0, draws: 0, losses: 0, mp: 0, pf: 0, pa: 0, diff: 0 }]));
  for (const m of matches) {
    if (!m.result || m.result.bye || m.bye) continue;
    const us = matchUids(m).filter(u => R[u]); if (us.length < 2 && !m.result.scores) continue;
    const all = matchUids(m), sum = all.reduce((a, u) => a + (+m.result.scores?.[u] || 0), 0);
    for (const u of us) {
      const r = R[u], s = +m.result.scores?.[u] || 0; r.played++; r.pf += s; r.pa += sum - s;
      if (m.result.draw || !m.result.winner) { r.draws++; r.mp += mp.draw; } else if (m.result.winner === u) { r.wins++; r.mp += mp.win; } else { r.losses++; r.mp += mp.loss; }
    }
  }
  const rows = Object.values(R); rows.forEach(r => r.diff = r.pf - r.pa);
  const vec = r => criteria.map(c => KEYS[c](r));
  rows.sort((a, b) => { const va = vec(a), vb = vec(b); for (let i = 0; i < va.length; i++) if (va[i] !== vb[i]) return vb[i] - va[i]; return a.uid < b.uid ? -1 : 1; });
  rows.forEach((r, i) => { r.key = vec(r).join('|'); r.rank = i && r.key === rows[i - 1].key ? rows[i - 1].rank : i + 1; });
  rows.forEach(r => r.tied = rows.filter(x => x.key === r.key).length > 1);
  return rows;
}
// المتأهلون: أعلى k من كل مجموعة؛ عند تعادل على حد التأهل يُعاد في ties ليحسمه المضيف
export function groupQualifiers(rowsByGroup, k) {
  const qualified = [], ties = [];
  for (const [group, rows] of Object.entries(rowsByGroup)) {
    if (rows.length <= k) { rows.forEach((r, i) => qualified.push({ uid: r.uid, group, pos: i + 1 })); continue; }
    const cut = rows[k - 1], edge = rows[k];
    if (cut.key === edge.key) {
      const block = rows.filter(r => r.key === cut.key), before = rows.filter(r => !block.includes(r) && rows.indexOf(r) < rows.indexOf(block[0]));
      before.forEach((r, i) => qualified.push({ uid: r.uid, group, pos: i + 1 }));
      ties.push({ group, uids: block.map(r => r.uid), need: k - before.length, startPos: before.length + 1 });
    } else rows.slice(0, k).forEach((r, i) => qualified.push({ uid: r.uid, group, pos: i + 1 }));
  }
  return { qualified, ties };
}
// ترتيب بذور المتأهلين: أصحاب المركز الأول ثم الثاني... (مع تفضيل الأفضل)
export function seedQualifiers(list, rowOf = () => null) {
  const v = q => { const r = rowOf(q) || {}; return [r.mp || 0, r.diff || 0, r.pf || 0]; };
  return [...list].sort((a, b) => a.pos - b.pos || (() => { const x = v(a), y = v(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return y[i] - x[i]; return a.uid < b.uid ? -1 : 1; })()).map(q => q.uid);
}
// توزيع المشاركين على غرف متوازنة
export function distributeRooms(uids, roomSize, rng = Math.random) {
  const sh = shuffle(uids, rng), n = Math.max(1, Math.ceil(sh.length / Math.max(2, roomSize))), rooms = Array.from({ length: n }, () => []);
  sh.forEach((u, i) => rooms[i % n].push(u)); return rooms;
}

// ===== توليد المراحل =====
const mk = (stage, o) => ({ stage, group: null, round: 1, slot: 0, bye: false, ...o });
function knockoutStage(n, uids, round = 1) {
  const slots = generateBracket(uids), name = stageName(slots.length);
  const matches = slots.map(s => s.bye ? mk(n, { round, slot: s.slot, players: [s.a || s.b], bye: true }) : mk(n, { round, slot: s.slot, players: [s.a, s.b] }));
  return { stage: { n, type: 'knockout', round, name, status: 'active' }, matches };
}
export function initialStage(t, uids, rng = Math.random) {
  const s = t.settings || {};
  if (t.mode === 'points') return { stage: { n: 1, type: 'cumulative', name: 'النقاط التراكمية', status: 'active' }, matches: distributeRooms(uids, +s.roomSize || 8, rng).map((p, i) => mk(1, { slot: i, players: p })) };
  if (t.mode === 'knockout') return knockoutStage(1, shuffle(uids, rng));
  const groups = generateGroups(shuffle(uids, rng), +s.groupSize || 4), matches = []; let slot = 0;
  groups.forEach(g => roundRobin(g.players).forEach(p => matches.push(mk(1, { group: g.name, round: p.round, slot: slot++, players: [p.a, p.b] }))));
  return { stage: { n: 1, type: 'groups', name: 'دور المجموعات', status: 'active', groups: Object.fromEntries(groups.map(g => [g.name, g.players])) }, matches };
}
export const matchesOf = (t, n) => Object.entries(t.matches || {}).map(([mid, m]) => ({ mid, ...m, players: matchUids(m) })).filter(m => n == null || m.stage === n).sort((a, b) => a.round - b.round || a.slot - b.slot);
export const stagesOf = t => Object.values(t.stages || {}).sort((a, b) => a.n - b.n);
export const participantsOf = t => Object.entries(t.participants || {}).sort((a, b) => ((a[1].joinedAt || 0) - (b[1].joinedAt || 0)) || (a[0] < b[0] ? -1 : 1)).map(([u]) => u);
export const groupsOf = stage => Object.fromEntries(Object.entries(stage.groups || {}).map(([g, p]) => [g, toArr(p)]));
export const doneMatches = t => matchesOf(t).filter(m => m.status === 'done' && m.result);
export function groupRows(t, stage) {
  const mp = mpOf(t.settings), out = {};
  for (const [g, p] of Object.entries(groupsOf(stage))) out[g] = standings(p, matchesOf(t, stage.n).filter(m => m.group === g && m.result), { mp });
  return out;
}
export function overallRows(t) {
  const mp = mpOf(t.settings), uids = participantsOf(t);
  return standings(uids, doneMatches(t), { mp, criteria: t.mode === 'points' ? ['pf'] : ['mp', 'wins', 'diff', 'pf'] });
}
function championStep(t) { const rows = overallRows(t), top = rows.filter(r => r.rank === 1); return top.length === 1 ? { type: 'champion', uid: top[0].uid } : { type: 'champion-tie', uids: top.map(r => r.uid) }; }
// الخطوة التالية للبطولة بعد حالتها الراهنة
export function nextStep(t) {
  if (t.status !== 'running') return { type: 'none' };
  const last = stagesOf(t).at(-1); if (!last) return { type: 'none' };
  const ms = matchesOf(t, last.n); if (!ms.length || ms.some(m => m.status !== 'done')) return { type: 'wait' };
  if (last.type === 'cumulative' || (last.type === 'groups' && t.mode === 'groups')) return championStep(t);
  if (last.type === 'groups') {
    const rowsByGroup = groupRows(t, last), k = +t.settings?.qualifyPerGroup || 2, q = groupQualifiers(rowsByGroup, k);
    return { type: 'qualify', stage: last, rowsByGroup, k, ...q };
  }
  if (ms.length === 1) return { type: 'champion', uid: ms[0].result.winner };
  const slots = advanceBracket(ms), name = stageName(slots.length), n = last.n + 1, round = (last.round || 1) + 1;
  return { type: 'stage', stage: { n, type: 'knockout', round, name, status: 'active' }, matches: slots.map(s => s.a && s.b ? mk(n, { round, slot: s.slot, players: [s.a, s.b] }) : mk(n, { round, slot: s.slot, players: [s.a || s.b], bye: true })) };
}
// مرحلة خروج المغلوب بعد تأكيد المتأهلين (النظام المختلط)
export const knockoutAfterQualify = (n, orderedUids) => knockoutStage(n, orderedUids);

// ===== إحصائيات البطولة (13.2) ولوحات الترتيب (13.3) =====
// roomStats: {mid: computeRoomStats(room)} للمواجهات المعتمدة (اختياري)
export function tournamentStats(t, roomStats = {}) {
  const mp = mpOf(t.settings), rows = Object.fromEntries(participantsOf(t).map(u => [u, { uid: u, name: t.participants[u].name, played: 0, wins: 0, draws: 0, losses: 0, mp: 0, pf: 0, pa: 0, diff: 0 }]));
  for (const r of standings(participantsOf(t), doneMatches(t), { mp })) Object.assign(rows[r.uid], r, { name: t.participants[r.uid].name });
  const q = t.qualifiers || {};
  for (const s of Object.values(rows)) {
    s.qualified = q[s.uid] ? 1 : 0; s.winRate = s.played ? Math.round(100 * s.wins / s.played) : 0; s.avgScore = s.played ? Math.round(s.pf / s.played) : 0;
    s.correct = 0; s.wrong = 0; s.bestRisk = 0; s.riskOk = 0; s.riskFail = 0; s.improvement = 0; s.perGame = {}; s.log = [];
  }
  for (const [mid, st] of Object.entries(roomStats)) for (const [u, x] of Object.entries(st || {})) {
    const s = rows[u]; if (!s) continue;
    s.correct += x.correct; s.wrong += x.wrong; s.bestRisk = Math.max(s.bestRisk, x.bestRisk); s.improvement += x.improvement;
    for (const [g, v] of Object.entries(x.perGame || {})) { const p = s.perGame[g] ||= { gain: 0, correct: 0, total: 0 }; p.gain += v.gain; p.correct += v.correct; p.total += v.total; }
    for (const l of x.log || []) { if (l.wager) (l.risk > 0 ? s.riskOk++ : s.riskFail++); s.log.push({ mid, ...l }); }
  }
  for (const s of Object.values(rows)) { const n = s.correct + s.wrong; s.accuracy = n ? Math.round(100 * s.correct / n) : 0; }
  return rows;
}
export function tournamentBoards(t, S, gameId = null) {
  const arr = Object.values(S), by = (f, filt = () => true) => arr.filter(filt).sort((a, b) => f(b) - f(a)).map(s => ({ uid: s.uid, name: s.name, value: f(s) }));
  return {
    points: by(s => t.mode === 'points' ? s.pf : s.mp), wins: by(s => s.wins), accuracy: by(s => s.accuracy, s => s.correct + s.wrong > 0),
    bestRisk: by(s => s.bestRisk, s => s.bestRisk > 0), improvement: by(s => s.improvement, s => s.improvement !== 0),
    game: gameId ? by(s => s.perGame[gameId]?.gain || 0, s => s.perGame[gameId]) : []
  };
}
