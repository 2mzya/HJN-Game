// سجل الألعاب. لإضافة لعبة جديدة: أنشئ ملفاً في هذا المجلد يصدّر (export default) الواجهة نفسها (انظر tf.js وREADME) ثم أضف اسمه هنا.
const FILES = ['dna', 'whoami', 'words', 'guessword', 'tf', 'speed', 'memory', 'proverbs', 'riddles', 'draw'];
const mods = await Promise.all(FILES.map(f => import(`./${f}.js`).then(m => m.default, e => { if (!/Failed to fetch|Cannot find|Not found|ERR_MODULE_NOT_FOUND/i.test(String(e?.message))) console.error(f, e); return null; })));
export const GAMES = Object.fromEntries(mods.filter(Boolean).map(g => [g.id, g]));
export const ORDER = FILES.filter(f => GAMES[f]);
