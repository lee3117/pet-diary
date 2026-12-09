<template>
  <view class="page">
    <view class="card form">
      <view class="field">
        <text class="label">名称 *</text>
        <input class="input" v-model="form.label" placeholder="比如：溜猫" maxlength="10" />
      </view>
      <view class="field">
        <text class="label">图标</text>
        <view class="chips">
          <view
            v-for="icon in ICON_OPTIONS"
            :key="icon"
            class="chip icon-chip"
            :class="{ active: form.icon === icon }"
            @click="form.icon = icon"
          ><image class="icon-img" :src="iconSrc(icon)" mode="aspectFit" /></view>
        </view>
      </view>
      <view class="field">
        <text class="label">提示（显示在名称下面，可不填）</text>
        <input class="input" v-model="form.hint" placeholder="比如：建议 20 分钟" maxlength="40" />
      </view>
      <view class="field row-between">
        <text class="label no-margin">显示在今日待办（{{ homeCount }}/{{ MAX_HOME }}）</text>
        <switch :checked="form.showOnHome" :disabled="!form.showOnHome && homeCount >= MAX_HOME" @change="form.showOnHome = $event.detail.value" />
      </view>
      <view class="muted field-note">首页最多展示 {{ MAX_HOME }} 项{{ homeCount >= MAX_HOME && !form.showOnHome ? '，已经满了，先去配置页关掉一项才能再打开这项' : '' }}。关掉后不出现在首页待办和统计里，但仍能在“记一笔”里选到。</view>
      <view class="field row-between">
        <text class="label no-margin">同一天重复打卡要先确认</text>
        <switch :checked="form.dupCheck" @change="form.dupCheck = $event.detail.value" />
      </view>
      <view class="muted field-note">打开后当天第二次打卡会先弹窗确认，避免重复喂、重复喂药。</view>
      <view class="btn-primary" @click="onSave">保存</view>
    </view>
  </view>
</template>

<script setup>
// 新建 / 编辑打卡项：名称、图标、提示、是否进今日待办、是否防重复
import { reactive, ref, computed } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { ICON_OPTIONS, MAX_HOME_CHECKIN_TYPES, iconSrc } from '@/data/checkin-types.js'
import { getCurrentPet, getCheckinTypes, saveCheckinType } from '@/utils/store.js'

const MAX_HOME = MAX_HOME_CHECKIN_TYPES
const allTypes = ref([])
const homeCount = computed(() => allTypes.value.filter(t => t.showOnHome).length)

const form = reactive({
  id: '',
  dbId: null,
  label: '',
  icon: 'cat',
  hint: '',
  dupCheck: false,
  showOnHome: true,
  sortOrder: 0,
  isBuiltin: false,
})

let petId = ''
const isNew = ref(true)

onLoad(async (query) => {
  const pet = await getCurrentPet()
  petId = pet ? pet.id : ''
  if (petId) allTypes.value = await getCheckinTypes(petId)
  if (!query.id) {
    // 新建：首页还有空位才默认进首页，满了就默认不进，避免保存时被拦
    form.showOnHome = homeCount.value < MAX_HOME
    return
  }
  const t = allTypes.value.find(x => String(x.id) === String(query.id))
  if (!t) return
  isNew.value = false
  Object.assign(form, { ...t })
})

async function onSave() {
  if (!petId) {
    uni.showToast({ title: '请先添加宠物', icon: 'none' })
    return
  }
  if (!form.label.trim()) {
    uni.showToast({ title: '请先填名称', icon: 'none' })
    return
  }
  // 双保险：开关已在满 5 时禁用，后端也会拦，这里先给一句明白话
  const wasShown = !isNew.value && allTypes.value.some(t => String(t.id) === String(form.id) && t.showOnHome)
  if (form.showOnHome && !wasShown && homeCount.value >= MAX_HOME) {
    uni.showToast({ title: `首页最多展示 ${MAX_HOME} 项，先关掉一项`, icon: 'none' })
    return
  }
  try {
    await saveCheckinType(petId, { ...form, label: form.label.trim() })
    uni.showToast({ title: '已保存', icon: 'success' })
    setTimeout(() => uni.navigateBack(), 600)
  } catch (e) {
    uni.showToast({ title: e.message || '保存失败', icon: 'none' })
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
.field-note {
  margin: -16rpx 0 28rpx;
  line-height: 1.6;
}
.label {
  display: block;
  font-size: 28rpx;
  font-weight: bold;
  margin-bottom: 12rpx;
}
.label.no-margin {
  margin-bottom: 0;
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
.icon-chip {
  padding: 12rpx 20rpx;
  display: flex;
  align-items: center;
  justify-content: center;
}
.icon-img {
  width: 44rpx;
  height: 44rpx;
}
</style>
