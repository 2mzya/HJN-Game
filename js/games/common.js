// مساعدات مشتركة للألعاب
import { shuffle } from '../util.js';
export const TIER = { easy: 1, medium: 2, hard: 3, impossible: 4 };
// يختار عنصراً من بنك عناصر {id,d,...} بحسب الصعوبة مع تفادي المستخدم سابقاً؛ يتوسع للمستويات المجاورة عند النفاد
export function pickItem(bank, diff, used, rng = Math.random, filter = () => true) {
  const t = TIER[diff] || 2, ok = b => b.filter(x => filter(x) && !used.has(x.id));
  for (const span of [0, 1, 2, 3]) {
    const pool = ok(bank.filter(x => Math.abs(x.d - t) <= span));
    if (pool.length) { const same = pool.filter(x => x.d === t); const from = same.length ? same : pool; return from[Math.floor(rng() * from.length)]; }
  }
  const any = bank.filter(filter); return any.length ? any[Math.floor(rng() * any.length)] : bank[Math.floor(rng() * bank.length)];
}
// ترتيب الإجابات الصحيحة بحسب وقت الوصول (الأسرع أولاً)
export const speedOrder = (answers, correctUids) => [...correctUids].sort((a, b) => (answers[a]?.t || 0) - (answers[b]?.t || 0));
// عناصر الإعدادات الشائعة
export const S = {
  time: (d = 20) => ({ k: 'time', label: 'مدة الإجابة (ثانية)', type: 'number', min: 5, max: 180, def: d }),
  rounds: { k: 'rounds', label: 'عدد الجولات (فارغ = إعداد الغرفة)', type: 'number', min: 1, max: 30 },
  difficulty: { k: 'difficulty', label: 'مستوى الجولات العادية', type: 'diff' }
};
export { shuffle };
// يحقن CSS خاصاً بلعبة مرة واحدة
export const addStyle = (id, css) => { if (typeof document === 'undefined' || document.getElementById('st-' + id)) return;
  const s = document.createElement('style'); s.id = 'st-' + id; s.textContent = css; document.head.appendChild(s); };
