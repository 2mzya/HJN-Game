import { getDb, TS, localMode, setLocalMode } from './db.js';
import { $, esc, bind, toast, explain, load, save, avatar, cleanCode, rid, clamp, num } from './util.js';
import { profile, setProfile, editProfile, syncProfile } from './profile.js';
import { setupHelp, HELP_ROOM } from './shell.js';
import { mergeSettings } from './config.js';
import { GAMES, ORDER } from './games/index.js';
import { ago } from './history.js';

const app = $('#app'); setupHelp(HELP_ROOM);
const STATUS = { lobby: 'في الانتظار', playing: 'تلعب', finished: 'انتهت', gone: 'لم تعد متاحة' };
const qRoom = cleanCode(new URLSearchParams(location.search).get('room'));
let db, offPub = null;

async function connect() { if (!db) { db = await getDb(); syncProfile(db); } return db; }
function home() {
  if (!profile) return editProfile(app, db?.uid || load('hjn_uid', 'x'), () => home());
  const rooms = load('hjn_rooms', []);
  app.innerHTML = `<section class="hero"><h1>هجن</h1><p>منصة ألعاب جماعية: أنشئ غرفة، اختر الألعاب، صوّتوا على الصعوبة، خاطروا بالنقاط وتنافسوا على المركز الأول.</p>
  <div class="row">${avatar(profile)}<span>أهلًا بعودتك، ${esc(profile.name)}</span></div><button id="edit">تعديل الملف الشخصي</button><button id="wipe">مسح بياناتي من هذا المتصفح</button></section>
  <section><h3>إنشاء غرفة</h3><label>اسم الغرفة<input id="rname" maxlength="30" value="${esc('غرفة ' + profile.name)}"></label>
  <label>الحد الأقصى للاعبين<input id="rmax" type="number" min="2" max="50" value="8"></label>
  <label class="chip"><input type="checkbox" id="rpub" style="width:auto"> غرفة عامة (تظهر في القائمة)</label><br><button id="create">إنشاء غرفة</button>
  <button id="ctour">إنشاء بطولة</button></section>
  <section><h3>الانضمام</h3><input id="code" placeholder="رمز الغرفة" maxlength="6" value="${esc(qRoom)}"><button id="join">الانضمام إلى غرفة</button>
  <input id="tcode" placeholder="رمز بطولة" maxlength="6"><button id="jtour">فتح بطولة</button></section>
  <section><h3>الغرف العامة</h3><div id="pub"><small>جارٍ التحميل...</small></div></section>
  <section><h3>الألعاب المتاحة</h3><div class="gpick">${ORDER.map(id => `<div class="gcard"><b>${GAMES[id].icon} ${esc(GAMES[id].title)}</b><small>${esc(GAMES[id].desc)}</small></div>`).join('')}</div></section>
  ${rooms.length ? `<section><h3>غرفي السابقة</h3>${rooms.map(r => `<div class="row"><span><b>${esc(r.gameTitle)}</b> (${esc(r.code)})<br>المضيف: ${esc(r.hostName)}، دورك: ${r.role === 'host' ? 'مضيف' : 'لاعب'}<br>${STATUS[r.status] || ''}، ${ago(r.lastSeenAt)}${r.status === 'finished' ? `، نقاطك ${+r.myFinalScore}` : ''}</span>
  <button data-open="${esc(r.code)}">فتح</button><button data-del="${esc(r.code)}">حذف من السجل</button></div>`).join('')}<button id="clear">مسح السجل بالكامل</button></section>` : ''}
  ${load('hjn_tours', []).length ? `<section><h3>بطولاتي السابقة</h3>${load('hjn_tours', []).map(m => `<div class="row"><span><b>${esc(m.name)}</b> (${esc(m.id)})</span><a class="btn" href="tournament.html?t=${esc(m.id)}">فتح</a></div>`).join('')}</section>` : ''}`;
  bind(app, '#edit', () => editProfile(app, db?.uid || profile.uid, () => home()));
  bind(app, '#wipe', () => { if (confirm('مسح ملفك وسجل غرفك؟')) { try { localStorage.removeItem('hjn_profile'); localStorage.removeItem('hjn_rooms'); } catch {} location.reload(); } });
  bind(app, '#create', createRoom);
  bind(app, '#ctour', async () => { await connect(); location.href = 'tournament.html?new=1' + (localMode() ? '&local=1' : ''); });
  bind(app, '#join', async () => { const c = cleanCode($('#code').value); if (!c) return toast('أدخل الرمز'); await connect();
    const s = await db.get(`rooms/${c}/status`); s ? location.href = `room.html?room=${c}` : toast('لا توجد غرفة بهذا الرمز'); });
  bind(app, '#jtour', async () => { const c = cleanCode($('#tcode').value); if (!c) return toast('أدخل الرمز'); location.href = `tournament.html?t=${c}`; });
  bind(app, '[data-open]', async e => { await connect(); const s = await db.get(`rooms/${e.dataset.open}/status`); s ? location.href = `room.html?room=${e.dataset.open}` : toast('الغرفة لم تعد متاحة'); });
  bind(app, '[data-del]', e => { save('hjn_rooms', rooms.filter(r => r.code !== e.dataset.del)); home(); });
  bind(app, '#clear', () => { save('hjn_rooms', []); home(); });
  watchPublic();
}
async function watchPublic() {
  try { await connect(); } catch (e) { $('#pub').innerHTML = `<small>${esc(explain(e))}</small>`; return; }
  offPub?.(); offPub = db.on('publicRooms', v => { const el = $('#pub'); if (!el) return;
    const list = Object.entries(v || {}).filter(([, r]) => db.now() - (r.ts || 0) < 90000 && r.count < r.max);
    el.innerHTML = list.length ? list.map(([c, r]) => `<div class="row"><span><b>${esc(r.name)}</b> (${esc(c)})<br><small>المضيف: ${esc(r.hostName)} · ${+r.count}/${+r.max}</small></span><button data-pj="${esc(c)}">انضمام</button></div>`).join('') : '<small>لا توجد غرف عامة الآن</small>';
    el.querySelectorAll('[data-pj]').forEach(b => b.onclick = () => location.href = `room.html?room=${b.dataset.pj}`); });
}
async function createRoom() {
  await connect();
  let c; do c = rid(5); while (await db.get('rooms/' + c));
  const name = $('#rname').value.trim() || 'غرفة ' + profile.name, max = clamp(Math.floor(num($('#rmax').value, 8)), 2, 50), pub = $('#rpub').checked;
  const games = ['tf', 'speed', 'capitals'].filter(g => GAMES[g]);
  await db.set('rooms/' + c, { hostId: db.uid, name, isPublic: pub, maxPlayers: max, status: 'lobby', createdAt: TS, settings: mergeSettings({}), games,
    players: { [db.uid]: { name: profile.name, photo: profile.photo || null, online: true, joinedAt: TS, score: 0, ready: false, seen: Object.fromEntries(ORDER.map(g => [g, load('hjn_seen_' + g, []).slice(-50)])) } } });
  if (pub) await db.set('publicRooms/' + c, { name, hostName: profile.name, count: 1, max, ts: TS });
  location.href = `room.html?room=${c}`;
}
home();
