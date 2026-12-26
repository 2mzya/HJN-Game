import { $, load, save } from './util.js';
export function setupTheme() {
  const btn = $('#theme'); if (!btn) return;
  const apply = () => { const dark = load('hjn_theme', 'light') === 'dark';
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    btn.textContent = dark ? '☀️ فاتح' : '🌙 ليلي'; btn.setAttribute('aria-pressed', String(dark)); };
  btn.onclick = () => { save('hjn_theme', load('hjn_theme', 'light') === 'dark' ? 'light' : 'dark'); apply(); };
  apply();
}
export function setupHelp(items, title = 'طريقة اللعب') {
  setupTheme();
  $('#rules').innerHTML = `<h3>${title}</h3><ol>` + items.map(r => `<li>${r}</li>`).join('') + '</ol><form method="dialog"><button>فهمت</button></form>';
  $('#help').onclick = () => $('#rules').showModal();
}
export const HELP_ROOM = [
  'أنشئ غرفة أو انضم بالرمز. المستضيف يختار الألعاب ويضبط القواعد ثم يبدأ الجلسة.',
  'كل لعبة جولات عادية، ثم (إن فُعّلت) جولة نهائية: يصوّت الجميع على مستوى الصعوبة، ثم يخاطر كل لاعب سراً بنسبة من نقاطه.',
  'الإجابة الصحيحة في التحدي النهائي تربحك ما خاطرت به (أو مضاعفه بحسب الصعوبة)، والخاطئة تخسّرك إياه. ويمكن أن تنزل نقاطك تحت الصفر.',
  'النقاط يحتسبها المستضيف. الترتيب والإحصائيات والأحداث خاصة بالغرفة فقط، ولا يتكرر سؤال قبل مرور 50 سؤالاً.',
  'اللعب النظيف مطلوب: لا غش ولا اتفاق مسبق.'];
