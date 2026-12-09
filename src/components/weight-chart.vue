<template>
  <view class="chart-wrap">
    <canvas type="2d" :id="canvasId" class="chart" :style="{ height: heightRpx + 'rpx' }"></canvas>
    <!-- canvas 画不出来时仍能看到最近体重数字 -->
    <view v-if="points.length" class="chart-fallback muted">
      最近：{{ points[points.length - 1].weight }}kg · 较上次 {{ deltaText }}
    </view>
  </view>
</template>

<script setup>
// 体重折线图：canvas 2d 手绘（小程序端无 SVG，用 canvas 最稳）
// props.points: [{ date: 'yyyy-MM-dd', weight: 4.2 }]，按日期升序
// 用新版 type="2d" + CanvasRenderingContext2D，不再用已废弃的
// uni.createCanvasContext / ctx.draw()，消掉开发者工具的 canvas 2d 警告。
import { ref, watch, onMounted, getCurrentInstance, nextTick } from 'vue'

const props = defineProps({
  points: { type: Array, default: () => [] },
  canvasId: { type: String, default: 'weight-chart' },
  heightRpx: { type: Number, default: 260 }
})

const deltaText = ref('')
const instance = getCurrentInstance()

function draw() {
  const pts = props.points || []
  if (pts.length < 2) return
  const query = uni.createSelectorQuery().in(instance.proxy)
  query.select('#' + props.canvasId).fields({ node: true, size: true }, (res) => {
    if (!res || !res.node || !res.width) return
    const canvas = res.node
    const ctx = canvas.getContext('2d')
    const dpr = uni.getSystemInfoSync().pixelRatio || 1
    const w = res.width
    const h = res.height
    canvas.width = w * dpr
    canvas.height = h * dpr
    ctx.scale(dpr, dpr)
    const padL = 44
    const padR = 16
    const padT = 24
    const padB = 28
    const weights = pts.map(p => +p.weight || 0)
    let min = Math.min(...weights)
    let max = Math.max(...weights)
    if (max - min < 0.2) { max += 0.1; min -= 0.1 }
    const x = (i) => padL + (i * (w - padL - padR)) / (pts.length - 1)
    const y = (v) => padT + (1 - (v - min) / (max - min)) * (h - padT - padB)

    // 网格线 + 纵轴刻度
    ctx.strokeStyle = '#ead9d3'
    ctx.lineWidth = 1
    ctx.font = '11px sans-serif'
    ctx.fillStyle = '#a08a83'
    const ticks = 3
    for (let i = 0; i <= ticks; i++) {
      const v = min + ((max - min) * i) / ticks
      const yy = y(v)
      ctx.beginPath()
      ctx.moveTo(padL, yy)
      ctx.lineTo(w - padR, yy)
      ctx.stroke()
      ctx.fillText(v.toFixed(1), 4, yy + 4)
    }
    // 横轴日期（最多标 4 个）
    const step = Math.max(1, Math.floor(pts.length / 4))
    for (let i = 0; i < pts.length; i += step) {
      ctx.fillText(pts[i].date.slice(5), x(i) - 14, h - 8)
    }

    // 折线
    ctx.beginPath()
    pts.forEach((p, i) => {
      if (i === 0) ctx.moveTo(x(i), y(+p.weight))
      else ctx.lineTo(x(i), y(+p.weight))
    })
    ctx.strokeStyle = '#c98f8a'
    ctx.lineWidth = 2
    ctx.stroke()

    // 数据点
    pts.forEach((p, i) => {
      ctx.beginPath()
      ctx.arc(x(i), y(+p.weight), 4, 0, Math.PI * 2)
      ctx.fillStyle = '#c98f8a'
      ctx.fill()
      ctx.fillStyle = '#ffffff'
      ctx.beginPath()
      ctx.arc(x(i), y(+p.weight), 2, 0, Math.PI * 2)
      ctx.fill()
    })
    // 最后一个点标数值
    const last = pts[pts.length - 1]
    ctx.fillStyle = '#b87a75'
    ctx.font = '12px sans-serif'
    ctx.fillText(Number(last.weight).toFixed(1) + 'kg', Math.min(x(pts.length - 1) - 10, w - 56), y(+last.weight) - 10)
  }).exec()
}

watch(() => props.points, (pts) => {
  if (pts && pts.length >= 2) {
    const d = (+pts[pts.length - 1].weight || 0) - (+pts[pts.length - 2].weight || 0)
    deltaText.value = (d >= 0 ? '+' : '') + d.toFixed(1) + 'kg'
    nextTick(draw)
  }
}, { deep: true })

onMounted(() => {
  nextTick(draw)
  // 首次渲染时画布尺寸可能未就绪，300ms 后补画一次
  setTimeout(draw, 300)
})
</script>

<style>
.chart-wrap {
  width: 100%;
}
.chart {
  width: 100%;
}
.chart-fallback {
  text-align: center;
  margin-top: 8rpx;
}
</style>
