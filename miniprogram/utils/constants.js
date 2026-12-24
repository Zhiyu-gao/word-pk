/** 页面共用的静态选项与文案映射（与 Web 端保持一致） */
const LEVELS = [
  { id: 1, name: '简单', desc: 'CET4基础词汇' },
  { id: 2, name: '普通', desc: 'CET4核心词汇' },
  { id: 3, name: '困难', desc: 'CET6词汇' },
  { id: 4, name: '挑战', desc: 'TOEFL词汇' },
  { id: 5, name: '地狱', desc: 'IELTS/GRE词汇' },
];

const LEVEL_NAMES = {
  1: 'CET4 基础',
  2: 'CET4 核心',
  3: 'CET6',
  4: 'TOEFL',
  5: 'IELTS/GRE',
};

const SOURCE_MODES = [
  { value: 'official', label: '官方词库' },
  { value: 'custom', label: '我的词汇本' },
  { value: 'mixed', label: '官方 + 词汇本' },
  { value: 'mistakes', label: '我的错题本' },
];

const SOURCE_LABELS = {
  official: '官方词库',
  custom: '我的词汇本',
  mixed: '官方 + 我的词库',
  mistakes: '我的错题本',
};

const AI_LEVELS_FALLBACK = [
  { level: 1, name: '青铜陪练', title: '见习词灵', desc: '刚学会背单词的小词灵，会慢半拍，偶尔看走眼', think_seconds: 6.5, slip_rate: 0.35 },
  { level: 2, name: '白银学徒', title: '学徒词灵', desc: '认真预习过的学徒，速度一般，偶尔失误', think_seconds: 5, slip_rate: 0.25 },
  { level: 3, name: '黄金词灵', title: '黄金词灵', desc: '词汇扎实的对手，反应较快，失误很少', think_seconds: 3.6, slip_rate: 0.12 },
  { level: 4, name: '铂金考官', title: '铂金考官', desc: '出题老师级别的考官，又快又准', think_seconds: 2.3, slip_rate: 0.05 },
  { level: 5, name: '钻石词魔', title: '钻石词魔', desc: '几乎秒答的最终 Boss，想赢只能比他更快更准', think_seconds: 1, slip_rate: 0 },
];

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

/** 给选项数组补上下标字母，WXML 里直接用 */
function withLetters(options) {
  return (options || []).map((text, index) => ({
    text,
    letter: OPTION_LETTERS[index] || String(index + 1),
  }));
}

module.exports = {
  LEVELS,
  LEVEL_NAMES,
  SOURCE_MODES,
  SOURCE_LABELS,
  AI_LEVELS_FALLBACK,
  OPTION_LETTERS,
  withLetters,
};