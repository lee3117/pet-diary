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
        <text class="label">药单 / 化验单照片（最多 2 张）</text>
        <view class="photo-row">
          <view v-for="(src, i) in photos" :key="src + i" class="photo-item">
            <image :src="src" class="photo-preview" mode="aspectFill" @click="previewPhoto(i)" />
            <view class="photo-del" @click="removePhoto(i)">×</view>
          </view>
          <view v-if="photos.length < MAX_PHOTOS" class="photo-add" @click="choosePhoto">+ 拍照 / 选图</view>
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
// 添加就诊记录：药单照片最多 2 张，拍照上传到云存储；演示模式下只存本机临时路径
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
  note: ''
})
const MAX_PHOTOS = 2
const photos = ref([]) // 本机临时路径，最多 MAX_PHOTOS 张
let petId = ''

onLoad(async () => {
  const pet = await getCurrentPet()
  petId = pet ? pet.id : ''
})

function choosePhoto() {
  const remain = MAX_PHOTOS - photos.value.length
  if (remain <= 0) return
  uni.chooseImage({
    count: remain,
    sizeType: ['compressed'],
    sourceType: ['album', 'camera'],
    success: (res) => {
      photos.value = photos.value.concat(res.tempFilePaths).slice(0, MAX_PHOTOS)
    }
  })
}

function removePhoto(i) {
  photos.value.splice(i, 1)
}

function previewPhoto(i) {
  uni.previewImage({ urls: photos.value, current: photos.value[i] })
}

async function onSave() {
  if (!petId) {
    uni.showToast({ title: '请先添加宠物', icon: 'none' })
    return
  }
  // API 模式：先逐张把照片传到云存储，拿到 fileID 再存记录；演示模式存本机临时路径
  let photoUrls = photos.value.slice()
  if (photoUrls.length && !isDemo()) {
    const uploaded = []
    let failed = 0
    for (const path of photoUrls) {
      try {
        const up = await uploadImage(path)
        if (up && up.url) uploaded.push(up.url)
        else failed++
      } catch (e) {
        failed++
      }
    }
    if (failed) uni.showToast({ title: '有照片上传失败，先不存那几张', icon: 'none' })
    photoUrls = uploaded
  }
  try {
    await saveVisit(petId, {
      ...form,
      // photo_url 保留第一张，兼容老版本读取；photo_urls 是完整列表（最多 2 张）
      photo_url: photoUrls[0] || '',
      photo_urls: photoUrls,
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
  gap: 20rpx;
}
.photo-item {
  position: relative;
}
.photo-del {
  position: absolute;
  top: -14rpx;
  right: -14rpx;
  width: 44rpx;
  height: 44rpx;
  line-height: 40rpx;
  text-align: center;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.55);
  color: #ffffff;
  font-size: 32rpx;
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
