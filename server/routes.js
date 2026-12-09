/**
 * REST 接口（全部返回 { ok: true, data } 或 { ok: false, message, code }）。
 *
 * 宠物 CRUD、打卡记录、提醒事项、体重记录、就诊记录、统计、图片上传。
 * 数据库不可用时统一返回 503（code: DB_UNAVAILABLE），服务本身不崩。
 *
 * 防重喂规则：打卡类型配置里 dup_check=1 的项（喂食 / 喂药默认开），
 * 同一天重复打卡时返回 409（code: ALREADY_CHECKED_IN，附带已有的那条记录），
 * 前端弹窗让用户确认后带 ?force=1 再调一次。
 * 打卡类型配置：GET/POST /pets/:id/checkin-types，PUT/DELETE /checkin-types/:id；
 * 新宠物 / 老宠物第一次拉配置时自动按内置 5 项补种。
 */
const express = require('express')
const fs = require('fs')
const path = require('path')
const multer = require('multer')
const { query } = require('./db')

const router = express.Router()

/* ---------------- 宠物头像 ----------------
 * 压缩范围（派蒙定的）：
 * - 压缩在小程序端做（uni.compressImage，质量 80，太大了再压到 60），
 *   不引 sharp 之类的新依赖，老电脑也能装、部署不用编译原生模块；
 * - 后端只收 ≤2MB 的图片（头像在页面上只显示 140rpx 圆形，2MB 绰绰有余），
 *   超了报 400，让用户换张小一点的；
 * - 头像只存本机 uploads/avatars/，文件名 avatar-<宠物id>-<时间>-<随机>.jpg/png；
 * - 换头像 / 清掉头像 / 删宠物时，旧头像文件一起从服务器上删掉，
 *   只删 /uploads/ 里的文件（外部链接、演示数据里的空头像不动），
 *   删文件失败不影响接口返回（文件可能早已被手动删了）。
 */
const uploadDir = path.join(__dirname, 'uploads')
const avatarDir = path.join(uploadDir, 'avatars')
if (!fs.existsSync(avatarDir)) fs.mkdirSync(avatarDir, { recursive: true })

/** 把数据库里存的 avatar_url（/uploads/xxx）转成本机真实路径；不是本地文件返回 null */
function localAvatarPath(url) {
  if (!url || typeof url !== 'string' || !url.startsWith('/uploads/')) return null
  const p = path.resolve(uploadDir, url.slice('/uploads/'.length))
  // 防目录穿越：解析后的路径必须在 uploads/ 里面
  if (p !== uploadDir && !p.startsWith(uploadDir + path.sep)) return null
  return p
}

/** 删一个本地上传文件（旧头像 / 就诊照片都用它；文件不存在 / 删失败都静默跳过） */
function deleteOldAvatar(url) {
  const p = localAvatarPath(url)
  if (!p) return
  try { fs.unlinkSync(p) } catch (e) { /* 文件可能已被删了，不报错 */ }
}

const avatarUpload = multer({
  dest: avatarDir,
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (/^image\/(jpeg|png|webp)$/.test(file.mimetype)) cb(null, true)
    else cb(new Error('只支持上传 jpg / png / webp 图片'))
  }
})
const AVATAR_EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' }

/* ---------------- 通用 ---------------- */

function ok(res, data) {
  res.json({ ok: true, data })
}

function fail(res, status, message, extra = {}) {
  res.status(status).json({ ok: false, message, ...extra })
}

/** 数据库不可用时短路（async handler 包一层） */
function handler(fn) {
  return async (req, res, next) => {
    try {
      await fn(req, res)
    } catch (e) {
      if (e.code === 'DB_UNAVAILABLE') {
        return fail(res, 503, e.message, { code: 'DB_UNAVAILABLE' })
      }
      next(e)
    }
  }
}

function toInt(v, def = null) {
  const n = Number(v)
  return Number.isFinite(n) ? n : def
}

/** mysql2 把 DATE 列返回成 JS Date；统一格式化为 yyyy-MM-dd */
function fmtDate(v) {
  if (!v) return ''
  if (typeof v === 'string') return v.slice(0, 10)
  const d = v instanceof Date ? v : new Date(v)
  if (isNaN(d)) return ''
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function petRow(r) {
  if (!r) return null
  return {
    ...r,
    weight: r.weight == null ? null : Number(r.weight),
    neutered: r.neutered ? 1 : 0
  }
}

/* ---------------- 打卡类型配置 ---------------- */

/** 首页“今日待办”最多展示 5 项：新建 / 打开显示开关时，超过就报 400 */
const MAX_HOME_CHECKIN_TYPES = 5

async function homeCheckinTypeCount(petId, excludeId = null) {
  const rows = await query(
    'SELECT COUNT(*) AS n FROM checkin_types WHERE pet_id = ? AND show_on_home = 1' + (excludeId ? ' AND id <> ?' : ''),
    excludeId ? [petId, excludeId] : [petId]
  )
  return rows[0] ? Number(rows[0].n) : 0
}

/** 内置 5 项：喂食/喝水/铲屎/遛狗进今日待办，喂药默认只在“记一笔”里 */
const DEFAULT_CHECKIN_TYPES = [
  { type_key: 'feed', label: '喂食', icon: 'bowl', hint: '建议 1-2 次/日', dup_check: 1, show_on_home: 1, sort_order: 10, is_builtin: 1 },
  { type_key: 'water', label: '喝水', icon: 'drop', hint: '建议 3-4 次/日', dup_check: 0, show_on_home: 1, sort_order: 20, is_builtin: 1 },
  { type_key: 'litter', label: '铲屎', icon: 'poop', hint: '建议 1-2 次/日', dup_check: 0, show_on_home: 1, sort_order: 30, is_builtin: 1 },
  { type_key: 'walk', label: '遛狗', icon: 'dog', hint: '建议 20 分钟', dup_check: 0, show_on_home: 1, sort_order: 40, is_builtin: 1 },
  { type_key: 'medicine', label: '喂药', icon: 'pill', hint: '按医嘱', dup_check: 1, show_on_home: 0, sort_order: 50, is_builtin: 1 },
]

function checkinTypeRow(r) {
  if (!r) return null
  return {
    ...r,
    dup_check: r.dup_check ? 1 : 0,
    show_on_home: r.show_on_home ? 1 : 0,
    is_builtin: r.is_builtin ? 1 : 0,
  }
}

/** 该宠物还没有配置行时（老数据 / 新宠物），按内置 5 项补种一次 */
async function ensureCheckinTypes(petId) {
  const rows = await query('SELECT id FROM checkin_types WHERE pet_id = ? LIMIT 1', [petId])
  if (rows.length) return
  for (const t of DEFAULT_CHECKIN_TYPES) {
    await query(
      'INSERT IGNORE INTO checkin_types (pet_id, type_key, label, icon, hint, dup_check, show_on_home, sort_order, is_builtin) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [petId, t.type_key, t.label, t.icon, t.hint, t.dup_check, t.show_on_home, t.sort_order, t.is_builtin]
    )
  }
}

function cleanCheckinTypeInput(body) {
  const label = String((body || {}).label || '').trim()
  // 图标现在是 key（如 bowl），不是 emoji：整段留着，只截到 8 字符（数据库 icon 是 VARCHAR(8)）
  const icon = String((body || {}).icon || 'paw').trim().slice(0, 8) || 'paw'
  const hint = String((body || {}).hint || '').trim()
  return {
    label,
    icon,
    hint: hint.slice(0, 40),
    dup_check: (body || {}).dup_check ? 1 : 0,
    show_on_home: (body || {}).show_on_home === undefined ? 1 : ((body || {}).show_on_home ? 1 : 0),
    sort_order: Number.isFinite(Number((body || {}).sort_order)) ? Number((body || {}).sort_order) : 0,
  }
}

/* ---------------- 宠物 ---------------- */

router.get('/pets', handler(async (req, res) => {
  const rows = await query('SELECT * FROM pets ORDER BY id ASC')
  ok(res, rows.map(petRow))
}))

router.post('/pets', handler(async (req, res) => {
  const { name, species = 'cat', breed = '', gender = 'unknown', birthday = null, weight = null, neutered = 0, avatar_url = '', note = '' } = req.body || {}
  if (!name || !String(name).trim()) return fail(res, 400, '请填写宠物名字')
  const r = await query(
    'INSERT INTO pets (name, species, breed, gender, birthday, weight, neutered, avatar_url, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [String(name).trim(), species, breed, gender, birthday || null, weight, neutered ? 1 : 0, avatar_url, note]
  )
  const rows = await query('SELECT * FROM pets WHERE id = ?', [r.insertId])
  ok(res, petRow(rows[0]))
}))

router.get('/pets/:id', handler(async (req, res) => {
  const rows = await query('SELECT * FROM pets WHERE id = ?', [req.params.id])
  if (!rows.length) return fail(res, 404, '找不到这只宠物')
  ok(res, petRow(rows[0]))
}))

router.put('/pets/:id', handler(async (req, res) => {
  const { name, species, breed, gender, birthday, weight, neutered, avatar_url, note } = req.body || {}
  if (name !== undefined && !String(name).trim()) return fail(res, 400, '名字不能为空')
  // 换头像走 PUT 改 avatar_url 时，旧头像文件也一起删掉（走头像上传接口时同理）
  let oldAvatar = null
  if (avatar_url !== undefined) {
    const oldRows = await query('SELECT avatar_url FROM pets WHERE id = ?', [req.params.id])
    oldAvatar = oldRows.length ? oldRows[0].avatar_url : null
  }
  const fields = { name, species, breed, gender, birthday, weight, neutered, avatar_url, note }
  const sets = []
  const vals = []
  for (const [k, v] of Object.entries(fields)) {
    if (v !== undefined) {
      sets.push(`${k} = ?`)
      vals.push(k === 'neutered' ? (v ? 1 : 0) : (v === '' ? null : v))
    }
  }
  if (!sets.length) return fail(res, 400, '没有要改的字段')
  vals.push(req.params.id)
  await query(`UPDATE pets SET ${sets.join(', ')} WHERE id = ?`, vals)
  const rows = await query('SELECT * FROM pets WHERE id = ?', [req.params.id])
  if (!rows.length) return fail(res, 404, '找不到这只宠物')
  if (oldAvatar && oldAvatar !== rows[0].avatar_url) deleteOldAvatar(oldAvatar)
  ok(res, petRow(rows[0]))
}))

/** 宠物头像上传：POST /api/pets/:id/avatar，表单字段名 avatar，返回更新后的宠物。
 *  前端先在小程序端压到质量 80（太大再压到 60），这里只做最后一道关：
 *  只收 jpg/png/webp、单张 ≤2MB；换头像时旧文件删掉，失败时新文件也删掉不留孤儿。 */
router.post('/pets/:id/avatar', (req, res, next) => {
  avatarUpload.single('avatar')(req, res, (err) => {
    if (err) return fail(res, 400, err.code === 'LIMIT_FILE_SIZE' ? '头像太大了（超过 2MB），请换张小一点的' : (err.message || '头像上传失败'))
    next()
  })
}, handler(async (req, res) => {
  if (!req.file) return fail(res, 400, '没有收到头像图片')
  const ext = AVATAR_EXT[req.file.mimetype] || '.jpg'
  const name = `avatar-${req.params.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`
  const dest = path.join(avatarDir, name)
  try {
    const rows = await query('SELECT * FROM pets WHERE id = ?', [req.params.id])
    if (!rows.length) {
      fs.unlinkSync(req.file.path)
      return fail(res, 404, '找不到这只宠物')
    }
    fs.renameSync(req.file.path, dest)
    const oldAvatar = rows[0].avatar_url
    await query('UPDATE pets SET avatar_url = ? WHERE id = ?', [`/uploads/avatars/${name}`, req.params.id])
    if (oldAvatar) deleteOldAvatar(oldAvatar)
    const after = await query('SELECT * FROM pets WHERE id = ?', [req.params.id])
    ok(res, petRow(after[0]))
  } catch (e) {
    try { fs.unlinkSync(req.file.path) } catch (_) {}
    try { fs.unlinkSync(dest) } catch (_) {}
    throw e
  }
}))

router.delete('/pets/:id', handler(async (req, res) => {
  const rows = await query('SELECT avatar_url FROM pets WHERE id = ?', [req.params.id])
  await query('DELETE FROM pets WHERE id = ?', [req.params.id])
  if (rows.length) deleteOldAvatar(rows[0].avatar_url)
  ok(res, { deleted: true })
}))

/* ---------------- 打卡类型配置 ---------------- */

router.get('/pets/:id/checkin-types', handler(async (req, res) => {
  const pets = await query('SELECT id FROM pets WHERE id = ?', [req.params.id])
  if (!pets.length) return fail(res, 404, '找不到这只宠物')
  await ensureCheckinTypes(req.params.id)
  const rows = await query(
    'SELECT * FROM checkin_types WHERE pet_id = ? ORDER BY sort_order ASC, id ASC',
    [req.params.id]
  )
  ok(res, rows.map(checkinTypeRow))
}))

router.post('/pets/:id/checkin-types', handler(async (req, res) => {
  const pets = await query('SELECT id FROM pets WHERE id = ?', [req.params.id])
  if (!pets.length) return fail(res, 404, '找不到这只宠物')
  await ensureCheckinTypes(req.params.id)
  const input = cleanCheckinTypeInput(req.body)
  if (!input.label) return fail(res, 400, '请填写打卡名称')
  if (input.label.length > 10) return fail(res, 400, '打卡名称最多 10 个字')
  const dup = await query('SELECT id FROM checkin_types WHERE pet_id = ? AND label = ?', [req.params.id, input.label])
  if (dup.length) return fail(res, 400, '已经有同名的打卡项了')
  if (input.show_on_home && (await homeCheckinTypeCount(req.params.id)) >= MAX_HOME_CHECKIN_TYPES) {
    return fail(res, 400, `首页最多展示 ${MAX_HOME_CHECKIN_TYPES} 项，先关掉一项再新建到首页`)
  }
  const maxRow = await query('SELECT COALESCE(MAX(sort_order), 0) AS m FROM checkin_types WHERE pet_id = ?', [req.params.id])
  const sortOrder = (maxRow[0] ? maxRow[0].m : 0) + 10
  // type_key 必须 ≤16 字符：checkins.type 在老库里是 VARCHAR(16)，自定义 key 太长会插不进去
  const typeKey = 'c_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
  const r = await query(
    'INSERT INTO checkin_types (pet_id, type_key, label, icon, hint, dup_check, show_on_home, sort_order, is_builtin) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)',
    [req.params.id, typeKey, input.label, input.icon, input.hint, input.dup_check, input.show_on_home, sortOrder]
  )
  const rows = await query('SELECT * FROM checkin_types WHERE id = ?', [r.insertId])
  ok(res, checkinTypeRow(rows[0]))
}))

router.put('/checkin-types/:id', handler(async (req, res) => {
  const rows = await query('SELECT * FROM checkin_types WHERE id = ?', [req.params.id])
  if (!rows.length) return fail(res, 404, '找不到这个打卡项')
  const input = cleanCheckinTypeInput(req.body)
  if (req.body.label !== undefined && !input.label) return fail(res, 400, '打卡名称不能为空')
  if (req.body.label !== undefined && input.label.length > 10) return fail(res, 400, '打卡名称最多 10 个字')
  if (req.body.label !== undefined && input.label) {
    const dup = await query('SELECT id FROM checkin_types WHERE pet_id = ? AND label = ? AND id <> ?', [rows[0].pet_id, input.label, req.params.id])
    if (dup.length) return fail(res, 400, '已经有同名的打卡项了')
  }
  // 打开“显示在首页”时限流：本项原来没进首页、且首页已有 5 项，就不让再开
  if (req.body.show_on_home && input.show_on_home && !rows[0].show_on_home
    && (await homeCheckinTypeCount(rows[0].pet_id, req.params.id)) >= MAX_HOME_CHECKIN_TYPES) {
    return fail(res, 400, `首页最多展示 ${MAX_HOME_CHECKIN_TYPES} 项，先关掉一项再打开这项`)
  }
  const fields = {}
  if (req.body.label !== undefined) fields.label = input.label
  if (req.body.icon !== undefined) fields.icon = input.icon
  if (req.body.hint !== undefined) fields.hint = input.hint
  if (req.body.dup_check !== undefined) fields.dup_check = input.dup_check
  if (req.body.show_on_home !== undefined) fields.show_on_home = input.show_on_home
  if (req.body.sort_order !== undefined) fields.sort_order = input.sort_order
  const sets = []
  const vals = []
  for (const [k, v] of Object.entries(fields)) {
    sets.push(`${k} = ?`)
    vals.push(v)
  }
  if (!sets.length) return fail(res, 400, '没有要改的字段')
  vals.push(req.params.id)
  await query(`UPDATE checkin_types SET ${sets.join(', ')} WHERE id = ?`, vals)
  const after = await query('SELECT * FROM checkin_types WHERE id = ?', [req.params.id])
  ok(res, checkinTypeRow(after[0]))
}))

router.delete('/checkin-types/:id', handler(async (req, res) => {
  const rows = await query('SELECT * FROM checkin_types WHERE id = ?', [req.params.id])
  if (!rows.length) return fail(res, 404, '找不到这个打卡项')
  const t = rows[0]
  if (t.is_builtin) return fail(res, 400, '内置打卡项不能删除，可以先把它隐藏')
  const used = await query('SELECT id FROM checkins WHERE pet_id = ? AND type = ? LIMIT 1', [t.pet_id, t.type_key])
  if (used.length) return fail(res, 400, '这个打卡项已经有打卡记录了，不能删除，可以先把它隐藏')
  await query('DELETE FROM checkin_types WHERE id = ?', [req.params.id])
  ok(res, { deleted: true })
}))

/* ---------------- 打卡 ---------------- */

router.get('/pets/:id/checkins', handler(async (req, res) => {
  const date = req.query.date
  if (!date) return fail(res, 400, '请传 date 参数（yyyy-MM-dd）')
  const rows = await query(
    'SELECT * FROM checkins WHERE pet_id = ? AND checkin_date = ? ORDER BY checkin_time ASC',
    [req.params.id, date]
  )
  ok(res, rows)
}))

router.post('/pets/:id/checkins', handler(async (req, res) => {
  const { type, date, time, note = '', created_by = '我' } = req.body || {}
  if (!type || !date || !time) return fail(res, 400, '请填写打卡类型、日期和时间')
  // 防重复：是否防重以打卡类型配置里的 dup_check 为准（喂食/喂药默认开）；
  // 配置表里查不到的老类型，仍按喂食/喂药防重，兼容老数据
  const cfg = await query('SELECT dup_check FROM checkin_types WHERE pet_id = ? AND type_key = ? LIMIT 1', [req.params.id, type])
  const dupCheck = cfg.length ? !!cfg[0].dup_check : (type === 'feed' || type === 'medicine')
  if (dupCheck && req.query.force !== '1') {
    const dup = await query(
      'SELECT * FROM checkins WHERE pet_id = ? AND type = ? AND checkin_date = ? ORDER BY checkin_time ASC LIMIT 1',
      [req.params.id, type, date]
    )
    if (dup.length) {
      return fail(res, 409, '今天已经记过一次了', { code: 'ALREADY_CHECKED_IN', existing: dup[0] })
    }
  }
  const r = await query(
    'INSERT INTO checkins (pet_id, type, checkin_date, checkin_time, note, created_by) VALUES (?, ?, ?, ?, ?, ?)',
    [req.params.id, type, date, time, note, created_by]
  )
  const rows = await query('SELECT * FROM checkins WHERE id = ?', [r.insertId])
  ok(res, rows[0])
}))

router.delete('/checkins/:id', handler(async (req, res) => {
  await query('DELETE FROM checkins WHERE id = ?', [req.params.id])
  ok(res, { deleted: true })
}))

/* ---------------- 提醒 ---------------- */

router.get('/pets/:id/reminders', handler(async (req, res) => {
  const rows = await query(
    'SELECT * FROM reminders WHERE pet_id = ? ORDER BY done ASC, due_date ASC',
    [req.params.id]
  )
  ok(res, rows.map(r => ({ ...r, done: r.done ? 1 : 0 })))
}))

router.post('/pets/:id/reminders', handler(async (req, res) => {
  const { kind = 'other', title, due_date, cycle_days = null, note = '' } = req.body || {}
  if (!title || !String(title).trim()) return fail(res, 400, '请填写提醒标题')
  if (!due_date) return fail(res, 400, '请选择下次日期')
  const r = await query(
    'INSERT INTO reminders (pet_id, kind, title, due_date, cycle_days, note) VALUES (?, ?, ?, ?, ?, ?)',
    [req.params.id, kind, String(title).trim(), due_date, cycle_days, note]
  )
  const rows = await query('SELECT * FROM reminders WHERE id = ?', [r.insertId])
  ok(res, rows[0])
}))

router.put('/reminders/:id', handler(async (req, res) => {
  const { kind, title, due_date, done, cycle_days, note } = req.body || {}
  const fields = { kind, title, due_date, cycle_days, note }
  const sets = []
  const vals = []
  for (const [k, v] of Object.entries(fields)) {
    if (v !== undefined) {
      sets.push(`${k} = ?`)
      vals.push(v === '' ? null : v)
    }
  }
  if (done !== undefined) {
    sets.push('done = ?')
    vals.push(done ? 1 : 0)
    sets.push('done_at = ?')
    vals.push(done ? new Date().toISOString().slice(0, 10) : null)
  }
  if (!sets.length) return fail(res, 400, '没有要改的字段')
  vals.push(req.params.id)
  await query(`UPDATE reminders SET ${sets.join(', ')} WHERE id = ?`, vals)
  const rows = await query('SELECT * FROM reminders WHERE id = ?', [req.params.id])
  if (!rows.length) return fail(res, 404, '找不到这条提醒')
  ok(res, rows[0])
}))

router.delete('/reminders/:id', handler(async (req, res) => {
  await query('DELETE FROM reminders WHERE id = ?', [req.params.id])
  ok(res, { deleted: true })
}))

/* ---------------- 体重 ---------------- */

router.get('/pets/:id/weights', handler(async (req, res) => {
  const rows = await query(
    'SELECT * FROM weights WHERE pet_id = ? ORDER BY measured_at ASC',
    [req.params.id]
  )
  ok(res, rows.map(w => ({ ...w, weight: Number(w.weight) })))
}))

router.post('/pets/:id/weights', handler(async (req, res) => {
  const { weight, date, note = '' } = req.body || {}
  const w = Number(weight)
  if (!weight || !Number.isFinite(w) || w <= 0 || w > 200) return fail(res, 400, '请填写合理的体重')
  if (!date) return fail(res, 400, '请填写测量日期')
  const r = await query(
    'INSERT INTO weights (pet_id, weight, measured_at, note) VALUES (?, ?, ?, ?)',
    [req.params.id, w, date, note]
  )
  // 同步更新宠物档案的当前体重
  await query('UPDATE pets SET weight = ? WHERE id = ?', [w, req.params.id])
  const rows = await query('SELECT * FROM weights WHERE id = ?', [r.insertId])
  ok(res, rows[0])
}))

router.delete('/weights/:id', handler(async (req, res) => {
  await query('DELETE FROM weights WHERE id = ?', [req.params.id])
  ok(res, { deleted: true })
}))

/* ---------------- 就诊记录 ---------------- */

router.get('/pets/:id/visits', handler(async (req, res) => {
  const rows = await query(
    'SELECT * FROM visits WHERE pet_id = ? ORDER BY visit_date DESC',
    [req.params.id]
  )
  ok(res, rows.map(v => ({ ...v, cost: v.cost == null ? null : Number(v.cost) })))
}))

router.post('/pets/:id/visits', handler(async (req, res) => {
  const { visit_date, hospital = '', reason = '', diagnosis = '', cost = null, photo_url = '', note = '' } = req.body || {}
  if (!visit_date) return fail(res, 400, '请填写就诊日期')
  const r = await query(
    'INSERT INTO visits (pet_id, visit_date, hospital, reason, diagnosis, cost, photo_url, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [req.params.id, visit_date, hospital, reason, diagnosis, cost, photo_url, note]
  )
  const rows = await query('SELECT * FROM visits WHERE id = ?', [r.insertId])
  ok(res, rows[0])
}))

router.delete('/visits/:id', handler(async (req, res) => {
  // 删就诊记录时，药单照片文件也一起从服务器上删掉（只删 /uploads/ 里的本地文件）
  const rows = await query('SELECT photo_url FROM visits WHERE id = ?', [req.params.id])
  await query('DELETE FROM visits WHERE id = ?', [req.params.id])
  if (rows.length) deleteOldAvatar(rows[0].photo_url)
  ok(res, { deleted: true })
}))

/* ---------------- 统计 ---------------- */

router.get('/pets/:id/stats', handler(async (req, res) => {
  const days = Math.min(90, Math.max(1, toInt(req.query.days, 7)))
  const countsRows = await query(
    `SELECT type, COUNT(*) AS n FROM checkins
     WHERE pet_id = ? AND checkin_date >= DATE_SUB(CURDATE(), INTERVAL ? DAY)
     GROUP BY type`,
    [req.params.id, days - 1]
  )
  // 次数按实际打卡类型动态统计，不再写死 5 项，自定义类型也能进统计
  const counts = {}
  let total = 0
  for (const r of countsRows) {
    counts[r.type] = r.n
    total += r.n
  }
  // 连续打卡天数：从今天（若今天无打卡则从昨天）往前数
  const dayRows = await query(
    'SELECT DISTINCT checkin_date AS d FROM checkins WHERE pet_id = ? ORDER BY d DESC LIMIT 400',
    [req.params.id]
  )
  const daySet = new Set(dayRows.map(r => fmtDate(r.d)))
  let streak = 0
  const today = new Date()
  const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  let cursor = new Date(today)
  if (!daySet.has(fmt(cursor))) cursor.setDate(cursor.getDate() - 1)
  while (daySet.has(fmt(cursor))) {
    streak++
    cursor.setDate(cursor.getDate() - 1)
  }
  // 最近 30 天打卡明细（供统计页算本周 / 本月打卡天数）
  const recent = await query(
    `SELECT id, type, checkin_date AS date, checkin_time AS time FROM checkins
     WHERE pet_id = ? AND checkin_date >= DATE_SUB(CURDATE(), INTERVAL 30 DAY)
     ORDER BY checkin_date ASC, checkin_time ASC`,
    [req.params.id]
  )
  const weights = await query(
    'SELECT measured_at AS date, weight FROM weights WHERE pet_id = ? ORDER BY measured_at ASC',
    [req.params.id]
  )
  ok(res, {
    counts,
    total,
    streak,
    recent,
    weights: weights.map(w => ({ date: fmtDate(w.date), weight: Number(w.weight) }))
  })
}))

module.exports = router
