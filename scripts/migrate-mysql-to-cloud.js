/**
 * 数据迁移：本地 MySQL（pet_diary）→ 微信云数据库。
 *
 * 用法（在 pet-diary/ 项目根目录下跑）：
 *   node scripts/migrate-mysql-to-cloud.js
 *
 * 只做两件事，不直接连微信云（云电脑连不上微信云）：
 *  1. 读 server/.env 的 MySQL 配置，只读不写，把 6 张表全量导出；
 *  2. 在 scripts/cloud-import/ 生成 6 个集合的 JSON 文件（控制台可直接导入），
 *     再写一份 IMPORT_GUIDE.md（导入步骤 + 注意事项）。
 * 导入那步要在云开发控制台里手动做（见生成的那份 IMPORT_GUIDE.md）。
 *
 * 转换规则（和线上云数据库的字段保持一致）：
 *  - 数字 id 原样保留（1、2、3……），跨表引用 pet_id 不变；
 *  - 日期统一成 yyyy-MM-dd 字符串，打卡时间统一成 HH:mm；
 *  - DECIMAL 的体重/花费转成数字，TINYINT 的开关转成 0/1；
 *  - created_at / updated_at 原样留着（字符串，前端不用，只作记录）。
 *  - 每个文档都带一个 _openid 字段，先留空字符串占位：云函数按 OPENID
 *    隔离数据，导入前必须先在小程序里拿到自己的 OPENID 填进去（见下面
 *    生成的 IMPORT_GUIDE.md）；空着导进去的记录谁都看不到。
 *
 * 头像 / 就诊照片注意：数据库里只存地址，文件本身不在这次导出里。
 * avatar_url / photo_url 还是 /uploads/xxx 的，导进云数据库后在小程序里
 * 显示不出来——要在云存储里重新传一次（见 IMPORT_GUIDE.md 里列出的文件清单）。
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..')
const ENV_FILE = path.join(ROOT, 'server', '.env')
const OUT_DIR = path.join(__dirname, 'cloud-import')

// mysql2：先找 Node 能直接解析到的，再找 server/node_modules 里装好的
let mysql = null
try {
  mysql = require('mysql2/promise')
} catch (e) {
  try {
    mysql = require(path.join(ROOT, 'server', 'node_modules', 'mysql2', 'promise'))
  } catch (e2) {
    console.error('找不到 mysql2：请先在 server/ 里跑 npm install（装好依赖再跑本脚本）。')
    process.exit(1)
  }
}

/** 手写一个最小的 .env 解析（KEY=VALUE，跳过注释和空行），不引 dotenv */
function loadEnv(file) {
  const env = {}
  if (!fs.existsSync(file)) return env
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const t = line.trim()
    if (!t || t.startsWith('#')) continue
    const eq = t.indexOf('=')
    if (eq < 0) continue
    const k = t.slice(0, eq).trim()
    let v = t.slice(eq + 1).trim()
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1)
    }
    env[k] = v
  }
  return env
}

const dstr = (v) => (v == null ? null : String(v).slice(0, 10))
const tstr = (v) => (v == null ? null : String(v).slice(0, 5))
const num = (v) => (v == null ? null : Number(v))
const bit = (v) => (v ? 1 : 0)
const str = (v) => (v == null ? '' : String(v))

/** 6 张表 → 6 个集合，每行一个转换函数（字段和云数据库的 routes.js 保持一致） */
const TABLES = [
  {
    table: 'pets', file: 'pets.json',
    convert: (r) => ({
      _openid: '', id: r.id, user_id: str(r.user_id) || 'local', name: r.name, species: r.species,
      breed: str(r.breed), gender: str(r.gender) || 'unknown', birthday: dstr(r.birthday),
      weight: num(r.weight), neutered: bit(r.neutered), avatar_url: str(r.avatar_url),
      note: str(r.note), created_at: str(r.created_at), updated_at: str(r.updated_at),
    }),
  },
  {
    table: 'checkin_types', file: 'checkin_types.json',
    convert: (r) => ({
      _openid: '', id: r.id, pet_id: r.pet_id, type_key: r.type_key, label: r.label, icon: r.icon,
      hint: str(r.hint), dup_check: bit(r.dup_check), show_on_home: bit(r.show_on_home),
      sort_order: Number(r.sort_order) || 0, is_builtin: bit(r.is_builtin),
      created_at: str(r.created_at), updated_at: str(r.updated_at),
    }),
  },
  {
    table: 'checkins', file: 'checkins.json',
    convert: (r) => ({
      _openid: '', id: r.id, pet_id: r.pet_id, type: r.type, checkin_date: dstr(r.checkin_date),
      checkin_time: tstr(r.checkin_time), note: str(r.note),
      created_by: str(r.created_by) || '我', created_at: str(r.created_at),
    }),
  },
  {
    table: 'reminders', file: 'reminders.json',
    convert: (r) => ({
      _openid: '', id: r.id, pet_id: r.pet_id, kind: r.kind, title: r.title,
      due_date: dstr(r.due_date), done: bit(r.done), done_at: dstr(r.done_at),
      cycle_days: r.cycle_days == null ? null : Number(r.cycle_days),
      note: str(r.note), created_at: str(r.created_at),
    }),
  },
  {
    table: 'weights', file: 'weights.json',
    convert: (r) => ({
      _openid: '', id: r.id, pet_id: r.pet_id, weight: num(r.weight),
      measured_at: dstr(r.measured_at), note: str(r.note), created_at: str(r.created_at),
    }),
  },
  {
    table: 'visits', file: 'visits.json',
    convert: (r) => ({
      _openid: '', id: r.id, pet_id: r.pet_id, visit_date: dstr(r.visit_date),
      hospital: str(r.hospital), reason: str(r.reason), diagnosis: str(r.diagnosis),
      cost: num(r.cost), photo_url: str(r.photo_url), note: str(r.note),
      created_at: str(r.created_at),
    }),
  },
]

async function main() {
  const env = loadEnv(ENV_FILE)
  if (!env.DB_HOST || !env.DB_USER || !env.DB_NAME) {
    console.error('读不到数据库配置：请先按 server/.env.example 配好 server/.env（DB_HOST/DB_USER/DB_NAME）。')
    process.exit(1)
  }

  console.log(`连接本地 MySQL：${env.DB_HOST}:${env.DB_PORT || 3306} / ${env.DB_NAME} ...`)
  let conn
  try {
    conn = await mysql.createConnection({
      host: env.DB_HOST,
      port: Number(env.DB_PORT || 3306),
      user: env.DB_USER,
      password: env.DB_PASSWORD || '',
      database: env.DB_NAME,
      dateStrings: true, // 日期/时间以字符串返回，转换时不用再猜格式
      connectTimeout: 5000,
      // MySQL 8 默认用 caching_sha2_password 认证，驱动要在无 TLS 的连接上
      // 取服务器的 RSA 公钥，默认是不允许的。本脚本只连本机 localhost
      // 的开发库，开这一项即可（和原来 server/db.js 里的做法一样）。
      allowPublicKeyRetrieval: true,
    })
  } catch (e) {
    console.error('连不上本地 MySQL：' + e.message)
    console.error('请确认本地 MySQL 在跑、server/.env 里的账号密码对、schema.sql 已导入。')
    process.exit(1)
  }

  fs.mkdirSync(OUT_DIR, { recursive: true })
  const summary = []
  const localFiles = [] // 数据库里还指着本地 /uploads/ 的文件（要手动重新传）

  try {
    for (const t of TABLES) {
      let rows
      try {
        ;[rows] = await conn.execute(`SELECT * FROM \`${t.table}\` ORDER BY id ASC`)
      } catch (e) {
        if (e.code === 'ER_NO_SUCH_TABLE') {
          console.warn(`表 ${t.table} 不存在，跳过（老库缺 checkin_types 时，先跑 server/upgrade-checkin-types.sql 再导）。`)
          rows = null
        } else throw e
      }
      if (rows === null) {
        summary.push({ table: t.table, file: t.file, count: 0, skipped: true })
        continue
      }
      const docs = rows.map(t.convert)
      fs.writeFileSync(path.join(OUT_DIR, t.file), JSON.stringify(docs, null, 2) + '\n', 'utf8')
      summary.push({ table: t.table, file: t.file, count: docs.length })
      for (const d of docs) {
        for (const key of ['avatar_url', 'photo_url']) {
          if (d[key] && String(d[key]).startsWith('/uploads/')) {
            localFiles.push({ table: t.table, id: d.id, field: key, url: d[key] })
          }
        }
      }
      console.log(`  ${t.table}：${docs.length} 条 -> ${t.file}`)
    }
  } finally {
    await conn.end()
  }

  const guide = [
    '# 数据导入步骤（本地 MySQL → 微信云数据库）',
    '',
    '## 导出的内容',
    '',
    ...summary.map((s) =>
      s.skipped
        ? `- ${s.table}：表不存在，未导出（见下文“缺表怎么办”）`
        : `- ${s.table}：${s.count} 条 → \`${s.file}\``),
    '',
    '## 导入前先填 _openid（重要，约 1 分钟）',
    '',
    '云函数按微信 OPENID 隔离数据：每条记录都属于一个 OPENID，只能被它的主人看到。',
    '导出的 JSON 里 `_openid` 现在是空字符串，先填上你自己的 OPENID 再导入，',
    '空着导进去的记录谁都看不到。',
    '',
    '1. 打开小程序 → “我的”页 → 点“云同步”，弹窗里会显示“我的 OPENID”那一串，复制下来。',
    '2. 在 VSCode 里打开本目录下的 6 个 JSON 文件，全局替换（Ctrl+Shift+H）：',
    '   查找 `"_openid": ""`，替换成 `"_openid": "你的OPENID"`（引号也要带上），',
    '   6 个文件都要换，换完保存。',
    '   也可以只给 `pets.json` 换——但打卡、提醒、体重、就诊记录和打卡配置',
    '   也要归到你名下，不换的话它们导进去也看不到。',
    '',
    '## 导入步骤（云开发控制台里手动做，约 5 分钟）',
    '',
    '1. 微信开发者工具 → 顶部工具栏云朵图标 → 云开发控制台 → 左侧“数据库”。',
    '2. 先建 6 个集合（点“添加集合”，名字和下面完全一致）：',
    '   `pets`、`checkins`、`checkin_types`、`weights`、`reminders`、`visits`。',
    '   集合权限用默认的“仅创建者可读写”就行——数据都是走云函数（服务端）读写的，',
    '   小程序端不直连数据库，权限不影响使用。',
    '3. 逐个集合导入：点进集合 → “导入” → 选本目录下对应的 JSON 文件 → 确认。',
    '   导入时每条记录会自动生成一个 `_id`（云数据库自带的），',
    '   我们自己的数字 `id` 字段原样保留，跨表引用（pet_id）不变。',
    '4. 导入完核对每个集合的条数，和上面“导出的内容”对得上就好。',
    '5. 再看一眼 `checkin_types`：每个宠物应该有 5 条内置项（feed/water/litter/walk/medicine）；',
    '   要是某个宠物一条都没有，打开小程序的打卡配置页，后端会自动补种一次。',
    '',
    '## 缺表怎么办',
    '',
    '- `checkin_types` 不存在：老库（2026-12-08 之前建的）没有这张表，',
    '  先在本地跑 `mysql -u root -p pet_diary < server/upgrade-checkin-types.sql`，再重新跑本脚本。',
    '- 其他表不存在：本地库没导入 schema.sql，先跑 `mysql -u petdiary -p pet_diary < server/schema.sql` 再导。',
    '',
    '## 头像 / 就诊照片要手动重新传',
    '',
    '数据库里只存地址，图片文件本身不在这次导出里。下面这些记录还指着本地',
    '`/uploads/`，导进云数据库后在小程序里显示不出来，需要重新传一次：',
    '',
    ...(localFiles.length
      ? localFiles.map((f) => `- ${f.table} #${f.id}（${f.field}）：\`${f.url}\``)
      : ['- （没有，所有头像和照片地址都已经是外链或 cloud://，不用处理）']),
    '',
    '做法：',
    '- 宠物头像：小程序里打开宠物档案，点头像重新选一张图上传（旧头像不用管，换头像时自动删旧文件）。',
    '- 就诊照片：打开那条就诊记录，删掉重建一条并重新拍/选药单照片；',
    '  或者云开发控制台 → 云存储里手动传原文件，再到数据库里把 photo_url 改成对应的 `cloud://` 地址。',
    '- 演示数据（团团）直接删掉：它没有 _openid，云函数按 OPENID 隔离后，',
    '  它对谁都不可见，留着也没用。在控制台里把 pets 里团团那条和它的相关记录删掉就行；',
    '  或者先不管它——小程序里反正看不到，不占地方。',
    '',
    '## 导完之后',
    '',
    '1. 开发者工具里右键 `cloudfunctions/api` → “上传并部署：云端安装依赖”。',
    '2. 重新编译小程序，模拟器里看数据是不是都出来了（宠物、打卡、提醒、体重曲线、就诊记录）。',
    '3. 没问题就真机调试一遍：头像、就诊照片要能正常显示（走云存储 https，不再被 http 拦截）。',
    '',
  ].join('\n')
  fs.writeFileSync(path.join(OUT_DIR, 'IMPORT_GUIDE.md'), guide, 'utf8')

  console.log('')
  console.log(`导出完成：${OUT_DIR}`)
  console.log(`导入步骤见：${path.join(OUT_DIR, 'IMPORT_GUIDE.md')}`)
  if (localFiles.length) {
    console.log(`提醒：${localFiles.length} 条记录的头像/照片还指着本地 /uploads/，要手动重新传（见 IMPORT_GUIDE.md）。`)
  }
}

main().catch((e) => {
  console.error('导出失败：' + (e && e.message))
  process.exit(1)
})
