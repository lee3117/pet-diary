/**
 * 数据库连接池（mysql2/promise）。
 *
 * 连接信息全部来自环境变量（server/.env），不要把密码写进代码。
 * 数据库没配好 / 连不上时，pool 为 null，路由层会返回 503，
 * 但服务本身照常启动，GET /health 会如实报告 db: 'unavailable'。
 */
require('dotenv').config()
const mysql = require('mysql2/promise')

let pool = null

if (process.env.DB_HOST && process.env.DB_USER && process.env.DB_NAME) {
  pool = mysql.createPool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    // 本地开发：连接超时短一点，数据库没起时报错更快
    connectTimeout: 5000,
    // MySQL 8 默认用 caching_sha2_password 认证，驱动要在无 TLS 的连接上
    // 取服务器的 RSA 公钥，默认是不允许的，会报
    // “Server requested authentication using caching_sha2_password …”
    // 本项目只连本机 localhost 开发数据库，开这一项即可；不要对公网数据库开。
    allowPublicKeyRetrieval: true
  })
}

/** 最近一次探测结果缓存 5 秒，避免每个请求都 SELECT 1 */
let lastCheck = 0
let lastOk = false

async function isDbAvailable() {
  const now = Date.now()
  if (now - lastCheck < 5000) return lastOk
  lastCheck = now
  if (!pool) {
    lastOk = false
    return false
  }
  try {
    await pool.query('SELECT 1')
    lastOk = true
  } catch (e) {
    lastOk = false
  }
  return lastOk
}

/**
 * 执行 SQL。数据库不可用时抛 DB_UNAVAILABLE 错误，路由层统一转 503。
 */
async function query(sql, params = []) {
  if (!pool) {
    const err = new Error('数据库未配置：请按 server/.env.example 配好 server/.env 并导入 schema.sql')
    err.code = 'DB_UNAVAILABLE'
    throw err
  }
  try {
    const [rows] = await pool.query(sql, params)
    return rows
  } catch (e) {
    if (e.code === 'ECONNREFUSED' || e.code === 'ER_ACCESS_DENIED_ERROR' || e.code === 'ENOTFOUND' || e.code === 'ER_BAD_DB_ERROR' || e.code === 'PROTOCOL_CONNECTION_LOST') {
      const err = new Error('数据库连接失败：' + e.message)
      err.code = 'DB_UNAVAILABLE'
      throw err
    }
    throw e
  }
}

module.exports = { query, isDbAvailable }
