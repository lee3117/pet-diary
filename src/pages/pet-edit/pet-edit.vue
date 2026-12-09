<template>
  <view class="page">
    <view class="card form">
      <view class="avatar-field" @click="chooseAvatar">
        <image v-if="avatarPreview" :src="avatarPreview" class="avatar-img" mode="aspectFill" />
        <view v-else class="avatar-img avatar-emoji"><image class="avatar-icon" :src="speciesIconSrc" mode="aspectFit" /></view>
        <text class="avatar-tip">点头像换照片</text>
      </view>
      <view class="field">
        <text class="label">名字 *</text>
        <input class="input" v-model="form.name" placeholder="比如：团团" maxlength="20" />
      </view>
      <view class="field">
        <text class="label">种类</text>
        <picker :range="speciesOptions" range-key="label" :value="speciesIndex" @change="onSpeciesChange">
          <view class="input picker">{{ speciesOptions[speciesIndex].label }}</view>
        </picker>
      </view>
      <view class="field">
        <text class="label">品种</text>
        <input class="input" v-model="form.breed" placeholder="比如：橘猫 / 金毛" maxlength="20" />
      </view>
      <view class="field">
        <text class="label">性别</text>
        <picker :range="genderOptions" :value="genderIndex" @change="onGenderChange">
          <view class="input picker">{{ genderOptions[genderIndex] }}</view>
        </picker>
      </view>
      <view class="field">
        <text class="label">生日</text>
        <picker mode="date" :value="form.birthday" @change="onBirthdayChange">
          <view class="input picker">{{ form.birthday || '请选择' }}</view>
        </picker>
      </view>
      <view class="field">
        <text class="label">体重（kg）</text>
        <input class="input" v-model="form.weight" type="digit" placeholder="比如：4.2" />
      </view>
      <view class="field row-between">
        <text class="label">已绝育</text>
        <switch :checked="!!form.neutered" color="#c98f8a" @change="form.neutered = $event.detail.value ? 1 : 0" />
      </view>
      <view class="field">
        <text class="label">备注</text>
        <textarea class="input textarea" v-model="form.note" placeholder="过敏、忌口等，写给自己看的" maxlength="200" />
      </view>
      <view class="btn-primary" @click="onSave">保存</view>
      <view v-if="form.id" class="del-link" @click="onDelete">删除这只宠物</view>
    </view>
  </view>
</template>

<script setup>
// 宠物档案：新增 / 编辑（同一页，带 id 即编辑）
import { ref, reactive, computed } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { SPECIES } from '@/data/checkin-types.js'
import { getPets, savePet, deletePet, setCurrentPetId, isDemo } from '@/utils/store.js'
import { resolveAvatarUrl, uploadAvatar } from '@/utils/api.js'
import { compressAvatar, isAvatarTooLargeError, AVATAR_TOO_LARGE_MESSAGE } from '@/utils/image.js'

/** 图片太大：弹友好提示让用户换张图，别把 400 原样甩给用户 */
function showTooLargeTip() {
  uni.showModal({
    title: '照片太大了',
    content: AVATAR_TOO_LARGE_MESSAGE,
    showCancel: false
  })
}

const speciesOptions = SPECIES

// 没有头像时按种类显示线条图标
const speciesIconSrc = computed(() => form.species === 'dog' ? '/static/icons/dog.png' : form.species === 'cat' ? '/static/icons/cat.png' : '/static/icons/paw.png')
const genderOptions = ['公', '母', '未知']
const speciesIndex = ref(0)
const genderIndex = ref(2)

const form = reactive({
  id: '',
  name: '',
  species: 'cat',
  breed: '',
  gender: 'unknown',
  birthday: '',
  weight: '',
  neutered: 0,
  avatar_url: '',
  note: ''
})
// 头像预览（后端地址 / 本地临时图）；pendingAvatar 为本次新选的、已压好的临时图
const avatarPreview = ref('')
let pendingAvatar = ''

onLoad(async (query) => {
  if (!query.id) return
  const pets = await getPets()
  const p = pets.find(x => String(x.id) === String(query.id))
  if (!p) return
  Object.assign(form, {
    id: p.id,
    name: p.name || '',
    species: p.species || 'cat',
    breed: p.breed || '',
    gender: p.gender === 'male' ? 'male' : p.gender === 'female' ? 'female' : 'unknown',
    birthday: p.birthday || '',
    weight: p.weight != null ? String(p.weight) : '',
    neutered: p.neutered ? 1 : 0,
    avatar_url: p.avatar_url || '',
    note: p.note || ''
  })
  avatarPreview.value = resolveAvatarUrl(p.avatar_url)
  speciesIndex.value = Math.max(0, speciesOptions.findIndex(s => s.id === form.species))
  genderIndex.value = form.gender === 'male' ? 0 : form.gender === 'female' ? 1 : 2
})

function onSpeciesChange(e) {
  speciesIndex.value = e.detail.value
  form.species = speciesOptions[speciesIndex.value].id
}
function onGenderChange(e) {
  genderIndex.value = e.detail.value
  form.gender = ['male', 'female', 'unknown'][genderIndex.value]
}
function onBirthdayChange(e) {
  form.birthday = e.detail.value
}

/** 选头像：相册 / 拍照 -> 质量 80/60/40/20 逐档压到 ≤2MB，只记临时图，保存时再传；
 *  实在压不下来就弹提示让用户换张图，不直接报 400 */
function chooseAvatar() {
  uni.chooseImage({
    count: 1,
    sizeType: ['compressed'],
    sourceType: ['album', 'camera'],
    success: async (res) => {
      const src = res.tempFilePaths[0]
      uni.showLoading({ title: '正在压缩…' })
      try {
        pendingAvatar = await compressAvatar(src)
        avatarPreview.value = pendingAvatar
      } catch (e) {
        if (isAvatarTooLargeError(e)) showTooLargeTip()
        else uni.showToast({ title: '压缩失败，换张照片试试', icon: 'none' })
      } finally {
        uni.hideLoading()
      }
    }
  })
}

async function onSave() {
  if (!form.name.trim()) {
    uni.showToast({ title: '请先填名字', icon: 'none' })
    return
  }
  const data = {
    ...form,
    name: form.name.trim(),
    weight: form.weight === '' ? null : Number(form.weight)
  }
  let saved = await savePet(data)
  if (!form.id && saved && saved.id) setCurrentPetId(saved.id)
  // 有新选的头像：API 模式先把头像传到后端（后端换头像时旧文件自动删掉），
  // 新建宠物要等宠物建好拿到 id 才能传；演示模式只存本机临时图
  if (pendingAvatar && saved && saved.id) {
    if (isDemo()) {
      saved = await savePet({ ...saved, avatar_url: pendingAvatar })
    } else {
      try {
        saved = await uploadAvatar(saved.id, pendingAvatar)
      } catch (e) {
        // 上传失败也别直接退回：档案已保存，留在这页让用户换张图再试
        if (isAvatarTooLargeError(e)) showTooLargeTip()
        else uni.showToast({ title: '头像没传上去，档案已保存，可以重新选一张再试', icon: 'none' })
        return
      }
    }
  }
  uni.showToast({ title: '已保存', icon: 'success' })
  setTimeout(() => uni.navigateBack(), 600)
}

function onDelete() {
  uni.showModal({
    title: '确认删除',
    content: `确定删除「${form.name}」吗？它的打卡、提醒、体重和就诊记录会一起删除。`,
    confirmColor: '#d66a5e',
    success: async (res) => {
      if (res.confirm) {
        await deletePet(form.id)
        uni.showToast({ title: '已删除', icon: 'success' })
        setTimeout(() => uni.navigateBack(), 600)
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
.form {
  padding: 32rpx 28rpx;
}
.avatar-field {
  display: flex;
  flex-direction: column;
  align-items: center;
  margin-bottom: 28rpx;
}
.avatar-img {
  width: 180rpx;
  height: 180rpx;
  line-height: 180rpx;
  text-align: center;
  font-size: 96rpx;
  border-radius: 50%;
  background: #fffaf3;
}
.avatar-tip {
  color: var(--primary);
  font-size: 26rpx;
  margin-top: 12rpx;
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
.del-link {
  text-align: center;
  color: var(--danger);
  font-size: 28rpx;
  margin-top: 28rpx;
  padding: 12rpx;
}
.avatar-img.avatar-emoji {
  display: flex;
  align-items: center;
  justify-content: center;
}
.avatar-icon {
  width: 110rpx;
  height: 110rpx;
}
</style>
