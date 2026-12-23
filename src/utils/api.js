/**
 * API 层：统一调后端 REST 接口。
 *
 * 两种模式（src/config.js 的 DATA_MODE 切换，默认云开发）：
 * - cloud：wx.cloud.callFunction 调 cloudfunctions/api 云函数，
 *   云函数里跑同一套 Express 应用；数据库是云数据库、图片走云存储。
 * - local：uni.request 调自建 Node 后端（localhost:3000，见 server/），
 *   后端本身也是连云数据库（不是本地 MySQL 了）。
 * 两种模式接口的路径、参数、返回格式完全一致，页面代码不用区分。
 *
 * 约定：
 * - 成功：后端返回 { ok: true, data } 或 { ok: true, ... }，这里直接返回 data 部分
 * - 失败：reject 一个 Error，message 为后端 message 或网络错误说明；
 *   409（重复打卡）时 error.code === 'ALREADY_CHECKED_IN'，
 *   error.existing 为当天已有的那条打卡记录。
 */
import { API_BASE_URL, DATA_MODE, CLOUD_ENV_ID, CLOUD_FUNCTION_NAME } from '@/config.js'
import { normalizeCheckinType } from '@/data/checkin-types.js'

/** 后端返回的日期统一归一化为 yyyy-MM-dd（DATE 序列化成 ISO 串时截前 10 位） */
function dstr(v) {
  return v ? String(v).slice(0, 10) : v
}
/** 打卡行：checkin_date/checkin_time -> date/time（前端统一用这两个字段） */
function normCheckin(c) {
  return c ? { ...c, date: dstr(c.checkin_date || c.date), time: (c.checkin_time || c.time || '').slice(0, 5) } : c
}
function normPet(p) {
  return p ? { ...p, birthday: dstr(p.birthday) } : p
}
function normReminder(r) {
  return r ? { ...r, due_date: dstr(r.due_date), done_at: dstr(r.done_at) } : r
}
function normWeight(w) {
  return w ? { ...w, date: dstr(w.measured_at || w.date), weight: Number(w.weight) } : w
}
function normVisit(v) {
  return v ? { ...v, visit_date: dstr(v.visit_date) } : v
}

/* ---------------- 两种调用方式 ---------------- */

/** 本地模式：uni.request 调 localhost:3000（原来那套） */
function localRequest({ url, method = 'GET', data }) {
  return new Promise((resolve, reject) => {
    uni.request({
      url: API_BASE_URL + url,
      method,
      data,
      timeout: 8000,
      success: (res) => {
        handleResponse(res.statusCode, res.data, resolve, reject)
      },
      fail: (e) => {
        const err = new Error('连不上后端（请确认 server 已启动，地址见 src/config.js）')
        err.code = 'NETWORK'
        err.detail = e
        reject(err)
      }
    })
  })
}

/** 云开发的 wx.cloud 只初始化一次（重复 init 只有第一次生效） */
let cloudReady = false
function ensureCloud() {
  if (cloudReady) return true
  if (typeof wx === 'undefined' || !wx.cloud) return false
  wx.cloud.init({ env: CLOUD_ENV_ID, traceUser: true })
  cloudReady = true
  return true
}

/** 云开发模式：一次 REST 调用翻译成一次云函数调用。
 *  云函数回 { statusCode, body }，和 uni.request 的 res.statusCode / res.data
 *  是一套用法；query 串（?date= / ?force=1 / ?days=）直接跟在 url 里，
 *  云函数入口会从 path 里拆出来。 */
function cloudRequest({ url, method = 'GET', data }) {
  return new Promise((resolve, reject) => {
    if (!ensureCloud()) {
      const err = new Error('当前环境不支持微信云开发')
      err.code = 'NETWORK'
      reject(err)
      return
    }
    wx.cloud.callFunction({
      name: CLOUD_FUNCTION_NAME,
      data: { path: url, method, body: data || null },
      success: (res) => {
        const result = res.result || {}
        handleResponse(result.statusCode || 200, result.body || {}, resolve, reject)
      },
      fail: (e) => {
        const err = new Error('云函数调用失败（请确认云函数已上传部署）：' + (e.errMsg || ''))
        err.code = 'NETWORK'
        err.detail = e
        reject(err)
      }
    })
  })
}

/** 两种模式共用的返回处理：成功取 data，失败按 code/status 拼 Error */
function handleResponse(statusCode, body, resolve, reject) {
  const b = body || {}
  if (statusCode >= 200 && statusCode < 300 && b.ok !== false) {
    resolve(b.data !== undefined ? b.data : b)
  } else {
    const err = new Error(b.message || `请求失败（${statusCode}）`)
    err.code = b.code || ''
    err.status = statusCode
    err.existing = b.existing ? normCheckin(b.existing) : undefined
    reject(err)
  }
}

function request(opts) {
  if (DATA_MODE === 'cloud') return cloudRequest(opts)
  return localRequest(opts)
}

/** 后端健康检查：{ status: 'ok', db: 'connected' | 'unavailable' } */
export function health() {
  return request({ url: '/health' })
}

/** 取当前用户的 OPENID：云模式下云函数从 getWXContext() 拿；
 *  本地模式返回 { openid: null }。导数据进云数据库时用它填 JSON 里的 _openid。
 *  这是唯一返回 openid 的接口，其他接口一律不带 openid。 */
export function whoami() {
  return request({ url: '/api/whoami' })
}

/* ---------------- 用户（登录 / 资料） ----------------
 * 「登录」= 在 users 集合里给当前 OPENID 建一份资料：
 *   微信授权登录 → PUT /api/user/profile（昵称 + 头像）
 *   手机号登录   → POST /api/user/phone（button getPhoneNumber 拿到的 code）
 * 没登录过时 getUserProfile() 返回 { loggedIn: false, openid }，页面照常能用。
 */

export function getUserProfile() {
  return request({ url: '/api/user/profile' })
}

/** 保存微信昵称 / 头像（avatar_url 是云存储 fileID 或 http 地址） */
export function saveUserProfile({ nickName, avatarUrl } = {}) {
  return request({
    url: '/api/user/profile',
    method: 'PUT',
    data: { nick_name: nickName || '', avatar_url: avatarUrl || '' }
  })
}

/** 手机号登录：code 来自 <button open-type="getPhoneNumber"> 的 e.detail.code */
export function bindPhone(code) {
  return request({ url: '/api/user/phone', method: 'POST', data: { code } })
}

/* ---------------- 宠物 ---------------- */

export function listPets() {
  return request({ url: '/api/pets' }).then(list => list.map(normPet))
}
export function createPet(pet) {
  return request({ url: '/api/pets', method: 'POST', data: pet }).then(normPet)
}
export function updatePet(id, pet) {
  return request({ url: `/api/pets/${id}`, method: 'PUT', data: pet }).then(normPet)
}
export function deletePet(id) {
  return request({ url: `/api/pets/${id}`, method: 'DELETE' })
}

/* ---------------- 打卡类型配置 ---------------- */

/** 后端返回的配置行归一化为前端类型对象（见 data/checkin-types.js） */
function normCheckinTypeRow(r) {
  return normalizeCheckinType(r)
}
function toCheckinTypePayload(t) {
  return {
    label: t.label,
    icon: t.icon,
    hint: t.hint || '',
    dup_check: t.dupCheck ? 1 : 0,
    show_on_home: t.showOnHome ? 1 : 0,
    sort_order: t.sortOrder || 0,
  }
}

export function listCheckinTypes(petId) {
  return request({ url: `/api/pets/${petId}/checkin-types` }).then(list => (Array.isArray(list) ? list : []).map(normCheckinTypeRow))
}
export function createCheckinType(petId, type) {
  return request({ url: `/api/pets/${petId}/checkin-types`, method: 'POST', data: toCheckinTypePayload(type) }).then(normCheckinTypeRow)
}
export function updateCheckinType(id, patch) {
  return request({ url: `/api/checkin-types/${id}`, method: 'PUT', data: toCheckinTypePayload(patch) }).then(normCheckinTypeRow)
}
export function deleteCheckinType(id) {
  return request({ url: `/api/checkin-types/${id}`, method: 'DELETE' })
}

/* ---------------- 打卡 ---------------- */

export function getCheckins(petId, date) {
  return request({ url: `/api/pets/${petId}/checkins?date=${date}` }).then(list => list.map(normCheckin))
}
export function addCheckin(petId, checkin, force = false) {
  const q = force ? '?force=1' : ''
  return request({ url: `/api/pets/${petId}/checkins${q}`, method: 'POST', data: checkin }).then(normCheckin)
}
export function deleteCheckin(id) {
  return request({ url: `/api/checkins/${id}`, method: 'DELETE' })
}

/* ---------------- 提醒 ---------------- */

export function listReminders(petId) {
  return request({ url: `/api/pets/${petId}/reminders` }).then(list => list.map(normReminder))
}
export function addReminder(petId, reminder) {
  return request({ url: `/api/pets/${petId}/reminders`, method: 'POST', data: reminder }).then(normReminder)
}
export function updateReminder(id, patch) {
  return request({ url: `/api/reminders/${id}`, method: 'PUT', data: patch }).then(normReminder)
}
export function deleteReminder(id) {
  return request({ url: `/api/reminders/${id}`, method: 'DELETE' })
}

/* ---------------- 体重 ---------------- */

export function listWeights(petId) {
  return request({ url: `/api/pets/${petId}/weights` }).then(list => list.map(normWeight))
}
export function addWeight(petId, weight) {
  return request({ url: `/api/pets/${petId}/weights`, method: 'POST', data: weight }).then(normWeight)
}
export function deleteWeight(id) {
  return request({ url: `/api/weights/${id}`, method: 'DELETE' })
}

/* ---------------- 就诊记录 ---------------- */

export function listVisits(petId) {
  return request({ url: `/api/pets/${petId}/visits` }).then(list => list.map(normVisit))
}
export function addVisit(petId, visit) {
  return request({ url: `/api/pets/${petId}/visits`, method: 'POST', data: visit }).then(normVisit)
}
export function deleteVisit(id) {
  return request({ url: `/api/visits/${id}`, method: 'DELETE' })
}

/* ---------------- 统计 ---------------- */

export function getStats(petId, days = 7) {
  return request({ url: `/api/pets/${petId}/stats?days=${days}` }).then(s => ({
    ...s,
    recent: (s.recent || []).map(c => ({ ...c, date: dstr(c.date) })),
    weights: (s.weights || []).map(w => ({ ...w, date: dstr(w.date) }))
  }))
}

/* ---------------- 宠物头像 ---------------- */

/** avatar_url 转成页面能直接用的地址：
 *  - cloud://xxx（云存储，云开发模式）-> 原样返回，<image> 直接认；
 *  - /uploads/xxx（本地模式后端存的）-> 拼上 API_BASE_URL；
 *  - http(s)://xxx / wxfile://xxx（外链 / 本地临时图）原样返回；
 *  - 空 -> ''（页面显示 emoji 兜底） */
export function resolveAvatarUrl(url) {
  if (!url) return ''
  if (/^(https?:|wxfile:|blob:|cloud:)/.test(url)) return url
  if (url.startsWith('/')) return API_BASE_URL + url
  return url
}

/** 通用文件地址解析（就诊照片等也用它）：cloud:// 原样返回，/uploads/xxx 拼上后端地址，外链 / 本机临时图原样返回 */
export function resolveFileUrl(url) {
  return resolveAvatarUrl(url)
}

/* ---------------- 图片上传 ---------------- */

/** 云开发模式：把本地图片读成 base64，走云函数传给云存储。
 *  callFunction 请求体上限 5MB，2MB 头像转 base64 约 2.7MB，没问题。 */
function readFileBase64(filePath) {
  return new Promise((resolve, reject) => {
    const fs = uni.getFileSystemManager()
    if (!fs || !fs.readFile) return reject(new Error('当前环境不支持读取文件'))
    fs.readFile({
      filePath,
      encoding: 'base64',
      success: (res) => resolve(res.data),
      fail: () => reject(new Error('图片读取失败'))
    })
  })
}

function fileMime(filePath) {
  const ext = String(filePath || '').split('.').pop().toLowerCase()
  if (ext === 'png') return 'image/png'
  if (ext === 'webp') return 'image/webp'
  return 'image/jpeg'
}

/** 就诊照片云端上传前先压一下：手机原图常 3-8MB，base64 走云函数有 5MB 上限，
 *  压到 ≤3MB 再传；压不动就用原图，让云函数那道 5MB 上限兜底。 */
async function compressForCloud(filePath, maxBytes) {
  let current = filePath
  try {
    for (const quality of [80, 60, 40]) {
      const size = await new Promise((resolve) => {
        if (!uni.getFileInfo) return resolve(0)
        uni.getFileInfo({ filePath: current, success: (r) => resolve(r.size || 0), fail: () => resolve(0) })
      })
      if (!size || size <= maxBytes) return current
      current = await new Promise((resolve, reject) => {
        if (!uni.compressImage) return reject(new Error('不支持压缩'))
        uni.compressImage({ src: current, quality, success: (r) => resolve(r.tempFilePath || current), fail: (e) => reject(e || new Error('压缩失败')) })
      })
    }
  } catch (e) {
    // 压不动就用目前这张，让云函数兜底
  }
  return current
}

/** 上传宠物头像：返回更新后的宠物（avatar_url 已是新地址）。
 *  云开发模式：base64 走云函数，云函数传云存储后把 cloud:// fileID 写进档案；
 *  本地模式：原来那样，POST /api/pets/:id/avatar（表单字段 avatar）。 */
export function uploadAvatar(petId, filePath) {
  if (DATA_MODE === 'cloud') {
    return (async () => {
      const base64 = await readFileBase64(filePath)
      const pet = await cloudRequest({
        url: `/api/pets/${petId}/avatar`,
        method: 'POST',
        data: { base64, mimetype: fileMime(filePath), filename: String(filePath).split('/').pop() },
      })
      return normPet(pet)
    })()
  }
  return new Promise((resolve, reject) => {
    uni.uploadFile({
      url: API_BASE_URL + `/api/pets/${petId}/avatar`,
      filePath,
      name: 'avatar',
      success: (res) => {
        try {
          const body = JSON.parse(res.data)
          if (body.ok) resolve(normPet(body.data))
          else reject(new Error(body.message || '头像上传失败'))
        } catch (e) {
          reject(new Error('头像上传返回解析失败'))
        }
      },
      fail: () => reject(new Error('连不上后端，头像没传上去'))
    })
  })
}

/* ---------------- 图片上传（就诊拍照存档） ---------------- */

/** 上传就诊照片：返回 { url }，云开发模式是 cloud:// fileID，本地模式是 /uploads/xxx。
 *  云开发模式：先压到 ≤3MB 再 base64 走云函数；本地模式：原来那样 POST /api/upload。 */
export function uploadImage(filePath) {
  if (DATA_MODE === 'cloud') {
    return (async () => {
      const compressed = await compressForCloud(filePath, 3 * 1024 * 1024)
      const base64 = await readFileBase64(compressed)
      return cloudRequest({
        url: '/api/upload',
        method: 'POST',
        data: { base64, mimetype: fileMime(compressed), filename: String(compressed).split('/').pop() },
      })
    })()
  }
  return new Promise((resolve, reject) => {
    uni.uploadFile({
      url: API_BASE_URL + '/api/upload',
      filePath,
      name: 'photo',
      success: (res) => {
        try {
          const body = JSON.parse(res.data)
          if (body.ok) resolve(body.data)
          else reject(new Error(body.message || '上传失败'))
        } catch (e) {
          reject(new Error('上传返回解析失败'))
        }
      },
      fail: () => reject(new Error('连不上后端，图片没传上去'))
    })
  })
}
