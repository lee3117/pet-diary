<template>
  <view class="page">
    <view class="card form">
      <view class="field">
        <text class="label">体重（kg）*</text>
        <input class="input big-input" v-model="weight" type="digit" placeholder="比如：4.2" />
      </view>
      <view class="field">
        <text class="label">测量日期</text>
        <picker mode="date" :value="date" @change="date = $event.detail.value">
          <view class="input picker">{{ date }}</view>
        </picker>
      </view>
      <view class="field">
        <text class="label">备注</text>
        <input class="input" v-model="note" placeholder="比如：早上空腹称的" maxlength="100" />
      </view>
      <view class="btn-primary" @click="onSave">保存</view>
      <view class="muted tip">保存后会同步更新宠物档案里的当前体重。</view>
    </view>
  </view>
</template>

<script setup>
// 记录体重：保存后同步更新宠物档案的当前体重
import { ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { todayStr } from '@/utils/date.js'
import { getCurrentPet, addWeight, savePet } from '@/utils/store.js'

const weight = ref('')
const date = ref(todayStr())
const note = ref('')
let pet = null

onLoad(async () => {
  pet = await getCurrentPet()
  if (pet && pet.weight != null) weight.value = String(pet.weight)
})

async function onSave() {
  const w = Number(weight.value)
  if (!weight.value || isNaN(w) || w <= 0 || w > 200) {
    uni.showToast({ title: '请填一个合理的体重', icon: 'none' })
    return
  }
  if (!pet) {
    uni.showToast({ title: '请先添加宠物', icon: 'none' })
    return
  }
  try {
    await addWeight(pet.id, { weight: w, date: date.value, note: note.value })
    await savePet({ ...pet, weight: w })
    uni.showToast({ title: '已记录', icon: 'success' })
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
.big-input {
  font-size: 40rpx;
  font-weight: bold;
}
.tip {
  display: block;
  margin-top: 20rpx;
  text-align: center;
}
</style>
