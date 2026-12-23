<template>
  <view class="page">
    <!-- 演示数据提示：后端连不上时才出现 -->
    <view v-if="demo" class="demo-tag">演示数据：后端未连接，启动 server 后显示真实数据</view>

    <!-- 顶部标题 -->
    <view class="head row-between">
      <view class="row app-title">
        <image class="app-paw" src="/static/icons/paw.png" mode="aspectFit" />
        <text class="app-name">萌宠初养成</text>
      </view>
      <image class="bell" src="/static/icons/bell.png" mode="aspectFit" @click="goReminders" />
    </view>

    <!-- 宠物档案卡 -->
    <pet-card v-if="pet" :pet="pet" @edit="goPetEdit" />
    <view v-else class="card empty-pet">
      <text>还没有宠物档案</text>
      <view class="btn-primary" style="margin-top: 20rpx;" @click="goPetEdit">添加第一只宠物</view>
    </view>

    <template v-if="pet">
      <!-- 今日待办打卡 -->
      <view class="row-between section-head">
        <text class="section-title no-margin">今日待办</text>
        <view class="row">
          <text class="muted">{{ dateText(today) }} · 已完成 {{ doneCount }}/{{ taskTypes.length }}</text>
          <text class="manage-link" @click="goCheckinTypes">管理 ›</text>
        </view>
      </view>
      <view v-if="taskTypes.length" class="card task-card">
        <view
          v-for="t in taskTypes"
          :key="t.id"
          class="task-row row-between"
          @click="onTaskTap(t)"
        >
          <view class="row">
            <view class="check" :class="{ done: taskDone(t.id) }">
              <text v-if="taskDone(t.id)">✓</text>
            </view>
            <image class="task-icon" :src="iconSrc(t.icon)" mode="aspectFit" />
            <view>
              <text class="task-label">{{ t.label }}</text>
              <text class="muted task-hint">{{ t.hint }}</text>
            </view>
          </view>
          <text class="task-time muted">
            {{ taskDone(t.id) ? doneInfo(t.id) : '未打卡' }}
          </text>
        </view>
      </view>
      <view v-if="!taskTypes.length" class="card empty">
        <text class="muted">今日待办是空的，去打卡配置里打开几项，或新建一个（比如溜猫）</text>
        <view class="btn-primary" style="margin-top: 20rpx;" @click="goCheckinTypes">去配置打卡项</view>
      </view>
      <view class="muted tip">点一下直接打卡；开了“重复打卡要先确认”的项目，一天内重复打卡时会先提醒你确认，避免重复喂。点右上角“管理”可以新增、隐藏打卡项。</view>

      <!-- 疫苗提醒 -->
      <view class="section-head">
        <text class="section-title no-margin">健康提醒</text>
      </view>
      <view class="card-pink remind-card" v-if="nextReminder" @click="goReminders">
        <view class="row">
          <image class="remind-icon" src="/static/icons/shot.png" mode="aspectFit" />
          <view class="remind-info">
            <text class="remind-title">{{ reminderKindLabel(nextReminder.kind) }}提醒 · {{ nextReminder.title }}</text>
            <text class="remind-sub">下次 {{ nextReminder.due_date }} · 剩余 {{ daysUntil(nextReminder.due_date) }} 天</text>
          </view>
        </view>
        <view class="btn-ghost">设置提醒</view>
      </view>
      <view class="card remind-card" v-else @click="goReminders">
        <text class="muted">暂无待办提醒，点这里添加疫苗 / 驱虫提醒</text>
      </view>

      <!-- 体重曲线 -->
      <view class="section-head row-between">
        <text class="section-title no-margin">体重曲线</text>
        <text class="muted" @click="goWeightAdd">记录体重 ›</text>
      </view>
      <view class="card">
        <view v-if="weightPoints.length >= 2">
          <weight-chart :points="weightPoints" canvas-id="weight-chart-home" :height-rpx="240" />
          <text class="muted">较上周 {{ weightDelta }}</text>
        </view>
        <view v-else class="empty">
          <text class="muted">还没有体重记录，记两次就能看到曲线</text>
          <view class="btn-primary" style="margin-top: 20rpx;" @click="goWeightAdd">记录体重</view>
        </view>
      </view>

      <!-- 底部说明 -->
      <view class="footer">
        <text class="muted">仅为宠物日常记录工具，不提供诊疗服务</text>
      </view>
    </template>
  </view>
</template>

<script setup>
// 首页：今日待办打卡 + 健康提醒 + 体重曲线
import { ref, computed } from 'vue'
import { onShow, onPullDownRefresh } from '@dcloudio/uni-app'
import PetCard from '@/components/pet-card.vue'
import WeightChart from '@/components/weight-chart.vue'
import { CHECKIN_TYPES, homeCheckinTypes, reminderKindLabel, iconSrc } from '@/data/checkin-types.js'
import { todayStr, nowTimeStr, dateText, daysUntil } from '@/utils/date.js'
import { init, isDemo, getCurrentPet, getCheckinTypes, getCheckins, addCheckin, getReminders, getWeights } from '@/utils/store.js'
import { DEFAULT_FEEDER } from '@/config.js'
import { requireLogin } from '@/utils/guard.js'

const today = todayStr()
const demo = ref(false)
const pet = ref(null)
const checkins = ref([])
const reminders = ref([])
const weightPoints = ref([])
const weightDelta = ref('')
const nextReminder = ref(null)
const allTypes = ref([])

// 今日待办 = 配置里“显示在今日待办”的项（默认喂食/喝水/铲屎/遛狗，喂药默认不在首页）
const taskTypes = computed(() => homeCheckinTypes(allTypes.value))

const doneCount = ref(0)

function taskDone(type) {
  return checkins.value.some(c => c.type === type)
}

function doneInfo(type) {
  const c = checkins.value.find(x => x.type === type)
  if (!c) return '未打卡'
  return `${c.time || ''} ${c.created_by ? '· ' + c.created_by : ''}`.trim()
}

async function load() {
  await init()
  demo.value = isDemo()
  pet.value = await getCurrentPet()
  if (!pet.value) {
    // 未登录 / 没有宠物：页面数据一并清空（退出登录后不会残留上次的内容）
    allTypes.value = []
    checkins.value = []
    doneCount.value = 0
    nextReminder.value = null
    weightPoints.value = []
    weightDelta.value = ''
    return
  }
  try {
    allTypes.value = await getCheckinTypes(pet.value.id)
  } catch (e) {
    // 打卡配置拉不到时别让整个首页空白，先用内置 5 项顶上
    allTypes.value = CHECKIN_TYPES
  }
  checkins.value = await getCheckins(pet.value.id, today)
  doneCount.value = taskTypes.value.filter(t => taskDone(t.id)).length
  const allReminders = await getReminders(pet.value.id)
  const undone = allReminders.filter(r => !r.done && daysUntil(r.due_date) >= -30)
  undone.sort((a, b) => (a.due_date || '').localeCompare(b.due_date || ''))
  nextReminder.value = undone[0] || null
  const weights = await getWeights(pet.value.id)
  weightPoints.value = weights.slice(-7).map(w => ({ date: w.date, weight: +w.weight }))
  if (weightPoints.value.length >= 2) {
    const last = weightPoints.value[weightPoints.value.length - 1].weight
    const prev = weightPoints.value[0].weight
    const d = last - prev
    weightDelta.value = (d >= 0 ? '+' : '') + d.toFixed(1) + 'kg'
  }
}

onShow(() => {
  load()
})

onPullDownRefresh(async () => {
  await load()
  uni.stopPullDownRefresh()
})

/** 点待办行：已打卡则提示，未打卡则直接打卡一次 */
async function onTaskTap(t) {
  if (!pet.value) return
  // 未登录只能查看：打卡属于“添加”，先登录
  if (!(await requireLogin())) return
  if (taskDone(t.id)) {
    const c = checkins.value.find(x => x.type === t.id)
    uni.showModal({
      title: t.label,
      content: `今天已于 ${c.time || ''} 打卡${c.created_by ? '（' + c.created_by + '）' : ''}，要再记一次吗？`,
      confirmText: '再记一次',
      success: async (res) => {
        if (res.confirm) {
          await doCheckin(t, true)
        }
      }
    })
    return
  }
  await doCheckin(t, false)
}

async function doCheckin(t, force) {
  try {
    await addCheckin(pet.value.id, {
      type: t.id,
      date: today,
      time: nowTimeStr(),
      note: '',
      created_by: DEFAULT_FEEDER
    }, force)
    uni.showToast({ title: `${t.label}已打卡`, icon: 'success' })
    await load()
  } catch (e) {
    // 409：今天已经喂过 / 喂过药，后端返回已有记录，先问用户确认
    if (e.code === 'ALREADY_CHECKED_IN' && e.existing) {
      uni.showModal({
        title: '已经打过卡了',
        content: `今天 ${e.existing.time || ''} 已经${t.label}过一次了${e.existing.created_by ? '（' + e.existing.created_by + '）' : ''}，确定再来一次吗？`,
        confirmText: '确定再记',
        success: async (res) => {
          if (res.confirm) await doCheckin(t, true)
        }
      })
    } else {
      uni.showToast({ title: e.message || '打卡失败', icon: 'none' })
    }
  }
}

function goCheckinTypes() {
  uni.navigateTo({ url: '/pages/checkin-types/checkin-types' })
}
async function goPetEdit() {
  if (!(await requireLogin())) return
  const q = pet.value ? `?id=${pet.value.id}` : ''
  uni.navigateTo({ url: '/pages/pet-edit/pet-edit' + q })
}
function goReminders() {
  uni.navigateTo({ url: '/pages/reminders/reminders' })
}
async function goWeightAdd() {
  if (!(await requireLogin())) return
  uni.navigateTo({ url: '/pages/weight-add/weight-add' })
}
</script>

<style>
.page {
  min-height: 100vh;
  padding-bottom: 40rpx;
}
.demo-tag {
  margin: 20rpx 20rpx 0;
  padding: 14rpx 20rpx;
  border-radius: 16rpx;
  background: var(--pending-bg);
  color: var(--pending-text);
  font-size: 24rpx;
  text-align: center;
}
.head {
  padding: 28rpx 28rpx 8rpx;
}
.app-title {
  align-items: center;
}
.app-paw {
  width: 44rpx;
  height: 44rpx;
  margin-right: 10rpx;
  flex-shrink: 0;
}
.app-name {
  font-size: 40rpx;
  font-weight: bold;
}
.bell {
  width: 44rpx;
  height: 44rpx;
  padding: 8rpx;
}
.section-head {
  margin: 28rpx 28rpx 0;
}
.manage-link {
  color: var(--primary);
  font-size: 26rpx;
  margin-left: 16rpx;
  flex-shrink: 0;
}
.no-margin {
  margin-bottom: 0;
}
.task-card {
  padding-top: 8rpx;
  padding-bottom: 8rpx;
}
.task-row {
  padding: 22rpx 0;
  border-top: 1rpx solid var(--line);
}
.task-row:first-child {
  border-top: none;
}
.check {
  width: 56rpx;
  height: 56rpx;
  line-height: 56rpx;
  text-align: center;
  border-radius: 50%;
  border: 2rpx solid var(--primary);
  color: #ffffff;
  font-size: 32rpx;
  flex-shrink: 0;
}
.check.done {
  background: var(--primary);
}
.task-icon {
  width: 48rpx;
  height: 48rpx;
  margin: 0 20rpx;
  flex-shrink: 0;
}
.task-label {
  font-size: 32rpx;
  display: block;
}
.task-hint {
  display: block;
  margin-top: 4rpx;
}
.task-time {
  font-size: 26rpx;
  flex-shrink: 0;
}
.tip {
  margin: 0 28rpx;
  line-height: 1.6;
}
.remind-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.remind-icon {
  width: 56rpx;
  height: 56rpx;
  margin-right: 20rpx;
  flex-shrink: 0;
}
.remind-info {
  display: flex;
  flex-direction: column;
  flex: 1;
}
.remind-title {
  font-size: 32rpx;
  font-weight: bold;
  margin-bottom: 8rpx;
}
.remind-sub {
  color: var(--muted);
  font-size: 26rpx;
}
.empty {
  text-align: center;
  padding: 40rpx 0;
}
.empty-pet {
  text-align: center;
  padding: 60rpx 28rpx;
  font-size: 30rpx;
}
.footer {
  text-align: center;
  padding: 20rpx 0;
}
</style>
