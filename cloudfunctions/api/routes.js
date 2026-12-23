/**
 * REST 接口（全部返回 { ok: true, data } 或 { ok: false, message, code }）。
 *
 * 本文件是原来 server/routes.js（MySQL 版）的云数据库版：接口路径、请求参数、
 * 返回格式和原来完全一致，前端不用改；只是 SQL 换成了 wx-server-sdk 的
 * collection().where().get()/add()/update()/remove() 写法。
 *
 * 宠物 CRUD、打卡记录、提醒事项、体重记录、就诊记录、统计、图片上传。
 * 云数据库不可用时统一返回 503（code: DB_UNAVAILABLE），服务本身不崩。
 *
 * 多用户隔离（OPENID）：云模式下每个用户只能看到自己的数据——
 * 云函数入口（index.js）用 getWXContext().OPENID 识别调用者，
 * 所有查询都经 own(req, …) 按 _openid 收窄，所有新增都经 ownerField(req)
 * 写 _openid；更新 / 删除先按 _openid 查到记录才动手，不属于自己的按 404
 * 处理（不泄露记录是否存在）。没拿到 OPENID 时（本地开发 / 冒烟测试）
 * 不过滤，和原来行为一致。唯一返回 openid 的接口是 GET /api/whoami，
 * 其他接口返回的数据都经 pub() 去掉 _id/_openid。
 *
 * 防重喂规则：打卡类型配置里 dup_check=1 的项（喂食 / 喂药默认开），
 * 同一天重复打卡时返回 409（code: ALREADY_CHECKED_IN，附带已有的那条记录），
 * 前端弹窗让用户确认后带 ?force=1 再调一次。
 * 打卡类型配置：GET/POST /pets/:id/checkin-types，PUT/DELETE /checkin-types/:id；
 * 新宠物 / 老宠物第一次拉配置时自动按内置 5 项补种。
 *
 * 云数据库和 MySQL 的两处不同，前端无感知：
 *  - 没有外键级联：删宠物时，名下的打卡配置、打卡、提醒、体重、就诊记录
 *    都由这里手动一起删掉（原来靠 MySQL ON DELETE CASCADE）；
 *  - 头像 / 就诊照片存在云存储（cloud:// fileID），删记录时同步删云存储文件。
 */
const express = require('express')
const multer = require('multer')
const {
  cloud, command,
  getAll, getOne, countWhere, addDoc, updateWhere, removeWhere,
  nextId, todayStr, fmtDate, nowIso,
} = require('./db')
const { uploadBuffer, deleteCloudFile, extractImage } = require('./storage')

const router = express.Router()

/* ---------------- 登录校验（未登录只能查看） ----------------
 * 云模式下所有写请求（POST / PUT / DELETE）都要求：当前 OPENID 已经在 users 集合里有登录资料。
 * 例外：/user/*（登录本身要能写）和 /upload（登录页上传头像时还没资料）。
 * 本地开发模式没有 OPENID（req.openid 为空），直接放行，和原来一致。
 * 前端页面入口 + store.js 也会拦，这里是最后一道，客户端绕不过去。 */
router.use(async (req, res, next) => {
  try {
    if (!req.openid) return next()
    const method = (req.method || 'GET').toUpperCase()
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return next()
    const p = req.path || ''
    if (p.indexOf('/user/') === 0 || p === '/upload') return next()
    const u = await getOne('users', { _openid: req.openid })
    if (!u) return fail(res, 403, '请先登录后再操作', { code: 'LOGIN_REQUIRED' })
    next()
  } catch (e) {
    next(e)
  }
})

/* ---------------- 宠物头像 ----------------
 * 压缩范围（派蒙定的，和原来一样）：
 * - 压缩在小程序端做（uni.compressImage，质量 80，太大了再压到 60），
 *   不引 sharp 之类的新依赖，老电脑也能装、部署不用编译原生模块；
 * - 后端只收 ≤2MB 的图片（头像在页面上只显示 140rpx 圆形，2MB 绰绰有余），
 *   超了报 400，让用户换张小一点的；
 * - 头像只存云存储 avatars/，文件名 avatar-<宠物id>-<时间>-<随机>.jpg/png；
 * - 换头像 / 清掉头像 / 删宠物时，旧头像文件一起从云存储上删掉，
 *   只删 cloud:// 的文件（外部链接、演示数据里的空头像不动），
 *   删文件失败不影响接口返回（文件可能早已被手动删了）。
 */
const avatarUpload = multer({
  storage: multer.memoryStorage(),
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

/** 云数据库不可用时短路（async handler 包一层） */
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

/** 路径参数里的 id 都是数字（原来 MySQL 自增 id）；非法值按 -1 处理，查不到就 404 */
function toId(v) {
  const n = Number(v)
  return Number.isFinite(n) ? n : -1
}

/** 去掉云数据库自带的 _id/_openid 再返回给前端（前端只认数字 id） */
function pub(r) {
  if (!r) return null
  const { _id, _openid, ...rest } = r
  return rest
}

/** 多用户隔离（OPENID）：云模式下所有查询都按 _openid 收窄，
 *  没拿到 OPENID 时（本地开发 / 冒烟测试）不过滤，和原来行为一致。
 *  注意：_openid 要放在 filter 前面拼，避免调用方传进来的条件把它盖掉。 */
function own(req, filter = {}) {
  return req.openid ? { _openid: req.openid, ...filter } : { ...filter }
}

/** 新增记录时打上调用者的 _openid（云模式）；本地模式没 OPENID 就不写 */
function ownerField(req) {
  return req.openid ? { _openid: req.openid } : {}
}

/** 按宠物 id 取出属于当前调用者的宠物行；不属于 / 不存在都返回 null，
 *  调用方统一按 404 处理，不泄露记录是否存在。 */
async function getOwnedPet(req, petId) {
  return getOne('pets', own(req, { id: petId }))
}

function petRow(r) {
  if (!r) return null
  const p = pub(r)
  return {
    ...p,
    weight: p.weight == null ? null : Number(p.weight),
    neutered: p.neutered ? 1 : 0
  }
}

/* ---------------- 打卡类型配置 ---------------- */

/** 首页“今日待办”最多展示 5 项：新建 / 打开显示开关时，超过就报 400 */
const MAX_HOME_CHECKIN_TYPES = 5

async function homeCheckinTypeCount(req, petId, excludeId = null) {
  const filter = own(req, { pet_id: petId, show_on_home: 1 })
  if (excludeId != null) filter.id = command.neq(excludeId)
  return countWhere('checkin_types', filter)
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
  const t = pub(r)
  return {
    ...t,
    dup_check: t.dup_check ? 1 : 0,
    show_on_home: t.show_on_home ? 1 : 0,
    is_builtin: t.is_builtin ? 1 : 0,
  }
}

/** 该宠物还没有配置行时（老数据 / 新宠物），按内置 5 项补种一次；
 *  补种的行同样打上调用者的 _openid，归当前用户所有 */
async function ensureCheckinTypes(req, petId) {
  const rows = await getAll('checkin_types', own(req, { pet_id: petId }), [], 1)
  if (rows.length) return
  const now = nowIso()
  for (const t of DEFAULT_CHECKIN_TYPES) {
    await addDoc('checkin_types', {
      ...ownerField(req),
      id: nextId(), pet_id: petId, ...t, created_at: now, updated_at: now,
    })
  }
}

function cleanCheckinTypeInput(body) {
  const label = String((body || {}).label || '').trim()
  // 图标现在是 key（如 bowl），不是 emoji：整段留着，只截到 8 字符（原来 icon 是 VARCHAR(8)）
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

/* ---------------- 身份 ---------------- */

/** 取当前调用者的 OPENID：只这个接口返回 openid，其他接口一律不返回。
 *  导数据进云数据库时用它填 JSON 里的 _openid（见 scripts/migrate-mysql-to-cloud.js）；
 *  本地模式没微信环境，返回 { openid: null }。 */
router.get('/whoami', handler(async (req, res) => {
  ok(res, { openid: req.openid || null })
}))

/* ---------------- 宠物 ---------------- */

router.get('/pets', handler(async (req, res) => {
  const rows = await getAll('pets', own(req), [['id', 'asc']])
  ok(res, rows.map(petRow))
}))

router.post('/pets', handler(async (req, res) => {
  const { name, species = 'cat', breed = '', gender = 'unknown', birthday = null, weight = null, neutered = 0, avatar_url = '', note = '' } = req.body || {}
  if (!name || !String(name).trim()) return fail(res, 400, '请填写宠物名字')
  const id = nextId()
  const now = nowIso()
  await addDoc('pets', {
    ...ownerField(req),
    id, user_id: 'local', name: String(name).trim(), species, breed, gender,
    birthday: birthday || null, weight, neutered: neutered ? 1 : 0,
    avatar_url, note, created_at: now, updated_at: now,
  })
  const row = await getOne('pets', own(req, { id }))
  ok(res, petRow(row))
}))

router.get('/pets/:id', handler(async (req, res) => {
  const row = await getOwnedPet(req, toId(req.params.id))
  if (!row) return fail(res, 404, '找不到这只宠物')
  ok(res, petRow(row))
}))

router.put('/pets/:id', handler(async (req, res) => {
  const { name, species, breed, gender, birthday, weight, neutered, avatar_url, note } = req.body || {}
  if (name !== undefined && !String(name).trim()) return fail(res, 400, '名字不能为空')
  const pid = toId(req.params.id)
  // 换头像走 PUT 改 avatar_url 时，旧头像文件也一起删掉（走头像上传接口时同理）
  let oldAvatar = null
  if (avatar_url !== undefined) {
    const oldRow = await getOwnedPet(req, pid)
    oldAvatar = oldRow ? oldRow.avatar_url : null
  }
  const fields = { name, species, breed, gender, birthday, weight, neutered, avatar_url, note }
  const sets = {}
  for (const [k, v] of Object.entries(fields)) {
    if (v !== undefined) {
      sets[k] = k === 'neutered' ? (v ? 1 : 0) : (v === '' ? null : v)
    }
  }
  if (!Object.keys(sets).length) return fail(res, 400, '没有要改的字段')
  sets.updated_at = nowIso()
  await updateWhere('pets', own(req, { id: pid }), sets)
  const row = await getOwnedPet(req, pid)
  if (!row) return fail(res, 404, '找不到这只宠物')
  if (oldAvatar && oldAvatar !== row.avatar_url) await deleteCloudFile(oldAvatar)
  ok(res, petRow(row))
}))

/** 宠物头像上传：POST /api/pets/:id/avatar，返回更新后的宠物。
 *  两种来源：本地模式用表单字段 avatar（multipart，multer 内存接收），
 *  云开发模式用 JSON body { base64, mimetype, filename }（callFunction 传过来的）。
 *  前端先在小程序端压到质量 80（太大再压到 60），这里只做最后一道关：
 *  只收 jpg/png/webp、单张 ≤2MB；换头像时旧文件删掉，失败时不留孤儿文件。 */
router.post('/pets/:id/avatar', (req, res, next) => {
  avatarUpload.single('avatar')(req, res, (err) => {
    if (err) return fail(res, 400, err.code === 'LIMIT_FILE_SIZE' ? '头像太大了（超过 2MB），请换张小一点的' : (err.message || '头像上传失败'))
    next()
  })
}, handler(async (req, res) => {
  let img
  try {
    img = extractImage(req)
  } catch (e) {
    return fail(res, 400, e.message || '头像上传失败')
  }
  if (!img) return fail(res, 400, '没有收到头像图片')
  if (img.buffer.length > 2 * 1024 * 1024) return fail(res, 400, '头像太大了（超过 2MB），请换张小一点的')
  const ext = AVATAR_EXT[img.mimetype] || '.jpg'
  const name = `avatar-${req.params.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`
  const pid = toId(req.params.id)
  const row = await getOwnedPet(req, pid)
  if (!row) return fail(res, 404, '找不到这只宠物')
  const fileID = await uploadBuffer(img.buffer, `avatars/${name}`)
  const oldAvatar = row.avatar_url
  await updateWhere('pets', own(req, { id: pid }), { avatar_url: fileID, updated_at: nowIso() })
  if (oldAvatar) await deleteCloudFile(oldAvatar)
  const after = await getOwnedPet(req, pid)
  ok(res, petRow(after))
}))

router.delete('/pets/:id', handler(async (req, res) => {
  const pid = toId(req.params.id)
  const row = await getOwnedPet(req, pid)
  // 云数据库没有外键级联：名下的打卡配置、打卡、提醒、体重、就诊记录手动一起删；
  // 级联删除也按 _openid 过滤——不是自己的宠物时一行也删不掉（返回仍是 deleted，
  // 不泄露这只宠物是否存在）。
  const visits = await getAll('visits', own(req, { pet_id: pid }))
  await removeWhere('checkin_types', own(req, { pet_id: pid }))
  await removeWhere('checkins', own(req, { pet_id: pid }))
  await removeWhere('reminders', own(req, { pet_id: pid }))
  await removeWhere('weights', own(req, { pet_id: pid }))
  await removeWhere('visits', own(req, { pet_id: pid }))
  await removeWhere('pets', own(req, { id: pid }))
  // 旧头像和就诊照片也从云存储上删掉（原来只删头像，就诊照片会成孤儿文件）
  if (row && row.avatar_url) await deleteCloudFile(row.avatar_url)
  for (const v of visits) {
    for (const url of visitPhotoUrls(v)) await deleteCloudFile(url)
  }
  ok(res, { deleted: true })
}))

/* ---------------- 打卡类型配置 ---------------- */

router.get('/pets/:id/checkin-types', handler(async (req, res) => {
  const pid = toId(req.params.id)
  const pet = await getOwnedPet(req, pid)
  if (!pet) return fail(res, 404, '找不到这只宠物')
  await ensureCheckinTypes(req, pid)
  const rows = await getAll('checkin_types', own(req, { pet_id: pid }), [['sort_order', 'asc'], ['id', 'asc']])
  ok(res, rows.map(checkinTypeRow))
}))

router.post('/pets/:id/checkin-types', handler(async (req, res) => {
  const pid = toId(req.params.id)
  const pet = await getOwnedPet(req, pid)
  if (!pet) return fail(res, 404, '找不到这只宠物')
  await ensureCheckinTypes(req, pid)
  const input = cleanCheckinTypeInput(req.body)
  if (!input.label) return fail(res, 400, '请填写打卡名称')
  if (input.label.length > 10) return fail(res, 400, '打卡名称最多 10 个字')
  const dup = await getOne('checkin_types', own(req, { pet_id: pid, label: input.label }))
  if (dup) return fail(res, 400, '已经有同名的打卡项了')
  if (input.show_on_home && (await homeCheckinTypeCount(req, pid)) >= MAX_HOME_CHECKIN_TYPES) {
    return fail(res, 400, `首页最多展示 ${MAX_HOME_CHECKIN_TYPES} 项，先关掉一项再新建到首页`)
  }
  const all = await getAll('checkin_types', own(req, { pet_id: pid }), [], Infinity)
  const sortOrder = all.reduce((m, t) => Math.max(m, Number(t.sort_order) || 0), 0) + 10
  // type_key 必须 ≤16 字符：checkins.type 里存的也是这个 key，自定义 key 太长会难读
  const typeKey = 'c_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
  const id = nextId()
  const now = nowIso()
  await addDoc('checkin_types', {
    ...ownerField(req),
    id, pet_id: pid, type_key: typeKey, label: input.label, icon: input.icon,
    hint: input.hint, dup_check: input.dup_check, show_on_home: input.show_on_home,
    sort_order: sortOrder, is_builtin: 0, created_at: now, updated_at: now,
  })
  const row = await getOne('checkin_types', own(req, { id }))
  ok(res, checkinTypeRow(row))
}))

router.put('/checkin-types/:id', handler(async (req, res) => {
  const cid = toId(req.params.id)
  const row = await getOne('checkin_types', own(req, { id: cid }))
  if (!row) return fail(res, 404, '找不到这个打卡项')
  const input = cleanCheckinTypeInput(req.body)
  if (req.body.label !== undefined && !input.label) return fail(res, 400, '打卡名称不能为空')
  if (req.body.label !== undefined && input.label.length > 10) return fail(res, 400, '打卡名称最多 10 个字')
  if (req.body.label !== undefined && input.label) {
    const dup = await getOne('checkin_types', own(req, { pet_id: row.pet_id, label: input.label, id: command.neq(cid) }))
    if (dup) return fail(res, 400, '已经有同名的打卡项了')
  }
  // 打开“显示在首页”时限流：本项原来没进首页、且首页已有 5 项，就不让再开
  if (req.body.show_on_home && input.show_on_home && !row.show_on_home
    && (await homeCheckinTypeCount(req, row.pet_id, cid)) >= MAX_HOME_CHECKIN_TYPES) {
    return fail(res, 400, `首页最多展示 ${MAX_HOME_CHECKIN_TYPES} 项，先关掉一项再打开这项`)
  }
  const fields = {}
  if (req.body.label !== undefined) fields.label = input.label
  if (req.body.icon !== undefined) fields.icon = input.icon
  if (req.body.hint !== undefined) fields.hint = input.hint
  if (req.body.dup_check !== undefined) fields.dup_check = input.dup_check
  if (req.body.show_on_home !== undefined) fields.show_on_home = input.show_on_home
  if (req.body.sort_order !== undefined) fields.sort_order = input.sort_order
  if (!Object.keys(fields).length) return fail(res, 400, '没有要改的字段')
  fields.updated_at = nowIso()
  await updateWhere('checkin_types', own(req, { id: cid }), fields)
  const after = await getOne('checkin_types', own(req, { id: cid }))
  ok(res, checkinTypeRow(after))
}))

router.delete('/checkin-types/:id', handler(async (req, res) => {
  const cid = toId(req.params.id)
  const row = await getOne('checkin_types', own(req, { id: cid }))
  if (!row) return fail(res, 404, '找不到这个打卡项')
  if (row.is_builtin) return fail(res, 400, '内置打卡项不能删除，可以先把它隐藏')
  const used = await getOne('checkins', own(req, { pet_id: row.pet_id, type: row.type_key }))
  if (used) return fail(res, 400, '这个打卡项已经有打卡记录了，不能删除，可以先把它隐藏')
  await removeWhere('checkin_types', own(req, { id: cid }))
  ok(res, { deleted: true })
}))

/* ---------------- 打卡 ---------------- */

router.get('/pets/:id/checkins', handler(async (req, res) => {
  const date = req.query.date
  if (!date) return fail(res, 400, '请传 date 参数（yyyy-MM-dd）')
  const pid = toId(req.params.id)
  if (!(await getOwnedPet(req, pid))) return fail(res, 404, '找不到这只宠物')
  const rows = await getAll('checkins',
    own(req, { pet_id: pid, checkin_date: date }),
    [['checkin_time', 'asc']])
  ok(res, rows.map(pub))
}))

router.post('/pets/:id/checkins', handler(async (req, res) => {
  const { type, date, time, note = '', created_by = '我' } = req.body || {}
  if (!type || !date || !time) return fail(res, 400, '请填写打卡类型、日期和时间')
  const pid = toId(req.params.id)
  if (!(await getOwnedPet(req, pid))) return fail(res, 404, '找不到这只宠物')
  // 防重复：是否防重以打卡类型配置里的 dup_check 为准（喂食/喂药默认开）；
  // 配置表里查不到的老类型，仍按喂食/喂药防重，兼容老数据
  const cfg = await getOne('checkin_types', own(req, { pet_id: pid, type_key: type }))
  const dupCheck = cfg ? !!cfg.dup_check : (type === 'feed' || type === 'medicine')
  if (dupCheck && req.query.force !== '1') {
    const dup = await getOne('checkins',
      own(req, { pet_id: pid, type, checkin_date: date }),
      [['checkin_time', 'asc']])
    if (dup) {
      return fail(res, 409, '今天已经记过一次了', { code: 'ALREADY_CHECKED_IN', existing: pub(dup) })
    }
  }
  const id = nextId()
  await addDoc('checkins', {
    ...ownerField(req),
    id, pet_id: pid, type, checkin_date: date, checkin_time: time,
    note, created_by, created_at: nowIso(),
  })
  const row = await getOne('checkins', own(req, { id }))
  ok(res, pub(row))
}))

router.delete('/checkins/:id', handler(async (req, res) => {
  await removeWhere('checkins', own(req, { id: toId(req.params.id) }))
  ok(res, { deleted: true })
}))

/* ---------------- 提醒 ---------------- */

router.get('/pets/:id/reminders', handler(async (req, res) => {
  const pid = toId(req.params.id)
  if (!(await getOwnedPet(req, pid))) return fail(res, 404, '找不到这只宠物')
  const rows = await getAll('reminders',
    own(req, { pet_id: pid }),
    [['done', 'asc'], ['due_date', 'asc']])
  ok(res, rows.map(r => {
    const p = pub(r)
    return { ...p, done: p.done ? 1 : 0 }
  }))
}))

router.post('/pets/:id/reminders', handler(async (req, res) => {
  const { kind = 'other', title, due_date, cycle_days = null, note = '' } = req.body || {}
  if (!title || !String(title).trim()) return fail(res, 400, '请填写提醒标题')
  if (!due_date) return fail(res, 400, '请选择下次日期')
  const pid = toId(req.params.id)
  if (!(await getOwnedPet(req, pid))) return fail(res, 404, '找不到这只宠物')
  const id = nextId()
  await addDoc('reminders', {
    ...ownerField(req),
    id, pet_id: pid, kind, title: String(title).trim(),
    due_date, done: 0, done_at: null, cycle_days, note, created_at: nowIso(),
  })
  const row = await getOne('reminders', own(req, { id }))
  ok(res, pub(row))
}))

router.put('/reminders/:id', handler(async (req, res) => {
  const { kind, title, due_date, done, cycle_days, note } = req.body || {}
  const fields = { kind, title, due_date, cycle_days, note }
  const sets = {}
  for (const [k, v] of Object.entries(fields)) {
    if (v !== undefined) sets[k] = v === '' ? null : v
  }
  if (done !== undefined) {
    sets.done = done ? 1 : 0
    sets.done_at = done ? todayStr() : null
  }
  if (!Object.keys(sets).length) return fail(res, 400, '没有要改的字段')
  const rid = toId(req.params.id)
  const row0 = await getOne('reminders', own(req, { id: rid }))
  if (!row0) return fail(res, 404, '找不到这条提醒')
  await updateWhere('reminders', own(req, { id: rid }), sets)
  const row = await getOne('reminders', own(req, { id: rid }))
  if (!row) return fail(res, 404, '找不到这条提醒')
  ok(res, pub(row))
}))

router.delete('/reminders/:id', handler(async (req, res) => {
  await removeWhere('reminders', own(req, { id: toId(req.params.id) }))
  ok(res, { deleted: true })
}))

/* ---------------- 体重 ---------------- */

router.get('/pets/:id/weights', handler(async (req, res) => {
  const pid = toId(req.params.id)
  if (!(await getOwnedPet(req, pid))) return fail(res, 404, '找不到这只宠物')
  const rows = await getAll('weights',
    own(req, { pet_id: pid }),
    [['measured_at', 'asc']])
  ok(res, rows.map(w => {
    const p = pub(w)
    return { ...p, weight: Number(p.weight) }
  }))
}))

router.post('/pets/:id/weights', handler(async (req, res) => {
  const { weight, date, note = '' } = req.body || {}
  const w = Number(weight)
  if (!weight || !Number.isFinite(w) || w <= 0 || w > 200) return fail(res, 400, '请填写合理的体重')
  if (!date) return fail(res, 400, '请填写测量日期')
  const pid = toId(req.params.id)
  if (!(await getOwnedPet(req, pid))) return fail(res, 404, '找不到这只宠物')
  const id = nextId()
  await addDoc('weights', {
    ...ownerField(req),
    id, pet_id: pid, weight: w, measured_at: date, note, created_at: nowIso(),
  })
  // 同步更新宠物档案的当前体重
  await updateWhere('pets', own(req, { id: pid }), { weight: w, updated_at: nowIso() })
  const row = await getOne('weights', own(req, { id }))
  ok(res, pub(row))
}))

router.delete('/weights/:id', handler(async (req, res) => {
  await removeWhere('weights', own(req, { id: toId(req.params.id) }))
  ok(res, { deleted: true })
}))

/* ---------------- 就诊记录 ---------------- */

/** 就诊照片列表：新数据存 photo_urls 数组（最多 2 张），老数据只有 photo_url 单张，统一成数组 */
function visitPhotoUrls(v) {
  if (!v) return []
  if (Array.isArray(v.photo_urls) && v.photo_urls.length) return v.photo_urls.filter(Boolean)
  return v.photo_url ? [v.photo_url] : []
}

router.get('/pets/:id/visits', handler(async (req, res) => {
  const pid = toId(req.params.id)
  if (!(await getOwnedPet(req, pid))) return fail(res, 404, '找不到这只宠物')
  const rows = await getAll('visits',
    own(req, { pet_id: pid }),
    [['visit_date', 'desc']])
  ok(res, rows.map(v => {
    const p = pub(v)
    return { ...p, cost: p.cost == null ? null : Number(p.cost) }
  }))
}))

router.post('/pets/:id/visits', handler(async (req, res) => {
  const { visit_date, hospital = '', reason = '', diagnosis = '', cost = null, photo_url = '', photo_urls, note = '' } = req.body || {}
  if (!visit_date) return fail(res, 400, '请填写就诊日期')
  const pid = toId(req.params.id)
  if (!(await getOwnedPet(req, pid))) return fail(res, 404, '找不到这只宠物')
  // 照片最多 2 张：优先用 photo_urls 数组，老客户端只传 photo_url 单张也能存
  const urls = (Array.isArray(photo_urls) ? photo_urls : [photo_url])
    .filter(u => typeof u === 'string' && u)
    .slice(0, 2)
  const id = nextId()
  await addDoc('visits', {
    ...ownerField(req),
    id, pet_id: pid, visit_date, hospital, reason, diagnosis,
    cost, photo_url: urls[0] || '', photo_urls: urls, note, created_at: nowIso(),
  })
  const row = await getOne('visits', own(req, { id }))
  ok(res, pub(row))
}))

router.delete('/visits/:id', handler(async (req, res) => {
  // 删就诊记录时，药单照片文件也一起从云存储上删掉
  const vid = toId(req.params.id)
  const row = await getOne('visits', own(req, { id: vid }))
  await removeWhere('visits', own(req, { id: vid }))
  for (const url of visitPhotoUrls(row)) await deleteCloudFile(url)
  ok(res, { deleted: true })
}))

/* ---------------- 统计 ---------------- */

router.get('/pets/:id/stats', handler(async (req, res) => {
  const pid = toId(req.params.id)
  if (!(await getOwnedPet(req, pid))) return fail(res, 404, '找不到这只宠物')
  const days = Math.min(90, Math.max(1, toInt(req.query.days, 7)))
  const start = todayStr(-(days - 1))
  // 次数按实际打卡类型动态统计，不再写死 5 项，自定义类型也能进统计
  const inRange = await getAll('checkins',
    own(req, { pet_id: pid, checkin_date: command.gte(start) }),
    [['checkin_date', 'asc'], ['checkin_time', 'asc']])
  const counts = {}
  let total = 0
  for (const r of inRange) {
    counts[r.type] = (counts[r.type] || 0) + 1
    total += 1
  }
  // 连续打卡天数：从今天（若今天无打卡则从昨天）往前数
  const dayRows = await getAll('checkins', own(req, { pet_id: pid }), [['checkin_date', 'desc']], 400)
  const daySet = new Set(dayRows.map(r => fmtDate(r.checkin_date)))
  let streak = 0
  const today = todayStr()
  // 注意：云函数容器是 UTC 时区，这里用 Date.UTC 做日期减法，别用本地 getDate()
  const prevDay = (dstr) => {
    const [y, m, d] = dstr.split('-').map(Number)
    const pd = new Date(Date.UTC(y, m - 1, d) - 86400 * 1000)
    return `${pd.getUTCFullYear()}-${String(pd.getUTCMonth() + 1).padStart(2, '0')}-${String(pd.getUTCDate()).padStart(2, '0')}`
  }
  let cursor = today
  if (!daySet.has(cursor)) cursor = prevDay(cursor)
  while (daySet.has(cursor)) {
    streak++
    cursor = prevDay(cursor)
  }
  // 最近 30 天打卡明细（供统计页算本周 / 本月打卡天数）：
  // 注意和上面 counts 的 days 窗口分开取——days 默认 7 天，recent 固定要 30 天
  const start30 = todayStr(-30)
  const recentRows = await getAll('checkins',
    own(req, { pet_id: pid, checkin_date: command.gte(start30) }),
    [['checkin_date', 'asc'], ['checkin_time', 'asc']])
  const recent = recentRows
    .map(r => ({ id: r.id, type: r.type, date: fmtDate(r.checkin_date), time: String(r.checkin_time || '').slice(0, 5) }))
  const weights = await getAll('weights', own(req, { pet_id: pid }), [['measured_at', 'asc']])
  ok(res, {
    counts,
    total,
    streak,
    recent,
    weights: weights.map(w => ({ date: fmtDate(w.measured_at), weight: Number(w.weight) }))
  })
}))

/* ---------------- 用户（登录 / 资料） ----------------
 * 微信小程序里调用者的身份由 OPENID 决定（云函数入口从 getWXContext() 拿），
 * 所以「登录」不是账号密码，而是：
 *  1) 微信授权登录：把微信昵称 / 头像存进 users 集合（一次授权，之后直接用）；
 *  2) 手机号登录：用 getPhoneNumber 拿到的 code 找微信换手机号，绑到同一个 OPENID 上。
 * 两种方式最终都落到 users 集合里的一条记录（_openid 唯一），数据归属不变——
 * 宠物、打卡等业务数据本来就按 _openid 隔离，登录只是补一份「人」的资料。
 */

const USERS = 'users'

/** 手机号接口错误码 → 人话（微信侧错误码见 phonenumber.getPhoneNumber 文档） */
function phoneErrText(errCode, e) {
  const code = String(errCode || '')
  // 40002 / -501007：接口无权限；-6041xx：code 无效、过期或能力未开通
  if (code === '40002' || code === '-501007' || code === '-604101' || code === '-604100') {
    return '手机号授权没成功。先重新点一次「手机号一键登录」；如果反复失败，多半是这个小程序还没开通「手机号快速验证」能力——需要企业/组织主体并在小程序后台「设置 → 服务内容声明」里开通'
  }
  if (code === '40001') return '手机号凭证已失效，请重新点一次'
  if (code === '-1' || code === '45009') return '微信侧系统繁忙，稍后再试'
  return (e && (e.errMsg || e.message)) || '手机号获取失败，请稍后再试'
}

/** 当前调用者的用户档案（没有就 null） */
async function currentUser(req) {
  if (!req.openid) return null
  return getOne(USERS, { _openid: req.openid })
}

/** 返回给前端的用户信息：手机号脱敏，只给本人看的字段 */
function publicUser(u) {
  if (!u) return null
  const phone = u.phone || ''
  return {
    nick_name: u.nick_name || '',
    avatar_url: u.avatar_url || '',
    phone,
    // 脱敏后展示用（138****8000），完整号码只在「绑定成功」那一次返回里给
    phone_masked: phone && phone.length >= 7 ? phone.slice(0, 3) + '****' + phone.slice(-4) : phone,
    login_type: u.login_type || '',
    created_at: u.created_at || null,
    updated_at: u.updated_at || null,
  }
}

/** 写 / 更新当前用户的档案；data 里只更新有值的字段 */
async function upsertUser(req, data) {
  const now = nowIso()
  const exist = await currentUser(req)
  if (exist) {
    const patch = { ...data, updated_at: now }
    await updateWhere(USERS, { _openid: req.openid }, patch)
    return { ...exist, ...patch }
  }
  const doc = {
    ...nextIdFields(),
    ...data,
    created_at: now,
    updated_at: now,
    ...ownerField(req),
  }
  await addDoc(USERS, doc)
  return doc
}

/** users 表也给一条业务数字 id，和别的集合保持一致（方便以后按 id 查） */
function nextIdFields() {
  return { id: nextId() }
}

/** 查询当前用户：没登录过返回 loggedIn:false，但 openid 照样给（前端导数据要用） */
router.get('/user/profile', handler(async (req, res) => {
  const u = await currentUser(req)
  ok(res, {
    loggedIn: !!u,
    openid: req.openid || null,
    user: publicUser(u),
  })
}))

/** 微信授权登录：保存昵称 / 头像（前端用 chooseAvatar + nickname 输入框拿到的） */
router.put('/user/profile', handler(async (req, res) => {
  if (!req.openid) return fail(res, 401, '只能在微信小程序里登录', { code: 'NO_OPENID' })
  const body = req.body || {}
  const nick = String(body.nick_name || '').trim()
  const avatar = String(body.avatar_url || '').trim()
  if (!nick && !avatar) return fail(res, 400, '请先选择头像或填写昵称')
  if (nick.length > 20) return fail(res, 400, '昵称最多 20 个字')
  const data = { login_type: 'wechat' }
  if (nick) data.nick_name = nick
  if (avatar) data.avatar_url = avatar
  const u = await upsertUser(req, data)
  ok(res, { loggedIn: true, openid: req.openid, user: publicUser(u) })
}))

/** 手机号登录：前端 button open-type="getPhoneNumber" 拿到的 code 换手机号 */
router.post('/user/phone', handler(async (req, res) => {
  if (!req.openid) return fail(res, 401, '只能在微信小程序里登录', { code: 'NO_OPENID' })
  const code = String((req.body || {}).code || '').trim()
  if (!code) return fail(res, 400, '缺少手机号凭证（code），请重新点一次授权按钮')

  let info = null
  try {
    const r = await cloud.openapi.phonenumber.getPhoneNumber({ code })
    if (r && r.errCode) {
      return fail(res, 400, phoneErrText(r.errCode, r), { code: 'PHONE_FAILED', errCode: r.errCode })
    }
    info = (r && r.phoneInfo) || null
  } catch (e) {
    return fail(res, 400, phoneErrText(e && (e.errCode || e.code), e), { code: 'PHONE_FAILED', errCode: e && (e.errCode || e.code) })
  }

  const phone = (info && (info.purePhoneNumber || info.phoneNumber)) || ''
  if (!phone) return fail(res, 400, '没拿到手机号，请重新授权一次', { code: 'PHONE_FAILED' })
  if (phone.length !== 11) return fail(res, 400, '目前只支持中国大陆 11 位手机号', { code: 'PHONE_UNSUPPORTED' })

  const u = await upsertUser(req, { phone, login_type: 'phone' })
  ok(res, { loggedIn: true, openid: req.openid, user: publicUser(u) })
}))

/** 退出登录：只清本机（前端做），后端留着记录；这里给个语义化的空接口备用 */
router.post('/user/logout', handler(async (req, res) => {
  ok(res, { loggedOut: true })
}))

module.exports = router
