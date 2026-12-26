import { getDb, TS, localMode } from './db.js';
import { $, $$, esc, toArr, bind, toast, copy, explain, avatar, cleanCode, num, clamp, fmtPts } from './util.js';
import { profile, editProfile, syncProfile, seenList, recordSeen } from './profile.js';
import { setupHelp, HELP_ROOM } from './shell.js';
import { Engine, sortedPlayers, onlineUids, gamesOf, gameSettings, remainingMs } from './engine.js';
import { GAMES, ORDER } from './games/index.js';
import { mergeSettings, NOTIFY_LABELS } from './config.js';
import { DIFFS, DIFF_LABEL, DIFF_DESC, rankPlayers, riskLimit } from './scoring.js';
import { computeRoomStats, leaderboards, orderedHistory } from './stats.js';
import { remember } from './history.js';
import { proposeResult } from './tournament-room.js';

const app = $('#app'), code = cleanCode(new URLSearchParams(location.search).get('room'));
setupHelp(HELP_ROOM);
const EV_ICON = { join: '👋', leave: '🚪', gameStart: '🎮', roundEnd: '🏁', difficulty: '🎚️', vote: '🗳️', risk: '🎲', answer: '✍️', overtake: '📈', topRound: '⭐', gameWin: '🏆' };
let db, uid, room, engine, view = '', mounted = null, chat = [], strokes = [], offChat, offDraw, chatRk = null, tab = 'events', prevPlayers = null, seenEv = null, proposed = false, hostGone = 0, statGame = '', openGs = {};

const path = p => `rooms/${code}/${p}`, isHost = () => room?.hostId === uid, now = () => db.now();
const fmtT = ms => new Date(ms).toLocaleTimeString('ar', { hour: '2-digit', minute: '2-digit' });
const dl = d => DIFF_LABEL[d] || d;

const GLOBAL = [
  ['القواعد العامة', [['roundsPerGame', 'عدد الجولات لكل لعبة', 'number', 1, 30], ['roundTime', 'مدة الجولة الافتراضية (ثانية)', 'number', 5, 300], ['revealTime', 'مدة عرض نتيجة الجولة (ثانية)', 'number', 2, 60],
    ['reviewTime', 'مدة المراجعة (ثانية)', 'number', 5, 120], ['baseDifficulty', 'صعوبة الجولات العادية', 'diff'], ['autoAdvance', 'الانتقال التلقائي بين المراحل', 'bool'], ['allowSkip', 'السماح بتخطي لعبة', 'bool'],
    ['minPlayers', 'أقل عدد لاعبين للبدء', 'number', 1, 20], ['requireReady', 'اشتراط جاهزية الجميع', 'bool']]],
  ['النقاط', [['startPoints', 'النقاط الابتدائية', 'number', -100000, 100000, 'any'], ['pointsCorrect', 'نقاط الإجابة الصحيحة', 'number', -10000, 10000, 'any'], ['pointsWrong', 'نقاط الإجابة الخاطئة', 'number', -10000, 10000, 'any'],
    ['pointsSpeed', 'نقاط السرعة', 'number', -10000, 10000, 'any'], ['allowNegative', 'السماح بالرصيد السالب', 'bool'], ['noAnswerLoses', 'عدم الإجابة يُعدّ خاطئة في المخاطرة', 'bool']]],
  ['الجولة النهائية والمخاطرة', [['finalRound', 'تفعيل الجولة النهائية', 'bool'], ['voting', 'تفعيل التصويت على الصعوبة', 'bool'], ['voteTime', 'مدة التصويت (ثانية)', 'number', 5, 120],
    ['tieRule', 'حسم تعادل التصويت', 'select', [['highest', 'الأعلى صعوبة'], ['lowest', 'الأقل صعوبة'], ['random', 'عشوائي']]], ['allowVoteChange', 'السماح بتعديل التصويت', 'bool'],
    ['risk', 'تفعيل المخاطرة', 'bool'], ['riskTime', 'مدة المخاطرة (ثانية)', 'number', 5, 120], ['riskMode', 'نظام المكافأة', 'select', [['simple', 'بسيط (الربح = المخاطرة)'], ['mult', 'مضاعفات الصعوبة']]],
    ...DIFFS.map(d => ['riskPct.' + d, `حد المخاطرة % — ${dl(d)}`, 'number', 0, 100, 'any']), ...DIFFS.map(d => ['mults.' + d, `مضاعف المكافأة — ${dl(d)}`, 'number', 0, 10, 'any'])]],
  ['الإشعارات', Object.entries(NOTIFY_LABELS).map(([k, l]) => ['notify.' + k, l, 'bool'])]
];
const getp = (o, p) => p.split('.').reduce((a, k) => a?.[k], o);
function field(f, val, pre = '') {
  const [k, label, type, a, b, step] = f, id = `data-p="${pre}${k}"`;
  if (type === 'bool') return `<label class="chip"><input type="checkbox" ${id} ${val ? 'checked' : ''}> ${esc(label)}</label>`;
  if (type === 'select' || type === 'diff') { const opts = type === 'diff' ? DIFFS.map(d => [d, dl(d)]) : a;
    return `<label>${esc(label)}<select ${id}>${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(val) === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`; }
  if (type === 'text') return `<label>${esc(label)}<input ${id} value="${esc(val ?? '')}" maxlength="120"></label>`;
  return `<label>${esc(label)}<input type="number" ${id} min="${a}" max="${b}" step="${step || 1}" value="${val ?? ''}"></label>`;
}
function readFields(root, defs, pre = '') {
  const out = {};
  for (const [k, , type, a, b] of defs) {
    const el = root.querySelector(`[data-p="${pre}${k}"]`); if (!el) continue;
    let v = type === 'bool' ? el.checked : type === 'number' ? (el.value === '' ? undefined : clamp(num(el.value), a, b)) : el.value;
    if (v === undefined) continue;
    const ps = k.split('.'); let o = out; ps.slice(0, -1).forEach(p => o = o[p] ||= {}); o[ps.at(-1)] = v;
  }
  return out;
}

async function boot() {
  db = await getDb(); uid = db.uid; syncProfile(db);
  if (!code) return location.replace('index.html');
  if (!profile) return editProfile(app, uid, () => boot());
  const first = await db.get(`rooms/${code}`);
  if (!first) { app.innerHTML = '<section>الغرفة لم تعد متاحة. <a href="index.html">الرئيسية</a></section>'; return; }
  if (first.status !== 'lobby' && !first.players?.[uid]) { app.innerHTML = '<section>بدأت اللعبة في هذه الغرفة ولا يمكن الانضمام الآن. <a href="index.html">الرئيسية</a></section>'; return; }
  if (first.kicked?.[uid]) { app.innerHTML = '<section>تم إخراجك من الغرفة. <a href="index.html">الرئيسية</a></section>'; return; }
  const member = first.status !== 'finished' || first.players?.[uid];
  engine = new Engine({ db, code, getRoom: () => room, games: GAMES });
  buildShell();
  const announce = async () => {
    if (!member || room?.status === 'finished') return;
    const cur = (await db.get(path('players/' + uid)));
    await db.onDisconnect(path(`players/${uid}/online`), false);
    const up = { [path(`players/${uid}/name`)]: profile.name, [path(`players/${uid}/photo`)]: profile.photo || null, [path(`players/${uid}/online`)]: true, [path(`players/${uid}/seen`)]: Object.fromEntries(ORDER.map(g => [g, seenList(g)])) };
    if (!cur) { up[path(`players/${uid}/joinedAt`)] = TS; up[path(`players/${uid}/score`)] = 0; up[path(`players/${uid}/ready`)] = false; }
    await db.update(up);
  };
  await announce().catch(e => toast(explain(e)));
  db.on(`rooms/${code}`, r => { if (!r) { app.innerHTML = '<section>الغرفة لم تعد متاحة. <a href="index.html">الرئيسية</a></section>'; return; }
    if (room && room.hostId !== r.hostId) toast('المضيف الآن: ' + (r.players?.[r.hostId]?.name || ''));
    room = { ...r, settings: mergeSettings(r.settings) }; onRoom(); });
  setInterval(() => { if (room && member && room.status !== 'finished' && room.players?.[uid] && room.players[uid].online !== true) announce().catch(() => {}); }, 15000);
  setInterval(tick, 400);
}
function buildShell() {
  app.innerHTML = `<div id="hd" class="hd"></div><div class="layout"><div id="stage"></div><aside id="side"></aside></div>`;
}

function onRoom() {
  const r = room;
  if (r.round?.qid && ['reveal', 'gameResult'].includes(r.session?.phase)) recordSeen(r.round.gameId, r.round.qid);
  if (r.players?.[uid]) remember(code, r, uid);
  hostDuties(); watchRound(); toastEvents();
  render(); renderSide();
}
function hostDuties() {
  if (!isHost()) { hostWatch(); return; }
  const r = room, pl = r.players || {};
  if (prevPlayers && r.status !== 'finished') {
    const up = {}, ev = (type, text, u) => { if (r.settings.notify?.[type] !== false) up[path('events/' + db.newKey())] = { type, text, uid: u, ts: TS }; };
    for (const [u, p] of Object.entries(pl)) { if (!prevPlayers[u]) ev('join', `انضم ${p.name}`, u); else if (prevPlayers[u].online && !p.online) ev('leave', `غادر ${p.name}`, u); }
    for (const [u, p] of Object.entries(prevPlayers)) if (!pl[u]) ev('leave', `غادر ${p.name}`, u);
    if (Object.keys(up).length) db.update(up).catch(() => {});
  }
  prevPlayers = JSON.parse(JSON.stringify(pl));
  if (r.status === 'lobby') { 
    const max = +r.maxPlayers || 99, list = sortedPlayers(r);
    if (list.length > max) { const up = {}; list.slice(max).forEach(([u]) => { up[path('players/' + u)] = null; up[path('kicked/' + u)] = true; }); db.update(up).catch(() => {}); }
  }
  if (r.status === 'finished' && r.tournamentId && !proposed) { proposed = true; proposeResult(db, code, r).catch(e => console.warn(e)); }
}
function hostWatch() {
  const r = room; if (r.status === 'finished') return;
  if (!r.players?.[r.hostId]?.online) { hostGone ||= Date.now();
    if (Date.now() - hostGone > 10000 && onlineUids(r)[0] === uid) { hostGone = 0; db.set(path('hostId'), uid).catch(() => {}); } } else hostGone = 0;
}
function toastEvents() {
  const evs = room.events || {};
  if (seenEv === null) { seenEv = new Set(Object.keys(evs)); return; }
  for (const [id, e] of Object.entries(evs).sort((a, b) => (a[1].ts || 0) - (b[1].ts || 0))) if (!seenEv.has(id)) { seenEv.add(id); if (e.type !== 'answer') toast((EV_ICON[e.type] || '') + ' ' + e.text); }
}
function watchRound() {
  const rk = room.session?.rk || null; if (rk === chatRk) return; chatRk = rk; offChat?.(); offDraw?.(); chat = []; strokes = [];
  if (!rk) return;
  offChat = db.on(path('chat/' + rk), v => chat = Object.entries(v || {}).sort((a, b) => (a[1].t - b[1].t) || (a[0] < b[0] ? -1 : 1)).map(([id, m]) => ({ id, ...m })));
  offDraw = db.on(path('draw/' + rk), v => strokes = Object.entries(v || {}).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([id, s]) => ({ id, ...s })));
}

function tick() {
  if (!room) return;
  if (isHost()) engine.tick().catch(e => console.warn(e));
  const s = room.session, rem = s ? remainingMs(room, now()) : 0;
  const t = $('#time'); if (t) { t.textContent = s?.paused ? '⏸' : Math.ceil(rem / 1000); t.className = !s?.paused && rem <= 10000 && s?.phase !== 'reveal' ? 'low' : ''; }
  const bar = $('#bar'); if (bar && s) { bar.max = Math.max(1, (s.phaseEnd - (room.round?.start || s.phaseEnd - 1000))); bar.value = rem; }
  pushUpdate();
}
function stState() {
  const s = room.session || {};
  return { answered: !!room.answered?.[s.rk]?.[uid], remaining: remainingMs(room, now()), room, chat, strokes, phase: s.phase,
    revealed: room.revealed?.[s.rk], rej: room.rejected?.[s.rk] || {} };
}
function pushUpdate() { try { mounted?.update?.(stState()); } catch (e) { console.error(e); } }

function render() {
  const r = room, s = r.session, key = r.status === 'lobby' ? 'lobby' + isHost() + (isHost() ? '' : JSON.stringify([r.settings, r.games, r.name]))
    : r.status === 'finished' ? 'finished' : `${s.phase}|${s.rk ?? s.gameIdx}|${r.round?.start ?? ''}|${s.phase === 'reveal' ? isHost() : ''}`;
  renderHeader();
  if (key === view) { dynamic(); return; }
  view = key; mounted?.destroy?.(); mounted = null;
  const st = $('#stage');
  if (r.status === 'lobby') return lobbyView(st);
  if (r.status === 'finished') return finishedView(st);
  ({ intro: introView, round: roundView, review: reviewView, reveal: revealView, vote: voteView, voteResult: voteResultView, risk: riskView, gameResult: gameResultView })[s.phase]?.(st);
  dynamic();
}
function dynamic() {
  const s = room.session, st = $('#stage');
  if (room.status === 'lobby') { const pl = $('#plist'); if (pl) pl.innerHTML = playersHtml(); bindLobbyPlayers(); const sb = $('#startbox'); if (sb) sb.innerHTML = startBoxHtml(); bindStart(); return; }
  if (s?.phase === 'round') { const n = onlineUids(room).length, a = Object.keys(room.answered?.[s.rk] || {}).length; const c = $('#cnt'); if (c) c.textContent = `أجاب ${a} من ${n}`; }
  if (s?.phase === 'vote') updateVote(); if (s?.phase === 'risk') updateRisk(); pushUpdate();
}
function renderHeader() {
  const r = room, s = r.session, g = s && GAMES[gamesOf(r)[s.gameIdx]], rd = r.round;
  const label = r.status === 'lobby' ? 'غرفة الانتظار' : r.status === 'finished' ? 'انتهت الجلسة'
    : { intro: 'استعداد', round: rd?.final ? `التحدي النهائي · ${dl(rd.diff)}` : `الجولة ${rd?.n}`, review: 'المراجعة', reveal: 'النتيجة', vote: 'التصويت على الصعوبة', voteResult: 'نتيجة التصويت', risk: 'المخاطرة', gameResult: 'نتيجة اللعبة' }[s.phase];
  const tot = s ? +(gameSettings(r, g || {}).rounds) || r.settings.roundsPerGame : 0;
  $('#hd').innerHTML = `<div><b>${esc(r.name)}</b> ${r.solo ? '<span class="code">🎮 فردي</span>' : `<span class="code">${code}</span>`}${r.tournamentId ? ` <a class="chip" href="tournament.html?t=${esc(r.tournamentId)}">🏟️ العودة للبطولة</a>` : ''}</div>
  <div>${g ? `${g.icon} ${esc(g.title)} (${s.gameIdx + 1}/${gamesOf(r).length}) · ` : ''}${esc(label)}${rd && !rd.final && s?.phase !== 'intro' && s?.phase !== 'gameResult' && tot ? ` / ${tot}` : ''}</div>
  ${s && ['round', 'review', 'vote', 'voteResult', 'risk', 'reveal', 'intro', 'gameResult'].includes(s.phase) && r.status === 'playing' ? `<div class="timer"><b id="time"></b><progress id="bar" value="0" max="1"></progress></div>` : ''}`;
}

function playersHtml() {
  const r = room; return sortedPlayers(r).map(([u, p]) => `<div class="row">${avatar(p)}<span>${esc(p.name)}${u === r.hostId ? ' 👑' : ''} <small>${p.online ? '🟢' : '⚪ غير متصل'}</small></span>
    <span>${u === r.hostId ? '' : p.ready ? '✅ جاهز' : '⏳'}</span>${isHost() && u !== uid ? `<button data-kick="${esc(u)}" title="إخراج">✕</button>` : ''}</div>`).join('');
}
function startReason() {
  const r = room, list = sortedPlayers(r); if (!gamesOf(r).length) return 'اختر لعبة واحدة على الأقل';
  if (list.length < (r.solo ? 1 : r.settings.minPlayers)) return `يلزم ${r.settings.minPlayers} لاعبين على الأقل (المتصلون الآن ${list.length})`;
  if (r.settings.requireReady && list.some(([u, p]) => u !== r.hostId && p.online && !p.ready)) return 'بانتظار جاهزية جميع اللاعبين';
  return '';
}
function startBoxHtml() {
  if (isHost()) { const why = startReason(); return `${why ? `<p class="hint">${esc(why)}</p>` : ''}<button id="start" ${why ? 'disabled' : ''}>بدء اللعبة</button>`; }
  const me = room.players?.[uid]; return `<button id="ready">${me?.ready ? 'إلغاء الجاهزية' : 'أنا جاهز'}</button><p class="hint">بانتظار المضيف...</p>`;
}
function bindStart() {
  bind($('#stage'), '#start', () => engine.start());
  bind($('#stage'), '#ready', () => db.set(path(`players/${uid}/ready`), !room.players?.[uid]?.ready));
}
function bindLobbyPlayers() { bind($('#stage'), '[data-kick]', e => db.update({ [path('players/' + e.dataset.kick)]: null, [path('kicked/' + e.dataset.kick)]: true })); }
function lobbyView(st) {
  const r = room, host = isHost(), s = r.settings, sel = gamesOf(r);
  const link = new URL('index.html?room=' + code, location.href).href;
  st.innerHTML = (r.solo ? `<section class="center"><h2>🎮 ${esc(r.name)}</h2><p class="hint">تلعب وحدك بنفس نظام الغرفة. عدّل الإعدادات إن أردت، ثم ابدأ.</p></section>`
    : `<section><h2>${esc(r.name)}</h2><span class="big">${code}</span><button id="cc">نسخ الكود</button><button id="cl">نسخ رابط الانضمام</button>
    <p class="hint">${r.isPublic ? 'غرفة عامة' : 'غرفة خاصة'} · الحد الأقصى ${+r.maxPlayers} لاعباً</p></section>`)
    + `<section><h3>اللاعبون</h3><div id="plist"></div><div id="startbox"></div></section>
    ${host ? hostForm() : `<section><h3>الألعاب المختارة</h3><ol>${sel.map(id => `<li>${GAMES[id]?.icon} ${esc(GAMES[id]?.title)}</li>`).join('') || '<li>لم يحدد المضيف ألعاباً بعد</li>'}</ol>
      <p class="hint">${s.roundsPerGame} جولات لكل لعبة · ${s.finalRound ? 'جولة نهائية' + (s.voting ? ' مع تصويت' : '') + (s.risk ? ' ومخاطرة' : '') : 'بلا جولة نهائية'} · نقاط البداية ${s.startPoints}</p></section>`}`;
  bind(st, '#cc', () => copy(code)); bind(st, '#cl', () => copy(link));
  if (host) bindHostForm(st);
}
function hostForm() {
  const r = room, s = r.settings, sel = gamesOf(r);
  const gameCard = g => { const gs = { ...g.defaults, ...(s.gameSettings?.[g.id] || {}) };
    return `<div class="gcard"><label class="chip"><input type="checkbox" data-g="${g.id}" ${sel.includes(g.id) ? 'checked' : ''}> ${g.icon} <b>${esc(g.title)}</b></label><small>${esc(g.desc)}</small>
    <details data-gd="${g.id}" ${openGs[g.id] ? 'open' : ''}><summary>إعدادات اللعبة</summary>${g.schema.map(f => field([f.k, f.label, f.type, f.min ?? f.options, f.max], gs[f.k], `gs.${g.id}.`)).join('')}</details></div>`; };
  return `<section><h3>${r.solo ? 'إعدادات الفردي' : 'إعدادات الغرفة'}</h3><label>${r.solo ? 'الاسم' : 'اسم الغرفة'}<input id="rn" maxlength="30" value="${esc(r.name)}"></label>
    ${r.solo ? '' : field(['maxPlayers', 'الحد الأقصى للاعبين', 'number', 2, 50], r.maxPlayers, 'room.') + field(['isPublic', 'غرفة عامة تظهر في القائمة', 'bool'], r.isPublic, 'room.')}</section>
    <section><h3>الألعاب</h3><div class="gpick">${ORDER.map(id => gameCard(GAMES[id])).join('')}</div>
    <h4>ترتيب التشغيل</h4><ol id="gorder"></ol></section>
    ${GLOBAL.map(([t, fs]) => `<section><details><summary><b>${t}</b></summary>${fs.map(f => field(f, getp(s, f[0]))).join('')}</details></section>`).join('')}
    <section><button id="save">حفظ الإعدادات</button></section>`;
}
let order = [];
function bindHostForm(st) {
  order = [...gamesOf(room)];
  const draw = () => { $('#gorder').innerHTML = order.map((id, i) => `<li>${GAMES[id].icon} ${esc(GAMES[id].title)} <button data-up="${i}">↑</button><button data-dn="${i}">↓</button></li>`).join('') || '<li>—</li>';
    $$('[data-up]', st).forEach(b => b.onclick = () => { const i = +b.dataset.up; if (i) { [order[i - 1], order[i]] = [order[i], order[i - 1]]; draw(); } });
    $$('[data-dn]', st).forEach(b => b.onclick = () => { const i = +b.dataset.dn; if (i < order.length - 1) { [order[i + 1], order[i]] = [order[i], order[i + 1]]; draw(); } }); };
  draw();
  $$('[data-g]', st).forEach(c => c.onchange = () => { const id = c.dataset.g; order = c.checked ? [...order, id] : order.filter(x => x !== id); draw(); });
  $$('[data-gd]', st).forEach(d => d.ontoggle = () => openGs[d.dataset.gd] = d.open);
  bind(st, '#save', async () => {
    const g = readFields(st, GLOBAL.flatMap(x => x[1])), gameSettings = {};
    for (const id of ORDER) gameSettings[id] = readFields(st, GAMES[id].schema.map(f => [f.k, f.label, f.type, f.min, f.max]), `gs.${id}.`);
    const rf = readFields(st, [['maxPlayers', '', 'number', 2, 50], ['isPublic', '', 'bool']], 'room.');
    const settings = mergeSettings({ ...room.settings, ...g, riskPct: { ...room.settings.riskPct, ...g.riskPct }, mults: { ...room.settings.mults, ...g.mults }, notify: { ...room.settings.notify, ...g.notify }, gameSettings });
    await db.update({ [path('settings')]: settings, [path('games')]: order, [path('name')]: $('#rn').value.trim() || room.name, [path('maxPlayers')]: room.solo ? 1 : rf.maxPlayers ?? room.maxPlayers, [path('isPublic')]: room.solo ? false : !!rf.isPublic });
    toast('حُفظت الإعدادات');
  });
}

const curGame = () => GAMES[room.round?.gameId || gamesOf(room)[room.session.gameIdx]];
function introView(st) { const g = curGame(), gs = gameSettings(room, g);
  st.innerHTML = `<section class="center"><div class="big">${g.icon}</div><h2>${esc(g.title)}</h2><p>${esc(g.desc)}</p><p class="hint">${+gs.rounds || room.settings.roundsPerGame} جولات${room.settings.finalRound ? ' + تحدٍّ نهائي' : ''}</p></section>${hostCtl()}`; bindHostCtl(st); }
function mkCtx() {
  const rd = room.round, g = GAMES[rd.gameId], rk = rd.rk, base = { uid, isHost: isHost(), isActor: rd.actor === uid, pub: rd.data || {}, diff: rd.diff, final: rd.final, rk, round: rd,
    gs: gameSettings(room, g), settings: room.settings, offset: db.now() - Date.now(), players: room.players, code };
  return { ...base,
    submit: v => db.update({ [`secrets/${code}/answers/${rk}/${uid}`]: { v, t: TS }, [path(`answered/${rk}/${uid}`)]: true }),
    say: (kind, text, extra = {}) => db.push(path('chat/' + rk), { uid, kind, text: String(text).slice(0, 80), t: TS, ...extra }),
    draw: s => db.push(path('draw/' + rk), s), reject: (k, b) => engine.rejectAnswer(rk, k, b) };
}
async function roundView(st) {
  const g = curGame(), rd = room.round, token = view;
  st.innerHTML = `<section><p class="hint"><span id="cnt"></span></p><div id="game"></div></section>${hostCtl()}`; bindHostCtl(st);
  const ctx = mkCtx(); ctx.priv = (await db.get(`secrets/${code}/private/${rd.rk}/${uid}`).catch(() => null)) ?? null;
  if (view !== token) return;
  mounted = g.mount($('#game'), ctx) || null; pushUpdate(); dynamic();
}
function reviewView(st) {
  const g = curGame(); st.innerHTML = `<section><h3>مراجعة الإجابات</h3><p class="hint">${isHost() ? 'المستضيف يستطيع رفض أي إجابة بالنقر عليها، ثم يعتمد.' : 'المستضيف يراجع الإجابات...'}</p><div id="game"></div></section>${hostCtl()}`; bindHostCtl(st);
  mounted = g.mountReview($('#game'), mkCtx()) || null; pushUpdate();
}
function revealView(st) {
  const rd = room.round, h = room.history?.[rd.rk], g = GAMES[rd.gameId];
  if (!h) { st.innerHTML = '<section>جارٍ احتساب النتائج...</section>'; view = ''; return; }
  const rows = Object.entries(h.results || {}).sort((a, b) => (b[1].pts + b[1].risk) - (a[1].pts + a[1].risk));
  st.innerHTML = `<section><h3>${rd.final ? `نتيجة التحدي النهائي (${dl(rd.diff)})` : `نتيجة الجولة ${rd.n}`}</h3>${h.reveal?.answerText ? `<div class="answer">الإجابة: <b>${esc(h.reveal.answerText)}</b></div>` : ''}
    <div id="rv"></div>${hostCtl()}</section>`;
  const rv = $('#rv');
  if (g.renderReveal) g.renderReveal(rv, h, { uid, room, code });
  else rv.innerHTML = rows.map(([u, r]) => `<div class="row ${r.correct ? 'win' : 'lose'}">${avatar(room.players[u])}<span>${esc(room.players[u]?.name)}<br><small>${esc(r.ans ?? '')}</small></span>
    <span>${r.correct ? '✔' : '✘'}</span><b>${r.pts >= 0 ? '+' : ''}${r.pts}</b>${r.wager ? `<span class="risk ${r.risk >= 0 ? 'up' : 'down'}">🎲 ${r.risk >= 0 ? '+' : ''}${r.risk}</span>` : ''}</div>`).join('');
  bindHostCtl(st);
}
function voteView(st) {
  st.innerHTML = `<section><h3>صوّتوا على مستوى التحدي النهائي</h3><div class="choices four">${DIFFS.map(d => `<button data-d="${d}" class="diff ${d}"><b>${dl(d)}</b><small>${DIFF_DESC[d]}</small><i data-c="${d}"></i></button>`).join('')}</div><p class="hint" id="vst"></p></section>${hostCtl()}`;
  bind(st, '[data-d]', e => db.set(path(`votes/${room.session.gameIdx}/${uid}`), e.dataset.d)); bindHostCtl(st); updateVote();
}
function updateVote() {
  const v = room.votes?.[room.session.gameIdx] || {}, mine = v[uid], tot = Object.keys(v).length, locked = mine && !room.settings.allowVoteChange;
  $$('[data-d]').forEach(b => { const n = Object.values(v).filter(x => x === b.dataset.d).length; b.disabled = !!locked; b.classList.toggle('on', mine === b.dataset.d);
    b.querySelector('i').textContent = `${n} · ${tot ? Math.round(100 * n / tot) : 0}%`; });
  const el = $('#vst'); if (el) el.textContent = mine ? 'تم تسجيل صوتك' + (locked ? '' : ' (يمكنك تغييره)') : 'اختر مستوى الصعوبة';
}
function voteResultView(st) { const s = room.session, c = s.voteCounts || {};
  st.innerHTML = `<section class="center"><h2>مستوى التحدي النهائي</h2><div class="big">${dl(s.finalDiff)}</div><p>${DIFFS.map(d => `${dl(d)}: ${+c[d] || 0}`).join(' · ')}${s.voteTie ? '<br>تعادل — حُسم بقاعدة المستضيف' : ''}</p></section>${hostCtl()}`; bindHostCtl(st); }
function riskView(st) {
  const s = room.session, st0 = room.settings;
  st.innerHTML = `<section><h3>🎲 المخاطرة — ${dl(s.finalDiff)}</h3><p>رصيدك: <b id="bal"></b> · الحد الأقصى للمخاطرة: <b id="lim"></b> (${s.riskPct}%)</p>
    <p class="hint">${st0.riskMode === 'mult' ? `الربح عند الصواب ×${st0.mults[s.finalDiff]}، والخسارة عند الخطأ = ما خاطرت به` : 'الربح عند الصواب = ما خاطرت به، والخسارة عند الخطأ = ما خاطرت به'}. القرار سري حتى الإغلاق.</p>
    <input type="range" id="rr" min="0" step="any" value="0"><label>المقدار<input type="number" id="rn2" min="0" step="any" value="0"></label>
    <p>الربح المحتمل: <b id="gain"></b></p><button id="rok">تأكيد المخاطرة</button><p class="hint" id="rst"></p><p id="rdone" class="hint"></p></section>${hostCtl()}`;
  const lim = () => room.riskLimits?.[room.session.gameIdx]?.[uid] || 0, sync = v => { v = clamp(Math.round(num(v) * 100) / 100, 0, lim()); $('#rr').value = v; $('#rn2').value = v;
    $('#gain').textContent = fmtPts(v * (room.settings.riskMode === 'mult' ? room.settings.mults[room.session.finalDiff] : 1)); };
  $('#rr').oninput = e => sync(e.target.value); $('#rn2').oninput = e => sync(e.target.value);
  bind(st, '#rok', async () => { const v = clamp(Math.round(num($('#rn2').value) * 100) / 100, 0, lim());
    await db.update({ [`secrets/${code}/risk/${room.session.gameIdx}/${uid}`]: v, [path(`riskDone/${room.session.gameIdx}/${uid}`)]: true }); toast('تم تأكيد قرارك'); });
  bindHostCtl(st); updateRisk(); sync(0);
}
function updateRisk() {
  const gi = room.session.gameIdx, lim = room.riskLimits?.[gi]?.[uid] || 0, done = room.riskDone?.[gi] || {}, mine = !!done[uid];
  $('#bal') && ($('#bal').textContent = room.players?.[uid]?.score || 0); $('#lim') && ($('#lim').textContent = lim);
  const rr = $('#rr'); if (rr) { rr.max = lim; rr.disabled = mine; $('#rn2').disabled = mine; $('#rok').disabled = mine; }
  $('#rst') && ($('#rst').textContent = mine ? 'تم تأكيد قرارك، بانتظار الآخرين...' : '');
  $('#rdone') && ($('#rdone').textContent = `حسموا قرارهم: ${Object.keys(done).length} من ${onlineUids(room).length}`);
}
function gameResultView(st) {
  const gr = room.gameResults?.[room.session.gameIdx], rank = rankPlayers(room.players), g = curGame();
  st.innerHTML = `<section><h2>${g.icon} نتيجة ${esc(g.title)}</h2>${gr && Object.keys(gr.winners || {}).length ? `<div class="winner">🏆 ${Object.keys(gr.winners).map(u => esc(room.players[u]?.name)).join('، ')}</div>` : ''}
    ${rank.map(r => `<div class="row"><b>${r.rank}</b>${avatar(room.players[r.uid])}<span>${esc(r.name)}</span><small>${(gr?.gains?.[r.uid] || 0) >= 0 ? '+' : ''}${gr?.gains?.[r.uid] || 0}</small><b>${r.score}</b></div>`).join('')}</section>${hostCtl()}`; bindHostCtl(st);
}
function finishedView(st) {
  const rank = rankPlayers(room.players), S = computeRoomStats(room), winners = rank.filter(r => r.rank === 1).map(r => r.name).join('، ');
  st.innerHTML = `<div class="winner">🏆 ${esc(winners)}</div><section><h2>النتائج النهائية</h2>${rank.map(r => { const s = S[r.uid] || {};
    return `<details class="row col"><summary><b>${r.rank}</b> ${avatar(room.players[r.uid])} ${esc(r.name)} — <b>${r.score}</b> <small>(فاز بـ ${s.wins || 0} ألعاب)</small></summary>
    <div class="log">${(s.log || []).map(l => `<div>${GAMES[l.gameId]?.icon || ''} ${l.final ? 'نهائي ' + dl(l.diff) : 'جولة ' + l.n}: ${l.correct ? '✔' : '✘'} ${l.pts >= 0 ? '+' : ''}${l.pts}${l.wager ? ` · 🎲 ${l.risk >= 0 ? '+' : ''}${l.risk}` : ''}</div>`).join('') || '—'}</div></details>`; }).join('')}
    ${isHost() && !room.tournamentId ? '<button id="again">لعب مجدداً في نفس الغرفة</button>' : ''}<button id="share">مشاركة النتائج</button><a class="btn" href="index.html">الرئيسية</a>${room.tournamentId ? `<a class="btn" href="tournament.html?t=${esc(room.tournamentId)}">العودة للبطولة</a>` : ''}</section>`;
  bind(st, '#again', () => engine.resetToLobby());
  bind(st, '#share', () => { const text = `${room.name}\n` + rank.map(r => `${r.rank}. ${r.name}: ${r.score}`).join('\n');
    return navigator.share ? navigator.share({ text }).catch(() => {}) : copy(text); });
}
function hostCtl() {
  if (!isHost()) return ''; const s = room.session, canRestart = ['round', 'review'].includes(s.phase);
  return `<div class="hostbar"><b>👑 المضيف:</b> <button data-hc="${s.paused ? 'resume' : 'pause'}">${s.paused ? '▶ استئناف' : '⏸ إيقاف مؤقت'}</button><button data-hc="next">⏭ التالي</button>
    ${canRestart ? '<button data-hc="restart">↻ إعادة الجولة</button>' : ''}${room.settings.allowSkip ? '<button data-hc="skip">⏩ تخطي اللعبة</button>' : ''}<button data-hc="end">⏹ إنهاء الجلسة</button></div>`;
}
function bindHostCtl(st) {
  bind(st, '[data-hc]', async e => { const c = e.dataset.hc;
    if (c === 'pause') await engine.pause(); else if (c === 'resume') await engine.resume(); else if (c === 'next') engine.next(); else if (c === 'restart') await engine.restartRound();
    else if (c === 'skip') { if (confirm('تخطي اللعبة الحالية؟')) await engine.skipGame(); } else if (c === 'end' && confirm('إنهاء الجلسة الآن؟')) await engine.endSession(); });
}

function renderSide() {
  const r = room, rank = rankPlayers(r.players), s = r.session, ans = s?.phase === 'round' ? r.answered?.[s.rk] || {} : {};
  const side = $('#side'); const keep = $('#evlist')?.scrollTop;
  side.innerHTML = `<section><h3>الترتيب</h3>${rank.map(x => { const p = r.players[x.uid]; return `<div class="row"><b>${x.rank}</b>${avatar(p)}<span>${esc(p.name)} ${p.online ? '' : '⚪'}${ans[x.uid] ? ' ✍️' : ''}</span><b>${fmtPts(x.score)}</b></div>`; }).join('')}</section>
    <section><div class="tabs"><button data-t="events" class="${tab === 'events' ? 'on' : ''}">الأحداث</button><button data-t="stats" class="${tab === 'stats' ? 'on' : ''}">الإحصائيات</button></div>${tab === 'events' ? eventsHtml() : statsHtml()}</section>`;
  bind(side, '[data-t]', e => { tab = e.dataset.t; renderSide(); });
  const sel = $('#sg'); if (sel) sel.onchange = () => { statGame = sel.value; renderSide(); };
}
function eventsHtml() {
  const evs = Object.entries(room.events || {}).sort((a, b) => (b[1].ts || 0) - (a[1].ts || 0)).slice(0, 60);
  return `<div id="evlist" class="evlist">${evs.map(([, e]) => `<div class="ev"><span>${EV_ICON[e.type] || '•'}</span><span>${esc(e.text)}<br><small>${fmtT(e.ts)}</small></span></div>`).join('') || '<small>لا أحداث بعد</small>'}</div>`;
}
function statsHtml() {
  const S = computeRoomStats(room), me = S[uid], LB = leaderboards(room, S, statGame || null), host = isHost();
  const used = [...new Set(orderedHistory(room).map(h => h.gameId))];
  const lb = (t, a, f = v => v) => `<h4>${t}</h4>${a.slice(0, 5).map((x, i) => `<div class="row sm"><b>${i + 1}</b><span>${esc(x.name)}</span><b>${f(x.value)}</b></div>`).join('') || '<small>—</small>'}`;
  const card = s => `<div class="stat"><b>${esc(s.name)}</b><br>مكتسبة ${s.gained} · مخصومة ${s.lost} · ألعاب فاز بها ${s.wins}<br>صحيحة ${s.correct} · خاطئة ${s.wrong} (${s.pct}%) · أول في الجولات ${s.roundWins}<br>
    خاطر بـ ${s.wagered} · ربح ${s.riskWon} · خسر ${s.riskLost} · أعلى ربح ${s.bestRisk}<br>أفضل لعبة: ${s.bestGame ? esc(GAMES[s.bestGame]?.title) : '—'}</div>`;
  return `${me ? card(me) : ''}${host ? `<details><summary>إحصائيات كل اللاعبين (المضيف)</summary>${Object.values(S).filter(x => x.uid !== uid).map(card).join('')}</details>` : ''}
    ${lb('حسب النقاط', LB.score)}${lb('حسب الانتصارات', LB.wins)}${lb('نسبة الصحيحة', LB.accuracy, v => v + '%')}${lb('أعلى مخاطرة ناجحة', LB.bestRisk)}${lb('أكبر تحسن', LB.improvement)}
    <h4>أفضل أداء في لعبة</h4><select id="sg"><option value="">—</option>${used.map(g => `<option value="${g}" ${g === statGame ? 'selected' : ''}>${esc(GAMES[g]?.title)}</option>`).join('')}</select>${statGame ? lb('', LB.game) : ''}`;
}

setInterval(() => { if (room && isHost() && room.status === 'lobby' && room.isPublic) db.set(`publicRooms/${code}`, { name: room.name, hostName: room.players?.[uid]?.name || '', count: Object.keys(room.players || {}).length, max: +room.maxPlayers, ts: TS }).catch(() => {}); }, 20000);
boot().catch(e => { app.innerHTML = `<section>${explain(e)}. <a href="index.html">الرئيسية</a></section>`; console.error(e); });
