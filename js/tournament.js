import { getDb, TS, localMode } from './db.js';
import { $, esc, toArr, rid, toast, copy, load, save, bind, avatar, explain, cleanCode, num, clamp } from './util.js';
import { profile, editProfile, syncProfile } from './profile.js';
import { setupHelp } from './shell.js';
import { GAMES, ORDER } from './games/index.js';
import { computeRoomStats } from './stats.js';
import * as L from './tournament-logic.js';
import { openMatchRoom } from './tournament-room.js';

const app = $('#app'), tid = cleanCode(new URLSearchParams(location.search).get('t'));
setupHelp(['البطولة تضم عدة مواجهات، وكل مواجهة تُلعب في غرفة مستقلة بمستضيف خاص بها.', 'بعد انتهاء الغرفة تُقترح النتيجة ويعتمدها مستضيف البطولة.',
  'أنظمة البطولة: نقاط تراكمية، خروج المغلوب، مجموعات، أو مختلط.', 'الأحداث والإحصائيات خاصة بهذه البطولة فقط ولا تظهر في أي مكان آخر.'], 'البطولات');
const EV = { stageStart: 'بدء مرحلة', qualify: 'التأهل', matchEnd: 'انتهاء مواجهة', rankChange: 'تغيّر الترتيب', upcoming: 'المواجهة القادمة', finalists: 'متأهلو النهائي', champion: 'البطل' };
const ST = { pending: 'بانتظار اللعب', live: 'قيد اللعب', proposed: 'بانتظار الاعتماد', done: 'منتهية' };
let db, uid, T = null, tab = 'matches', step = null, busy = false, seen = null, roomStats = {}, statsLoading = false, boardGame = '';
const link = id => new URL(`tournament.html?t=${id}${localMode() ? '&local=1' : ''}`, location.href).href;
const base = p => `tournaments/${tid}${p ? '/' + p : ''}`;
const nm = u => T?.participants?.[u]?.name || '؟';

async function start() {
  db = await getDb(); uid = db.uid; syncProfile(db);
  if (!profile) return editProfile(app, uid, start);
  tid ? view() : landing();
}

async function landing() {
  const mine = load('hjn_tours', []), pub = Object.entries((await db.get('publicTournaments')) || {}).filter(([, v]) => v.status !== 'finished').slice(0, 12);
  app.innerHTML = `<section><h2>البطولات</h2><input id="code" placeholder="رمز البطولة" maxlength="6"><button id="join">فتح بطولة</button> <a href="index.html">الرئيسية</a></section>
  ${mine.length ? `<section><h3>بطولاتي</h3>${mine.map(m => `<div class="row"><span>${esc(m.name)} (${esc(m.id)})</span><a href="${esc(link(m.id))}">فتح</a></div>`).join('')}</section>` : ''}
  ${pub.length ? `<section><h3>بطولات عامة</h3>${pub.map(([id, v]) => `<div class="row"><span>${esc(v.name)} — ${L.MODES[v.mode]}<br><small>المضيف: ${esc(v.hostName)}</small></span><a href="${esc(link(id))}">فتح</a></div>`).join('')}</section>` : ''}
  <section><h3>إنشاء بطولة</h3><label>اسم البطولة<input id="nm" maxlength="30" value="بطولة ${esc(profile.name)}"></label>
  <label>النظام<select id="mode">${Object.entries(L.MODES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
  <label>الحد الأقصى للمشاركين<input id="max" type="number" value="8" min="2" max="64"></label>
  <fieldset class="chips"><legend>الألعاب</legend>${ORDER.map(g => `<label class="chip"><input type="checkbox" data-g value="${g}" checked> ${GAMES[g].icon} ${esc(GAMES[g].title)}</label>`).join('')}</fieldset>
  <label>الجولات لكل لعبة<input id="rp" type="number" value="3" min="1" max="10"></label><label>النقاط الابتدائية<input id="sp" type="number" value="0" step="any"></label>
  <label class="chip"><input id="vt" type="checkbox" checked> تصويت الصعوبة</label><label class="chip"><input id="rk" type="checkbox" checked> المخاطرة</label>
  <label class="chip"><input id="pb" type="checkbox"> بطولة عامة</label><label class="chip"><input id="au" type="checkbox" checked> تقدّم المراحل تلقائياً</label>
  <label>حجم المجموعة (مجموعات/مختلط)<input id="gsz" type="number" value="4" min="2" max="8"></label><label>المتأهلون من كل مجموعة<input id="qpg" type="number" value="2" min="1" max="4"></label>
  <label>حجم الغرفة (نقاط تراكمية)<input id="rsz" type="number" value="8" min="2" max="12"></label>
  <fieldset class="chips"><legend>نقاط المواجهة</legend><label>فوز<input id="mw" type="number" value="3"></label><label>تعادل<input id="md" type="number" value="1"></label><label>خسارة<input id="ml" type="number" value="0"></label></fieldset>
  <fieldset class="chips"><legend>الإشعارات</legend>${Object.entries(EV).map(([k, v]) => `<label class="chip"><input type="checkbox" data-n="${k}" checked> ${v}</label>`).join('')}</fieldset>
  <button id="create">إنشاء البطولة</button></section>`;
  bind(app, '#join', () => { const c = cleanCode($('#code').value); if (!c) return toast('أدخل الرمز'); location.href = link(c); });
  bind(app, '#create', async () => {
    const games = [...app.querySelectorAll('[data-g]:checked')].map(x => x.value); if (!games.length) return toast('اختر لعبة واحدة على الأقل');
    let id; do id = rid(6); while (await db.get('tournaments/' + id));
    const g = k => $(k), mode = g('#mode').value, notify = Object.fromEntries([...app.querySelectorAll('[data-n]')].map(x => [x.dataset.n, x.checked]));
    const t = { name: g('#nm').value.trim() || 'بطولة', hostId: uid, createdAt: db.now(), status: 'registration', mode, maxPlayers: clamp(num(g('#max').value, 8), 2, 64), isPublic: g('#pb').checked,
      settings: { games, roundsPerGame: clamp(num(g('#rp').value, 3), 1, 10), startPoints: num(g('#sp').value, 0), voting: g('#vt').checked, risk: g('#rk').checked, autoStage: g('#au').checked,
        groupSize: clamp(num(g('#gsz').value, 4), 2, 8), qualifyPerGroup: clamp(num(g('#qpg').value, 2), 1, 4), roomSize: clamp(num(g('#rsz').value, 8), 2, 12),
        matchPoints: { win: num(g('#mw').value, 3), draw: num(g('#md').value, 1), loss: num(g('#ml').value, 0) }, notify },
      participants: { [uid]: { name: profile.name, photo: profile.photo || null, joinedAt: db.now() } } };
    await db.set('tournaments/' + id, t);
    if (t.isPublic) await db.set('publicTournaments/' + id, { name: t.name, hostName: profile.name, mode, status: 'registration', max: t.maxPlayers, ts: TS });
    save('hjn_tours', [{ id, name: t.name }, ...load('hjn_tours', [])].slice(0, 20)); location.href = link(id);
  });
}

async function view() {
  const mine = load('hjn_tours', []);
  db.on(base(), v => {
    const first = T === null; T = v;
    if (!T) { app.innerHTML = '<section>البطولة غير موجودة. <a href="tournament.html">البطولات</a></section>'; return; }
    if (!mine.some(m => m.id === tid) && T.participants?.[uid]) save('hjn_tours', [{ id: tid, name: T.name }, ...load('hjn_tours', [])].slice(0, 20));
    const ids = Object.keys(T.events || {});
    if (seen) ids.filter(i => !seen.has(i)).forEach(i => toast(T.events[i].text)); seen = new Set(ids);
    step = T.hostId === uid ? L.nextStep(T) : null;
    render(); drive();
  });
}
const evw = (up, type, text, u = null) => { if (T.settings?.notify?.[type] === false) return; up[base('events/' + db.newKey())] = { type, text, uid: u, ts: TS }; };
const pairText = m => L.matchUids(m).map(nm).join(' ضد ');
const flat = (mid, m) => { const b = base('matches/' + mid) + '/', up = {};
  Object.assign(up, { [b + 'stage']: m.stage, [b + 'group']: m.group || null, [b + 'round']: m.round, [b + 'slot']: m.slot, [b + 'players']: Object.fromEntries(m.players.map(u => [u, true])), [b + 'order']: m.players, [b + 'bye']: m.bye || null });
  if (m.bye) { up[b + 'status'] = 'done'; up[b + 'result'] = { scores: { [m.players[0]]: 0 }, winner: m.players[0], bye: true }; } else up[b + 'status'] = 'pending';
  return up; };
function stageUp(desc, prevN, up = {}) {
  up[base('stages/' + desc.stage.n)] = desc.stage; if (prevN) up[base(`stages/${prevN}/status`)] = 'done';
  desc.matches.forEach((m, i) => Object.assign(up, flat(`m${desc.stage.n}_${i}`, m)));
  evw(up, 'stageStart', `بدأت مرحلة: ${desc.stage.name}`);
  const first = desc.matches.find(m => !m.bye); if (first) evw(up, 'upcoming', `المواجهة القادمة: ${first.players.map(nm).join(' ضد ')}`);
  if (desc.stage.name === 'النهائي' && first) evw(up, 'finalists', `المتأهلون للنهائي: ${first.players.map(nm).join(' و ')}`);
  return up;
}
async function drive() {
  if (busy || !T || T.hostId !== uid || T.status !== 'running' || !step) return; busy = true;
  try {
    if (step.type === 'champion') await crown(step.uid);
    else if (step.type === 'stage' && T.settings?.autoStage !== false) await db.update(stageUp(step, step.stage.n - 1));
  } catch (e) { toast(explain(e)); } finally { busy = false; }
}
async function crown(u) {
  const up = { [base('champion')]: u, [base('status')]: 'finished' }, last = L.stagesOf(T).at(-1); if (last) up[base(`stages/${last.n}/status`)] = 'done';
  evw(up, 'champion', `🏆 بطل البطولة: ${nm(u)}`, u); if (T.isPublic) up['publicTournaments/' + tid + '/status'] = 'finished';
  await db.update(up);
}
async function startTournament() {
  const uids = L.participantsOf(T); if (uids.length < 2) return toast('تحتاج مشاركَين على الأقل');
  const desc = L.initialStage(T, uids), up = stageUp(desc, 0); up[base('status')] = 'running'; up[base('startedAt')] = TS; if (T.isPublic) up['publicTournaments/' + tid + '/status'] = 'running';
  T = { ...T, participants: T.participants }; await db.update(up);
}
async function approve(mid, choice) {
  const m = L.matchesOf(T).find(x => x.mid === mid), sc = m.proposed?.scores || {}, r = L.resultFromScores(sc, m.players);
  const stage = T.stages[m.stage], ko = stage?.type === 'knockout';
  let result = { scores: r.scores, winner: r.winner, draw: r.draw };
  if (choice === 'draw') result = { scores: r.scores, winner: null, draw: true }; else if (choice) result = { scores: r.scores, winner: choice, draw: false };
  if (ko && !result.winner) return toast('اختر الفائز في خروج المغلوب');
  await finish(mid, m, result);
}
async function finish(mid, m, result) {
  const b = base('matches/' + mid), up = { [b + '/result']: result, [b + '/status']: 'done' };
  evw(up, 'matchEnd', `انتهت المواجهة: ${pairText(m)} — ${result.winner ? 'فاز ' + nm(result.winner) : 'تعادل'} (${m.players.map(u => result.scores[u] ?? 0).join(' - ')})`, result.winner);
  const T2 = structuredClone(T); T2.matches[mid].result = result; T2.matches[mid].status = 'done';
  if (T.mode !== 'knockout') { const a = L.overallRows(T).find(r => r.rank === 1 && r.played), c = L.overallRows(T2).filter(r => r.rank === 1 && r.played);
    if (c.length === 1 && c[0].uid !== a?.uid) evw(up, 'rankChange', `${nm(c[0].uid)} يتصدّر الترتيب`, c[0].uid); }
  const nxt = L.matchesOf(T2, m.stage).find(x => x.status !== 'done' && !x.bye); if (nxt) evw(up, 'upcoming', `المواجهة القادمة: ${pairText(nxt)}`);
  await db.update(up);
}
async function manual(mid) {
  const m = L.matchesOf(T).find(x => x.mid === mid), sc = {};
  for (const u of m.players) { const v = prompt(`نتيجة ${nm(u)}:`, '0'); if (v === null) return; sc[u] = num(v, 0); }
  const r = L.resultFromScores(sc, m.players); let result = { scores: r.scores, winner: r.winner, draw: r.draw };
  if (r.draw && T.stages[m.stage]?.type === 'knockout') { const w = prompt('تعادل! اكتب رقم الفائز: ' + m.players.map((u, i) => `${i + 1}=${nm(u)}`).join(' ')); const u = m.players[num(w, 0) - 1]; if (!u) return; result = { ...result, winner: u, draw: false }; }
  await finish(mid, m, result);
}
async function confirmQualify() {
  const picked = [...app.querySelectorAll('[data-q]:checked')].map(x => x.value), s = step;
  for (const t of s.ties) { const c = t.uids.filter(u => picked.includes(u)).length; if (c !== t.need) return toast(`في المجموعة ${t.group} اختر ${t.need} من المتعادلين`); }
  if (picked.length < 2) return toast('اختر متأهلَين على الأقل');
  const rowMap = {}, list = picked.map(u => { for (const [g, rows] of Object.entries(s.rowsByGroup)) { const i = rows.findIndex(r => r.uid === u); if (i >= 0) { rowMap[u] = rows[i]; return { uid: u, group: g, pos: i + 1 }; } } });
  const order = L.seedQualifiers(list, q => rowMap[q.uid]), desc = L.knockoutAfterQualify(s.stage.n + 1, order), up = {};
  picked.forEach(u => { up[base('qualifiers/' + u)] = true; evw(up, 'qualify', `${nm(u)} تأهل إلى خروج المغلوب`, u); });
  await db.update(stageUp(desc, s.stage.n, up));
}

const table = (rows, title) => `<h4>${title || ''}</h4><table class="st"><tr><th>#</th><th>اللاعب</th><th>لعب</th><th>ف</th><th>ت</th><th>خ</th><th>نقاط</th><th>له</th><th>عليه</th><th>فارق</th></tr>
  ${rows.map(r => `<tr><td>${r.rank}</td><td>${esc(nm(r.uid))}${r.tied && r.played ? ' <span class="tie">تعادل</span>' : ''}</td><td>${r.played}</td><td>${r.wins}</td><td>${r.draws}</td><td>${r.losses}</td><td><b>${r.mp}</b></td><td>${r.pf}</td><td>${r.pa}</td><td>${r.diff}</td></tr>`).join('')}</table>`;
function matchCard(m, isHost) {
  const me = m.players.includes(uid), res = m.result, ko = T.stages?.[m.stage]?.type === 'knockout';
  let acts = '';
  if (!m.bye && me && m.status !== 'done') acts += `<button data-open="${m.mid}">${m.roomCode ? 'ادخل المواجهة' : 'افتح غرفة المواجهة'}</button>`;
  if (isHost && m.status === 'proposed') { const r = L.resultFromScores(m.proposed?.scores, m.players);
    acts += r.draw ? m.players.map(u => `<button data-ap="${m.mid}" data-w="${u}">فوز ${esc(nm(u))}</button>`).join('') + (ko ? '' : `<button data-ap="${m.mid}" data-w="draw">اعتماد كتعادل</button>`) : `<button data-ap="${m.mid}" data-w="">اعتماد</button>`; }
  if (isHost && !m.bye && m.status !== 'done') acts += `<button data-man="${m.mid}">إدخال يدوي</button>`;
  const scoreTxt = res && !res.bye ? m.players.map(u => `${esc(nm(u))} <b>${res.scores?.[u] ?? 0}</b>`).join(' — ') + (res.winner ? ` ✔ ${esc(nm(res.winner))}` : ' (تعادل)') : m.bye ? 'تأهل مباشر (bye)' : '';
  const prop = m.status === 'proposed' ? `مقترحة: ${m.players.map(u => `${esc(nm(u))} ${m.proposed?.scores?.[u] ?? 0}`).join(' — ')}` : '';
  return `<div class="row match"><span><b>${esc(pairText(m))}</b><span class="badge ${m.status}">${ST[m.status] || ''}</span><small>${m.group ? 'مجموعة ' + esc(m.group) : ''}${m.group && m.round ? ' · ' : ''}${m.group ? 'جولة ' + m.round : ''}</small><small>${scoreTxt}${prop}</small></span><span>${acts}</span></div>`;
}
function bracket() {
  const ks = L.stagesOf(T).filter(s => s.type === 'knockout'); if (!ks.length) return '<p>لا توجد مرحلة خروج مغلوب بعد.</p>';
  return `<div class="bracket">${ks.map(s => `<div class="bcol"><h4>${esc(s.name)}</h4>${L.matchesOf(T, s.n).map(m => { const w = m.result?.winner;
    return `<div class="bm">${m.bye ? `<span class="w">${esc(nm(m.players[0]))}</span> (bye)` : m.players.map(u => `<div class="${w ? (w === u ? 'w' : 'l') : ''}">${esc(nm(u))} ${m.result ? m.result.scores?.[u] ?? '' : ''}</div>`).join('')}</div>`; }).join('')}</div>`).join('')}</div>`;
}
function standingsView() {
  const last = L.stagesOf(T); let h = '';
  const gs = last.find(s => s.type === 'groups');
  if (gs) h += Object.entries(L.groupRows(T, gs)).map(([g, rows]) => table(rows, 'مجموعة ' + g)).join('');
  if (T.mode === 'points') h += table(L.overallRows(T), 'الترتيب العام (مجموع النقاط)');
  return h || '<p>لا يوجد جدول ترتيب لهذا النظام.</p>';
}
function statsView() {
  const S = L.tournamentStats(T, roomStats), B = L.tournamentBoards(T, S, boardGame), rows = Object.values(S).sort((a, b) => b.mp - a.mp || b.pf - a.pf);
  const games = [...new Set(Object.values(S).flatMap(s => Object.keys(s.perGame)))];
  const board = (t, a, unit = '') => `<div><h4>${t}</h4>${a.length ? a.map((x, i) => `<div class="row"><b>${i + 1}</b><span>${esc(x.name)}</span><b>${x.value}${unit}</b></div>`).join('') : '<small>لا بيانات بعد</small>'}</div>`;
  return `<table class="st"><tr><th>#</th><th>اللاعب</th><th>مواجهات</th><th>ف/ت/خ</th><th>نسبة الفوز</th><th>متوسط النقاط</th><th>نقاط المواجهات</th><th>مجموع النقاط</th><th>تأهل</th><th>دقة</th><th>مخاطرات ✔/✘</th></tr>
  ${rows.map((s, i) => `<tr><td>${i + 1}</td><td>${esc(s.name)}</td><td>${s.played}</td><td>${s.wins}/${s.draws}/${s.losses}</td><td>${s.winRate}%</td><td>${s.avgScore}</td><td>${s.mp}</td><td>${s.pf}</td><td>${s.qualified ? '✔' : '-'}</td><td>${s.accuracy}%</td><td>${s.riskOk}/${s.riskFail}</td></tr>`).join('')}</table>
  <h3>لوحات الترتيب (داخل البطولة)</h3><div class="tour-grid">${board('حسب النقاط', B.points)}${board('حسب الانتصارات', B.wins)}${board('أعلى نسبة إجابات صحيحة', B.accuracy, '%')}${board('أعلى مخاطرة ناجحة', B.bestRisk)}${board('أكبر تحسن في الأداء', B.improvement)}
  <div><label>أفضل أداء في لعبة<select id="bg"><option value="">—</option>${games.map(g => `<option value="${g}" ${g === boardGame ? 'selected' : ''}>${esc(GAMES[g]?.title || g)}</option>`).join('')}</select></label>${boardGame ? board('', B.game) : ''}</div></div>
  <p><small>ملاحظة: تفاصيل الإجابات والمخاطرات تُحمَّل من غرف المواجهات المعتمدة.${statsLoading ? ' جارٍ التحميل...' : ''}</small></p>`;
}
async function loadStats() {
  if (statsLoading) return; const todo = L.doneMatches(T).filter(m => m.roomCode && !roomStats[m.mid]); if (!todo.length) return; statsLoading = true;
  for (const m of todo) { try { const r = await db.get('rooms/' + m.roomCode); roomStats[m.mid] = r ? computeRoomStats(r) : {}; } catch { roomStats[m.mid] = {}; } }
  statsLoading = false; if (tab === 'stats') render();
}
function render() {
  if (!T) return;
  const isHost = T.hostId === uid, me = !!T.participants?.[uid], ps = L.participantsOf(T), reg = T.status === 'registration';
  const stages = L.stagesOf(T), last = stages.at(-1);
  let h = `<section><h2>${esc(T.name)} <span class="badge">${L.MODES[T.mode]}</span><span class="badge">${{ registration: 'التسجيل مفتوح', running: 'جارية', finished: 'انتهت' }[T.status]}</span></h2>
  <span class="big">${esc(tid)}</span><button id="cc">نسخ الرمز</button><button id="cl">نسخ رابط الانضمام</button> <a href="tournament.html">كل البطولات</a></section>`;
  if (T.champion) h += `<div class="winner">🏆 بطل البطولة: ${esc(nm(T.champion))}</div>`;
  h += `<section><h3>المشاركون (${ps.length}/${T.maxPlayers})</h3>${ps.map(u => `<div class="row">${avatar(T.participants[u])}<span>${esc(nm(u))}${u === T.hostId ? ' (المضيف)' : ''}</span></div>`).join('')}
    ${reg ? (me ? (isHost ? '' : '<button id="leave">مغادرة</button>') : ps.length < T.maxPlayers ? '<button id="joinT">انضم إلى البطولة</button>' : '<p>البطولة ممتلئة</p>') : ''}
    ${reg && isHost ? `<button id="startT" ${ps.length < 2 ? 'disabled' : ''}>بدء البطولة</button>
    <details><summary>تعديل إعدادات البطولة</summary>
    <label>اسم البطولة<input id="enm" maxlength="30" value="${esc(T.name)}"></label>
    <label>الحد الأقصى للمشاركين<input id="emax" type="number" min="2" max="64" value="${+T.maxPlayers}"></label>
    <fieldset class="chips"><legend>الألعاب</legend>${ORDER.map(g => `<label class="chip"><input type="checkbox" data-eg value="${g}" ${toArr(T.settings?.games).includes(g) ? 'checked' : ''}> ${GAMES[g].icon} ${esc(GAMES[g].title)}</label>`).join('')}</fieldset>
    <label>الجولات لكل لعبة<input id="erp" type="number" min="1" max="10" value="${+T.settings?.roundsPerGame || 3}"></label>
    <label>النقاط الابتدائية<input id="esp" type="number" step="any" value="${+T.settings?.startPoints || 0}"></label>
    <label class="chip"><input id="evt" type="checkbox" ${T.settings?.voting === false ? '' : 'checked'}> تصويت الصعوبة</label>
    <label class="chip"><input id="erk" type="checkbox" ${T.settings?.risk === false ? '' : 'checked'}> المخاطرة</label>
    <label class="chip"><input id="epb" type="checkbox" ${T.isPublic ? 'checked' : ''}> بطولة عامة</label>
    <br><button id="saveT">حفظ الإعدادات</button></details>` : ''}</section>`;
  if (!reg) {
    if (isHost && step?.type === 'stage' && T.settings?.autoStage === false) h += `<section><button id="nextStage">بدء المرحلة التالية: ${esc(step.stage.name)}</button></section>`;
    if (isHost && step?.type === 'champion-tie') h += `<section><h3>تعادل على المركز الأول</h3><p>اختر البطل:</p>${step.uids.map(u => `<button data-crown="${u}">${esc(nm(u))}</button>`).join('')}</section>`;
    if (isHost && step?.type === 'qualify') h += `<section><h3>تأكيد المتأهلين</h3>${step.ties.length ? '<p class="tie">يوجد تعادل على حد التأهل: اختر المطلوب من المتعادلين.</p>' : ''}
      ${Object.entries(step.rowsByGroup).map(([g, rows]) => `<h4>مجموعة ${esc(g)}</h4>${rows.map((r, i) => { const tie = step.ties.find(t => t.group === g && t.uids.includes(r.uid)), pre = step.qualified.some(q => q.uid === r.uid);
        return `<label class="chip"><input type="checkbox" data-q value="${r.uid}" ${pre ? 'checked' : ''}> ${i + 1}. ${esc(nm(r.uid))} (${r.mp})${tie ? ` <span class="tie">متعادل — يُختار ${tie.need}</span>` : ''}</label>`; }).join('')}`).join('')}<br><button id="confQ">تأكيد وبدء خروج المغلوب</button></section>`;
    else if (!isHost && ['groups'].includes(last?.type) && L.matchesOf(T, last.n).every(m => m.status === 'done') && T.mode === 'mixed') h += '<section>بانتظار تأكيد المضيف للمتأهلين...</section>';
    const tabs = [['matches', 'المواجهات'], ['standings', 'الترتيب'], ['bracket', 'الشجرة'], ['events', 'الأحداث'], ['stats', 'الإحصائيات']].filter(([k]) => k !== 'bracket' || T.mode === 'knockout' || T.mode === 'mixed').filter(([k]) => k !== 'standings' || T.mode !== 'knockout');
    if (!tabs.some(([k]) => k === tab)) tab = 'matches';
    h += `<div class="tabs">${tabs.map(([k, v]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}">${v}</button>`).join('')}</div><section>`;
    if (tab === 'matches') {
      const upcoming = L.matchesOf(T).filter(m => m.status !== 'done' && !m.bye && m.players.includes(uid));
      if (upcoming.length) h += `<h4>مواجهاتي القادمة</h4>${upcoming.map(m => `<div class="row"><span>${esc(pairText(m))}</span><span class="badge ${m.status}">${ST[m.status]}</span></div>`).join('')}`;
      h += stages.map(s => `<details ${s === last ? 'open' : ''}><summary><b>${esc(s.name)}</b></summary>${L.matchesOf(T, s.n).map(m => matchCard(m, isHost)).join('')}</details>`).join('');
    } else if (tab === 'standings') h += standingsView();
    else if (tab === 'bracket') h += bracket();
    else if (tab === 'events') {
      const ev = Object.entries(T.events || {}).sort((a, b) => (b[1].ts || 0) - (a[1].ts || 0));
      if (isHost) h += `<fieldset class="chips"><legend>الإشعارات المفعّلة</legend>${Object.entries(EV).map(([k, v]) => `<label class="chip"><input type="checkbox" data-nf="${k}" ${T.settings?.notify?.[k] === false ? '' : 'checked'}> ${v}</label>`).join('')}</fieldset>`;
      h += ev.length ? ev.map(([, e]) => `<div class="ev">${esc(e.text)}<br><small>${esc(EV[e.type] || e.type)}${e.uid ? ' · ' + esc(nm(e.uid)) : ''} · ${e.ts ? new Date(e.ts).toLocaleTimeString('ar') : ''}</small></div>`).join('') : '<p>لا أحداث بعد.</p>';
    } else if (tab === 'stats') { h += statsView(); loadStats(); }
    h += '</section>';
  }
  app.innerHTML = h;
  bind(app, '#cc', () => copy(tid)); bind(app, '#cl', () => copy(link(tid)));
  bind(app, '#joinT', () => db.set(base('participants/' + uid), { name: profile.name, photo: profile.photo || null, joinedAt: TS }));
  bind(app, '#leave', () => db.remove(base('participants/' + uid)));
  bind(app, '#startT', startTournament);
  bind(app, '#saveT', async () => { const games = [...app.querySelectorAll('[data-eg]:checked')].map(x => x.value);
    if (!games.length) return toast('اختر لعبة واحدة على الأقل');
    const up = { [base('name')]: $('#enm').value.trim() || T.name, [base('maxPlayers')]: clamp(num($('#emax').value, 8), 2, 64),
      [base('isPublic')]: $('#epb').checked, [base('settings/games')]: games, [base('settings/roundsPerGame')]: clamp(num($('#erp').value, 3), 1, 10),
      [base('settings/startPoints')]: num($('#esp').value, 0), [base('settings/voting')]: $('#evt').checked, [base('settings/risk')]: $('#erk').checked };
    if ($('#epb').checked) up['publicTournaments/' + tid] = { name: up[base('name')], hostName: profile.name, mode: T.mode, status: T.status, max: up[base('maxPlayers')], ts: TS };
    else up['publicTournaments/' + tid] = null;
    await db.update(up); toast('حُفظت الإعدادات'); }); bind(app, '#nextStage', () => db.update(stageUp(step, step.stage.n - 1)));
  bind(app, '[data-crown]', e => crown(e.dataset.crown)); bind(app, '#confQ', confirmQualify);
  bind(app, '[data-open]', async e => { const code = await openMatchRoom(db, tid, e.dataset.open, profile); location.href = `room.html?room=${code}${localMode() ? '&local=1' : ''}`; });
  bind(app, '[data-ap]', e => approve(e.dataset.ap, e.dataset.w)); bind(app, '[data-man]', e => manual(e.dataset.man));
  app.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; render(); });
  app.querySelectorAll('[data-nf]').forEach(c => c.onchange = () => db.set(base('settings/notify/' + c.dataset.nf), c.checked));
  const bg = $('#bg'); if (bg) bg.onchange = () => { boardGame = bg.value; render(); };
}
start().catch(e => { app.innerHTML = `<section>${esc(explain(e))}. <a href="index.html">الرئيسية</a></section>`; });
