/**
 * 萌宠初养成后端（Express 应用本体，云开发版）。
 *
 * 本文件是原来 server/index.js 搬进云函数后的版本：同一份代码既跑在云函数里，
 * 也被 server/index.js 引用、在本地跑起来供小程序本地模式调试。
 * 和原来比，变的只有三处：
 *   - 数据库从 MySQL 换成云数据库（见 ./db.js）；
 *   - 图片不再写 server/uploads/ 磁盘（云函数目录只读），
 *     multer 改内存接收，再由 ./storage.js 传到云存储；
 *   - 不再托管 /uploads 静态目录、不再 app.listen（监听由 server/index.js 做，
 *     云函数里由 ./index.js 用 serverless-http 驱动）。
 *
 * 接口一览见 README.md，路径、参数、返回格式和原来完全一致。
 */
const express = require('express')
const cors = require('cors')
const multer = require('multer')
const { isDbAvailable, isCloudReady } = require('./db')
const { uploadBuffer, extractImage } = require('./storage')
const apiRoutes = require('./routes')

const app = express()

app.use(cors())
// 云函数调用走 JSON（头像/照片以 base64 放在 body 里传）：
// 2MB 图片转 base64 约 2.7MB，5MB 照片约 6.7MB，限额放宽到 8MB；
// 真正的大小上限还是云函数调用本身的 5MB，见 routes.js 和前端 api.js。
app.use(express.json({ limit: '8mb' }))

// 调用者身份：云函数入口（index.js）把 getWXContext().OPENID 放进
// x-wx-openid 请求头，这里读出来挂到 req.openid 上，routes.js 按它过滤数据。
// 本地 server/index.js 不设这个头，req.openid 为 null，走开发模式（不过滤）。
app.use((req, res, next) => {
  const oid = req.headers['x-wx-openid']
  req.openid = (typeof oid === 'string' && oid) ? oid : null
  next()
})

// 就诊照片上传：内存接收（云函数磁盘只读，不写磁盘），只收图片、单张 ≤ 5MB
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (/^image\//.test(file.mimetype)) cb(null, true)
    else cb(new Error('只支持上传图片'))
  }
})

app.get('/health', async (req, res) => {
  const dbOk = await isDbAvailable()
  res.json({ status: 'ok', db: dbOk ? 'connected' : 'unavailable' })
})

/** 就诊照片上传：POST /api/upload，返回 { url: 'cloud://...' }。
 *  两种来源：本地模式用表单字段 photo（multipart，multer 内存接收），
 *  云开发模式用 JSON body { base64, mimetype, filename }（callFunction 传过来的）。 */
app.post('/api/upload', (req, res, next) => {
  upload.single('photo')(req, res, (err) => {
    if (err) {
      return res.status(400).json({
        ok: false,
        message: err.code === 'LIMIT_FILE_SIZE' ? '图片太大了（超过 5MB），请换张小一点的' : (err.message || '上传失败'),
      })
    }
    next()
  })
}, async (req, res, next) => {
  try {
    // 图片上传不走数据库，但同样需要云凭证；没配好时直接 503，别走到 SDK 里去
    if (!isCloudReady()) {
      return res.status(503).json({ ok: false, message: '云存储未配置：请检查云开发环境与密钥配置', code: 'DB_UNAVAILABLE' })
    }
    let img
    try {
      img = extractImage(req)
    } catch (e) {
      return res.status(400).json({ ok: false, message: e.message || '上传失败' })
    }
    if (!img) return res.status(400).json({ ok: false, message: '没有收到图片' })
    if (img.buffer.length > 5 * 1024 * 1024) {
      return res.status(400).json({ ok: false, message: '图片太大了（超过 5MB），请换张小一点的' })
    }
    const ext = ({ 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' })[img.mimetype] || '.jpg'
    const name = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`
    const fileID = await uploadBuffer(img.buffer, `photos/${name}`)
    res.json({ ok: true, data: { url: fileID } })
  } catch (e) {
    next(e)
  }
})

app.use('/api', apiRoutes)

// 404
app.use((req, res) => {
  res.status(404).json({ ok: false, message: '接口不存在：' + req.path })
})

// 统一错误处理
app.use((err, req, res, next) => {
  console.error(err)
  res.status(500).json({ ok: false, message: err.message || '服务器内部错误' })
})

module.exports = app
