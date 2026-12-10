/**
 * 云函数入口：把小程序的 callFunction 调用翻译成 Express 能处理的 HTTP 事件，
 * 再用 serverless-http 跑整套 Express 应用（./app.js）。
 *
 * 前端每次调云函数都传 { path, method, body, query }：
 *   path   如 '/api/pets/1/checkins?date=2026-12-10'（query 串也可以单独传 query 字段）
 *   method 如 'GET' / 'POST' / 'PUT' / 'DELETE'
 *   body   POST/PUT 的 JSON 体（头像/照片是 { base64, mimetype, filename }）
 *   query  可选，query 参数对象（不传就从 path 里拆）
 * 这里把它们拼成 serverless-http 认的事件形状（AWS API Gateway v1 风格），
 * 再把返回的 body 从字符串解析回对象，前端按 { statusCode, body } 拆包，
 * 和原来 uni.request 的 res.statusCode / res.data 是一套用法。
 *
 * 超时：云函数默认 5 秒超时，图片上传 + 冷启动可能超，见 config.json（已调到 20 秒）。
 */
const serverless = require('serverless-http')
const app = require('./app')
const { cloud } = require('./db')

const handler = serverless(app)

/** 取调用者的微信 OPENID：云函数里 getWXContext() 直接给，不用用户登录；
 *  拿不到时（本地冒烟测试、非微信环境调用）返回 null，走开发模式（不过滤），
 *  不要抛错。注意 db.js 里 cloud.init 时开了 traceUser，OPENID 才可靠。 */
function currentOpenid() {
  try {
    const ctx = cloud.getWXContext()
    return (ctx && ctx.OPENID) || null
  } catch (e) {
    return null
  }
}

exports.main = async (event = {}) => {
  const openid = currentOpenid()
  const rawPath = event.path || '/'
  const [pathname, queryString] = String(rawPath).split('?')
  const query = { ...(event.query || {}) }
  if (queryString) {
    for (const kv of queryString.split('&')) {
      if (!kv) continue
      const [k, v] = kv.split('=')
      query[decodeURIComponent(k)] = decodeURIComponent(v || '')
    }
  }
  const body = event.body === undefined || event.body === null
    ? null
    : (typeof event.body === 'string' ? event.body : JSON.stringify(event.body))

  const res = await handler({
    httpMethod: String(event.method || 'GET').toUpperCase(),
    path: pathname.startsWith('/') ? pathname : '/' + pathname,
    // OPENID 经这个请求头传给 Express（app.js 里读出来挂到 req.openid 上）：
    // 小程序端调 callFunction 只传 { path, method, body }，这个头是服务端现拼的，
    // 客户端伪造不了；本地 server/index.js 不设这个头，req.openid 为 null，走开发模式。
    headers: { 'content-type': 'application/json', 'x-wx-openid': openid || '' },
    queryStringParameters: Object.keys(query).length ? query : null,
    multiValueQueryStringParameters: null,
    body,
    isBase64Encoded: false,
  })

  let parsed = res.body
  try { parsed = JSON.parse(res.body) } catch (e) { /* 非 JSON 原样回 */ }
  return { statusCode: res.statusCode, headers: res.headers || {}, body: parsed }
}
