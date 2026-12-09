<template>
  <view class="page">
    <!-- 用户卡 -->
    <view class="card user-card">
      <view class="avatar"><image class="avatar-icon" src="/static/icons/paw.png" mode="aspectFit" /></view>
      <view class="user-info">
        <text class="user-name">{{ pet ? pet.name + '的主人' : '主人' }}</text>
        <text class="muted">{{ backendText }}</text>
      </view>
      <image class="gear" src="/static/icons/settings.png" mode="aspectFit" @click="showAbout" />
    </view>

    <!-- 我的宠物 -->
    <view class="section-head row-between">
      <text class="section-title no-margin">我的宠物</text>
      <text class="add-pet" @click="goPetEdit('')">+ 添加宠物</text>
    </view>
    <view v-for="p in pets" :key="p.id" class="card-pink pet-row" @click="switchPet(p)">
      <image v-if="resolveAvatarUrl(p.avatar_url)" :src="resolveAvatarUrl(p.avatar_url)" class="avatar small avatar-img" mode="aspectFill" />
      <view v-else class="avatar small"><image class="avatar-icon small" :src="speciesIcon(p.species)" mode="aspectFit" /></view>
      <view class="pet-info">
        <text class="pet-name">{{ p.name }}</text>
        <text class="muted">{{ p.breed || '' }} · {{ petAgeText(p.birthday) || '年龄未知' }} · 体重 {{ p.weight ? p.weight + 'kg' : '未记录' }}</text>
      </view>
      <text v-if="String(p.id) === String(currentPetId)" class="pill pill-done">当前</text>
      <text class="edit-link" @click.stop="goPetEdit(p.id)">编辑 ›</text>
    </view>
    <view v-if="!pets.length" class="card empty">
      <text class="muted">还没有宠物，点击上方添加</text>
    </view>

    <!-- 功能与服务 -->
    <view class="section-head">
      <text class="section-title no-margin">功能与服务</text>
    </view>
    <view class="card menu-card">
      <view class="menu-row" @click="goCheckinTypes">
        <image class="menu-icon" src="/static/icons/check.png" mode="aspectFit" />
        <text class="menu-label">打卡配置</text>
        <text class="muted">新增 / 改名 / 隐藏 ›</text>
      </view>
      <view class="menu-row" @click="goReminders">
        <image class="menu-icon" src="/static/icons/bell.png" mode="aspectFit" />
        <text class="menu-label">提醒设置</text>
        <text class="muted">›</text>
      </view>
      <view class="menu-row" @click="goVisits">
        <image class="menu-icon" src="/static/icons/cross.png" mode="aspectFit" />
        <text class="menu-label">就诊记录</text>
        <text class="muted">›</text>
      </view>
      <view class="menu-row" @click="showSync">
        <image class="menu-icon" src="/static/icons/cloud.png" mode="aspectFit" />
        <text class="menu-label">云同步</text>
        <text class="muted">{{ backendText }} ›</text>
      </view>
      <view class="menu-row" @click="showTodo('数据导出')">
        <image class="menu-icon" src="/static/icons/download.png" mode="aspectFit" />
        <text class="menu-label">数据导出</text>
        <text class="muted">›</text>
      </view>
      <view class="menu-row" @click="showTodo('去广告会员')">
        <image class="menu-icon" src="/static/icons/crown.png" mode="aspectFit" />
        <text class="menu-label">去广告会员</text>
        <text class="muted">›</text>
      </view>
      <view class="menu-row" @click="showAbout">
        <image class="menu-icon" src="/static/icons/info.png" mode="aspectFit" />
        <text class="menu-label">关于我们</text>
        <text class="muted">›</text>
      </view>
    </view>

    <view class="footer">
      <text class="muted">宠记 v1.0.0 · 仅为宠物日常记录工具，不提供诊疗服务</text>
    </view>
  </view>
</template>

<script setup>
// 我的页：宠物列表切换 + 功能入口
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { petAgeText } from '@/utils/date.js'
import { init, isDemo, getPets, getCurrentPet, getCurrentPetId, setCurrentPetId } from '@/utils/store.js'
import { resolveAvatarUrl } from '@/utils/api.js'

const pets = ref([])
const pet = ref(null)
const currentPetId = ref('')
const backendText = ref('演示数据')

// 宠物种类 → 线条图标
function speciesIcon(species) {
  if (species === 'dog') return '/static/icons/dog.png'
  if (species === 'cat') return '/static/icons/cat.png'
  return '/static/icons/paw.png'
}

async function load() {
  await init()
  backendText.value = isDemo() ? '演示数据（后端未连接）' : '已连接后端'
  pets.value = await getPets()
  pet.value = await getCurrentPet()
  currentPetId.value = getCurrentPetId()
}

onShow(() => {
  load()
})

function switchPet(p) {
  setCurrentPetId(p.id)
  currentPetId.value = p.id
  pet.value = p
  uni.showToast({ title: `已切换到 ${p.name}`, icon: 'success' })
  uni.switchTab({ url: '/pages/index/index' })
}

function goPetEdit(id) {
  uni.navigateTo({ url: '/pages/pet-edit/pet-edit' + (id ? `?id=${id}` : '') })
}
function goCheckinTypes() {
  uni.navigateTo({ url: '/pages/checkin-types/checkin-types' })
}
function goReminders() {
  uni.navigateTo({ url: '/pages/reminders/reminders' })
}
function goVisits() {
  uni.navigateTo({ url: '/pages/visits/visits' })
}
function showSync() {
  uni.showModal({
    title: '云同步',
    content: backendText.value === '已连接后端'
      ? '后端已连接，数据实时保存在自建 MySQL 数据库中。'
      : '当前为演示模式：数据只保存在本机。启动 server/ 后端并连上 MySQL 后，数据会自动同步到数据库。',
    showCancel: false
  })
}
function showTodo(name) {
  uni.showToast({ title: `${name}第二期再做`, icon: 'none' })
}
function showAbout() {
  uni.showModal({
    title: '关于宠记',
    content: '帮主人记清“今天喂过没、疫苗驱虫到没到日子、体重变没变”。\n\n本小程序仅为宠物日常记录工具，不提供疾病诊断、治疗或用药指导；就诊记录仅为用户自行拍照存档的病历本。',
    showCancel: false
  })
}
</script>

<style>
.page {
  min-height: 100vh;
  padding-bottom: 40rpx;
}
.user-card {
  display: flex;
  align-items: center;
}
.avatar {
  width: 120rpx;
  height: 120rpx;
  line-height: 120rpx;
  text-align: center;
  font-size: 64rpx;
  border-radius: 50%;
  background: var(--card-pink);
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}
.avatar.small {
  width: 100rpx;
  height: 100rpx;
  line-height: 100rpx;
  font-size: 56rpx;
}
.avatar-img {
  line-height: normal;
}
.avatar-icon {
  width: 64rpx;
  height: 64rpx;
}
.avatar-icon.small {
  width: 56rpx;
  height: 56rpx;
}
.user-info {
  flex: 1;
  margin-left: 24rpx;
  display: flex;
  flex-direction: column;
}
.user-name {
  font-size: 36rpx;
  font-weight: bold;
  margin-bottom: 8rpx;
}
.gear {
  width: 40rpx;
  height: 40rpx;
  padding: 12rpx;
}
.section-head {
  margin: 28rpx 28rpx 0;
}
.no-margin {
  margin-bottom: 0;
}
.add-pet {
  color: var(--primary);
  font-size: 28rpx;
}
.pet-row {
  display: flex;
  align-items: center;
}
.pet-info {
  flex: 1;
  margin-left: 24rpx;
  display: flex;
  flex-direction: column;
}
.pet-name {
  font-size: 34rpx;
  font-weight: bold;
  margin-bottom: 6rpx;
}
.edit-link {
  color: var(--primary);
  font-size: 26rpx;
  margin-left: 16rpx;
}
.menu-card {
  padding-top: 8rpx;
  padding-bottom: 8rpx;
}
.menu-row {
  display: flex;
  align-items: center;
  padding: 24rpx 0;
  border-top: 1rpx solid var(--line);
}
.menu-row:first-child {
  border-top: none;
}
.menu-icon {
  width: 40rpx;
  height: 40rpx;
  margin-right: 20rpx;
  flex-shrink: 0;
}
.menu-label {
  flex: 1;
  font-size: 30rpx;
}
.empty {
  text-align: center;
  padding: 40rpx 0;
}
.footer {
  text-align: center;
  padding: 20rpx 28rpx;
}
</style>
