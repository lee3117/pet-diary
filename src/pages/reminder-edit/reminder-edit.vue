<template>
  <view class="page">
    <view class="card form">
      <view class="field">
        <text class="label">提醒种类</text>
        <view class="chips">
          <view
            v-for="k in REMINDER_KINDS"
            :key="k.id"
            class="chip"
            :class="{ active: form.kind === k.id }"
            @click="form.kind = k.id"
          >
            {{ k.label }}
          </view>
        </view>
      </view>
      <view class="field">
        <text class="label">标题 *</text>
        <input class="input" v-model="form.title" placeholder="比如：猫三联 / 内驱 / 年度体检" maxlength="30" />
      </view>
      <view class="field">
        <text class="label">下次日期 *</text>
        <picker mode="date" :value="form.due_date" @change="form.due_date = $event.detail.value">
          <view class="input picker">{{ form.due_date || '请选择' }}</view>
        </picker>
      </view>
      <view class="field">
        <text class="label">重复周期（天，0 = 只提醒一次）</text>
        <input class="input" v-model="form.cycle_days" type="number" placeholder="比如疫苗 365，驱虫 90" />
      </view>
      <view class="field">
        <text class="label">备注</text>
        <input class="input" v-model="form.note" placeholder="比如：去小区门口那家医院" maxlength="100" />
      </view>
      <view class="btn-primary" @click="onSave">保存</view>
    </view>
  </view>
</template>

<script setup>
// 设置提醒：新增 / 编辑
import { reactive } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { REMINDER_KINDS } from '@/data/checkin-types.js'
import { todayStr, addDays } from '@/utils/date.js'
import { getCurrentPet, getReminders, saveReminder } from '@/utils/store.js'

const form = reactive({
  id: '',
  kind: 'vaccine',
  title: '',
  due_date: addDays(todayStr(), 30),
  cycle_days: '',
  note: ''
})

let petId = ''

onLoad(async (query) => {
  const pet = await getCurrentPet()
  petId = pet ? pet.id : ''
  if (!query.id) return
  const list = await getReminders(petId)
  const r = list.find(x => String(x.id) === String(query.id))
  if (!r) return
  Object.assign(form, {
    id: r.id,
    kind: r.kind || 'vaccine',
    title: r.title || '',
    due_date: r.due_date || '',
    cycle_days: r.cycle_days != null ? String(r.cycle_days) : '',
    note: r.note || ''
  })
})

async function onSave() {
  if (!form.title.trim()) {
    uni.showToast({ title: '请先填标题', icon: 'none' })
    return
  }
  if (!form.due_date) {
    uni.showToast({ title: '请选择下次日期', icon: 'none' })
    return
  }
  try {
    await saveReminder(petId, {
      ...form,
      title: form.title.trim(),
      cycle_days: form.cycle_days === '' ? null : Number(form.cycle_days)
    })
    uni.showToast({ title: '已保存', icon: 'success' })
    setTimeout(() => uni.navigateBack(), 600)
  } catch (e) {
    if (!e.silent) uni.showToast({ title: e.message || '保存失败', icon: 'none' })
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
</style>
