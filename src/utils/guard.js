/**
 * 登录守卫：未登录只能查看，任何「添加 / 修改 / 删除」都要先登录。
 *
 * 三个层面配合：
 *  1. 页面入口（点「添加」「记一笔」「记录体重」等）先调 requireLogin()，没登录直接跳登录页（不弹窗）；
 *  2. 数据层 store.js 的所有写函数里再兜一道（防止漏掉的入口 / 会话中途失效）；
 *  3. 云函数路由层对写请求做最终校验（没登录直接 403 LOGIN_REQUIRED，绕不过去）。
 *
 * 登录态判定：本机没打「访客」标记（见 auth.js）+ 云数据库 users 里有当前 OPENID 的资料。
 * 资料查询结果缓存 15 秒，避免每点一次都请求一遍；登录 / 退出 / 跳过登录时调 clearLoginCache()。
 */
import { isGuest } from './auth.js'
import { getUserProfile } from './api.js'

const TTL = 15000
let cache = null // { loggedIn, at }

export function clearLoginCache() {
  cache = null
}

export function rememberLogin(loggedIn) {
  cache = { loggedIn: !!loggedIn, at: Date.now() }
}

/** 当前是否已登录（同步结果为缓存值，可能过期；判断请用 isLoggedIn） */
export function cachedLoggedIn() {
  return !!(cache && cache.loggedIn)
}

/** 查询登录态：访客标记直接算未登录；否则看缓存 / 问云端 */
export async function isLoggedIn() {
  if (isGuest()) return false
  if (cache && Date.now() - cache.at < TTL) return cache.loggedIn
  try {
    const r = await getUserProfile()
    const v = !!(r && r.loggedIn)
    cache = { loggedIn: v, at: Date.now() }
    return v
  } catch (e) {
    // 云端暂时连不上：有缓存就沿用上次结果，没有就当未登录（写入也会被后端拒绝）
    return cache ? cache.loggedIn : false
  }
}

/** 直接跳登录页（不弹提示框） */
export function goLogin() {
  uni.navigateTo({ url: '/pages/login/login' })
}

/** 已登录返回 true；未登录直接跳登录页并返回 false（页面入口 / 数据层都用它） */
export async function requireLogin() {
  if (await isLoggedIn()) return true
  goLogin()
  return false
}

/** 数据层兜底用：返回带标记的错误，页面 catch 里看到 silent 就不再重复提示 */
export function loginRequiredError() {
  const e = new Error('请先登录后再操作')
  e.code = 'LOGIN_REQUIRED'
  e.silent = true
  return e
}
