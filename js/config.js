import { DEFAULT_RISK_PCT, DEFAULT_MULT } from './scoring.js';
export const DEFAULT_SETTINGS = {
  roundsPerGame: 3, roundTime: 30, revealTime: 7, reviewTime: 25,
  startPoints: 1000, pointsCorrect: 100, pointsWrong: 0, pointsSpeed: 50,
  baseDifficulty: 'medium',
  finalRound: true, voting: true, voteTime: 15, tieRule: 'highest', allowVoteChange: false,
  risk: true, riskTime: 20, riskMode: 'simple', riskPct: { ...DEFAULT_RISK_PCT }, mults: { ...DEFAULT_MULT },
  allowNegative: false, noAnswerLoses: true,
  autoAdvance: true, allowSkip: true, minPlayers: 2, requireReady: false,
  notify: { join: true, leave: true, gameStart: true, roundEnd: true, difficulty: true, vote: true, risk: true, answer: true, overtake: true, topRound: true, gameWin: true },
  gameSettings: {}
};
export const NOTIFY_LABELS = { join: 'انضمام لاعب', leave: 'مغادرة لاعب', gameStart: 'بدء لعبة', roundEnd: 'انتهاء جولة', difficulty: 'مستوى الصعوبة',
  vote: 'نتيجة التصويت', risk: 'كشف المخاطرات', answer: 'إجابات اللاعبين', overtake: 'تجاوز في الترتيب', topRound: 'أعلى نتيجة في جولة', gameWin: 'الفائز باللعبة' };
export const mergeSettings = s => ({ ...DEFAULT_SETTINGS, ...s, riskPct: { ...DEFAULT_SETTINGS.riskPct, ...s?.riskPct }, mults: { ...DEFAULT_SETTINGS.mults, ...s?.mults },
  notify: { ...DEFAULT_SETTINGS.notify, ...s?.notify }, gameSettings: s?.gameSettings || {} });
