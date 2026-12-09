<script setup>
import { onLaunch } from '@dcloudio/uni-app'

onLaunch(() => {
  // 本地脚手架：不接微信云开发，数据走自建 Node.js 后端（见 src/utils/api.js）
  // 后端连不上时，store.js 会自动降级为本地演示数据，页面照常显示
})
</script>

<style>
/* 全局主题：莫兰迪配色（豆沙粉 + 奶油色），对照 UI 图
   注意：微信小程序的 WXSS 不支持 :root 选择器，变量必须定义在 page 上才会全局生效 */
page {
  --primary: #c98f8a;
  --primary-dark: #b87a75;
  --primary-light: #f3dcd8;
  --bg: #f6efe8;
  --card: #fffaf3;
  --card-pink: #f3dcd8;
  --text: #4a3a34;
  --muted: #a08a83;
  --line: #ead9d3;
  --done-bg: #dce8d8;
  --done-text: #5d8a5a;
  --pending-bg: #fbe3c8;
  --pending-text: #c07f3e;
  --danger: #d66a5e;
}

page {
  background-color: var(--bg);
  color: var(--text);
  font-size: 28rpx;
}

/* 通用卡片：奶油底，大圆角 */
.card {
  background: var(--card);
  border-radius: 28rpx;
  margin: 20rpx;
  padding: 28rpx;
  box-shadow: 0 2rpx 12rpx rgba(74, 58, 52, 0.05);
}

/* 粉色卡片 */
.card-pink {
  background: var(--card-pink);
  border-radius: 28rpx;
  margin: 20rpx;
  padding: 28rpx;
  box-shadow: 0 2rpx 12rpx rgba(74, 58, 52, 0.05);
}

/* 主按钮：豆沙粉 */
.btn-primary {
  background: var(--primary);
  color: #ffffff;
  border-radius: 40rpx;
  font-size: 30rpx;
  padding: 22rpx 0;
  text-align: center;
}
.btn-primary:active {
  opacity: 0.85;
}

/* 次按钮：描边 */
.btn-ghost {
  border: 2rpx solid var(--primary);
  color: var(--primary);
  border-radius: 40rpx;
  font-size: 28rpx;
  padding: 16rpx 32rpx;
  text-align: center;
}

/* 输入框：微信原生 input 不给固定高度时，上下 padding 会把文字显示区挤掉一半，
   导致文字被截断；定高 + 行高等于高度 + 只留左右 padding，文字上下居中完整显示 */
.input {
  border: 1rpx solid var(--line);
  border-radius: 16rpx;
  height: 84rpx;
  line-height: 84rpx;
  padding: 0 20rpx;
  font-size: 30rpx;
  background: #ffffff;
  width: 100%;
  box-sizing: border-box;
}

/* 多行文本框：不受单行 input 的定高行高约束 */
.input.textarea {
  height: 160rpx;
  line-height: 1.6;
  padding: 18rpx 20rpx;
}

.section-title {
  font-size: 34rpx;
  font-weight: bold;
  margin-bottom: 20rpx;
}

.muted {
  color: var(--muted);
  font-size: 24rpx;
}

.row {
  display: flex;
  align-items: center;
}
.row-between {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

/* 状态小药丸 */
.pill {
  font-size: 24rpx;
  padding: 8rpx 20rpx;
  border-radius: 30rpx;
}
.pill-done {
  background: var(--done-bg);
  color: var(--done-text);
}
.pill-pending {
  background: var(--pending-bg);
  color: var(--pending-text);
}
</style>
