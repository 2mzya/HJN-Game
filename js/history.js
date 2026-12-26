import { load, save } from './util.js';
export function remember(code, r, uid) {
  const rooms = load('hjn_rooms', []), old = rooms.find(x => x.code === code);
  const item = { code, gameTitle: r.name, hostName: r.players?.[r.hostId]?.name || '', role: r.hostId === uid ? 'host' : 'player', joinedAt: old?.joinedAt || Date.now(),
    lastSeenAt: Date.now(), status: r.status, solo: !!r.solo, myFinalScore: r.players?.[uid]?.score || 0, endedAt: r.endedAt || null };
  save('hjn_rooms', [item, ...rooms.filter(x => x.code !== code)].slice(0, 20));
}
export const ago = t => { const m = Math.round((t - Date.now()) / 60000), f = new Intl.RelativeTimeFormat('ar', { numeric: 'auto' });
  return m > -60 ? f.format(m, 'minute') : m > -1440 ? f.format(Math.round(m / 60), 'hour') : f.format(Math.round(m / 1440), 'day'); };
