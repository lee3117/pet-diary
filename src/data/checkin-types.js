/**
 * 打卡类型：不再是写死的常量，是“每只宠物一份、可在小程序里配置”的数据。
 *
 * 前端统一用的类型对象：
 *   { id, dbId, label, icon, hint, dupCheck, showOnHome, sortOrder, isBuiltin }
 * - id：稳定标识，存进 checkins.type 的值。内置是 feed/water/litter/walk/medicine，
 *   自定义是 c_xxx（短 key，≤16 字符，老库 checkins.type 是 VARCHAR(16) 也能存），
 *   创建后不再改，改名只改 label。
 * - dbId：后端 checkin_types 表的主键（演示模式下为空）；改配置、删配置用它。
 * - showOnHome：是否出现在首页“今日待办”和统计柱状图里；喂药默认 false。
 * - dupCheck：同一天重复打卡时是否先弹窗确认（喂食/喂药默认 true）。
 *
 * DEFAULT_CHECKIN_TYPES 是内置 5 项的种子：后端没有配置行时自动补种，
 * 演示模式（后端连不上）下本地也按它补种。它只作种子，不再是唯一真相。
 */

export const DEFAULT_CHECKIN_TYPES = [
  { id: 'feed', label: '喂食', icon: 'bowl', hint: '建议 1-2 次/日', dupCheck: true, showOnHome: true, sortOrder: 10, isBuiltin: true },
  { id: 'water', label: '喝水', icon: 'drop', hint: '建议 3-4 次/日', dupCheck: false, showOnHome: true, sortOrder: 20, isBuiltin: true },
  { id: 'litter', label: '铲屎', icon: 'poop', hint: '建议 1-2 次/日', dupCheck: false, showOnHome: true, sortOrder: 30, isBuiltin: true },
  { id: 'walk', label: '遛狗', icon: 'dog', hint: '建议 20 分钟', dupCheck: false, showOnHome: true, sortOrder: 40, isBuiltin: true },
  { id: 'medicine', label: '喂药', icon: 'pill', hint: '按医嘱', dupCheck: true, showOnHome: false, sortOrder: 50, isBuiltin: true },
]

/** 首页“今日待办”最多展示的打卡项数：配置里选中的也不能超过这个数 */
export const MAX_HOME_CHECKIN_TYPES = 5

/** 兼容旧引用：静态默认值，仅作兜底，页面应优先用 store.getCheckinTypes() 拿到的动态列表 */
export const CHECKIN_TYPES = DEFAULT_CHECKIN_TYPES

/** 图标：统一用线条图标（src/static/icons/），文件名就是图标 key。
 *  key ≤8 字符，因为数据库 checkin_types.icon 是 VARCHAR(8)。
 *  Lucide 开源图标（MIT）+ 手绘同风格图标，描边都是莫兰迪棕 #a08a83。 */
export const ICON_OPTIONS = [
  'cat', 'dog', 'paw', 'bowl', 'drop', 'poop', 'pill', 'yarn',
  'ball', 'bone', 'milk', 'leg', 'carrot', 'bottle', 'teddy', 'comb',
  'bath', 'cut', 'broom', 'shot', 'steth', 'moon', 'sun',
]

/** 老数据里存的是 emoji，读出来时按这张表换成图标 key */
export const EMOJI_ICON_MAP = {
  '🐱': 'cat', '🐶': 'dog', '🐕': 'dog', '🐾': 'paw', '🍲': 'bowl',
  '💧': 'drop', '💩': 'poop', '💊': 'pill', '🧶': 'yarn', '🎾': 'ball',
  '🦴': 'bone', '🥛': 'milk', '🍗': 'leg', '🥕': 'carrot', '🍼': 'bottle',
  '🧸': 'teddy', '🪮': 'comb', '🛁': 'bath', '✂️': 'cut', '✂': 'cut',
  '🧹': 'broom', '💉': 'shot', '🩺': 'steth', '🌙': 'moon', '☀️': 'sun', '📝': 'paw',
}

/** 图标 key（或老 emoji）→ 小程序里图标图片的路径 */
export function iconSrc(icon) {
  const key = EMOJI_ICON_MAP[icon] || (ICON_OPTIONS.includes(icon) ? icon : 'paw')
  return `/static/icons/${key}.png`
}

/** 图标值归一化成 key：老 emoji 按表换，新 key 原样留，别的给默认 paw */
export function normalizeIcon(icon) {
  return EMOJI_ICON_MAP[icon] || (ICON_OPTIONS.includes(icon) ? icon : 'paw')
}

/** 后端行（type_key/dup_check/show_on_home…）或本地存的旧形状，统一归一化 */
export function normalizeCheckinType(row) {
  if (!row) return null
  const id = row.id && typeof row.id === 'string' ? row.id : (row.type_key || row.type || '')
  const dbId = typeof row.id === 'number' ? row.id : (row.dbId ?? null)
  return {
    id,
    dbId,
    label: row.label || id || '打卡',
    icon: normalizeIcon(row.icon || ''),
    hint: row.hint || '',
    dupCheck: !!(row.dupCheck ?? row.dup_check),
    showOnHome: (row.showOnHome ?? row.show_on_home ?? 1) ? true : false,
    sortOrder: Number(row.sortOrder ?? row.sort_order ?? 0) || 0,
    isBuiltin: !!(row.isBuiltin ?? row.is_builtin),
  }
}

/** 在动态列表里找一个类型；找不到时回落到内置种子，再找不到给个 📝 兜底（历史记录不丢） */
export function checkinType(id, list) {
  const pool = Array.isArray(list) && list.length ? list : CHECKIN_TYPES
  return pool.find(t => t.id === id)
    || CHECKIN_TYPES.find(t => t.id === id)
    || { id, label: id, icon: 'paw', hint: '', dupCheck: false, showOnHome: false, sortOrder: 0, isBuiltin: false }
}

/** 首页今日待办 / 统计柱状图用的：只取显示在首页的，按 sortOrder 排，最多 5 项（兜底截断） */
export function homeCheckinTypes(list) {
  const pool = Array.isArray(list) && list.length ? list : CHECKIN_TYPES
  return [...pool].filter(t => t.showOnHome).sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0)).slice(0, MAX_HOME_CHECKIN_TYPES)
}

/** 提醒种类 */
export const REMINDER_KINDS = [
  { id: 'vaccine', label: '疫苗' },
  { id: 'deworm', label: '驱虫' },
  { id: 'checkup', label: '体检' },
  { id: 'revisit', label: '复诊' },
  { id: 'other', label: '其他' },
]

export function reminderKindLabel(id) {
  const k = REMINDER_KINDS.find(x => x.id === id)
  return k ? k.label : '其他'
}

/** 宠物种类 */
export const SPECIES = [
  { id: 'cat', label: '猫' },
  { id: 'dog', label: '狗' },
  { id: 'other', label: '其他' },
]

export function speciesLabel(id) {
  const s = SPECIES.find(x => x.id === id)
  return s ? s.label : '其他'
}
