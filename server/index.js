/**
 * 萌宠初养成后端 · 本地开发入口。
 *
 * Express 应用本体已经搬到 cloudfunctions/api/（云函数和本地共用同一份代码，
 * 数据库是云数据库、图片走云存储），这里只是本地启动器：
 * 读 server/.env（CLOUD_ENV_ID + 腾讯云 API 密钥），把应用跑在
 * http://localhost:3000，供小程序本地模式（src/config.js DATA_MODE='local'）调试。
 *
 * 本地跑之前：先在 cloudfunctions/api/ 里装好依赖（npm install），
 * 再在 server/ 里装 dotenv（npm install），最后 npm start。
 * 没配密钥时数据库报不可用，接口返回 503，前端降级演示模式，和原来一样。
 */
require('dotenv').config({ path: require('path').join(__dirname, '.env') })
const app = require('../cloudfunctions/api/app')

const PORT = Number(process.env.PORT || 3000)

app.listen(PORT, () => {
  console.log(`萌宠初养成后端（云数据库）已启动：http://localhost:${PORT}`)
  console.log(`健康检查：curl http://localhost:${PORT}/health`)
})
