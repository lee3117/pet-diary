<template>
  <view class="page">
    <view class="card" v-if="upcoming.length">
      <view class="section-title">待办提醒</view>
      <view v-for="r in upcoming" :key="r.id" class="rem-row">
        <view class="check" :class="{ done: r.done }" @click="onToggle(r)">
          <text v-if="r.done">✓</text>
        </view>
        <view class="rem-info" @click="goEdit(r.id)">
          <text class="rem-title">{{ reminderKindLabel(r.kind) }} · {{ r.title }}</text>
          <text class="muted">下次 {{ r.due_date }} · {{ daysText(r.due_date) }}</text>
        </view>
        <text class="del-btn" @click="onDelete(r)">删除</text>
      </view>
    </view>

    <view class="card" v-if="doneList.length">
      <view class="section-title">已完成</view>
      <view v-for="r in doneList" :key="r.id" class="rem-row">
        <view class="check done"><text>✓</text></view>
        <view class="rem-info">
          <text class="rem-title done-text">{{ reminderKindLabel(r.kind) }} · {{ r.title }}</text>
          <text class="muted">{{ r.due_date }} 已完成</text>
        </view>
        <text class="del-btn" @click="onDelete(r)">删除</text>
      </view>
    </view>

    <view v-if="!upcoming.length && !doneList.length" class="empty">
      <text class="muted">还没有提醒，疫苗、驱虫都靠它记着</text>
    </view>

    <view class="fab-wrap">
      <view class="btn-primary fab" @click="goEdit('')">+ 添加提醒</view>
    </view>

    <view class="footer">
      <text class="muted">微信订阅消息一次授权只能推一次，到期提醒以小程序内待办为准</text>
    </view>
  </view>
</template>

<script setup>
// 提醒事项列表：待办 / 已完成；点勾完成，点行编辑
import { ref, computed } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { reminderKindLabel } from '@/data/checkin-types.js'
import { daysUntil } from '@/utils/date.js'
import { getCurrentPet, getReminders, setReminderDone, deleteReminder } from '@/utils/store.js'
import { requireLogin } from '@/utils/guard.js'

const pet = ref(null)
const all = ref([])

const upcoming = computed(() => all.value.filter(r => !r.done))
const doneList = computed(() => all.value.filter(r => r.done))

function daysText(due) {
  const n = daysUntil(due)
  if (n < 0) return `已过期 ${-n} 天`
  if (n === 0) return '就是今天'
  return `剩余 ${n} 天`
}

async function load() {
  pet.value = await getCurrentPet()
  if (!pet.value) return
  all.value = await getReminders(pet.value.id)
}

onShow(() => {
  load()
})

async function onToggle(r) {
  if (!(await requireLogin())) return
  await setReminderDone(r.id, !r.done)
  await load()
}

async function goEdit(id) {
  if (!(await requireLogin())) return
  uni.navigateTo({ url: '/pages/reminder-edit/reminder-edit' + (id ? `?id=${id}` : '') })
}

async function onDelete(r) {
  if (!(await requireLogin())) return
  uni.showModal({
    title: '确认删除',
    content: `确定删除「${r.title}」这条提醒吗？`,
    confirmColor: '#d66a5e',
    success: async (res) => {
      if (res.confirm) {
        await deleteReminder(r.id)
        await load()
      }
    }
  })
}
</script>

<style>
.page {
  min-height: 100vh;
  padding-bottom: 160rpx;
}
.rem-row {
  display: flex;
  align-items: center;
  padding: 20rpx 0;
  border-top: 1rpx solid var(--line);
}
.rem-row:first-child {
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
.rem-info {
  flex: 1;
  margin-left: 20rpx;
  display: flex;
  flex-direction: column;
}
.rem-title {
  font-size: 30rpx;
  margin-bottom: 6rpx;
}
.done-text {
  text-decoration: line-through;
  color: var(--muted);
}
.del-btn {
  color: var(--danger);
  font-size: 26rpx;
  padding: 10rpx 8rpx;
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
  box-shadow: 0 6rpx 20rpx rgba(201, 143, 138, 0.45);
}
.footer {
  text-align: center;
  padding: 20rpx 28rpx;
}
</style>
