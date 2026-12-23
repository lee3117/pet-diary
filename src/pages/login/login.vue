<template>
  <view class="page">
    <view class="head">
      <text class="title">登录萌宠初养成</text>
      <text class="sub muted">登录只用来保存你的微信昵称和头像。宠物数据本来就跟着你的微信账号走，登录前后都在。</text>
    </view>

    <!-- 方式一：微信授权登录（昵称 + 头像） -->
    <view class="card">
      <view class="row-between method-head">
        <text class="method-title">微信授权登录</text>
        <text v-if="loggedIn && loginType === 'wechat'" class="pill pill-done">已登录</text>
      </view>

      <view class="avatar-row">
        <button class="avatar-btn" open-type="chooseAvatar" @chooseavatar="onChooseAvatar">
          <image v-if="avatarSrc" class="avatar-img" :src="avatarSrc" mode="aspectFill" />
          <view v-else class="avatar-empty">
            <image class="avatar-icon" src="/static/icons/paw.png" mode="aspectFit" />
            <text class="avatar-tip">选头像</text>
          </view>
        </button>
        <view class="nick-wrap">
          <text class="label">昵称</text>
          <input
            class="input"
            type="nickname"
            :value="nickName"
            placeholder="点这里用微信昵称，或自己填"
            @input="onNickInput"
            @blur="onNickInput"
          />
        </view>
      </view>

      <button class="btn-primary" :disabled="saving" @click="submitWechat">
        {{ saving ? '保存中…' : '用微信昵称和头像登录' }}
      </button>
      <text class="muted note">头像和昵称仅用于本小程序展示，不会发给其他人。</text>
    </view>

    <!-- 方式二：手机号登录（当前隐藏：本小程序没开通「手机号快速验证」能力，
         开关见 src/config.js 的 PHONE_LOGIN_ENABLED，开通后打开即可恢复） -->
    <view v-if="PHONE_LOGIN_ENABLED" class="card">
      <view class="row-between method-head">
        <text class="method-title">手机号登录</text>
        <text v-if="loggedIn && phoneMasked" class="pill pill-done">{{ phoneMasked }}</text>
      </view>
      <text class="muted note">用微信绑定的手机号一键登录，不用收短信验证码。</text>
      <button
        v-if="!phoneMasked"
        class="btn-ghost"
        :disabled="saving"
        open-type="getPhoneNumber"
        @getphonenumber="onGetPhoneNumber"
      >手机号一键登录</button>
      <button v-else class="btn-ghost" :disabled="saving" @click="onUnbindHint">已绑定 {{ phoneMasked }}</button>
    </view>

    <view class="footer">
      <text class="link" @click="skipLogin">先不登录，直接使用</text>
    </view>
  </view>
</template>

<script setup>
// 登录页：两种方式都落到 users 集合里的同一条记录（按 OPENID 唯一）
//  微信授权登录 → chooseAvatar + nickname 输入 → PUT /api/user/profile
//  手机号登录   → button open-type="getPhoneNumber" → POST /api/user/phone
import { ref, computed } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { getUserProfile, saveUserProfile, bindPhone, uploadImage, resolveAvatarUrl } from '@/utils/api.js'
import { PHONE_LOGIN_ENABLED } from '@/config.js'
import { isGuest, setGuest } from '@/utils/auth.js'

const PROFILE_KEY = 'userProfile'

const nickName = ref('')
const avatarUrl = ref('')      // 已保存的云存储 fileID
const avatarTemp = ref('')     // 刚选的临时文件路径
const loggedIn = ref(false)
const loginType = ref('')
const phoneMasked = ref('')
const saving = ref(false)

/** 头像优先显示刚选的临时图，其次已保存的（cloud:// 要换成临时链接才显示） */
const avatarSrc = computed(() => avatarTemp.value || resolveAvatarUrl(avatarUrl.value) || '')

onLoad(async () => {
  try {
    const saved = uni.getStorageSync(PROFILE_KEY)
    if (saved && saved.nickName) nickName.value = saved.nickName
  } catch (e) { /* 读不到就空着 */ }
  // 访客状态（刚点过“先不登录”或退出登录）：不要把服务端那份资料填回来，
  // 否则用户会以为“没登录却还是显示微信用户”
  if (isGuest()) return
  try {
    const r = await getUserProfile()
    if (r && r.user) {
      loggedIn.value = !!r.loggedIn
      loginType.value = r.user.login_type || ''
      phoneMasked.value = r.user.phone_masked || ''
      if (r.user.nick_name) nickName.value = r.user.nick_name
      if (r.user.avatar_url) avatarUrl.value = r.user.avatar_url
    }
  } catch (e) { /* 后端没连上就只走本机昵称 */ }
})

function onNickInput(e) {
  nickName.value = (e.detail && e.detail.value) || ''
}

function onChooseAvatar(e) {
  avatarTemp.value = (e.detail && e.detail.avatarUrl) || ''
}

async function submitWechat() {
  if (saving.value) return
  const nick = String(nickName.value || '').trim()
  if (!nick && !avatarTemp.value) {
    uni.showToast({ title: '请先选头像或填昵称', icon: 'none' })
    return
  }
  saving.value = true
  try {
    let fileId = ''
    if (avatarTemp.value) {
      const up = await uploadImage(avatarTemp.value)
      fileId = (up && up.url) || ''
    }
    const r = await saveUserProfile({ nickName: nick, avatarUrl: fileId || avatarUrl.value })
    if (r && r.user) {
      avatarUrl.value = r.user.avatar_url || fileId
      loginType.value = r.user.login_type || 'wechat'
      phoneMasked.value = r.user.phone_masked || ''
      loggedIn.value = true
    }
    try {
      uni.setStorageSync(PROFILE_KEY, { nickName: nick, avatarUrl: avatarUrl.value })
    } catch (e) { /* 存不下也不影响 */ }
    avatarTemp.value = ''
    setGuest(false)
    uni.showToast({ title: '登录成功', icon: 'success' })
    setTimeout(goBack, 600)
  } catch (e) {
    uni.showModal({ title: '登录失败', content: e.message || '请稍后再试', showCancel: false })
  } finally {
    saving.value = false
  }
}

async function onGetPhoneNumber(e) {
  const detail = e.detail || {}
  // 打点：真机上「拿不到手机号」的原因全在 detail 里（errMsg / errno / code 有没有），
  // 开发者工具 console 里能直接看到，排查时先看这一行
  console.warn('[login] getPhoneNumber detail =', JSON.stringify(detail))
  const code = detail.code || ''
  if (!code) {
    const msg = String(detail.errMsg || '')
    if (msg.indexOf('deny') >= 0 || msg.indexOf('cancel') >= 0) {
      uni.showToast({ title: '你取消了手机号授权', icon: 'none' })
    } else if (msg.indexOf('no permission') >= 0) {
      // 小程序没开通「手机号快速验证」能力，客户端连 code 都不给，这不是代码问题
      uni.showModal({
        title: '还没开通手机号登录',
        content: '小程序当前没有「手机号快速验证」能力，所以拿不到手机号。开通需要：① 主体是企业 / 组织（个人主体不支持）；② 已完成微信认证；③ 后台「功能 → 手机号快速验证」里开通；④ 「设置 → 服务内容声明 → 用户隐私保护指引」里声明收集手机号。开通前可以先用上面的微信授权登录。',
        showCancel: false
      })
    } else {
      uni.showToast({ title: '没拿到手机号授权，请再点一次', icon: 'none' })
    }
    return
  }
  if (saving.value) return
  saving.value = true
  try {
    const r = await bindPhone(code)
    if (r && r.user) {
      phoneMasked.value = r.user.phone_masked || ''
      loginType.value = r.user.login_type || 'phone'
      loggedIn.value = true
      if (r.user.nick_name) nickName.value = r.user.nick_name
    }
    setGuest(false)
    uni.showToast({ title: '手机号登录成功', icon: 'success' })
    setTimeout(goBack, 600)
  } catch (e) {
    uni.showModal({ title: '手机号登录失败', content: e.message || '请稍后再试', showCancel: false })
  } finally {
    saving.value = false
  }
}

function onUnbindHint() {
  uni.showToast({ title: '手机号已绑定，换号第二期再做', icon: 'none' })
}

function goBack() {
  const pages = getCurrentPages()
  if (pages.length > 1) uni.navigateBack()
  else uni.switchTab({ url: '/pages/mine/mine' })
}

/** 先不登录：标记访客状态，回到上一页就是“未登录”的样子 */
function skipLogin() {
  setGuest(true)
  goBack()
}
</script>

<style>
.page {
  min-height: 100vh;
  padding-bottom: 60rpx;
}
.head {
  padding: 40rpx 40rpx 10rpx;
}
.title {
  display: block;
  font-size: 44rpx;
  font-weight: 600;
  color: var(--text);
  margin-bottom: 12rpx;
}
.sub {
  display: block;
  font-size: 24rpx;
  line-height: 1.6;
}
.method-head {
  margin-bottom: 24rpx;
}
.method-title {
  font-size: 30rpx;
  font-weight: 600;
}
.avatar-row {
  display: flex;
  align-items: center;
  gap: 28rpx;
  margin-bottom: 28rpx;
}
.avatar-btn {
  width: 150rpx;
  height: 150rpx;
  padding: 0;
  margin: 0;
  border-radius: 50%;
  background: var(--card-pink);
  overflow: hidden;
  line-height: 1;
}
.avatar-btn::after {
  border: none;
}
.avatar-img {
  width: 150rpx;
  height: 150rpx;
}
.avatar-empty {
  width: 150rpx;
  height: 150rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}
.avatar-icon {
  width: 56rpx;
  height: 56rpx;
}
.avatar-tip {
  font-size: 20rpx;
  color: var(--muted);
  margin-top: 6rpx;
}
.nick-wrap {
  flex: 1;
}
.label {
  display: block;
  font-size: 24rpx;
  color: var(--muted);
  margin-bottom: 10rpx;
}
.note {
  display: block;
  font-size: 22rpx;
  margin-top: 16rpx;
  line-height: 1.6;
}
.btn-ghost {
  margin-top: 20rpx;
  background: #fff;
  color: var(--primary-dark);
  border: 2rpx solid var(--primary-light);
  border-radius: 40rpx;
  font-size: 30rpx;
  padding: 20rpx 0;
}
.footer {
  text-align: center;
  margin-top: 40rpx;
}
.link {
  font-size: 26rpx;
  color: var(--muted);
  text-decoration: underline;
}
</style>
