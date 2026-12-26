import { $, esc, load, save, toast, bind, avatar } from './util.js';
export let profile = load('hjn_profile', null);
export const setProfile = p => { profile = p; save('hjn_profile', p); };
async function shrink(file) {
  const img = await createImageBitmap(file).catch(() => null);
  if (!img) { toast('صيغة الصورة غير مدعومة'); return profile?.photo || null; }
  const c = document.createElement('canvas'), s = Math.min(img.width, img.height); c.width = c.height = 160;
  c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 160, 160);
  return c.toDataURL('image/jpeg', .6);
}
export function editProfile(app, uid, done) {
  app.innerHTML = `<section class="center narrow profilebox"><h2>ملفي الشخصي</h2><div id="pv">${avatar(profile || { name: '؟' })}</div><label>الاسم<input id="name" maxlength="20" value="${esc(profile?.name)}" placeholder="اكتب اسمك"></label>
  <label>صورة (اختيارية)<input id="photo" type="file" accept="image/*"></label>
  <label><input id="nophoto" type="checkbox" style="width:auto"> بدون صورة</label><br><button id="ok">حفظ والمتابعة</button></section>`;
  $('#name').oninput = e => { $('#pv').innerHTML = avatar({ name: e.target.value || '؟', photo: profile?.photo }); };
  bind(app, '#ok', async () => {
    const name = $('#name').value.trim(), f = $('#photo').files[0];
    if (!name) return toast('اكتب اسمك');
    const photo = $('#nophoto').checked ? null : f ? await shrink(f) : profile?.photo || null;
    setProfile({ uid, name, photo, lastUpdated: Date.now() }); done(profile);
  });
}

export async function syncProfile(db) {
  if (!profile || !db || db.kind !== 'firebase') return;
  try { await db.set('profiles/' + db.uid, { name: profile.name, avatar: profile.photo || profile.name.slice(0, 1), avatarType: profile.photo ? 'photo' : 'emoji', color: '#267451', updatedAt: Date.now() }); } catch {}
}
export const seenList = gameId => load('hjn_seen_' + gameId, []).slice(-50);
export function recordSeen(gameId, qid) {
  if (!gameId || qid == null) return;
  const a = load('hjn_seen_' + gameId, []).filter(x => x !== String(qid));
  a.push(String(qid)); save('hjn_seen_' + gameId, a.slice(-200));
}
