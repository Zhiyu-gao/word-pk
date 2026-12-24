/**
 * 时间与文本格式化工具。
 * 重点：iOS 微信小程序的 JS 引擎（JavaScriptCore）对 "2026-12-24 08:00:00" 这种带空格的日期字符串
 * 解析会得到 Invalid Date，所以这里统一手动拆字段再 new Date(y, m, d, ...)，保证双端一致。
 */
function parseDate(value) {
  if (!value) return null;
  if (value instanceof Date) return value;
  if (typeof value === 'number') return new Date(value);
  const text = String(value);
  const match = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
  if (!match) {
    const fallback = new Date(text);
    return isNaN(fallback.getTime()) ? null : fallback;
  }
  return new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    Number(match[4] || 0),
    Number(match[5] || 0),
    Number(match[6] || 0)
  );
}

function pad(num) {
  return num < 10 ? `0${num}` : `${num}`;
}

/** 格式化为 MM-DD HH:mm（跨年时带年份） */
function formatDateTime(value) {
  const date = parseDate(value);
  if (!date) return '';
  const now = new Date();
  const sameYear = date.getFullYear() === now.getFullYear();
  const datePart = sameYear
    ? `${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
    : `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return `${datePart} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** 胜率百分比文本，如 0.6667 -> "67%" */
function winRateText(user) {
  if (!user || !user.total_games) return '0%';
  return `${Math.round((user.win_count / user.total_games) * 100)}%`;
}

function starsText(stars) {
  const count = Math.max(0, Number(stars) || 0);
  return '★'.repeat(count) + '☆'.repeat(Math.max(0, 3 - count));
}

module.exports = {
  parseDate,
  formatDateTime,
  winRateText,
  starsText,
};