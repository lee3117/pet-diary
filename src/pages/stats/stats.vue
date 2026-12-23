<template>
  <view class="page">
    <!-- 连续打卡 -->
    <view class="card-pink streak-card">
      <view class="row">
        <image class="streak-icon" src="/static/icons/flame.png" mode="aspectFit" />
        <view>
          <text class="streak-title">连续打卡</text>
          <text class="streak-num">连续打卡 {{ streak }} 天</text>
        </view>
        <text class="pill pill-done streak-week">本周打卡 {{ weekDays }} 天</text>
      </view>
      <text class="muted streak-sub">坚持就是胜利！持续打卡养成好习惯 ✨</text>
      <view class="row-between streak-foot">
        <text class="muted">本月打卡 {{ monthDays }} 天</text>
        <text class="muted">最长连续 {{ streak }} 天</text>
      </view>
    </view>

    <!-- 本周行为统计 -->
    <view class="card">
      <view class="row-between">
        <text class="section-title no-margin">本周行为统计</text>
        <text class="muted">本周共 {{ total }} 次</text>
      </view>
      <view class="bar-row" v-for="b in bars" :key="b.type">
        <view class="bar-label">
          <view class="bar-label-left"><image class="bar-icon" :src="iconSrc(b.icon)" mode="aspectFit" /><text>{{ b.label }}</text></view>
          <text class="muted">{{ b.count }}次</text>
        </view>
        <view class="bar-track">
          <view class="bar-fill" :style="{ width: b.pct }"></view>
        </view>
      </view>
    </view>

    <!-- 体重曲线 -->
    <view class="card">
      <view class="row-between">
        <text class="section-title no-margin">体重曲线</text>
        <text class="muted" @click="goWeightAdd">记录体重 ›</text>
      </view>
      <view v-if="weightPoints.length >= 2">
        <weight-chart :points="weightPoints" canvas-id="weight-chart-stats" :height-rpx="280" />
        <text class="muted">较上月 {{ weightDelta }} · 平均体重 {{ avgWeight }}kg · 共测量 {{ weightPoints.length }} 次</text>
      </view>
      <view v-else class="empty">
        <text class="muted">还没有体重记录，记两次就能看到曲线</text>
      </view>
    </view>

    <!-- 就诊记录入口 -->
    <view class="card link-card" @click="goVisits">
      <view class="row">
        <image class="link-icon" src="/static/icons/cross.png" mode="aspectFit" />
        <view class="link-info">
          <text class="link-title">就诊记录</text>
          <text class="muted">药单、化验单拍照存档，下次换医院直接给医生看</text>
        </view>
        <text class="muted">›</text>
      </view>
    </view>
  </view>
</template>

<script setup>
// 统计页：连续打卡 + 本周行为柱状图 + 体重曲线 + 就诊记录入口
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import WeightChart from '@/components/weight-chart.vue'
import { homeCheckinTypes, iconSrc } from '@/data/checkin-types.js'
import { todayStr, addDays } from '@/utils/date.js'
import { getCurrentPet, getCheckinTypes, getStats, getWeights } from '@/utils/store.js'
import { requireLogin } from '@/utils/guard.js'

const pet = ref(null)
const streak = ref(0)
const weekDays = ref(0)
const monthDays = ref(0)
const total = ref(0)
const bars = ref([])
const weightPoints = ref([])
const weightDelta = ref('')
const avgWeight = ref('')

async function load() {
  pet.value = await getCurrentPet()
  if (!pet.value) {
    // 未登录 / 没有宠物：统计数据一并清空（退出登录后不残留）
    total.value = 0
    streak.value = 0
    weekDays.value = 0
    monthDays.value = 0
    bars.value = []
    weightPoints.value = []
    weightDelta.value = ''
    avgWeight.value = ''
    return
  }
  const stats = await getStats(pet.value.id, 7)
  total.value = stats.total || 0
  streak.value = stats.streak || 0
  const types = homeCheckinTypes(await getCheckinTypes(pet.value.id))
  const max = Math.max(1, ...Object.values(stats.counts || {}))
  bars.value = types.map(t => ({
    type: t.id,
    icon: t.icon,
    label: t.label,
    count: (stats.counts || {})[t.id] || 0,
    pct: Math.round((((stats.counts || {})[t.id] || 0) / max) * 100) + '%'
  }))
  // 本周 / 本月打卡天数（去重日期）
  const today = todayStr()
  const daySet = new Set()
  const monthSet = new Set()
  const all = stats.recent || []
  for (const c of all) {
    if (c.date >= addDays(today, -6)) daySet.add(c.date)
    if (c.date.slice(0, 7) === today.slice(0, 7)) monthSet.add(c.date)
  }
  weekDays.value = daySet.size
  monthDays.value = monthSet.size
  // 体重
  const weights = await getWeights(pet.value.id)
  weightPoints.value = weights.slice(-30).map(w => ({ date: w.date, weight: +w.weight }))
  if (weightPoints.value.length >= 2) {
    const last = weightPoints.value[weightPoints.value.length - 1].weight
    const first = weightPoints.value[0].weight
    const d = last - first
    weightDelta.value = (d >= 0 ? '+' : '') + d.toFixed(1) + 'kg'
    avgWeight.value = (weightPoints.value.reduce((s, p) => s + p.weight, 0) / weightPoints.value.length).toFixed(2)
  }
}

onShow(() => {
  load()
})

async function goWeightAdd() {
  if (!(await requireLogin())) return
  uni.navigateTo({ url: '/pages/weight-add/weight-add' })
}
function goVisits() {
  uni.navigateTo({ url: '/pages/visits/visits' })
}
</script>

<style>
.page {
  min-height: 100vh;
  padding-bottom: 40rpx;
}
.no-margin {
  margin-bottom: 0;
}
.streak-card {
  padding: 32rpx 28rpx;
}
.streak-icon {
  width: 64rpx;
  height: 64rpx;
  margin-right: 20rpx;
  flex-shrink: 0;
}
.bar-label-left {
  display: flex;
  align-items: center;
}
.bar-icon {
  width: 36rpx;
  height: 36rpx;
  margin-right: 10rpx;
}
.streak-title {
  font-size: 36rpx;
  font-weight: bold;
  display: block;
}
.streak-num {
  font-size: 30rpx;
  display: block;
  margin-top: 6rpx;
}
.streak-week {
  margin-left: auto;
}
.streak-sub {
  display: block;
  margin-top: 16rpx;
}
.streak-foot {
  margin-top: 20rpx;
  padding-top: 16rpx;
  border-top: 1rpx solid rgba(74, 58, 52, 0.1);
}
.bar-row {
  margin-top: 24rpx;
}
.bar-label {
  display: flex;
  justify-content: space-between;
  font-size: 28rpx;
  margin-bottom: 10rpx;
}
.bar-track {
  height: 28rpx;
  background: var(--bg);
  border-radius: 14rpx;
  overflow: hidden;
}
.bar-fill {
  height: 100%;
  background: var(--primary);
  border-radius: 14rpx;
}
.empty {
  text-align: center;
  padding: 40rpx 0;
}
.link-card {
  padding: 28rpx;
}
.link-icon {
  width: 48rpx;
  height: 48rpx;
  margin-right: 20rpx;
  flex-shrink: 0;
}
.link-info {
  flex: 1;
  display: flex;
  flex-direction: column;
}
.link-title {
  font-size: 32rpx;
  font-weight: bold;
  margin-bottom: 6rpx;
}
</style>
