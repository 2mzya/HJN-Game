// منطق نقي (بلا اعتماد على المتصفح) للتصويت والمخاطرة والنقاط والترتيب
export const DIFFS = ['easy', 'medium', 'hard', 'impossible'];
export const DIFF_LABEL = { easy: 'سهل', medium: 'متوسط', hard: 'صعب', impossible: 'مستحيل' };
export const DIFF_DESC = { easy: 'تحدٍ بسيط', medium: 'تحدٍ متوازن', hard: 'يتطلب معرفة أو مهارة أكبر', impossible: 'تحدٍ شديد الصعوبة' };
export const DEFAULT_RISK_PCT = { easy: 10, medium: 20, hard: 30, impossible: 40 };
export const DEFAULT_MULT = { easy: 1, medium: 1.5, hard: 2, impossible: 3 };

// tieRule: highest (الأعلى صعوبة) | lowest | random
export function tallyVotes(votes, tieRule = 'highest', rng = Math.random) {
  const counts = { easy: 0, medium: 0, hard: 0, impossible: 0 };
  Object.values(votes || {}).forEach(v => { if (v in counts) counts[v]++; });
  const max = Math.max(...Object.values(counts));
  if (!max) return { counts, winner: 'medium', tie: false, empty: true };
  const top = DIFFS.filter(d => counts[d] === max), tie = top.length > 1;
  const winner = !tie ? top[0] : tieRule === 'lowest' ? top[0] : tieRule === 'random' ? top[Math.floor(rng() * top.length)] : top[top.length - 1];
  return { counts, winner, tie };
}
export const riskLimit = (balance, pct) => Math.max(0, Math.floor(Math.max(0, balance || 0) * pct / 100));
// التغيّر المطلوب في الرصيد بسبب المخاطرة (قبل التقييد على الصفر)
export function riskDelta({ amount, correct, answered = true, mode = 'simple', diff = 'medium', mults, noAnswerLoses = true }) {
  amount = Math.max(0, Math.floor(amount || 0));
  if (!amount) return 0;
  if (!answered && !noAnswerLoses) return 0;
  if (!correct) return -amount;
  const m = mode === 'mult' ? (mults?.[diff] ?? DEFAULT_MULT[diff] ?? 1) : 1;
  return Math.round(amount * m);
}
export const applyDelta = (score, delta, allowNegative = false) => { const s = (score || 0) + delta; return allowNegative ? s : Math.max(0, s); };
// ترتيب مع مشاركة المركز عند التعادل
export function rankPlayers(players) {
  const rows = Object.entries(players || {}).map(([uid, p]) => ({ uid, name: p.name, score: p.score || 0, joinedAt: p.joinedAt || 0 }))
    .sort((a, b) => b.score - a.score || a.joinedAt - b.joinedAt || (a.uid < b.uid ? -1 : 1));
  rows.forEach((r, i) => r.rank = i && r.score === rows[i - 1].score ? rows[i - 1].rank : i + 1);
  return rows;
}
// نقاط الأداء الأساسية: الصحيحة/الخاطئة/السرعة (تضبطها إعدادات الغرفة)
export const pointsOf = s => ({ correct: +s.pointsCorrect, wrong: +s.pointsWrong, speed: +s.pointsSpeed });
