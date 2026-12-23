/**
 * 登录状态的本地标记（只影响展示，不影响数据归属）。
 *
 * 为什么需要它：登录资料存在云数据库 users 集合里，按 OPENID 唯一。
 * 用户点了「先不登录，直接使用」或「退出登录」之后，服务端那条记录还在，
 * 但如果直接读服务端，页面又会显示成已登录——所以本机要留一个「访客」标记：
 *   - 有标记：不展示昵称头像手机号，用户卡显示「点这里登录」
 *   - 没标记：正常读服务端资料
 * 再次登录成功时清掉标记。
 */
const GUEST_KEY = 'userGuest'

/** 是否是「访客」状态（用户明确跳过登录 / 退出登录过） */
export function isGuest() {
  try {
    return uni.getStorageSync(GUEST_KEY) === 1
  } catch (e) {
    return false
  }
}

/** 设置访客状态；退出登录时顺手清掉本机缓存的昵称头像 */
export function setGuest(on) {
  try {
    if (on) uni.setStorageSync(GUEST_KEY, 1)
    else uni.removeStorageSync(GUEST_KEY)
  } catch (e) { /* storage 不可用就当没设置 */ }
}
