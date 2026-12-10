/**
 * 把 cloudfunctions/ 同步到编译产物目录。
 *
 * 原因：manifest.json 里 cloudfunctionRoot = "cloudfunctions/"，是相对小程序项目根目录
 * （dist/build/mp-weixin）解析的；uni-app 编译不会自动拷贝源码根目录的 cloudfunctions/，
 * 开发者工具的「云函数」面板就会提示目录不存在。
 *
 * 只做拷贝，不改源码；cloudfunctions/node_modules（云端安装的依赖）跳过。
 */
import { cp, mkdir, readdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.dirname(fileURLToPath(new URL('.', import.meta.url)))
const srcDir = path.join(root, 'cloudfunctions')
const destDir = path.join(root, 'dist/build/mp-weixin/cloudfunctions')

async function main() {
  if (!existsSync(srcDir)) return
  if (!existsSync(path.dirname(destDir))) return
  await mkdir(destDir, { recursive: true })
  const entries = await readdir(srcDir, { withFileTypes: true })
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name === 'node_modules') continue
    await cp(path.join(srcDir, entry.name), path.join(destDir, entry.name), {
      recursive: true,
      // 每个函数自己的 node_modules 由云端安装，不打进小程序包
      filter: (src) => !src.includes(`${path.sep}node_modules`)
    })
  }
  console.log(`[cloudfunctions] 已同步到 ${path.relative(root, destDir)}`)
}

main().catch((e) => {
  console.error('[cloudfunctions] 同步失败（不影响小程序运行）：', e.message)
})
