<template>
  <view class="page">
    <!-- 用户卡：没登录点进去登录；已登录显示昵称 / 头像 / 手机号 -->
    <view class="card user-card" @click="goLogin">
      <view class="avatar">
        <image v-if="profileAvatar" :src="profileAvatar" class="user-avatar-img" mode="aspectFill" />
        <image v-else class="avatar-icon" src="/static/icons/paw.png" mode="aspectFit" />
      </view>
      <view class="user-info">
        <text class="user-name">{{ displayName }}</text>
        <text v-if="phoneMasked" class="muted">{{ phoneMasked }}</text>
        <text class="muted">{{ backendText }}</text>
        <text v-if="!profileNick" class="muted hint">点这里登录，同步微信昵称和头像</text>
      </view>
      <view class="user-actions">
        <text v-if="loggedIn" class="logout-link" @click.stop="logout">退出</text>
        <image class="gear" src="/static/icons/settings.png" mode="aspectFit" @click.stop="showAbout" />
      </view>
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
      <text class="muted">萌宠初养成 v1.0.0 · 仅为宠物日常记录工具，不提供诊疗服务</text>
    </view>
  </view>
</template>

<script setup>
// 我的页：宠物列表切换 + 功能入口
import { ref, computed } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { petAgeText } from '@/utils/date.js'
import { init, isDemo, getPets, getCurrentPet, getCurrentPetId, setCurrentPetId } from '@/utils/store.js'
import { resolveAvatarUrl, whoami, getUserProfile } from '@/utils/api.js'
import { isGuest, setGuest } from '@/utils/auth.js'

const pets = ref([])
const pet = ref(null)
const currentPetId = ref('')
const backendText = ref('演示数据')

/* 登录身份：资料存在云数据库 users 集合里（按 OPENID 唯一），
 * 本机也留一份做离线兜底；没登录时用「第一只宠物的名字 + 的主人」。 */
const PROFILE_KEY = 'userProfile'
const profileNick = ref('')
const profileAvatar = ref('')
const phoneMasked = ref('')
const loggedIn = ref(false)
const displayName = computed(() => profileNick.value || (pet.value ? pet.value.name + '的主人' : '主人'))

/** 先读本机兜底，再拉后端资料（后端没连上就只用本机的）
 *  访客状态（点过“先不登录”或退出登录）就不读任何资料，页面保持未登录的样子 */
async function loadProfile() {
  if (isGuest()) {
    profileNick.value = ''
    profileAvatar.value = ''
    phoneMasked.value = ''
    loggedIn.value = false
    return
  }
  try {
    const saved = uni.getStorageSync(PROFILE_KEY)
    if (saved && saved.nickName) {
      profileNick.value = saved.nickName
      profileAvatar.value = saved.avatarUrl || ''
    }
  } catch (e) { /* 读不到就用 fallback */ }
  try {
    const r = await getUserProfile()
    if (r && r.user) {
      loggedIn.value = !!r.loggedIn
      if (r.user.nick_name) profileNick.value = r.user.nick_name
      if (r.user.avatar_url) profileAvatar.value = resolveAvatarUrl(r.user.avatar_url)
      phoneMasked.value = r.user.phone_masked || ''
    }
  } catch (e) { /* 拿不到后端资料就保持本机那份 */ }
}

/** 退出登录：只清本机 + 打访客标记，云数据库里那条资料留着（再登录还是同一个人） */
function logout() {
  uni.showModal({
    title: '退出登录',
    content: '退出后这个页面会显示成未登录的样子，宠物数据不受影响，随时可以再登录。',
    success: (r) => {
      if (!r.confirm) return
      setGuest(true)
      try { uni.removeStorageSync(PROFILE_KEY) } catch (e) { /* 忽略 */ }
      profileNick.value = ''
      profileAvatar.value = ''
      phoneMasked.value = ''
      loggedIn.value = false
      uni.showToast({ title: '已退出登录', icon: 'success' })
    }
  })
}

/** 点用户卡进登录页（微信授权 / 手机号都在那边） */
function goLogin() {
  uni.navigateTo({ url: '/pages/login/login' })
}

// 宠物种类 → 线条图标
function speciesIcon(species) {
  if (species === 'dog') return '/static/icons/dog.png'
  if (species === 'cat') return '/static/icons/cat.png'
  return '/static/icons/paw.png'
}

async function load() {
  await init()
  backendText.value = isDemo() ? '演示数据（后端未连接）' : '已连接后端'
  await loadProfile()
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
async function showSync() {
  // 弹窗里顺带显示当前用户的 OPENID：导数据进云数据库时，
  // 要把 JSON 里的 _openid 填成这一串（见 README“多用户隔离”一节）；
  // 本地模式没有 OPENID，拿不到就不显示这一行。
  let openidLine = ''
  if (!isDemo()) {
    try {
      const r = await whoami()
      if (r && r.openid) {
        openidLine = `\n\n我的 OPENID：${r.openid}\n（导数据进云数据库时，把 JSON 里的 _openid 填成这一串）`
      } else {
        openidLine = '\n\n当前为本地模式，未按 OPENID 隔离数据。'
      }
    } catch (e) { /* 拿不到就不显示 */ }
  }
  uni.showModal({
    title: '云同步',
    content: backendText.value === '已连接后端'
      ? '后端已连接，数据实时保存在云数据库中（按你的微信 OPENID 隔离，别人看不到你的数据）。' + openidLine
      : '当前为演示模式：数据只保存在本机。启动 server/ 后端并连上云数据库后，数据会自动同步。',
    showCancel: false
  })
}
function showTodo(name) {
  uni.showToast({ title: `${name}第二期再做`, icon: 'none' })
}
function showAbout() {
  uni.showModal({
    title: '关于萌宠初养成',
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
.user-actions {
  display: flex;
  align-items: center;
}
.user-actions .gear {
  margin-left: 20rpx;
}
.logout-link {
  font-size: 24rpx;
  color: var(--muted);
  padding: 6rpx 16rpx;
  border: 2rpx solid var(--line);
  border-radius: 20rpx;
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
.user-avatar-img {
  width: 120rpx;
  height: 120rpx;
  border-radius: 50%;
}
.hint {
  font-size: 24rpx;
  margin-top: 4rpx;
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
