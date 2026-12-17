// ربط مواجهات البطولة بغرف اللعب
import { TS } from './db.js';
import { rid, toArr } from './util.js';
import { mergeSettings } from './config.js';

const T = (tid, p = '') => `tournaments/${tid}${p ? '/' + p : ''}`;
// ينشئ (أو يعيد) غرفة المواجهة. يصبح اللاعب الذي يفتحها أولاً مضيفها.
export async function openMatchRoom(db, tid, mid, profile) {
  const base = T(tid, `matches/${mid}`), m = await db.get(base);
  if (!m) throw new Error('المواجهة غير موجودة');
  if (m.roomCode) return m.roomCode;
  const t = await db.get(T(tid)), s = t.settings || {}, count = Object.keys(m.players || {}).length;
  let code; do code = rid(5); while (await db.get('rooms/' + code));
  const settings = mergeSettings({ roundsPerGame: s.roundsPerGame, startPoints: s.startPoints, voting: s.voting !== false, risk: s.risk !== false, notify: s.notify, finalRound: s.finalRound !== false });
  await db.set('rooms/' + code, { hostId: db.uid, name: `${t.name} — ${m.group ? 'مجموعة ' + m.group : 'مواجهة'}`, isPublic: false, maxPlayers: Math.max(2, count),
    status: 'lobby', createdAt: db.now(), settings, games: toArr(s.games), tournamentId: tid, matchId: mid });
  const won = await db.tx(base + '/roomCode', v => v ? undefined : code);
  if (!won) { await db.remove('rooms/' + code).catch(() => {}); return (await db.get(base + '/roomCode')) || code; }
  await db.set(base + '/status', 'live').catch(() => {});
  return code;
}
// يستدعيها مستضيف الغرفة عند انتهائها: تقترح النتيجة ليعتمدها مستضيف البطولة
export async function proposeResult(db, code, room) {
  const tid = room?.tournamentId, mid = room?.matchId; if (!tid || !mid) return false;
  const m = await db.get(T(tid, `matches/${mid}`)); if (!m || m.status === 'done') return false;
  const scores = {}; for (const u of Object.keys(m.players || {})) if (room.players?.[u]) scores[u] = room.players[u].score || 0;
  await db.update({ [T(tid, `matches/${mid}/proposed`)]: { scores, at: TS, roomCode: code }, [T(tid, `matches/${mid}/status`)]: 'proposed' });
  return true;
}
