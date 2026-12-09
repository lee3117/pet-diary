/**
 * 数据层：自建后端优先，连不上时自动降级为本地演示数据。
 *
 * 模式：
 * - API 模式：后端 /health 通且能拉到宠物列表，全部读写走后端。
 * - 演示模式：后端连不上（没启动、地址不对），用内置演示数据（团团），
 *   读写只存本机，页面顶部会显示“演示数据”提示，不影响先看 UI 效果。
 *
 * 对外 API（全部返回 Promise）：
 *   init() / isDemo() / backendOk()
 *   getPets() / savePet(pet) / deletePet(id)
 *   getCurrentPetId() / setCurrentPetId(id) / getCurrentPet()
 *   getCheckinTypes() / saveCheckinType(t) / deleteCheckinType(id)
 *   getCheckins(date) / addCheckin(c) / deleteCheckin(id)
 *   getReminders() / saveReminder(r) / setReminderDone(id, done) / deleteReminder(id)
 *   getWeights() / addWeight(w)
 *   getVisits() / saveVisit(v) / deleteVisit(id)
 *   getStats(days)
 */
import * as api from './api.js'
import { todayStr, addDays } from './date.js'
import { DEFAULT_CHECKIN_TYPES, MAX_HOME_CHECKIN_TYPES, normalizeCheckinType } from '@/data/checkin-types.js'

const LS_PETS = 'pet_diary_pets_v1'
const LS_CHECKIN_TYPES = 'pet_diary_checkin_types_v1'
const LS_CHECKINS = 'pet_diary_checkins_v1'
const LS_REMINDERS = 'pet_diary_reminders_v1'
const LS_WEIGHTS = 'pet_diary_weights_v1'
const LS_VISITS = 'pet_diary_visits_v1'
const LS_CURRENT = 'pet_diary_current_pet_v1'

let apiMode = false
let inited = false

export function isDemo() { return inited && !apiMode }
export function backendOk() { return apiMode }

/** 启动时调用一次：探测后端，决定模式 */
export async function init() {
  if (inited) return apiMode
  inited = true
  try {
    const h = await api.health()
    if (h && h.status === 'ok' && h.db === 'connected') {
      apiMode = true
      return true
    }
  } catch (e) {
    // 连不上后端，走演示模式
  }
  apiMode = false
  seedDemoIfEmpty()
  return false
}

/* ---------------- 本地存储 ---------------- */

function lsGet(key, def) {
  try {
    const v = uni.getStorageSync(key)
    // 微信里取一个从来没存过的 key，返回的是 ''（空串）而不是 null/undefined，
    // 旧代码只判了 null，空串会原样返回，后面 .filter/.findIndex 就会报
    // “i.filter is not a function”。老用户本地已有宠物时尤其会踩到：
    // seedDemoIfEmpty() 只在没有宠物时才跑，新加的 pet_diary_checkin_types_v1
    // 这个 key 从来没被种过，getCheckinTypes() 一调就炸，配置页显示 0/5。
    if (v == null || v === '') return def
    // 存的值不是期望的类型时也回落到默认值，别让后面的数组方法炸掉
    if (Array.isArray(def) && !Array.isArray(v)) return def
    return v
  } catch (e) {
    return def
  }
}
function lsSet(key, val) { uni.setStorageSync(key, val) }
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8) }

/** 演示数据：团团（橘猫），只在演示模式、且本机还没有数据时写一次 */
function seedDemoIfEmpty() {
  if (lsGet(LS_PETS, []).length) return
  const today = todayStr()
  const pet = {
    id: 'demo-tuantuan', name: '团团', species: 'cat', breed: '橘猫',
    gender: 'male', birthday: '2023-06-01', weight: 4.2, neutered: 1,
    avatar_url: '', note: '演示数据：后端连上后会自动切换为真实数据'
  }
  lsSet(LS_PETS, [pet])
  lsSet(LS_CURRENT, pet.id)
  lsSet(LS_CHECKIN_TYPES, DEFAULT_CHECKIN_TYPES.map(t => ({ ...t, pet_id: pet.id })))
  lsSet(LS_CHECKINS, [
    { id: uid(), pet_id: pet.id, type: 'feed', date: today, time: '08:00', note: '', created_by: '我', created_at: Date.now() },
    { id: uid(), pet_id: pet.id, type: 'water', date: today, time: '09:30', note: '', created_by: '我', created_at: Date.now() },
    { id: uid(), pet_id: pet.id, type: 'litter', date: today, time: '12:30', note: '', created_by: '我', created_at: Date.now() },
  ])
  lsSet(LS_REMINDERS, [
    { id: uid(), pet_id: pet.id, kind: 'vaccine', title: '猫三联', due_date: '2026-12-15', done: 0, cycle_days: 365, note: '' },
    { id: uid(), pet_id: pet.id, kind: 'deworm', title: '内驱', due_date: '2026-12-20', done: 0, cycle_days: 90, note: '' },
  ])
  const weights = []
  const base = [4.0, 4.0, 4.1, 4.1, 4.1, 4.2, 4.2]
  for (let i = 6; i >= 0; i--) {
    weights.push({ id: uid(), pet_id: pet.id, weight: base[6 - i], date: addDays(today, -i), created_at: Date.now() })
  }
  lsSet(LS_WEIGHTS, weights)
  lsSet(LS_VISITS, [
    { id: uid(), pet_id: pet.id, visit_date: addDays(today, -10), hospital: '小区门口宠物医院', reason: '年度体检', diagnosis: '一切正常', cost: 280, photo_url: '', note: '' },
  ])
}

/* ---------------- 宠物 ---------------- */

export async function getPets() {
  if (apiMode) return api.listPets()
  return lsGet(LS_PETS, [])
}

export async function savePet(pet) {
  if (apiMode) {
    return pet.id ? api.updatePet(pet.id, pet) : api.createPet(pet)
  }
  const all = lsGet(LS_PETS, [])
  if (pet.id) {
    const i = all.findIndex(p => String(p.id) === String(pet.id))
    if (i >= 0) all[i] = { ...all[i], ...pet }
    else all.push({ ...pet })
  } else {
    pet.id = uid()
    all.push({ ...pet })
  }
  lsSet(LS_PETS, all)
  return pet
}

export async function deletePet(id) {
  if (apiMode) return api.deletePet(id)
  lsSet(LS_PETS, lsGet(LS_PETS, []).filter(p => String(p.id) !== String(id)))
  lsSet(LS_CHECKIN_TYPES, lsGet(LS_CHECKIN_TYPES, []).filter(x => String(x.pet_id) !== String(id)))
  for (const key of [LS_CHECKINS, LS_REMINDERS, LS_WEIGHTS, LS_VISITS]) {
    lsSet(key, lsGet(key, []).filter(x => String(x.pet_id) !== String(id)))
  }
}

export function getCurrentPetId() {
  return lsGet(LS_CURRENT, '')
}

export function setCurrentPetId(id) {
  lsSet(LS_CURRENT, id)
}

export async function getCurrentPet() {
  const pets = await getPets()
  if (!pets.length) return null
  const cur = getCurrentPetId()
  return pets.find(p => String(p.id) === String(cur)) || pets[0]
}

/* ---------------- 打卡类型配置 ---------------- */

/** 该宠物的打卡类型列表（动态配置，非写死常量）。演示模式下按内置 5 项补种。 */
export async function getCheckinTypes(petId) {
  if (apiMode) return api.listCheckinTypes(petId)
  const all = lsGet(LS_CHECKIN_TYPES, [])
  const arr = Array.isArray(all) ? all : []
  let list = arr.filter(t => String(t.pet_id) === String(petId)).map(t => normalizeCheckinType({ ...t, dbId: null }))
  if (!list.length) {
    list = DEFAULT_CHECKIN_TYPES.map(t => ({ ...t }))
    lsSet(LS_CHECKIN_TYPES, [...arr, ...list.map(t => ({ ...t, pet_id: petId }))])
  }
  return [...list].sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0))
}

export async function saveCheckinType(petId, type) {
  if (apiMode) {
    return type.dbId ? api.updateCheckinType(type.dbId, type) : api.createCheckinType(petId, type)
  }
  // 演示模式也要限流：本项原来没进首页、且首页已有 5 项，就不让再开
  const all = lsGet(LS_CHECKIN_TYPES, [])
  const siblings = all.filter(t => String(t.pet_id) === String(petId))
  const existing = type.id ? siblings.find(t => t.id === type.id) : null
  if (type.showOnHome && !(existing && existing.showOnHome)
    && siblings.filter(t => t.showOnHome && t.id !== type.id).length >= MAX_HOME_CHECKIN_TYPES) {
    throw new Error(`首页最多展示 ${MAX_HOME_CHECKIN_TYPES} 项，先关掉一项再打开这项`)
  }
  if (type.id) {
    const i = all.findIndex(t => String(t.pet_id) === String(petId) && t.id === type.id)
    if (i >= 0) {
      all[i] = { ...all[i], ...type, pet_id: petId }
      lsSet(LS_CHECKIN_TYPES, all)
      return normalizeCheckinType(all[i])
    }
  }
  const item = {
    ...type,
    id: 'c_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    sortOrder: (siblings.reduce((m, t) => Math.max(m, t.sortOrder || 0), 0)) + 10,
    isBuiltin: false,
    pet_id: petId,
  }
  all.push(item)
  lsSet(LS_CHECKIN_TYPES, all)
  return normalizeCheckinType(item)
}

export async function deleteCheckinType(petId, type) {
  if (apiMode) return api.deleteCheckinType(type.dbId)
  if (type.isBuiltin) throw new Error('内置打卡项不能删除，可以先把它隐藏')
  const used = lsGet(LS_CHECKINS, []).some(c => String(c.pet_id) === String(petId) && c.type === type.id)
  if (used) throw new Error('这个打卡项已经有打卡记录了，不能删除，可以先把它隐藏')
  lsSet(LS_CHECKIN_TYPES, lsGet(LS_CHECKIN_TYPES, []).filter(t => !(String(t.pet_id) === String(petId) && t.id === type.id)))
  return { deleted: true }
}

/** 上下移动：交换相邻两项的 sortOrder */
export async function moveCheckinType(petId, type, dir) {
  const list = await getCheckinTypes(petId)
  const i = list.findIndex(t => t.id === type.id)
  const j = i + dir
  if (i < 0 || j < 0 || j >= list.length) return list
  const a = list[i]
  const b = list[j]
  const tmp = a.sortOrder
  a.sortOrder = b.sortOrder
  b.sortOrder = tmp
  await saveCheckinType(petId, a)
  await saveCheckinType(petId, b)
  return getCheckinTypes(petId)
}

/* ---------------- 打卡 ---------------- */

export async function getCheckins(petId, date) {
  if (apiMode) return api.getCheckins(petId, date)
  return lsGet(LS_CHECKINS, [])
    .filter(c => String(c.pet_id) === String(petId) && c.date === date)
    .sort((a, b) => (a.time || '').localeCompare(b.time || ''))
}

export async function addCheckin(petId, checkin, force = false) {
  if (apiMode) return api.addCheckin(petId, checkin, force)
  const all = lsGet(LS_CHECKINS, [])
  const item = { ...checkin, id: uid(), pet_id: petId, created_at: Date.now() }
  all.push(item)
  lsSet(LS_CHECKINS, all)
  return item
}

export async function deleteCheckin(id) {
  if (apiMode) return api.deleteCheckin(id)
  lsSet(LS_CHECKINS, lsGet(LS_CHECKINS, []).filter(c => String(c.id) !== String(id)))
}

/* ---------------- 提醒 ---------------- */

export async function getReminders(petId) {
  if (apiMode) return api.listReminders(petId)
  return lsGet(LS_REMINDERS, [])
    .filter(r => String(r.pet_id) === String(petId))
    .sort((a, b) => (a.due_date || '').localeCompare(b.due_date || ''))
}

export async function saveReminder(petId, reminder) {
  if (apiMode) {
    return reminder.id ? api.updateReminder(reminder.id, reminder) : api.addReminder(petId, reminder)
  }
  const all = lsGet(LS_REMINDERS, [])
  if (reminder.id) {
    const i = all.findIndex(r => String(r.id) === String(reminder.id))
    if (i >= 0) all[i] = { ...all[i], ...reminder }
  } else {
    all.push({ ...reminder, id: uid(), pet_id: petId })
  }
  lsSet(LS_REMINDERS, all)
  return reminder
}

export async function setReminderDone(id, done) {
  if (apiMode) return api.updateReminder(id, { done: done ? 1 : 0 })
  const all = lsGet(LS_REMINDERS, [])
  const item = all.find(r => String(r.id) === String(id))
  if (item) {
    item.done = done ? 1 : 0
    item.done_at = done ? todayStr() : null
    lsSet(LS_REMINDERS, all)
  }
  return item
}

export async function deleteReminder(id) {
  if (apiMode) return api.deleteReminder(id)
  lsSet(LS_REMINDERS, lsGet(LS_REMINDERS, []).filter(r => String(r.id) !== String(id)))
}

/* ---------------- 体重 ---------------- */

export async function getWeights(petId) {
  if (apiMode) return api.listWeights(petId)
  return lsGet(LS_WEIGHTS, [])
    .filter(w => String(w.pet_id) === String(petId))
    .sort((a, b) => (a.date || '').localeCompare(b.date || ''))
}

export async function addWeight(petId, weight) {
  if (apiMode) return api.addWeight(petId, weight)
  const all = lsGet(LS_WEIGHTS, [])
  const item = { ...weight, id: uid(), pet_id: petId, created_at: Date.now() }
  all.push(item)
  lsSet(LS_WEIGHTS, all)
  return item
}

/* ---------------- 就诊记录 ---------------- */

export async function getVisits(petId) {
  if (apiMode) return api.listVisits(petId)
  return lsGet(LS_VISITS, [])
    .filter(v => String(v.pet_id) === String(petId))
    .sort((a, b) => (b.visit_date || '').localeCompare(a.visit_date || ''))
}

export async function saveVisit(petId, visit) {
  if (apiMode) return api.addVisit(petId, visit)
  const all = lsGet(LS_VISITS, [])
  const item = { ...visit, id: uid(), pet_id: petId, created_at: Date.now() }
  all.push(item)
  lsSet(LS_VISITS, all)
  return item
}

export async function deleteVisit(id) {
  if (apiMode) return api.deleteVisit(id)
  lsSet(LS_VISITS, lsGet(LS_VISITS, []).filter(v => String(v.id) !== String(id)))
}

/* ---------------- 统计 ---------------- */

export async function getStats(petId, days = 7) {
  if (apiMode) return api.getStats(petId, days)
  const today = todayStr()
  const counts = {}
  let total = 0
  for (let i = 0; i < days; i++) {
    const list = await getCheckins(petId, addDays(today, -i))
    for (const c of list) {
      counts[c.type] = (counts[c.type] || 0) + 1
      total++
    }
  }
  // 连续打卡天数：从今天（或昨天）往前数有打卡的天数
  let streak = 0
  for (let i = 0; i < 365; i++) {
    const list = await getCheckins(petId, addDays(today, -i))
    if (list.length) streak++
    else if (i > 0) break
  }
  const weights = await getWeights(petId)
  // 最近 30 天打卡明细（供统计页算本周 / 本月打卡天数）
  const recent = []
  for (let i = 29; i >= 0; i--) {
    const list = await getCheckins(petId, addDays(today, -i))
    for (const c of list) recent.push({ id: c.id, type: c.type, date: c.date, time: c.time })
  }
  return { counts, total, streak, recent, weights: weights.slice(-30) }
}
