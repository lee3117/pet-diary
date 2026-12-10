/**
 * 云存储（头像、就诊照片）。
 *
 * 原来 multer 写 server/uploads/ 磁盘的做法在云函数里不可用（云函数目录只读），
 * 现在图片只在内存里过一手（multer 内存存储 / JSON body 里的 base64），
 * 再用 wx-server-sdk 传到云存储，返回 cloud:// fileID；前端 <image> 可以直接用它。
 * 换头像 / 删宠物 / 删就诊记录时，旧文件也从云存储里一起删掉。
 */
const { cloud } = require('./db')
require('./db') // 保证 cloud.init 已执行（db.js 里做初始化）

/** 只认 cloud:// 开头的云存储地址，其他（/uploads/ 旧地址、外链）不动 */
function isCloudFile(url) {
  return typeof url === 'string' && url.startsWith('cloud://')
}

/** 把内存里的图片传到云存储，返回 cloud:// fileID */
async function uploadBuffer(buffer, cloudPath) {
  const res = await cloud.uploadFile({
    cloudPath,
    fileContent: buffer,
  })
  return res.fileID
}

/** 删一个云存储文件（旧头像 / 就诊照片都用它；文件不存在 / 删失败都静默跳过） */
async function deleteCloudFile(url) {
  if (!isCloudFile(url)) return
  try {
    await cloud.deleteFile({ fileList: [url] })
  } catch (e) { /* 文件可能已被删了，不报错 */ }
}

/** 从一次上传请求里取图片内容：
 *  - 本地模式：multer 内存存储解析出的 req.file.buffer；
 *  - 云开发模式：JSON body 里的 { base64, mimetype, filename }（callFunction 传过来的）。
 *  返回 { buffer, mimetype }，没收到图片返回 null，类型不对抛错。 */
function extractImage(req) {
  if (req.file && req.file.buffer) {
    return { buffer: req.file.buffer, mimetype: req.file.mimetype }
  }
  const b = req.body || {}
  if (b.base64) {
    const mimetype = b.mimetype || 'image/jpeg'
    if (!/^image\//.test(mimetype)) throw new Error('只支持上传图片')
    return { buffer: Buffer.from(b.base64, 'base64'), mimetype }
  }
  return null
}

module.exports = { isCloudFile, uploadBuffer, deleteCloudFile, extractImage }
