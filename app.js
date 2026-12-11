const $ = s => document.querySelector(s), app = $('#app'), page = document.body.dataset.page;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
let toastTimer;
const toast = m => { $('#toast').textContent = m; clearTimeout(toastTimer); toastTimer = setTimeout(() => $('#toast').textContent = '', 4000); };
const explain = e => { const m = `${e?.code} ${e?.message}`;
  return /operation-not-allowed|admin-restricted|configuration-not-found/.test(m) ? 'فعّل تسجيل الدخول Anonymous في Firebase Authentication'
    : /permission.denied/i.test(m) ? 'العملية مرفوضة: تأكد من نشر قواعد firebase.rules.json'
    : /__config|api-key|database url/i.test(m) ? 'إعدادات Firebase غير صحيحة، راجع السر FIREBASE_CONFIG' : 'تعذر التنفيذ، تحقق من الاتصال'; };
const DEF = ['اسم', 'حيوان', 'نبات', 'جماد', 'بلاد'];
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const newId = () => crypto.randomUUID?.() ?? 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2);
let profile = load('hjn_profile', null);
let uid = load('hjn_uid', null) || profile?.uid || newId(); save('hjn_uid', uid);
const code = new URLSearchParams(location.search).get('room')?.toUpperCase().replace(/[^A-Z0-9]/g, '');
const STATUS = { lobby: 'في الانتظار', playing: 'تلعب', review: 'التصحيح', results: 'النتائج', finished: 'انتهت', gone: 'لم تعد متاحة' };
const PAGE = { lobby: 'lobby', playing: 'game', review: 'game', results: 'results', finished: 'results' };
const go = (p, c = code) => location.href = `${p}.html?room=${c}`;
const list = o => Object.entries(o || {}).sort((a, b) => a[1].joinedAt - b[1].joinedAt);
const avatar = p => p?.photo?.startsWith('data:image/') ? `<img src="${esc(p.photo)}" alt="">`
  : `<i class="av" style="background:hsl(${[...(p?.name || '؟')].reduce((a, c) => a + c.charCodeAt(0), 0) % 360} 55% 42%)">${esc((p?.name || '؟')[0])}</i>`;
const on = (sel, fn) => app.querySelectorAll(sel).forEach(e => e.onclick = async () => { e.disabled = true; try { await fn(e); } catch (x) { toast(explain(x)); } finally { e.disabled = false; } });
const copy = t => navigator.clipboard.writeText(t).then(() => toast('تم النسخ'), () => prompt('انسخ:', t));

// ===== التعليمات =====
$('#rules').innerHTML = '<h3>طريقة اللعب</h3><ol>' + [
  'اللعبة جولات، ولكل جولة حرف عشوائي لا يتكرر.', 'الفئات الافتراضية: اسم، حيوان، نبات، جماد، بلاد.',
  'كل إجابة كلمة واحدة تبدأ بالحرف المختار.', 'لا تكرر الكلمة نفسها في فئتين.',
  'أول من يملأ كل الحقول ويضغط «قف» يوقف الوقت للجميع، وعند انتهاء الوقت تُغلق الإجابات.',
  'المضيف وحده يصحح بعلامة ✔ أو ✘، ولا يوجد تصحيح آلي.', 'الصحيحة الفريدة 10، الصحيحة المكررة 5، الخاطئة أو الفارغة 0.',
  'تظهر النقاط مرتبة بعد كل جولة وتُحفظ.', 'اللعب النظيف مطلوب: لا غش ولا اتفاق مسبق، والمضيف يعدل بين الجميع.'
].map(r => `<li>${r}</li>`).join('') + '</ol><form method="dialog"><button>فهمت</button></form>';
$('#help').onclick = () => $('#rules').showModal();

// ===== Firebase (يُحمّل بعد عرض البيانات المحلية) =====
let F, db, ready;
const firebase = () => ready ||= init().catch(e => { ready = null; throw e; });
async function init() {
  if (window.__FIREBASE_CONFIG__.apiKey.startsWith('__')) throw new Error('__config');
  const base = 'https://www.gstatic.com/firebasejs/10.12.2/firebase-';
  const [A, D, U] = await Promise.all(['app', 'database', 'auth'].map(m => import(base + m + '.js')));
  const fb = A.initializeApp(window.__FIREBASE_CONFIG__), auth = U.getAuth(fb);
  await auth.authStateReady();
  if (!auth.currentUser) await U.signInAnonymously(auth);
  uid = auth.currentUser.uid; save('hjn_uid', uid);
  F = D; db = D.getDatabase(fb);
}
const ref = p => F.ref(db, p);

// ===== سجل الغرف =====
function remember(c, r) {
  const rooms = load('hjn_rooms', []), old = rooms.find(x => x.code === c);
  const item = { code: c, gameTitle: r.gameTitle, hostName: r.players?.[r.hostId]?.name || '', role: r.hostId === uid ? 'host' : 'player',
    joinedAt: old?.joinedAt || Date.now(), lastSeenAt: Date.now(), status: r.status, myFinalScore: r.players?.[uid]?.score || 0,
    totalRounds: r.settings.totalRounds, endedAt: r.endedAt || null };
  save('hjn_rooms', [item, ...rooms.filter(x => x.code !== c)].slice(0, 20));
}
const ago = t => { const m = Math.round((t - Date.now()) / 60000), f = new Intl.RelativeTimeFormat('ar', { numeric: 'auto' });
  return m > -60 ? f.format(m, 'minute') : m > -1440 ? f.format(Math.round(m / 60), 'hour') : f.format(Math.round(m / 1440), 'day'); };

// ===== الملف الشخصي =====
async function shrink(file) {
  const img = await createImageBitmap(file).catch(() => null);
  if (!img) { toast('صيغة الصورة غير مدعومة'); return profile?.photo || null; }
  const  c = document.createElement('canvas'), s = Math.min(img.width, img.height);
  c.width = c.height = 200;
  c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 200, 200);
  return c.toDataURL('image/jpeg', .6);
}
function editProfile() {
  app.innerHTML = `<section><h2>ملفي الشخصي</h2><label>الاسم<input id="name" maxlength="20" value="${esc(profile?.name)}"></label>
  <label>صورة (اختيارية)<input id="photo" type="file" accept="image/*"></label>
  <label><input id="nophoto" type="checkbox" style="width:auto"> بدون صورة</label><br><button id="ok">حفظ</button></section>`;
  on('#ok', async () => {
    const name = $('#name').value.trim(), f = $('#photo').files[0];
    if (!name) return toast('اكتب اسمك');
    const photo = $('#nophoto').checked ? null : f ? await shrink(f) : profile?.photo || null;
    profile = { uid, name, photo, lastUpdated: Date.now() };
    save('hjn_profile', profile); page === 'index' ? home() : start();
  });
}

// ===== الرئيسية =====
function home() {
  if (!profile) return editProfile();
  const rooms = load('hjn_rooms', []);
  app.innerHTML = `<section><div class="row">${avatar(profile)}<span>أهلًا بعودتك، ${esc(profile.name)}</span></div>
  <button id="edit">تعديل الملف الشخصي</button><button id="wipe">مسح بياناتي من هذا المتصفح</button></section>
  <section><button id="create">إنشاء غرفة</button><input id="code" placeholder="كود الغرفة" maxlength="6" value="${esc(code)}"><button id="join">الانضمام إلى غرفة</button></section>
  ${rooms.length ? `<section><h3>غرفي السابقة</h3>${rooms.map(r => `<div class="row"><span><b>${esc(r.gameTitle)}</b> (${esc(r.code)})<br>
  المضيف: ${esc(r.hostName)}، دورك: ${r.role === 'host' ? 'مضيف' : 'لاعب'}<br>${STATUS[r.status]}، ${ago(r.lastSeenAt)}${r.status === 'finished' ? `، نقاطك ${+r.myFinalScore}` : ''}</span>
  <button data-open="${esc(r.code)}">فتح</button><button data-del="${esc(r.code)}">حذف من السجل</button></div>`).join('')}<button id="clear">مسح السجل بالكامل</button></section>` : ''}`;
  on('#edit', editProfile);
  on('#wipe', () => { if (confirm('مسح ملفك وسجل غرفك؟')) { try { localStorage.removeItem('hjn_profile'); localStorage.removeItem('hjn_rooms'); } catch {} profile = null; editProfile(); } });
  on('#create', create);
  on('#join', async () => { const c = $('#code').value.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (!c) return toast('أدخل الكود');
    await firebase(); const s = (await F.get(ref(`rooms/${c}/status`))).val(); s ? go(PAGE[s], c) : toast('لا توجد غرفة بهذا الكود'); });
  on('[data-open]', async e => { await firebase(); const s = (await F.get(ref(`rooms/${e.dataset.open}/status`))).val();
    s ? go(PAGE[s], e.dataset.open) : toast('الغرفة لم تعد متاحة'); });
  on('[data-del]', e => { save('hjn_rooms', rooms.filter(r => r.code !== e.dataset.del)); home(); });
  on('#clear', () => { save('hjn_rooms', []); home(); });
}
async function sync() {
  const old = load('hjn_rooms', []); if (!old.length) return;
  await firebase();
  const found = await Promise.all(old.map(async x => [x.code, (await F.get(ref('rooms/' + x.code))).val()]));
  const map = Object.fromEntries(found);
  save('hjn_rooms', load('hjn_rooms', []).map(x => { const r = map[x.code]; return r === null ? { ...x, status: 'gone' } : r ? { ...x, status: r.status,
    myFinalScore: r.players?.[uid]?.score || 0, endedAt: r.endedAt || null, hostName: r.players?.[r.hostId]?.name || x.hostName } : x; }));
  if ($('#create') && document.activeElement?.tagName !== 'INPUT') home();
}
async function create() {
  await firebase();
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let c;
  do c = Array.from({ length: 5 }, () => abc[Math.random() * abc.length | 0]).join('');
  while ((await F.get(ref('rooms/' + c))).exists());
  await F.set(ref('rooms/' + c), { hostId: uid, gameTitle: 'غرفة ' + profile.name, status: 'lobby', roundNumber: 0, createdAt: Date.now(),
    settings: { timeLimit: 60, totalRounds: 5, categories: DEF, excludedLetters: [...'ءأإآذظضص'] } });
  go('lobby', c);
}

// ===== داخل الغرفة =====
let room, drawn, offset = 0, hostGone = 0;
const isHost = () => room.hostId === uid, now = () => Date.now() + offset;
const cats = () => room.settings.categories, path = p => ref(`rooms/${code}/${p}`);
const norm = s => String(s || '').trim().replace(/[\u064B-\u065F\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة$/, 'ه').replace(/ى$/, 'ي');

async function enter() {
  await firebase();
  const first = (await F.get(ref('rooms/' + code))).val();
  if (!first) { app.innerHTML = '<section>الغرفة لم تعد متاحة. <a href="index.html">الرئيسية</a></section>'; return; }
  const member = !!profile && first.status !== 'finished';
  F.onValue(ref('.info/serverTimeOffset'), s => offset = s.val() || 0);
  F.onValue(ref('.info/connected'), async s => {
    if (!s.val()) return toast('جارٍ الاتصال...');
    if (!member || room?.status === 'finished') return;
    const me = path('players/' + uid), cur = (await F.get(me)).val();
    await F.onDisconnect(path(`players/${uid}/online`)).set(false);
    await F.update(me, { name: profile.name, photo: profile.photo, online: true, joinedAt: cur?.joinedAt || now(), score: cur?.score || 0 });
  });
  F.onValue(ref('rooms/' + code), s => {
    const r = s.val(); if (!r) return;
    if (room && room.hostId !== r.hostId) toast('المضيف الآن: ' + (r.players?.[r.hostId]?.name || ''));
    room = r; if (r.players?.[uid]) remember(code, r);
    if (PAGE[r.status] !== page) return go(PAGE[r.status]);
    ({ lobby, game, results })[page]();
  });
  setInterval(tick, 500);
}
function tick() {
  if (!room) return;
  // نقل الاستضافة بعد غياب المضيف 10 ثوانٍ (يتحمّل التنقل بين الصفحات)
  if (room.status !== 'finished' && !room.players?.[room.hostId]?.online) {
    hostGone ||= Date.now();
    if (Date.now() - hostGone > 10000 && list(room.players).find(p => p[1].online)?.[0] === uid) { hostGone = 0; F.set(path('hostId'), uid); }
  } else hostGone = 0;
  if (room.status !== 'playing') return;
  const left = Math.max(0, Math.ceil((room.timerEnd - now()) / 1000));
  if ($('#time')) { $('#time').textContent = left; $('#bar').value = left; $('#time').className = left <= 10 ? 'low' : ''; }
  if (!left) stop();
}
const stop = () => F.runTransaction(path('status'), s => s === 'playing' ? 'review' : undefined).catch(e => toast(explain(e)));

function lobby() {
  const key = 'lobby' + isHost(), s = room.settings;
  if (drawn !== key) {
    drawn = key;
    app.innerHTML = `<section><h2 id="title"></h2><span class="big">${code}</span><button id="cc">نسخ الكود</button><button id="cl">نسخ رابط الانضمام</button></section>
    <section id="players"></section>${isHost() ? `<section><label>عنوان اللعبة<input id="gt" maxlength="30" value="${esc(room.gameTitle)}"></label>
    <label>مدة الجولة (30–180 ثانية)<input id="tl" type="number" value="${+s.timeLimit}"></label>
    <label>عدد الجولات<input id="tr" type="number" value="${+s.totalRounds}"></label>
    <fieldset><legend>الفئات</legend>${[...new Set([...DEF, ...s.categories])].map(c => `<label class="chip"><input type="checkbox" data-cat value="${esc(c)}" ${s.categories.includes(c) ? 'checked' : ''}> ${esc(c)}</label>`).join('')}<input id="ca" maxlength="20" placeholder="فئة مخصصة جديدة"></fieldset>
    <label>الحروف المستبعدة<input id="ex" value="${esc((s.excludedLetters || []).join(''))}"></label><button id="keep">حفظ الإعدادات</button><button id="go">بدء الجولة</button></section>` : '<section>بانتظار المضيف...</section>'}`;
    on('#cc', () => copy(code));
    on('#cl', () => copy(new URL('index.html?room=' + code, location.href).href));
    const read = () => {
      const categories = [...new Set([...[...app.querySelectorAll('[data-cat]:checked')].map(x => x.value), $('#ca').value.trim()].filter(Boolean))];
      if (!categories.length) return toast('اختر فئة واحدة على الأقل');
      return ({ settings: { categories, excludedLetters: [...$('#ex').value.replace(/[\s,،]/g, '')],
        timeLimit: Math.min(180, Math.max(30, +$('#tl').value || 60)), totalRounds: Math.min(30, Math.max(1, +$('#tr').value | 0 || 5)) },
        gameTitle: $('#gt').value.trim() || room.gameTitle });
    };
    on('#go', async () => { const d = read(); if (d) await nextRound(d); });
    on('#keep', async () => { const d = read(); if (!d) return; drawn = null; await F.update(ref('rooms/' + code), d); toast('حُفظت الإعدادات'); });
  }
  $('#title').textContent = room.gameTitle;
  $('#players').innerHTML = list(room.players).map(([id, p]) => `<div class="row">${avatar(p)}<span>${esc(p.name)}${id === room.hostId ? ' (المضيف)' : ''}${p.online ? '' : ' (غير متصل)'}</span></div>`).join('');
}
async function nextRound(extra = {}) {
  const s = extra.settings || room.settings, used = Object.values(room.roundHistory || {}).filter(Boolean).map(h => h.letter);
  const all = [...'ابتثجحخدذرزسشصضطظعغفقكلمنهوي'].filter(l => !s.excludedLetters?.includes(l));
  const pool = all.filter(l => !used.includes(l)), from = pool.length ? pool : all;
  if (!from.length) return toast('كل الحروف مستبعدة');
  await F.update(ref('rooms/' + code), { ...extra, status: 'playing', currentLetter: from[Math.random() * from.length | 0],
    roundNumber: (room.roundNumber || 0) + 1, timerEnd: now() + s.timeLimit * 1000, answers: null, review: null });
}

function game() {
  const mine = room.answers?.[uid] || [], L = room.currentLetter;
  if (room.status === 'playing') {
    if (drawn === 'play' + room.roundNumber) return;
    drawn = 'play' + room.roundNumber;
    app.innerHTML = `<span class="big">${esc(L)}</span><section><p>الجولة ${room.roundNumber}، الوقت: <b id="time"></b> ثانية</p><progress id="bar" max="${+room.settings.timeLimit}"></progress>
    ${cats().map((c, i) => `<label>${esc(c)}<input data-i="${i}" maxlength="25" value="${esc(mine[i])}" autocomplete="off"></label>`).join('')}<button id="stop">قف</button></section>`;
    const inputs = [...app.querySelectorAll('[data-i]')], values = () => inputs.map(x => x.value.trim());
    const check = () => $('#stop').disabled = !values().every(v => v && !/\s/.test(v));
    const send = () => F.set(path('answers/' + uid), values());
    inputs.forEach(x => x.oninput = () => { check(); if (room.status === 'playing' && now() < room.timerEnd) send(); });
    inputs.forEach((x, i) => x.onkeydown = e => { if (e.key === 'Enter') inputs[i + 1]?.focus(); });
    check(); on('#stop', async () => { await send(); await stop(); });
    return;
  }
  drawn = 'review';
  const entries = Object.entries(room.answers || {}); let pending = 0;
  app.innerHTML = `<h2>التصحيح، حرف ${esc(L)}</h2>` + cats().map((c, i) => `<section><h3>${esc(c)}</h3>${list(room.players).map(([id, p]) => {
    const a = room.answers?.[id]?.[i] || '', m = room.review?.[id]?.[i], n = norm(a), w = [];
    if (!a) w.push('فارغة'); else {
      if (!n.startsWith(norm(L))) w.push('لا تبدأ بالحرف');
      if (/\s/.test(a)) w.push('أكثر من كلمة');
      if (entries.some(([o, v]) => o !== id && norm(v[i]) === n)) w.push('مكررة');
      if (room.answers[id].some((v, j) => j !== i && norm(v) === n)) w.push('نفس الكلمة في فئة أخرى');
      if (m === undefined) pending++;
    }
    return `<div class="row">${avatar(p)}<span>${esc(p.name)}: <b>${esc(a)}</b><br><small>${w.join('، ')}</small></span>${isHost() && a
      ? [true, false].map(v => `<button class="${m === v ? 'on' : ''}" data-m="${esc(id)}/${i}" data-v="${v}">${v ? '✔' : '✘'}</button>`).join('') : m === undefined ? '' : m ? '✔' : '✘'}</div>`;
  }).join('')}</section>`).join('') + (isHost() ? `<button id="confirm" ${pending ? 'disabled' : ''}>تأكيد النتائج${pending ? ` (بقي ${pending})` : ''}</button>` : '<p>المضيف يصحح الآن...</p>');
  on('[data-m]', e => F.set(path('review/' + e.dataset.m), e.dataset.v === 'true'));
  on('#confirm', confirmRound);
}
async function confirmRound() {
  $('#confirm').disabled = true;
  const up = {}, scores = {}, names = {}, ids = Object.keys(room.players);
  const ok = (id, i) => room.review?.[id]?.[i] === true && !!room.answers?.[id]?.[i];
  for (const id of ids) {
    scores[id] = cats().reduce((t, _, i) => !ok(id, i) ? t : t + (ids.some(o => o !== id && ok(o, i) && norm(room.answers[o][i]) === norm(room.answers[id][i])) ? 5 : 10), 0);
    names[id] = room.players[id].name;
    up[`players/${id}/score`] = (room.players[id].score || 0) + scores[id];
  }
  const done = room.roundNumber >= room.settings.totalRounds;
  up['roundHistory/' + room.roundNumber] = { letter: room.currentLetter, categories: cats(), answers: room.answers || null, review: room.review || null, scores, names, endedAt: now() };
  up.status = done ? 'finished' : 'results';
  if (done) up.endedAt = now();
  await F.update(ref('rooms/' + code), up);
}

function results() {
  const rank = list(room.players).sort((a, b) => b[1].score - a[1].score), done = room.status === 'finished';
  const winners = rank.filter(([, p]) => p.score === rank[0][1].score).map(([, p]) => p.name).join('، ');
  app.innerHTML = `${done && rank.length ? `<div class="winner">🏆 ${esc(winners)}</div>` : ''}<section><h2>${esc(room.gameTitle)}: ${done ? 'النتائج النهائية' : 'لوحة النقاط'}</h2>
  ${rank.map(([, p], n) => `<div class="row"><b>${n + 1}</b>${avatar(p)}<span>${esc(p.name)}</span><b>${+p.score || 0}</b></div>`).join('')}
  ${!done && isHost() ? '<button id="next">الجولة التالية</button><button id="end">إنهاء اللعبة</button>' : ''}<button id="share">مشاركة النتائج</button><button id="link">نسخ رابط مشاركة الغرفة</button></section>
  <section><h3>سجل الجولات</h3>${Object.entries(room.roundHistory || {}).map(([n, h]) => `<details><summary>الجولة ${esc(n)}، حرف ${esc(h.letter)}</summary>
  ${Object.entries(h.names).map(([id, name]) => `<div class="row"><span>${esc(name)}: ${h.categories.map((c, i) => `${esc(c)}: ${esc(h.answers?.[id]?.[i] || '-')} ${h.review?.[id]?.[i] ? '✔' : '✘'}`).join('، ')}</span><b>${+h.scores[id]}</b></div>`).join('')}</details>`).join('')}</section>`;
  on('#next', () => nextRound());
  on('#end', async () => { if (confirm('إنهاء اللعبة نهائيًا؟')) await F.update(ref('rooms/' + code), { status: 'finished', endedAt: now() }); });
  on('#link', () => copy(new URL('index.html?room=' + code, location.href).href));
  on('#share', () => {
    const url = new URL('results.html?room=' + code, location.href).href;
    const text = `${room.gameTitle}\n` + rank.map(([, p], n) => `${n + 1}. ${p.name}: ${p.score || 0}`).join('\n');
    return navigator.share ? navigator.share({ text, url }).catch(() => {}) : copy(text + '\n' + url);
  });
}

// ===== البدء =====
function start() {
  if (page === 'index') { home(); sync().catch(e => toast(explain(e))); return; }
  if (!code) return location.replace('index.html');
  if (!profile && page !== 'results') return editProfile();
  enter().catch(e => { app.innerHTML = `<section>${explain(e)}. <a href="index.html">الرئيسية</a></section>`; });
}
start();
