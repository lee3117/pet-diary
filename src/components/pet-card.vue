<template>
  <view class="card-pink pet-card" @click="$emit('edit')">
    <image v-if="avatarSrc" :src="avatarSrc" class="avatar avatar-img" mode="aspectFill" />
    <view v-else class="avatar"><image class="avatar-icon" :src="speciesIconSrc" mode="aspectFit" /></view>
    <view class="pet-info">
      <view class="pet-name">{{ pet.name }}</view>
      <view class="pet-meta muted"><image class="meta-icon" src="/static/icons/paw.png" mode="aspectFit" /> {{ ageText }} · {{ pet.breed || speciesLabel(pet.species) }}</view>
      <view class="pet-meta muted"><image class="meta-icon" src="/static/icons/scale.png" mode="aspectFit" /> 体重 {{ pet.weight ? pet.weight + 'kg' : '未记录' }}</view>
    </view>
    <image v-if="editable" class="edit-btn" src="/static/icons/pencil.png" mode="aspectFit" />
  </view>
</template>

<script setup>
// 宠物档案卡（首页、我的页共用）
import { computed } from 'vue'
import { petAgeText } from '@/utils/date.js'
import { speciesLabel } from '@/data/checkin-types.js'
import { resolveAvatarUrl } from '@/utils/api.js'

const props = defineProps({
  pet: { type: Object, required: true },
  editable: { type: Boolean, default: true }
})

defineEmits(['edit'])

// 没有头像时按种类显示线条图标
const speciesIconSrc = computed(() => {
  if (props.pet.species === 'dog') return '/static/icons/dog.png'
  if (props.pet.species === 'cat') return '/static/icons/cat.png'
  return '/static/icons/paw.png'
})

// 有头像显示真照片，没有显示品种 emoji
const avatarSrc = computed(() => resolveAvatarUrl(props.pet.avatar_url))

const ageText = computed(() => petAgeText(props.pet.birthday) || '年龄未知')
</script>

<style>
.pet-card {
  display: flex;
  align-items: center;
  margin: 20rpx;
}
.avatar {
  width: 140rpx;
  height: 140rpx;
  line-height: 140rpx;
  text-align: center;
  font-size: 84rpx;
  border-radius: 50%;
  background: #fffaf3;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}
.avatar-img {
  line-height: normal;
}
.avatar-icon {
  width: 84rpx;
  height: 84rpx;
}
.meta-icon {
  width: 28rpx;
  height: 28rpx;
  vertical-align: -5rpx;
  margin-right: 6rpx;
}
.pet-info {
  flex: 1;
  margin-left: 28rpx;
  display: flex;
  flex-direction: column;
}
.pet-name {
  font-size: 40rpx;
  font-weight: bold;
  margin-bottom: 10rpx;
}
.pet-meta {
  font-size: 26rpx;
  margin-top: 6rpx;
}
.edit-btn {
  width: 36rpx;
  height: 36rpx;
  padding: 16rpx;
}
</style>
