/**
 * 图片压缩（头像用）：
 * - 微信小程序端压：质量 80 -> 60 -> 40 -> 20 逐档往下压，
 *   压到 ≤2MB 就停手，不是一上来就压糊；头像只显示 140rpx 圆形，
 *   2MB 绰绰有余，不用存原图。
 * - 正常流程用户碰不到后端那道 2MB 上限：超大图在这里就多压几档；
 *   实在压不下来（比如几十 MB 的原图）也不直接甩个报错，
 *   而是抛一个带友好文案的 AVATAR_TOO_LARGE 错误，页面弹提示让用户换张图。
 * - 压缩接口在部分环境（比如 H5 预览）不可用时，原样返回原图，
 *   后端 2MB 上限做最后一道兜底，页面收到后端提示也会转成同样的友好弹窗。
 */
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024

/** 实在压不下来时给用户的提示（页面弹框用，别把 400 原样甩给用户） */
export const AVATAR_TOO_LARGE_MESSAGE = '这张照片太大了，压缩后还是超过 2MB，换一张小一点的照片试试吧'

function fileSize(path) {
  return new Promise((resolve) => {
    if (!uni.getFileInfo) return resolve(0)
    uni.getFileInfo({
      filePath: path,
      success: (res) => resolve(res.size || 0),
      fail: () => resolve(0)
    })
  })
}

function compressOnce(src, quality) {
  return new Promise((resolve, reject) => {
    if (!uni.compressImage) return reject(new Error('不支持压缩'))
    uni.compressImage({
      src,
      quality,
      success: (res) => resolve(res.tempFilePath || src),
      fail: (e) => reject(e || new Error('压缩失败'))
    })
  })
}

function tooLargeError() {
  const err = new Error(AVATAR_TOO_LARGE_MESSAGE)
  err.code = 'AVATAR_TOO_LARGE'
  return err
}

/** 压一张头像：返回压缩后 ≤2MB 的临时文件路径；
 *  压不动就抛 AVATAR_TOO_LARGE 错误（页面据此弹友好提示，不直接报 400） */
export async function compressAvatar(src) {
  let current = src
  try {
    for (const quality of [80, 60, 40, 20]) {
      current = await compressOnce(current, quality)
      const size = await fileSize(current)
      // 拿不到大小（比如 H5）时直接用这次压完的图，别一直压下去
      if (!size || size <= AVATAR_MAX_BYTES) return current
    }
  } catch (e) {
    // 压缩接口不可用：返回目前压到最小的那张，让后端兜底
    if (e && e.code === 'AVATAR_TOO_LARGE') throw e
    return current
  }
  // 压到质量 20 还是超 2MB：别传了，弹提示让用户换张图
  throw tooLargeError()
}

/** 是不是“图片太大”的错误（本地压缩抛的 / 后端 2MB 上限返回的都算） */
export function isAvatarTooLargeError(e) {
  return !!e && (e.code === 'AVATAR_TOO_LARGE' || String(e.message || '').includes('2MB'))
}
