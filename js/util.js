// أدوات عامة مشتركة
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
// Firebase يحوّل المصفوفات إلى كائنات بمفاتيح رقمية؛ هذه تعيدها مصفوفة
export const toArr = o => Array.isArray(o) ? o : o ? Object.keys(o).sort((a, b) => a - b).map(k => o[k]) : [];
export const norm = s => String(s ?? '').trim().replace(/[ً-ٰٟـ]/g, '').replace(/[أإآٱ]/g, 'ا')
  .replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/\s+/g, ' ').toLowerCase();
export const shuffle = (a, r = Math.random) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const pick = (a, r = Math.random) => a[Math.floor(r() * a.length)];
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const rid = (n = 5, r = Math.random) => Array.from({ length: n }, () => ABC[Math.floor(r() * ABC.length)]).join('');
export const cleanCode = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const num = (v, d = 0) => Number.isFinite(+v) ? +v : d;
export const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
export const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
let toastTimer;
export const toast = m => { const t = typeof document !== 'undefined' && document.querySelector('#toast'); if (!t) return;
  t.textContent = m; clearTimeout(toastTimer); toastTimer = setTimeout(() => t.textContent = '', 4000); };
export const copy = t => navigator.clipboard.writeText(t).then(() => toast('تم النسخ'), () => prompt('انسخ:', t));
export const explain = e => { const m = `${e?.code} ${e?.message}`;
  return /operation-not-allowed|admin-restricted|configuration-not-found/.test(m) ? 'فعّل تسجيل الدخول Anonymous في Firebase Authentication'
    : /permission.denied/i.test(m) ? 'العملية مرفوضة: تأكد من نشر قواعد firebase.rules.json'
    : /__config|api-key|database url/i.test(m) ? 'إعدادات Firebase غير صحيحة، راجع السر FIREBASE_CONFIG' : 'تعذر التنفيذ، تحقق من الاتصال'; };
export const avatar = p => p?.photo?.startsWith('data:image/') ? `<img src="${esc(p.photo)}" alt="">`
  : `<i class="av" style="background:hsl(${[...(p?.name || '؟')].reduce((a, c) => a + c.charCodeAt(0), 0) % 360} 55% 42%)">${esc((p?.name || '؟')[0])}</i>`;
// بحث لعبة ذات صلة بعنصر: يربط الأزرار بدوال غير متزامنة ويعطّل الزر أثناء التنفيذ
export const bind = (root, sel, fn) => root.querySelectorAll(sel).forEach(e => e.onclick = async () => {
  e.disabled = true; try { await fn(e); } catch (x) { toast(explain(x)); } finally { e.disabled = false; } });
