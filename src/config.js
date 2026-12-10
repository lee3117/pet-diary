/**
 * 全局配置
 *
 * 数据模式（DATA_MODE）：'cloud'（微信云开发，默认）或 'local'（本地 Node 后端）。
 *
 * 云开发模式（默认）：
 *   小程序调 cloudfunctions/api 云函数（wx.cloud.callFunction），
 *   数据库是云数据库、图片走云存储，不用配域名、不用备案。
 *   云函数没上传部署时调接口会失败，前端自动降级为本地演示数据（见 store.js）。
 *
 * 本地模式（开发用）：
 *   走自建 Node.js 后端（server/ 目录，默认端口 3000），
 *   后端本身也是连云数据库（不是本地 MySQL 了），
 *   跑之前先在 server/.env 配好 CLOUD_ENV_ID 和腾讯云 API 密钥，见 README。
 *
 * 真机预览：
 *   云开发模式不用改地址，真机直接调云函数；
 *   本地模式才需要把 API_BASE_URL 改成电脑的局域网 IP
 *   （例如 http://192.168.1.10:3000），并在开发者工具“详情 → 本地设置”里
 *   勾选“不校验合法域名”。
 *
 * 后端连不上时，前端会自动降级为本地演示数据（页面照常显示，
 * 顶部会出现“演示数据”提示），不影响先看 UI 效果。
 */

/** 数据模式：'cloud'（微信云开发，默认）或 'local'（本地 Node 后端） */
export const DATA_MODE = 'cloud'

/** 微信云开发环境 ID（开发者工具 → 云开发控制台左上角） */
export const CLOUD_ENV_ID = 'cloud1-d6g7htxf10d1eb4f0'

/** 云函数名：cloudfunctions/api/ */
export const CLOUD_FUNCTION_NAME = 'api'

/** 本地后端地址（DATA_MODE='local' 时用；云开发模式不用它） */
export const API_BASE_URL = 'http://localhost:3000'

/** 默认主人名：打卡时记“谁喂的”，用于多人合养防重喂 */
export const DEFAULT_FEEDER = '我'
