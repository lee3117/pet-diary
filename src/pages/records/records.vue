<template>
  <view class="page">
    <!-- 日期横滑条：最近 7 天 -->
    <scroll-view class="date-strip" scroll-x>
      <view
        v-for="d in weekDays"
        :key="d.date"
        class="date-cell"
        :class="{ active: d.date === selectedDate }"
        @click="selectDate(d.date)"
      >
        <text class="date-num">{{ d.num }}</text>
        <text class="date-week">{{ d.week }}</text>
      </view>
    </scroll-view>

    <view class="row-between list-head">
      <text class="date-title">{{ dateText(selectedDate) }}</text>
      <text class="muted">共{{ doneList.length }}条记录</text>
    </view>

    <!-- 时间线 -->
    <view class="card timeline" v-if="rows.length">
      <view v-for="(r, i) in rows" :key="r.key" class="tl-row" @click="onRowTap(r)">
        <view class="tl-icon" :style="{ background: r.bg }"><image class="tl-icon-img" :src="iconSrc(r.icon)" mode="aspectFit" /></view>
        <view class="tl-line" v-if="i < rows.length - 1"></view>
        <view class="tl-main">
          <text class="tl-time">{{ r.time }}</text>
          <text class="tl-label">{{ r.label }}</text>
        </view>
        <text class="pill" :class="r.done ? 'pill-done' : 'pill-pending'">
          {{ r.done ? '已完成' : '待进行' }}
        </text>
      </view>
    </view>
    <view v-else class="empty">
      <text class="muted">这天还没有记录</text>
    </view>

    <!-- 记一笔 -->
    <view class="fab-wrap">
      <view class="btn-primary fab" @click="goAdd"><image class="fab-icon" src="/static/icons/pencil-white.png" mode="aspectFit" /> 记一笔</view>
    </view>
  </view>
</template>

<script setup>
// 记录页：按日期看时间线；今天未做的待办显示“待进行”，点一行可删除已打卡项
import { ref, computed } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { checkinType, homeCheckinTypes, iconSrc } from '@/data/checkin-types.js'
import { todayStr, addDays, weekdayLabel, dateText } from '@/utils/date.js'
import { getCurrentPet, getCheckinTypes, getCheckins, deleteCheckin } from '@/utils/store.js'
import { requireLogin } from '@/utils/guard.js'

const pet = ref(null)
const selectedDate = ref(todayStr())
const doneList = ref([])
const allTypes = ref([])

// 最近 7 天（含今天），按日期升序
const weekDays = computed(() => {
  const out = []
  for (let i = 6; i >= 0; i--) {
    const d = addDays(todayStr(), -i)
    const [, m, day] = d.split('-').map(Number)
    out.push({ date: d, num: `${m}/${day}`, week: weekdayLabel(d).replace('周', '') })
  }
  return out
})

/** 时间线行：已打卡的 +（仅当天）未打的待办 */
const rows = computed(() => {
  const isToday = selectedDate.value === todayStr()
  const map = {}
  for (const c of doneList.value) {
    map[c.type] = c
  }
  const list = []
  // 待办 = 配置里显示在首页的项；其他类型（喂药、已隐藏的自定义项）的已打卡记录追加在后面
  const types = homeCheckinTypes(allTypes.value).map(t => t.id)
  for (const type of types) {
    const t = checkinType(type, allTypes.value)
    const c = map[type]
    if (c) {
      list.push({ key: c.id, icon: t.icon, bg: '#f3dcd8', time: c.time, label: `${t.label}已完成${c.created_by ? ' · ' + c.created_by : ''}`, done: true, checkin: c })
    } else if (isToday) {
      list.push({ key: 'pending-' + type, icon: t.icon, bg: '#f6efe8', time: '', label: `${t.label}待进行`, done: false, type })
    }
  }
  for (const c of doneList.value) {
    if (!types.includes(c.type)) {
      const t = checkinType(c.type, allTypes.value)
      list.push({ key: c.id, icon: t.icon, bg: '#f3dcd8', time: c.time, label: `${t.label}已完成`, done: true, checkin: c })
    }
  }
  // 按时间排序（待进行排最后）
  list.sort((a, b) => {
    if (a.done && !b.done) return -1
    if (!a.done && b.done) return 1
    return (a.time || '99').localeCompare(b.time || '99')
  })
  return list
})

async function load() {
  pet.value = await getCurrentPet()
  if (!pet.value) {
    // 未登录 / 没有宠物：清空记录（退出登录后不残留）
    allTypes.value = []
    doneList.value = []
    return
  }
  allTypes.value = await getCheckinTypes(pet.value.id)
  doneList.value = await getCheckins(pet.value.id, selectedDate.value)
}

function selectDate(d) {
  selectedDate.value = d
  load()
}

onShow(() => {
  load()
})

async function goAdd() {
  if (!(await requireLogin())) return
  uni.navigateTo({ url: `/pages/checkin-add/checkin-add?date=${selectedDate.value}` })
}

/** 点已打卡行：可删除；点待进行行：直接打卡 */
async function onRowTap(r) {
  // 点未打卡行=去打卡（写），点已打卡行=删除（写）：都要先登录
  if (!(await requireLogin())) return
  if (!r.done) {
    uni.navigateTo({ url: `/pages/checkin-add/checkin-add?date=${selectedDate.value}&type=${r.type}` })
    return
  }
  uni.showActionSheet({
    itemList: ['删除这条记录'],
    success: async (res) => {
      if (res.tapIndex === 0) {
        await deleteCheckin(r.checkin.id)
        uni.showToast({ title: '已删除', icon: 'success' })
        await load()
      }
    }
  })
}
</script>

<style>
.page {
  min-height: 100vh;
  padding-bottom: 140rpx;
}
.date-strip {
  white-space: nowrap;
  padding: 20rpx 10rpx;
}
.date-cell {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  width: 104rpx;
  padding: 16rpx 0;
  margin: 0 8rpx;
  border-radius: 20rpx;
  background: var(--card);
  border: 1rpx solid var(--line);
}
.date-cell.active {
  background: var(--primary-light);
  border-color: var(--primary);
}
.date-num {
  font-size: 30rpx;
  font-weight: bold;
}
.date-week {
  font-size: 24rpx;
  color: var(--muted);
  margin-top: 6rpx;
}
.list-head {
  margin: 12rpx 28rpx 0;
}
.date-title {
  font-size: 32rpx;
  font-weight: bold;
  color: var(--primary-dark);
}
.timeline {
  padding-top: 8rpx;
  padding-bottom: 8rpx;
}
.tl-row {
  display: flex;
  align-items: center;
  padding: 22rpx 0;
  position: relative;
}
.tl-icon {
  width: 88rpx;
  height: 88rpx;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.tl-line {
  position: absolute;
  left: 43rpx;
  top: 110rpx;
  width: 2rpx;
  height: 24rpx;
  border-left: 2rpx dashed var(--line);
}
.tl-main {
  flex: 1;
  margin-left: 24rpx;
  display: flex;
  flex-direction: column;
}
.tl-time {
  font-size: 30rpx;
  font-weight: bold;
}
.tl-label {
  font-size: 28rpx;
  margin-top: 6rpx;
}
.empty {
  text-align: center;
  padding: 100rpx 0;
}
.fab-wrap {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 120rpx;
  display: flex;
  justify-content: flex-end;
  padding: 0 32rpx;
  pointer-events: none;
}
.fab {
  pointer-events: auto;
  padding: 20rpx 40rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 6rpx 20rpx rgba(201, 143, 138, 0.45);
}
.tl-icon-img {
  width: 48rpx;
  height: 48rpx;
}
.fab-icon {
  width: 32rpx;
  height: 32rpx;
  margin-right: 8rpx;
}
</style>
