// مساعدات نصية عربية مشتركة بين ألعاب الدفعة B
import { norm } from '../util.js';
export const ar2en = s => String(s ?? '').replace(/[٠-٩]/g, c => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c));
// تطبيع للمقارنة: تشكيل/همزات/أرقام هندية/علامات ترقيم/«ال» التعريف في أول كل كلمة
export const canon = s => ar2en(norm(s)).replace(/[^\p{L}\p{N}\s.\-]/gu, ' ').replace(/(^|\s)ال(?=\S{2,})/g, '$1').replace(/\s+/g, ' ').trim();
// تطابق تام أو احتواء الكلمة المقبولة كاملة داخل إجابة قصيرة (≤4 كلمات)
export function matchAny(ans, accepted) {
  const c = canon(ans); if (!c) return false;
  return accepted.map(canon).filter(Boolean).some(a => c === a || (c.split(' ').length <= 4 && (' ' + c + ' ').includes(' ' + a + ' ')));
}
export const numOf = s => { const t = ar2en(String(s ?? '')).replace(/[,\s٬،]/g, ''); return /^-?\d+(\.\d+)?$/.test(t) ? String(+t) : null; };
export const hash = s => { let h = 0x811c9dc5; for (const ch of String(s)) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); };
// هل يكشف النص الكلمة السرية أو جذرها؟
export function leaks(text, word) {
  const c = canon(text).replace(/\s/g, ''), w = canon(word), joined = w.replace(/\s/g, ''); if (!c || !joined) return false;
  const stems = new Set([joined, ...(joined.length >= 5 ? [joined.slice(0, -1)] : []), ...w.split(' ').filter(x => x.length >= 4)]);
  return [...stems].some(s => c.includes(s));
}
