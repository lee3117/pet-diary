<template>
  <view class="page">
    <view class="card" v-if="visits.length">
      <view v-for="v in visits" :key="v.id" class="visit-row" @click="showDetail(v)">
        <image class="visit-icon" src="/static/icons/cross.png" mode="aspectFit" />
        <view class="visit-info">
          <text class="visit-title">{{ v.visit_date }} · {{ v.hospital || '未填医院' }}</text>
          <text class="muted">{{ v.reason || '就诊' }}{{ v.cost ? ` · ¥${v.cost}` : '' }}{{ v.photo_url ? ' · 有照片' : '' }}</text>
        </view>
        <text class="muted">›</text>
      </view>
    </view>
    <view v-else class="empty">
      <text class="muted">还没有就诊记录，去医院回来随手记一笔</text>
    </view>

    <view class="fab-wrap">
      <view class="btn-primary fab" @click="goAdd">+ 添加就诊记录</view>
    </view>

    <view class="footer">
      <text class="muted">就诊记录只是你自己存档的病历本，不构成诊疗建议</text>
    </view>

    <!-- 就诊详情弹窗：系统弹窗放不下图片，改用自定义弹窗 -->
    <view v-if="detailVisible" class="mask" @click="closeDetail">
      <view class="detail-card" @click.stop>
        <text class="detail-title">就诊详情</text>
        <scroll-view scroll-y class="detail-body">
          <view class="detail-row"><text class="detail-label">日期</text><text class="detail-value">{{ detailVisit.visit_date }}</text></view>
          <view class="detail-row"><text class="detail-label">医院</text><text class="detail-value">{{ detailVisit.hospital || '未填' }}</text></view>
          <view class="detail-row"><text class="detail-label">事由</text><text class="detail-value">{{ detailVisit.reason || '未填' }}</text></view>
          <view class="detail-row" v-if="detailVisit.diagnosis"><text class="detail-label">医生嘱咐</text><text class="detail-value">{{ detailVisit.diagnosis }}</text></view>
          <view class="detail-row" v-if="detailVisit.cost"><text class="detail-label">花费</text><text class="detail-value">¥{{ detailVisit.cost }}</text></view>
          <view class="detail-row" v-if="detailVisit.note"><text class="detail-label">备注</text><text class="detail-value">{{ detailVisit.note }}</text></view>
          <view class="detail-photo">
            <text class="detail-label">药单 / 化验单照片</text>
            <image v-if="photoSrc" :src="photoSrc" class="photo" mode="aspectFill" @click="previewPhoto" />
            <text v-else class="muted">没有上传照片</text>
            <text v-if="photoSrc" class="muted photo-tip">点图片看完整大图</text>
          </view>
        </scroll-view>
        <view class="detail-actions">
          <view class="detail-btn" @click="closeDetail">关闭</view>
          <view class="detail-btn danger" @click="onDeleteDetail">删除这条</view>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup>
// 就诊记录列表：点一行看详情（自定义弹窗，可看照片、点图放大、删除）
import { ref, computed } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { getCurrentPet, getVisits, deleteVisit } from '@/utils/store.js'
import { resolveFileUrl } from '@/utils/api.js'
import { requireLogin } from '@/utils/guard.js'

const pet = ref(null)
const visits = ref([])
const detailVisible = ref(false)
const detailVisit = ref(null)

async function load() {
  pet.value = await getCurrentPet()
  if (!pet.value) return
  visits.value = await getVisits(pet.value.id)
}

onShow(() => {
  load()
})

async function goAdd() {
  if (!(await requireLogin())) return
  uni.navigateTo({ url: '/pages/visit-add/visit-add' })
}

function showDetail(v) {
  detailVisit.value = v
  detailVisible.value = true
}

function closeDetail() {
  detailVisible.value = false
  detailVisit.value = null
}

/** 照片地址：后端存的 /uploads/xxx 拼成完整地址，本机临时图原样用 */
const photoSrc = computed(() => {
  if (!detailVisit.value || !detailVisit.value.photo_url) return ''
  return resolveFileUrl(detailVisit.value.photo_url)
})

/** 点图片：系统图片预览，可缩放、滑动看完整大图 */
function previewPhoto() {
  if (!photoSrc.value) return
  uni.previewImage({
    urls: [photoSrc.value],
    current: photoSrc.value
  })
}

async function onDeleteDetail() {
  if (!detailVisit.value) return
  if (!(await requireLogin())) return
  const id = detailVisit.value.id
  uni.showModal({
    title: '确认删除',
    content: '确定删除这条就诊记录吗？照片也会一起删掉。',
    confirmColor: '#d66a5e',
    success: async (res) => {
      if (res.confirm) {
        await deleteVisit(id)
        closeDetail()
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
  padding-bottom: 160rpx;
}
.visit-row {
  display: flex;
  align-items: center;
  padding: 22rpx 0;
  border-top: 1rpx solid var(--line);
}
.visit-row:first-child {
  border-top: none;
}
.visit-icon {
  width: 44rpx;
  height: 44rpx;
  margin-right: 20rpx;
  flex-shrink: 0;
}
.visit-info {
  flex: 1;
  display: flex;
  flex-direction: column;
}
.visit-title {
  font-size: 30rpx;
  font-weight: bold;
  margin-bottom: 6rpx;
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
/* 详情弹窗 */
.mask {
  position: fixed;
  left: 0;
  right: 0;
  top: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 99;
}
.detail-card {
  width: 84%;
  max-height: 80vh;
  background: #fffaf3;
  border-radius: 24rpx;
  padding: 32rpx 28rpx;
  display: flex;
  flex-direction: column;
}
.detail-title {
  font-size: 36rpx;
  font-weight: bold;
  text-align: center;
  margin-bottom: 24rpx;
}
.detail-body {
  flex: 1;
}
.detail-row {
  display: flex;
  margin-bottom: 16rpx;
  font-size: 30rpx;
}
.detail-label {
  color: var(--muted);
  width: 140rpx;
  flex-shrink: 0;
}
.detail-value {
  flex: 1;
}
.detail-photo {
  display: flex;
  flex-direction: column;
  margin-top: 8rpx;
}
.detail-photo .detail-label {
  width: auto;
  margin-bottom: 12rpx;
}
.photo {
  width: 100%;
  height: 360rpx;
  border-radius: 16rpx;
  background: #ffffff;
}
.photo-tip {
  margin-top: 8rpx;
  font-size: 26rpx;
}
.detail-actions {
  display: flex;
  border-top: 1rpx solid var(--line);
  margin-top: 24rpx;
  padding-top: 24rpx;
}
.detail-btn {
  flex: 1;
  text-align: center;
  font-size: 32rpx;
  padding: 8rpx 0;
}
.detail-btn.danger {
  color: var(--danger);
  border-left: 1rpx solid var(--line);
}
</style>
