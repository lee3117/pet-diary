/** 日期工具：全部用本地时间，格式 yyyy-MM-dd */

export function pad(n) {
  return String(n).padStart(2, '0')
}

export function fmtDate(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** 今天，yyyy-MM-dd */
export function todayStr() {
  return fmtDate(new Date())
}

/** 当前时间，HH:mm */
export function nowTimeStr() {
  const d = new Date()
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** 日期加减天数：addDays('2026-12-01', -1) -> '2026-11-30' */
export function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number)
  const dt = new Date(y, m - 1, d + n)
  return fmtDate(dt)
}

/** 周几中文：weekdayLabel('2026-12-01') -> '周二' */
export function weekdayLabel(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number)
  return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][new Date(y, m - 1, d).getDay()]
}

/** “x月x日 周X”，如 12月5日 周四 */
export function dateText(dateStr) {
  const [, m, d] = dateStr.split('-').map(Number)
  return `${m}月${d}日 ${weekdayLabel(dateStr)}`
}

/** 距离某天还有几天（今天=0，过去为负数） */
export function daysUntil(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number)
  const target = new Date(y, m - 1, d)
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((target - today) / 86400000)
}

/** 宠物年龄：birthday 'yyyy-MM-dd' -> '3岁2个月'（不满 1 岁显示月数） */
export function petAgeText(birthday) {
  if (!birthday) return ''
  const [y, m, d] = birthday.split('-').map(Number)
  const b = new Date(y, m - 1, d)
  const now = new Date()
  let months = (now.getFullYear() - b.getFullYear()) * 12 + (now.getMonth() - b.getMonth())
  if (now.getDate() < b.getDate()) months--
  if (months < 0) return ''
  if (months < 12) return `${months}个月`
  const years = Math.floor(months / 12)
  const rest = months % 12
  return rest ? `${years}岁${rest}个月` : `${years}岁`
}
