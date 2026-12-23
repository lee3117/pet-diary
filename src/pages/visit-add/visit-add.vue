<template>
  <view class="page">
    <view class="card form">
      <view class="field">
        <text class="label">就诊日期 *</text>
        <picker mode="date" :value="form.visit_date" @change="form.visit_date = $event.detail.value">
          <view class="input picker">{{ form.visit_date }}</view>
        </picker>
      </view>
      <view class="field">
        <text class="label">医院</text>
        <input class="input" v-model="form.hospital" placeholder="比如：小区门口宠物医院" maxlength="40" />
      </view>
      <view class="field">
        <text class="label">事由</text>
        <input class="input" v-model="form.reason" placeholder="比如：年度体检 / 打疫苗 / 拉肚子" maxlength="40" />
      </view>
      <view class="field">
        <text class="label">医生嘱咐（照着药单抄，不做诊断）</text>
        <textarea class="input textarea" v-model="form.diagnosis" placeholder="比如：按时吃药，一周后复查" maxlength="200" />
      </view>
      <view class="field">
        <text class="label">花费（元）</text>
        <input class="input" v-model="form.cost" type="digit" placeholder="比如：280" />
      </view>
      <view class="field">
        <text class="label">药单 / 化验单照片</text>
        <view class="photo-row">
          <image v-if="photoPreview" :src="photoPreview" class="photo-preview" mode="aspectFill" @click="choosePhoto" />
          <view v-else class="photo-add" @click="choosePhoto">+ 拍照 / 选图</view>
        </view>
        <text class="muted">照片只保存在你自己的后端 / 本机，不对外公开。</text>
      </view>
      <view class="field">
        <text class="label">备注</text>
        <input class="input" v-model="form.note" placeholder="其他想记的" maxlength="100" />
      </view>
      <view class="btn-primary" @click="onSave">保存</view>
    </view>
  </view>
</template>

<script setup>
// 添加就诊记录：药单照片可拍照上传到后端 uploads/；演示模式下只存本机临时路径
import { ref, reactive } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { todayStr } from '@/utils/date.js'
import { getCurrentPet, saveVisit } from '@/utils/store.js'
import { uploadImage } from '@/utils/api.js'
import { isDemo } from '@/utils/store.js'

const form = reactive({
  visit_date: todayStr(),
  hospital: '',
  reason: '',
  diagnosis: '',
  cost: '',
  photo_url: '',
  note: ''
})
const photoPreview = ref('')
let petId = ''

onLoad(async () => {
  const pet = await getCurrentPet()
  petId = pet ? pet.id : ''
})

function choosePhoto() {
  uni.chooseImage({
    count: 1,
    sizeType: ['compressed'],
    sourceType: ['album', 'camera'],
    success: (res) => {
      photoPreview.value = res.tempFilePaths[0]
      form.photo_url = res.tempFilePaths[0]
    }
  })
}

async function onSave() {
  if (!petId) {
    uni.showToast({ title: '请先添加宠物', icon: 'none' })
    return
  }
  // API 模式：先把照片传到后端，拿到 /uploads/xxx 地址再存记录
  if (photoPreview.value && !isDemo()) {
    try {
      const up = await uploadImage(photoPreview.value)
      form.photo_url = up.url || ''
    } catch (e) {
      uni.showToast({ title: '照片上传失败，先不存照片', icon: 'none' })
      form.photo_url = ''
    }
  }
  try {
    await saveVisit(petId, {
      ...form,
      cost: form.cost === '' ? null : Number(form.cost)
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
.textarea {
  height: 160rpx;
}
.photo-row {
  display: flex;
}
.photo-add {
  width: 200rpx;
  height: 200rpx;
  line-height: 200rpx;
  text-align: center;
  border: 2rpx dashed var(--line);
  border-radius: 16rpx;
  color: var(--muted);
  font-size: 28rpx;
  background: #ffffff;
}
.photo-preview {
  width: 200rpx;
  height: 200rpx;
  border-radius: 16rpx;
}
</style>
