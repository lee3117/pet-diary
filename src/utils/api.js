/**
 * API 层：统一调自建 Node.js 后端 REST 接口（不接微信云开发）。
 * 基础地址见 src/config.js 的 API_BASE_URL。
 *
 * 约定：
 * - 成功：后端返回 { ok: true, data } 或 { ok: true, ... }，这里直接返回 data 部分
 * - 失败：reject 一个 Error，message 为后端 message 或网络错误说明；
 *   409（重复打卡）时 error.code === 'ALREADY_CHECKED_IN'，
 *   error.existing 为当天已有的那条打卡记录。
 */
import { API_BASE_URL } from '@/config.js'
import { normalizeCheckinType } from '@/data/checkin-types.js'

/** 后端返回的日期统一归一化为 yyyy-MM-dd（mysql2 会把 DATE 序列化成 ISO 串） */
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

function request({ url, method = 'GET', data }) {
  return new Promise((resolve, reject) => {
    uni.request({
      url: API_BASE_URL + url,
      method,
      data,
      timeout: 8000,
      success: (res) => {
        const body = res.data || {}
        if (res.statusCode >= 200 && res.statusCode < 300 && body.ok !== false) {
          resolve(body.data !== undefined ? body.data : body)
        } else {
          const err = new Error(body.message || `请求失败（${res.statusCode}）`)
          err.code = body.code || ''
          err.status = res.statusCode
          err.existing = body.existing ? normCheckin(body.existing) : undefined
          reject(err)
        }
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

/** 后端健康检查：{ status: 'ok', db: 'connected' | 'unavailable' } */
export function health() {
  return request({ url: '/health' })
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
 *  - /uploads/xxx（后端存的）-> 拼上 API_BASE_URL；
 *  - http(s)://xxx / wxfile://xxx（外链 / 本地临时图）原样返回；
 *  - 空 -> ''（页面显示 emoji 兜底） */
export function resolveAvatarUrl(url) {
  if (!url) return ''
  if (/^(https?:|wxfile:|blob:)/.test(url)) return url
  if (url.startsWith('/')) return API_BASE_URL + url
  return url
}

/** 通用文件地址解析（就诊照片等也用它）：/uploads/xxx 拼上后端地址，外链 / 本机临时图原样返回 */
export function resolveFileUrl(url) {
  return resolveAvatarUrl(url)
}

/** 上传宠物头像：POST /api/pets/:id/avatar，返回更新后的宠物（avatar_url 已是新地址） */
export function uploadAvatar(petId, filePath) {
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

export function uploadImage(filePath) {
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
