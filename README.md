# 宠记 · 本地开发脚手架

> 宠物日常记录微信小程序：宠物档案、每日打卡（喂食 / 喝水 / 铲屎 / 遛狗 / 喂药）、疫苗驱虫提醒、体重曲线、就诊记录拍照存档。
> 产品定位与 MVP 见 `../research.md`；UI 按莫兰迪风格（豆沙粉 + 奶油色）实现。
>
> **先说清楚**：这一步只在本地把架子搭起来、跑起来看效果。**备案以后再做**，现在不走备案流程、不提交审核。

## 技术栈

| 层次 | 选型 |
|---|---|
| 前端 | uni-app Vue 3（CLI + Vite 5），与能量日记同一套结构 |
| 后端 | Node.js + Express + mysql2（`server/`） |
| 数据库 | MySQL 8.0，库名 `pet_diary` |
| 云开发 | **不用**。数据走自建后端；后端连不上时前端自动降级为本地演示数据 |

## 目录结构

```
pet-diary/
├── README.md                 # 本文件
├── package.json              # 前端依赖（uni-app Vue 3）
├── vite.config.js
├── index.html
├── jsconfig.json
├── src/
│   ├── App.vue               # 莫兰迪主题变量 + 通用样式
│   ├── main.js
│   ├── manifest.json         # ★ AppID 在这里填（见下）
│   ├── pages.json            # 4 个 tab + 7 个子页面
│   ├── config.js             # ★ 后端地址 API_BASE_URL
│   ├── data/checkin-types.js # 打卡类型、提醒种类、宠物种类
│   ├── utils/api.js          # 统一调后端 REST 接口
│   ├── utils/store.js        # 后端优先，连不上降级本地演示数据
│   ├── utils/date.js
│   ├── components/           # pet-card、weight-chart（canvas 体重曲线）
│   └── pages/                # index 今日 / records 记录 / stats 统计 / mine 我的
│                             # + pet-edit / checkin-add / reminders / reminder-edit
│                             # + weight-add / visits / visit-add
├── server/
│   ├── index.js              # Express 入口，GET /health
│   ├── routes.js             # REST 接口（宠物 / 打卡 / 提醒 / 体重 / 就诊 / 统计 / 上传）
│   ├── db.js                 # mysql2 连接池（数据库不可用时接口返回 503，服务不崩）
│   ├── schema.sql            # 建表 + 演示数据（团团）
│   ├── .env.example          # 配置模板（照抄成 .env 再填）
│   └── uploads/              # 就诊照片存放目录（自动创建）
└── dist/                     # 前端编译产物（npm run build:mp-weixin 生成）
    └── build/mp-weixin/      # 微信开发者工具导入这个目录
```

## 第一步：装 MySQL（只装一次）

> 这台云电脑上已装好 MySQL 8.0 并建好了库（见“已验证”一节），直接从第二步开始。
> 在你自己的 Mac / Windows 上，按下面装：

**Mac（Homebrew）**

```bash
brew install mysql@8.0
brew services start mysql@8.0
mysql -u root -e "ALTER USER 'root'@'localhost' IDENTIFIED BY '你自己设的密码';"
```

**Windows**

1. 去 https://dev.mysql.com/downloads/installer/ 下 MySQL Installer（选 Community 版）。
2. 安装时选 Server only，记住你设的 root 密码；端口默认 3306。
3. 安装完成后打开 MySQL Command Line Client，用 root 登录验证。

**建库建用户（Mac / Windows / 云电脑通用）**

```bash
mysql -u root -p
```

```sql
CREATE DATABASE IF NOT EXISTS pet_diary CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'petdiary'@'localhost' IDENTIFIED BY '你自己设的密码';
GRANT ALL PRIVILEGES ON pet_diary.* TO 'petdiary'@'localhost';
FLUSH PRIVILEGES;
EXIT;
```

## 第二步：导入表结构 + 演示数据

```bash
mysql -u petdiary -p pet_diary < server/schema.sql
```

导入后自带一只演示宠物“团团”（橘猫，3 岁，4.2kg），以及当天的打卡、两条提醒、近 7 天体重、当年的体检记录，打开小程序就能看到内容。
清空演示数据（保留表结构）：

```sql
DELETE FROM visits; DELETE FROM weights; DELETE FROM reminders;
DELETE FROM checkins; DELETE FROM pets; ALTER TABLE pets AUTO_INCREMENT = 1;
```

## 第三步：配后端，启动后端

```bash
cd server
cp .env.example .env
# 用文本编辑器打开 .env，把 DB_PASSWORD 改成你第一步设的密码
npm install
npm start
```

看到 `宠记后端已启动：http://localhost:3000` 即成功。再开一个终端验证：

```bash
curl http://localhost:3000/health
# 应返回 {"status":"ok","db":"connected"}

curl http://localhost:3000/api/pets
# 应返回 {"ok":true,"data":[{"id":1,"name":"团团",...}]}
```

**数据库没配好时**：服务照常启动，`/health` 返回 `"db":"unavailable"`，`/api/*` 返回 503（`DB_UNAVAILABLE`）；前端会自动降级为本地演示数据，页面照常显示、顶部有“演示数据”提示——先看 UI 没问题，但增删改只存本机，不进数据库。

## 第四步：装前端依赖，编译

```bash
cd ..   # 回到 pet-diary/
npm install
npm run build:mp-weixin
```

编译成功后产物在 `dist/build/mp-weixin/`。

## 第五步：填 AppID，导入微信开发者工具

1. 用文本编辑器打开 `src/manifest.json`，把两处 `"appid": ""` 都填成你自己的 AppID（`mp-weixin.appid` 和顶层 `appid`）。
   - AppID 在小程序后台“开发 → 开发管理 → 开发设置 → 开发者ID”里找，以 `wx` 开头。
   - **不要编一个 AppID**：留空时开发者工具可以用“测试号”导入先看效果；填错的 AppID 会导致真机预览失败。
2. 改完 AppID 后重新编译一次：`npm run build:mp-weixin`。
3. 打开微信开发者工具 → 导入项目 → 目录选 `pet-diary/dist/build/mp-weixin` → AppID 选你自己的（或测试号）→ 导入。
4. 左侧模拟器里就能看到四个 tab（今日 / 记录 / 统计 / 我的），随便点点：给团团打个卡，去“统计”看体重曲线。

**真机预览**：开发者工具顶部点“预览”，用登录开发者工具的同一微信号扫码。注意：手机和电脑不在同一个 localhost，须把 `src/config.js` 里的 `API_BASE_URL` 改成电脑的局域网 IP（例如 `http://192.168.1.10:3000`），并在开发者工具“详情 → 本地设置”里勾选“不校验合法域名”，改完重新编译。

## 打卡配置（每只宠物一份，不再写死）

打卡项不是写在代码里的常量了，是存在数据库 `checkin_types` 表里、每只宠物一份的配置：

- 入口：首页“今日待办”右上角“管理 ›”，或“我的 → 打卡配置”。
- 能做的事：新建打卡项（比如给猫加一个“溜猫”：名称填溜猫、图标选猫、打开“显示在今日待办”、保存，首页立刻多一行）、改名、换图标、改提示、开关“显示在今日待办”、开关“同一天重复打卡要先确认”、上下排序、删除。
- 图标：全小程序统一用一套线条图标（`src/static/icons/`，35 个，描边莫兰迪棕 #a08a83），打卡图标不再用 emoji。图标存的是 key（如 `bowl`、`yarn`，≤8 字符，数据库 `checkin_types.icon` 是 VARCHAR(8)）；老库里已有的 emoji 图标，前端读出来会自动按 `EMOJI_ICON_MAP` 换成 key，不用手动改库。想加新图标：往 `src/static/icons/` 放同风格透明底 PNG，再把 key 加进 `src/data/checkin-types.js` 的 `ICON_OPTIONS`。
- 首页最多展示 5 项：配置页顶部有“首页展示 X/5 项”计数，右边开关就是选哪 5 项上首页；选满后未上首页的开关会变灰，先关掉一项才能再打开另一项，新建时首页满了会默认不进首页，后端（新建 / 打开开关时）也会拦，返回“首页最多展示 5 项”。首页、记录页、统计页都只取前 5 项。
- 保护历史记录：内置 5 项（喂食 / 喝水 / 铲屎 / 遛狗 / 喂药）不能删除；已经有打卡记录的自定义项也不能删除，只能先隐藏——隐藏后不出现在首页待办和统计里，但仍能在“记一笔”里选到，旧记录的 label 不会丢。
- 防重复以配置为准：`dup_check=1` 的项（喂食 / 喂药默认开）当天重复打卡返回 409，前端弹窗确认后带 `?force=1` 再记；新建时默认不开。
- 老库升级：直接再导入一次 `server/schema.sql` 即可（`checkin_types` 表是 `CREATE TABLE IF NOT EXISTS`；新表 `checkins.type` 已放宽到 `VARCHAR(32)`，老库不改也能用，因为自定义 key 是 `c_` 开头的短 key，≤16 字符）。老宠物第一次打开打卡配置时，后端会自动按内置 5 项补种。
- 后端连不上时走演示模式：配置存在本机 `pet_diary_checkin_types_v1`，同样能新增 / 隐藏 / 删除，逻辑和后端一致。
- 已知坑（2026-12-09 已修）：微信里 `getStorageSync` 取一个从来没存过的 key 返回的是 `''`（空串）而不是 `null`，旧版 `lsGet` 只判了 `null`，老用户本地已有宠物时 `seedDemoIfEmpty()` 不跑、新 key 从没被种过，`getCheckinTypes()` 里 `''.filter` 就会报 `i.filter is not a function`，打卡配置页显示 0/5、首页待办也空白。现在 `lsGet` 遇到空串 / 非数组会回落到默认值，`getCheckinTypes()` 为空时自动补种内置 5 项，首页拉不到配置时先用内置 5 项顶上，不会再整页空白。

## 接口一览（后端）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/health` | 健康检查：`{ status: 'ok', db: 'connected' }` |
| GET/POST | `/api/pets` | 宠物列表 / 新增宠物 |
| GET/PUT/DELETE | `/api/pets/:id` | 宠物详情 / 修改 / 删除 |
| GET/POST | `/api/pets/:id/checkin-types` | 打卡类型配置列表 / 新建打卡项 |
| PUT/DELETE | `/api/checkin-types/:id` | 修改打卡项（名称/图标/提示/防重复/是否进首页/排序）/ 删除（内置项、有记录的项会报 400） |
| GET | `/api/pets/:id/checkins?date=yyyy-MM-dd` | 某天打卡记录 |
| POST | `/api/pets/:id/checkins` | 打卡（配置里 `dup_check=1` 的项当天重复返回 409，带 `?force=1` 强制再记） |
| DELETE | `/api/checkins/:id` | 删除打卡 |
| GET/POST | `/api/pets/:id/reminders` | 提醒列表 / 新增提醒 |
| PUT/DELETE | `/api/reminders/:id` | 修改提醒（含完成状态）/ 删除 |
| GET/POST | `/api/pets/:id/weights` | 体重列表 / 记录体重（同步更新宠物当前体重） |
| GET/POST | `/api/pets/:id/visits` | 就诊记录列表 / 新增 |
| DELETE | `/api/visits/:id` | 删除就诊记录（药单照片文件也一起删） |
| GET | `/api/pets/:id/stats?days=7` | 统计：各类型次数（按实际类型动态统计，自定义项也计入）、连续打卡天数、近 30 天明细、体重序列 |
| POST | `/api/upload` | 就诊照片上传（图片 ≤ 5MB，返回 `/uploads/xxx` 地址） |
| POST | `/api/pets/:id/avatar` | 宠物头像上传（表单字段 `avatar`，jpg/png/webp、单张 ≤ 2MB，返回更新后的宠物） |

## 关键设计说明

- **防重喂**：打卡类型配置里 `dup_check=1` 的项（喂食、喂药默认开）同一天重复打卡时，后端返回 409（`ALREADY_CHECKED_IN`，附带已有的那条记录：几点、谁记的）；前端弹窗让用户确认后才强制再记。这是调研里“多人合养今天谁喂过”的核心痛点。新建打卡项时可以自己决定开不开防重复。
- **打卡配置**：见上文“打卡配置”一节。`src/data/checkin-types.js` 里的内置 5 项现在只是种子（后端自动补种 / 演示模式本地补种），不再是唯一真相；首页、记录页、统计页、“记一笔”都改成读 `store.getCheckinTypes()` 的动态列表。
- **宠物头像**：宠物档案页点头像可拍照 / 从相册选图。压缩在小程序端做（`uni.compressImage`，质量 80 → 60 → 40 → 20 逐档往下压，压到 ≤2MB 就停手），不引新依赖；后端只收 jpg/png/webp、单张 ≤ 2MB，存到 `server/uploads/avatars/`，`pets.avatar_url` 存 `/uploads/avatars/xxx` 地址。换头像、清掉头像、删宠物时，旧头像文件会从服务器上一起删掉（只删 `/uploads/` 里的文件）。超大图不直接报 400：选图时就多压几档，实在压不下来才弹提示“这张照片太大了，压缩后还是超过 2MB，换一张小一点的照片试试吧”，让用户换张图；上传失败时档案照常保存、留在编辑页重试。后端 2MB 上限只做最后一道兜底。演示模式下头像只存本机临时路径，重启后可能失效，连上后端后请重新上传一次。
- **提醒**：微信订阅消息一次授权只能推一次，不要承诺“每天自动推送”；到期提醒以小程序内待办为准。
- **红线**：只做记录和提醒，不做疾病诊断、治疗、用药指导；就诊记录只是用户自己拍照存档的病历本。文案里禁用“诊疗”“疗效”“包治”等字眼。
- **就诊详情**：列表点一行弹出自定义详情弹窗（系统弹窗放不下图片），显示日期、医院、事由、医生嘱咐、花费、备注和药单照片；点照片用 `uni.previewImage` 看完整大图（可缩放）；删除就诊记录时照片文件也一起删掉。列表里有照片的记录会标“📷有照片”。
- **备案以后再做**：发布上线前才需要小程序备案（审核数个工作日到两周）；本地开发、体验版都不需要备案。

## 常见问题

**后端启动报数据库连接失败**
先确认 MySQL 在跑（`service mysql status` 或 Mac 上 `brew services list`），再核对 `server/.env` 里的 `DB_HOST / DB_PORT / DB_USER / DB_PASSWORD / DB_NAME`，最后确认 `schema.sql` 已导入。

**接口报 `Server requested authentication using caching_sha2_password …`**
MySQL 8 默认用 `caching_sha2_password` 认证，驱动要在无 TLS 的连接上取服务器 RSA 公钥，默认不允许。`server/db.js` 里已经开了 `allowPublicKeyRetrieval: true`（只连本机 localhost 开发库才开），改完重启后端即可（`npm start`）。不想改代码的另一条路：在 MySQL 里把用户改成老认证方式：`ALTER USER 'petdiary'@'localhost' IDENTIFIED WITH mysql_native_password BY '你的密码'; FLUSH PRIVILEGES;`

**开发者工具里页面空白 / 提示连不上后端**
先在终端 `curl http://localhost:3000/health`：通就是前端地址问题（检查 `src/config.js`）；不通就是后端没启动。真机预览必须把 `API_BASE_URL` 改成电脑局域网 IP（见第五步）。

**编译报找不到模块**
删除 `node_modules` 和 `package-lock.json` 后重新 `npm install`（与能量日记同款依赖：`@dcloudio/uni-app 3.0.0-5020620260917001` + Vite 5.2.8）。

**改了 AppID 后模拟器还是旧的**
重新 `npm run build:mp-weixin`，开发者工具里点“编译”；还不行就点“清缓存 → 清除全部缓存”再编译。
