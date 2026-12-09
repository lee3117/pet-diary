<template>
  <view class="page">
    <view class="card form">
      <view class="field">
        <text class="label">打卡类型</text>
        <view class="chips">
          <view
            v-for="t in allTypes"
            :key="t.id"
            class="chip"
            :class="{ active: form.type === t.id }"
            @click="form.type = t.id"
          >
            <image class="chip-icon" :src="iconSrc(t.icon)" mode="aspectFit" /> {{ t.label }}
          </view>
        </view>
        <text class="muted" @click="goCheckinTypes">没有想要的？去打卡配置里新建 ›</text>
      </view>
      <view class="field">
        <text class="label">日期</text>
        <picker mode="date" :value="form.date" @change="form.date = $event.detail.value">
          <view class="input picker">{{ form.date }}</view>
        </picker>
      </view>
      <view class="field">
        <text class="label">时间</text>
        <picker mode="time" :value="form.time" @change="form.time = $event.detail.value">
          <view class="input picker">{{ form.time }}</view>
        </picker>
      </view>
      <view class="field">
        <text class="label">谁记的（多人合养时写名字，避免重复喂）</text>
        <input class="input" v-model="form.created_by" placeholder="比如：我 / 老公 / 妈妈" maxlength="10" />
      </view>
      <view class="field">
        <text class="label">备注</text>
        <input class="input" v-model="form.note" placeholder="比如：吃了 30g 猫粮" maxlength="100" />
      </view>
      <view class="btn-primary" @click="onSave">保存打卡</view>
    </view>
  </view>
</template>

<script setup>
// 记一笔：手动补打卡（可改日期时间）；喂食/喂药重复时后端会 409，弹窗确认后强制再记
import { reactive, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { CHECKIN_TYPES, iconSrc } from '@/data/checkin-types.js'
import { todayStr, nowTimeStr } from '@/utils/date.js'
import { getCurrentPet, getCheckinTypes, addCheckin } from '@/utils/store.js'
import { DEFAULT_FEEDER } from '@/config.js'

const allTypes = ref(CHECKIN_TYPES)

const form = reactive({
  type: 'feed',
  date: todayStr(),
  time: nowTimeStr(),
  note: '',
  created_by: DEFAULT_FEEDER
})

let petId = ''

function goCheckinTypes() {
  uni.navigateTo({ url: '/pages/checkin-types/checkin-types' })
}

onLoad(async (query) => {
  if (query.date) form.date = query.date
  if (query.type) form.type = query.type
  const pet = await getCurrentPet()
  petId = pet ? pet.id : ''
  if (petId) allTypes.value = await getCheckinTypes(petId)
})

async function onSave(force = false) {
  if (!petId) {
    uni.showToast({ title: '请先添加宠物', icon: 'none' })
    return
  }
  try {
    await addCheckin(petId, { ...form }, force)
    uni.showToast({ title: '已记录', icon: 'success' })
    setTimeout(() => uni.navigateBack(), 600)
  } catch (e) {
    if (e.code === 'ALREADY_CHECKED_IN' && e.existing) {
      uni.showModal({
        title: '已经打过卡了',
        content: `这天 ${e.existing.time || ''} 已经记过一次了${e.existing.created_by ? '（' + e.existing.created_by + '）' : ''}，确定再记一次吗？`,
        confirmText: '确定再记',
        success: async (res) => {
          if (res.confirm) await onSave(true)
        }
      })
    } else {
      uni.showToast({ title: e.message || '保存失败', icon: 'none' })
    }
  }
}
</script>

<style>
.page {
  min-height: 100vh;
  padding-bottom: 40rpx;
}
.form {
  padding: 32rpx 28rpx;
}
.field {
  margin-bottom: 28rpx;
}
.label {
  display: block;
  font-size: 28rpx;
  font-weight: bold;
  margin-bottom: 12rpx;
}
.picker {
  color: var(--text);
}
.chips {
  display: flex;
  flex-wrap: wrap;
}
.chip {
  display: flex;
  align-items: center;
  padding: 14rpx 28rpx;
  border-radius: 40rpx;
  border: 2rpx solid var(--line);
  background: #ffffff;
  font-size: 28rpx;
  margin: 0 16rpx 16rpx 0;
}
.chip.active {
  border-color: var(--primary);
  background: var(--primary-light);
  color: var(--primary-dark);
}
.chip-icon {
  width: 36rpx;
  height: 36rpx;
  margin-right: 8rpx;
  flex-shrink: 0;
}
</style>
