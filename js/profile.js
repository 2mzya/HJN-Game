import { $, esc, load, save, toast, bind } from './util.js';
export let profile = load('hjn_profile', null);
export const setProfile = p => { profile = p; save('hjn_profile', p); };
async function shrink(file) {
  const img = await createImageBitmap(file).catch(() => null);
  if (!img) { toast('صيغة الصورة غير مدعومة'); return profile?.photo || null; }
  const c = document.createElement('canvas'), s = Math.min(img.width, img.height); c.width = c.height = 200;
  c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 200, 200);
  return c.toDataURL('image/jpeg', .6);
}
// يعرض نموذج الملف الشخصي داخل app ثم يستدعي done(profile)
export function editProfile(app, uid, done) {
  app.innerHTML = `<section><h2>ملفي الشخصي</h2><label>الاسم<input id="name" maxlength="20" value="${esc(profile?.name)}"></label>
  <label>صورة (اختيارية)<input id="photo" type="file" accept="image/*"></label>
  <label><input id="nophoto" type="checkbox" style="width:auto"> بدون صورة</label><br><button id="ok">حفظ</button></section>`;
  bind(app, '#ok', async () => {
    const name = $('#name').value.trim(), f = $('#photo').files[0];
    if (!name) return toast('اكتب اسمك');
    const photo = $('#nophoto').checked ? null : f ? await shrink(f) : profile?.photo || null;
    setProfile({ uid, name, photo, lastUpdated: Date.now() }); done(profile);
  });
}
