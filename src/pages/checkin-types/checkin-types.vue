<template>
  <view class="page">
    <view class="muted tip">每只宠物一份配置：新增、改名、换图标、隐藏、排序都在这里改，改完首页“今日待办”、记录页和统计页立刻跟着变。内置的 5 项不能删除，有打卡记录的自定义项也不能删除，只能先隐藏。</view>
    <view class="row-between home-pick">
      <text class="home-pick-title">首页展示</text>
      <text class="muted">{{ homeCount }}/{{ MAX_HOME }} 项</text>
    </view>
    <view class="muted tip">首页最多展示 5 项：右边开关就是选哪 5 项上首页，选满后先关掉一项，才能再打开另一项；没上首页的项仍能在“记一笔”里选到。</view>

    <view v-if="!pet" class="card empty">
      <text class="muted">还没有宠物档案，先去添加一只宠物</text>
      <view class="btn-primary" style="margin-top: 20rpx;" @click="goPetEdit">添加宠物</view>
    </view>

    <template v-else>
      <view class="card list-card">
        <view v-for="(t, i) in types" :key="t.id" class="type-row">
          <image class="type-icon" :src="iconSrc(t.icon)" mode="aspectFit" />
          <view class="type-info" @click="goEdit(t)">
            <text class="type-label">{{ t.label }}<text v-if="t.isBuiltin" class="muted builtin"> · 内置</text></text>
            <text class="muted type-hint">{{ t.hint || '无提示' }}{{ t.dupCheck ? ' · 防重复' : '' }}{{ t.showOnHome ? '' : ' · 已隐藏' }}</text>
          </view>
          <view class="type-ops">
            <text class="op" :class="{ disabled: i === 0 }" @click="onMove(t, -1)">↑</text>
            <text class="op" :class="{ disabled: i === types.length - 1 }" @click="onMove(t, 1)">↓</text>
            <switch :checked="t.showOnHome" :disabled="!t.showOnHome && homeCount >= MAX_HOME" @change="onToggleHome(t, $event.detail.value)" />
          </view>
          <text class="del" @click="onDelete(t)">删除</text>
        </view>
        <view v-if="!types.length" class="empty">
          <text class="muted">还没有打卡项，点下面新建一个</text>
        </view>
      </view>

      <view class="btn-primary add-btn" @click="goEdit(null)">+ 新建打卡项</view>
      <view class="muted foot">比如给猫加一个“溜猫”：新建 → 名称填“溜猫” → 图标选猫 → 打开“显示在今日待办” → 保存，首页就会多一行溜猫。</view>
    </template>
  </view>
</template>

<script setup>
// 打卡配置：每只宠物一份，新增 / 改名 / 换图标 / 隐藏 / 排序 / 删除；首页最多展示 5 项
import { ref, computed } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { MAX_HOME_CHECKIN_TYPES, iconSrc } from '@/data/checkin-types.js'
import { init, getCurrentPet, getCheckinTypes, saveCheckinType, deleteCheckinType, moveCheckinType } from '@/utils/store.js'
import { requireLogin } from '@/utils/guard.js'

const MAX_HOME = MAX_HOME_CHECKIN_TYPES
const pet = ref(null)
const types = ref([])
const homeCount = computed(() => types.value.filter(t => t.showOnHome).length)

async function load() {
  await init()
  pet.value = await getCurrentPet()
  if (!pet.value) return
  try {
    types.value = await getCheckinTypes(pet.value.id)
  } catch (e) {
    uni.showToast({ title: e.message || '打卡配置加载失败', icon: 'none' })
    types.value = []
  }
}

onShow(() => {
  load()
})

async function goPetEdit() {
  if (!(await requireLogin())) return
  uni.navigateTo({ url: '/pages/pet-edit/pet-edit' })
}
async function goEdit(t) {
  if (!(await requireLogin())) return
  const q = t ? `?id=${encodeURIComponent(t.id)}` : ''
  uni.navigateTo({ url: '/pages/checkin-type-edit/checkin-type-edit' + q })
}

async function onToggleHome(t, value) {
  if (!(await requireLogin())) { await load(); return }
  // 开关已在选满时禁用，这里是双保险：直接调接口绕过前端时后端也会拦
  if (value && !t.showOnHome && homeCount.value >= MAX_HOME) {
    uni.showToast({ title: `首页最多展示 ${MAX_HOME} 项，先关掉一项`, icon: 'none' })
    await load()
    return
  }
  try {
    await saveCheckinType(pet.value.id, { ...t, showOnHome: value })
    await load()
  } catch (e) {
    uni.showToast({ title: e.message || '保存失败', icon: 'none' })
    await load()
  }
}

async function onMove(t, dir) {
  if (!(await requireLogin())) return
  types.value = await moveCheckinType(pet.value.id, t, dir)
}

async function onDelete(t) {
  if (!(await requireLogin())) return
  uni.showModal({
    title: '删除打卡项',
    content: `确定删除“${t.label}”吗？${t.isBuiltin ? '内置项不能删除。' : '已有打卡记录时不能删除，只能隐藏。'}`,
    success: async (res) => {
      if (!res.confirm) return
      try {
        await deleteCheckinType(pet.value.id, t)
        uni.showToast({ title: '已删除', icon: 'success' })
        await load()
      } catch (e) {
        uni.showToast({ title: e.message || '删除失败', icon: 'none' })
      }
    }
  })
}
</script>

<style>
.page {
  min-height: 100vh;
  padding-bottom: 40rpx;
}
.tip {
  margin: 20rpx 28rpx 0;
  line-height: 1.6;
}
.home-pick {
  margin: 28rpx 28rpx 0;
}
.home-pick-title {
  font-size: 34rpx;
  font-weight: bold;
}
.list-card {
  padding-top: 8rpx;
  padding-bottom: 8rpx;
}
.type-row {
  display: flex;
  align-items: center;
  padding: 22rpx 0;
  border-top: 1rpx solid var(--line);
}
.type-row:first-child {
  border-top: none;
}
.type-icon {
  width: 44rpx;
  height: 44rpx;
  margin-right: 20rpx;
  flex-shrink: 0;
}
.type-info {
  flex: 1;
  display: flex;
  flex-direction: column;
}
.type-label {
  font-size: 32rpx;
  font-weight: bold;
}
.builtin {
  font-size: 24rpx;
  font-weight: normal;
}
.type-hint {
  margin-top: 4rpx;
}
.type-ops {
  display: flex;
  align-items: center;
  flex-shrink: 0;
}
.op {
  font-size: 32rpx;
  color: var(--primary);
  padding: 8rpx 12rpx;
}
.op.disabled {
  color: var(--line);
}
.del {
  font-size: 26rpx;
  color: var(--danger);
  padding: 8rpx 0 8rpx 16rpx;
  flex-shrink: 0;
}
.add-btn {
  margin: 20rpx;
}
.foot {
  margin: 0 28rpx;
  line-height: 1.6;
}
.empty {
  text-align: center;
  padding: 40rpx 0;
}
</style>
