/**
 * 云数据库访问层（wx-server-sdk database API）。
 *
 * 本文件是原来 server/db.js（MySQL 连接池）的云开发版：
 * 同一个文件既跑在云函数里，也跑在本地 server/index.js 启动的后端里——
 *   - 云函数里：cloud.init 走 DYNAMIC_CURRENT_ENV（函数所在的环境），不用配密钥；
 *   - 本地跑时：server/.env 提供 CLOUD_ENV_ID + 腾讯云 API 密钥对
 *     （TENCENTCLOUD_SECRETID / TENCENTCLOUD_SECRETKEY，见 server/.env.example），
 *     wx-server-sdk 用密钥直连云数据库。本地没配密钥时数据库报不可用，
 *     路由层统一返回 503（DB_UNAVAILABLE），前端降级演示模式，和原来 MySQL
 *     没配好时的行为一致。
 *
 * 集合：pets、checkins、checkin_types、weights、reminders、visits（6 个）。
 * 文档里除了云数据库自带的 _id/_openid，还有一个数字 id 字段：
 *   - 和原来 MySQL 的自增 id 一样是数字，前端不用改（dbId、pet.id 都是数字）；
 *   - 迁移过来的老数据 id 是 1、2、3……，新 id 用毫秒时间戳 + 进程内序号拼成
 *     （< 2^53），不会和老 id 撞上；
 *   - _id/_openid 只在内部用，返回给前端前由 routes.js 的 pub() 去掉。
 *
 * 多用户隔离（OPENID）：云函数里 wx-server-sdk 写库不会自动填 _openid，
 * 所以 routes.js 里所有新增都显式写 _openid、所有查询都按 _openid 过滤
 * （见 routes.js 的 own()/ownerField()）。没拿到 OPENID 时（本地开发 /
 * 冒烟测试）不过滤，和原来行为一致；没有 _openid 的老记录（演示数据）在
 * 云模式下对谁都不可见，导入数据时要先填 _openid（见 scripts/migrate-mysql-to-cloud.js）。
 *
 * 日期统一存字符串：yyyy-MM-dd（日期）、HH:mm（打卡时间），
 * 和原来一样，字符串比较就是日期比较，前端 dstr() 也不用改。
 * created_at / updated_at 存 ISO 字符串，前端不用，只作记录。
 */
const cloud = require('wx-server-sdk')

let db = null
let dbInitError = null

// 凭证从哪来，决定了能不能初始化——这里必须先判断，绝不能无条件 init：
// wx-server-sdk 在没有密钥时，不会在数据库调用里 reject，而是直接抛一个
// 未捕获异常把进程崩掉（实测：云电脑上无凭证调 Query.get() 会让 Node 退出）。
// 所以：没拿到可用凭证时干脆不初始化，db 保持 null，路由层返回 503，
// 前端降级演示模式，和原来 MySQL 没配好时的行为一致。
const secretId = process.env.TENCENTCLOUD_SECRETID
const secretKey = process.env.TENCENTCLOUD_SECRETKEY
// 腾讯云 API 密钥的 SecretId 一定以 AKID 开头；.env.example 里的占位文案不算
const hasLocalKeys = !!secretId && /^AKID/.test(secretId) && !!secretKey
// 云函数（SCF）运行时自带临时凭证和这些环境变量
const inCloudFunction = !!(
  process.env.TENCENTCLOUD_SECRETID ||
  process.env.SCF_NAMESPACE ||
  process.env.SCF_FUNCTIONNAME ||
  process.env.TCB_ENV
)

try {
  if (process.env.CLOUD_ENV_ID && hasLocalKeys) {
    // 本地跑后端：用 .env 里的环境 ID + 密钥直连云数据库
    cloud.init({
      env: process.env.CLOUD_ENV_ID,
      secretId,
      secretKey,
      traceUser: true,
    })
    db = cloud.database()
  } else if (inCloudFunction) {
    // 云函数里：动态取函数所在的环境，凭证由运行时注入
    cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV, traceUser: true })
    db = cloud.database()
  } else {
    console.error('[db] 云数据库未配置：本地开发请在 server/.env 配 CLOUD_ENV_ID + 腾讯云 API 密钥（见 server/.env.example）')
  }
} catch (e) {
  dbInitError = e
  console.error('[db] 云开发初始化失败：', e && e.message)
}

/** 云数据库的查询指令（_.gte / _.neq 等），routes.js 拼 where 条件时用。
 *  注意用 Proxy 包一层：拼 filter 的时候 db 可能还没初始化（没配凭证），
 *  直接读 db.command 会报 TypeError（走 500）；这里没初始化时抛 DB_UNAVAILABLE，
 *  路由层转 503，前端降级演示模式。 */
const command = new Proxy({}, {
  get(_t, prop) {
    if (!db) {
      const err = new Error('云数据库未初始化：请检查 CLOUD_ENV_ID / 腾讯云 API 密钥配置')
      err.code = 'DB_UNAVAILABLE'
      throw err
    }
    return db.command[prop]
  },
})

/** 数据库没初始化时，路由层把它转成 503（DB_UNAVAILABLE） */
function assertDb() {
  if (!db) {
    const err = new Error(
      dbInitError
        ? '云数据库未初始化：' + (dbInitError.message || dbInitError)
        : '云数据库未初始化：请检查 CLOUD_ENV_ID / 腾讯云 API 密钥配置'
    )
    err.code = 'DB_UNAVAILABLE'
    throw err
  }
}

/** 把云数据库的报错翻译一下：连接 / 权限 / 集合还没建，都算“数据库不可用”，
 *  路由层统一转 503，前端降级演示模式；其他报错原样抛（走 500）。 */
function toDbError(e) {
  const msg = String((e && e.message) || e || '')
  if (
    e && (e.code === 'DB_UNAVAILABLE' ||
      /SECRET|secret|auth|AUTH|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|timeout|permission|PERMISSION|COLLECTION_NOT_EXIST|collection.*not.*exist|DATABASE_COLLECTION_NOT_EXIST/i.test(msg))
  ) {
    const err = new Error('云数据库不可用：' + msg)
    err.code = 'DB_UNAVAILABLE'
    return err
  }
  return e
}

async function run(fn) {
  assertDb()
  try {
    return await fn()
  } catch (e) {
    throw toDbError(e)
  }
}

/** 分页取完一个查询的全部记录（云数据库单次最多取 1000 条）；
 *  orders 如 [['sort_order', 'asc'], ['id', 'asc']]；maxDocs 到量就停。 */
async function getAll(name, filter = {}, orders = [], maxDocs = Infinity) {
  return run(async () => {
    const out = []
    const PAGE = 1000
    let skip = 0
    for (;;) {
      let q = db.collection(name).where(filter)
      for (const [field, dir] of orders) q = q.orderBy(field, dir)
      const res = await q.limit(Math.min(PAGE, maxDocs - out.length)).skip(skip).get()
      const list = res.data || []
      out.push(...list)
      if (list.length < PAGE || out.length >= maxDocs) break
      skip += PAGE
    }
    return out
  })
}

/** 取符合条件的第 1 条（可带排序，如打卡去重查当天最早的一条） */
async function getOne(name, filter, orders = []) {
  return run(async () => {
    let q = db.collection(name).where(filter)
    for (const [field, dir] of orders) q = q.orderBy(field, dir)
    const res = await q.limit(1).get()
    return (res.data && res.data[0]) || null
  })
}

async function countWhere(name, filter) {
  return run(async () => {
    const res = await db.collection(name).where(filter).count()
    return res.total || 0
  })
}

/** 新增一条，返回新文档的云 _id（业务数字 id 由调用方先用 nextId() 生成好放进 data） */
async function addDoc(name, data) {
  return run(async () => {
    const res = await db.collection(name).add({ data })
    return res._id
  })
}

async function updateWhere(name, filter, data) {
  return run(async () => {
    await db.collection(name).where(filter).update({ data })
  })
}

async function removeWhere(name, filter) {
  return run(async () => {
    await db.collection(name).where(filter).remove()
  })
}

let lastTs = 0
let seq = 0
/** 生成业务数字 id：毫秒时间戳 + 进程内序号（< 2^53），
 *  同一毫秒内连续调用也不会重复；迁移来的老数据 id 是 1、2、3……不会撞。 */
function nextId() {
  const now = Date.now()
  if (now === lastTs) seq += 1
  else { lastTs = now; seq = 0 }
  return now * 1000 + seq
}

/** 云开发 SDK 是否已初始化（有可用凭证）。图片上传不走数据库，
 *  也要用它先拦一道：没凭证时调 cloud.uploadFile 同样会抛未捕获异常。 */
function isCloudReady() {
  return !!db
}

/** 最近一次探测结果缓存 5 秒，避免每个请求都探一次 */
let lastCheck = 0
let lastOk = false

async function isDbAvailable() {
  const now = Date.now()
  if (now - lastCheck < 5000) return lastOk
  lastCheck = now
  if (!db) {
    lastOk = false
    return false
  }
  try {
    await db.collection('pets').limit(1).get()
    lastOk = true
  } catch (e) {
    lastOk = false
  }
  return lastOk
}

/** 云函数容器是 UTC 时间；小程序的日期都是北京时间（yyyy-MM-dd），
 *  统计、连续打卡天数、完成日期都按 +8 时区算，和原来 MySQL 的 CURDATE() 一致。 */
function todayStr(offsetDays = 0) {
  const d = new Date(Date.now() + 8 * 3600 * 1000 + offsetDays * 86400 * 1000)
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`
}

/** 日期统一格式化为 yyyy-MM-dd：字符串直接截，Date 按 +8 时区算 */
function fmtDate(v) {
  if (!v) return ''
  if (typeof v === 'string') return v.slice(0, 10)
  const d = v instanceof Date ? v : new Date(v)
  if (isNaN(d)) return ''
  const bj = new Date(d.getTime() + 8 * 3600 * 1000)
  return `${bj.getUTCFullYear()}-${String(bj.getUTCMonth() + 1).padStart(2, '0')}-${String(bj.getUTCDate()).padStart(2, '0')}`
}

function nowIso() {
  return new Date().toISOString()
}

module.exports = {
  cloud,
  command,
  getAll,
  getOne,
  countWhere,
  addDoc,
  updateWhere,
  removeWhere,
  nextId,
  isDbAvailable,
  isCloudReady,
  todayStr,
  fmtDate,
  nowIso,
}
