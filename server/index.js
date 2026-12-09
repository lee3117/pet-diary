/**
 * 宠记后端：Node.js + Express + MySQL
 *
 * 启动：npm install && npm start（默认端口 3000）
 * 健康检查：GET /health -> { status: 'ok', db: 'connected' | 'unavailable' }
 * 数据库没配好 / 连不上时服务照常启动，/api/* 返回 503（code: DB_UNAVAILABLE），
 * 前端会降级为本地演示数据，不影响先看 UI。
 */
require('dotenv').config()
const express = require('express')
const cors = require('cors')
const multer = require('multer')
const path = require('path')
const fs = require('fs')
const { isDbAvailable } = require('./db')
const apiRoutes = require('./routes')

const app = express()
const PORT = Number(process.env.PORT || 3000)

app.use(cors())
app.use(express.json({ limit: '1mb' }))

// 就诊照片静态访问：/uploads/xxx.jpg
const uploadDir = path.join(__dirname, 'uploads')
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true })
app.use('/uploads', express.static(uploadDir))

// 图片上传：仅图片，单张 ≤ 5MB
const upload = multer({
  dest: uploadDir,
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

app.post('/api/upload', upload.single('photo'), (req, res) => {
  if (!req.file) return res.status(400).json({ ok: false, message: '没有收到图片' })
  const ext = path.extname(req.file.originalname || '').toLowerCase() || '.jpg'
  const name = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`
  fs.renameSync(req.file.path, path.join(uploadDir, name))
  res.json({ ok: true, data: { url: `/uploads/${name}` } })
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

app.listen(PORT, () => {
  console.log(`宠记后端已启动：http://localhost:${PORT}`)
  console.log(`健康检查：curl http://localhost:${PORT}/health`)
})
