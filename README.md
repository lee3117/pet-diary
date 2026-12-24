# 萌宠初养成 · 云开发版

> 宠物日常记录微信小程序：宠物档案、每日打卡（喂食 / 喝水 / 铲屎 / 遛狗 / 喂药）、疫苗驱虫提醒、体重曲线、就诊记录拍照存档。
> 产品定位与 MVP 见 `../research.md`；UI 按莫兰迪风格（豆沙粉 + 奶油色）实现。
>
> **先说清楚**：后端走**微信云开发**（云函数 + 云数据库 + 云存储），不用买服务器、不用买域名、不用备案就能开发和真机调试。**小程序备案是发布上线前才做的事**（审核数个工作日到两周），本地开发、体验版都不需要备案。

## 技术栈

| 层次 | 选型 |
|---|---|
| 前端 | uni-app Vue 3（CLI + Vite 5），与能量日记同一套结构 |
| 后端 | Node.js + Express，跑在微信云函数里（`cloudfunctions/api/`） |
| 数据库 | 微信云数据库，7 个集合：`pets`、`checkins`、`checkin_types`、`weights`、`reminders`、`visits`、`users`（登录昵称头像） |
| 文件存储 | 微信云存储（头像、就诊照片，返回 `cloud://` 地址，前端 `<image>` 直接用） |
| 云开发 | 微信云开发，环境 ID `cloud1-d6g7htxf10d1eb4f0`（微信体验版套餐） |
| 本地开发 | 同一份 Express 应用也可在本地跑（`server/` 启动器），连云数据库，见下文 |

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
│   ├── manifest.json         # ★ AppID：wxffdc3a8c1968a2b0（正式号，已填好）
│   ├── pages.json            # 4 个 tab + 7 个子页面
│   ├── config.js             # ★ 数据模式开关 DATA_MODE（默认 'cloud'）+ 云环境 ID
│   ├── data/checkin-types.js # 打卡类型、提醒种类、宠物种类
│   ├── utils/api.js          # 统一调后端：云开发模式走 wx.cloud.callFunction，本地模式走 uni.request
│   ├── utils/store.js        # 后端优先，连不上降级本地演示数据（空数据，不再种假宠物）
│   ├── utils/date.js
│   ├── components/           # pet-card、weight-chart（canvas 体重曲线）
│   └── pages/                # index 今日 / records 记录 / stats 统计 / mine 我的
│                             # + pet-edit / checkin-add / reminders / reminder-edit
│                             # + weight-add / visits / visit-add
├── cloudfunctions/
│   └── api/                  # ★ 云函数（微信云开发，后端本体）
│       ├── index.js          # 云函数入口：callFunction 的 { path, method, body } 翻译成 HTTP 事件
│       ├── app.js            # Express 应用本体（路由、上传、错误处理）
│       ├── routes.js         # REST 接口（宠物 / 打卡 / 提醒 / 体重 / 就诊 / 统计）
│       ├── db.js             # 云数据库访问层（wx-server-sdk）
│       ├── storage.js        # 云存储上传 / 删除
│       ├── config.json       # 云函数超时 20 秒（默认 5 秒不够图片上传用）
│       └── package.json      # 云函数依赖（express / wx-server-sdk / serverless-http …）
├── server/
│   ├── index.js              # 本地开发启动器：跑 cloudfunctions/api 里的同一份应用
│   ├── package.json          # 本地启动器依赖（只有 dotenv）
│   ├── .env.example          # 本地配置模板（CLOUD_ENV_ID + 腾讯云 API 密钥）
│   ├── schema.sql            # 老的 MySQL 表结构（仅供迁移参考，线上已不用）
│   ├── upgrade-checkin-types.sql  # 老库升级补丁（仅供迁移参考）
│   └── uploads/              # 老的本地上传文件（已废弃，线上头像/照片在云存储）
├── scripts/
│   └── migrate-mysql-to-cloud.js  # 老数据迁移：本地 MySQL → 导出云数据库导入文件
└── dist/                     # 前端编译产物（npm run build:mp-weixin 生成）
    └── build/mp-weixin/      # 微信开发者工具导入这个目录
```

## 云开发部署（上线走这套，约 10 分钟）

环境已经开通：环境名 `cloud1`，环境 ID `cloud1-d6g7htxf10d1eb4f0`，套餐微信体验版。前端默认走云开发（`src/config.js` 的 `DATA_MODE = 'cloud'`），不用改地址、不用配域名。

### 第一步：建 7 个数据库集合

微信开发者工具 → 顶部工具栏云朵图标 → 云开发控制台 → 左侧“数据库” → 点“添加集合”，建 7 个，名字和下面完全一致：

`pets`、`checkins`、`checkin_types`、`weights`、`reminders`、`visits`、`users`

集合权限用默认的“仅创建者可读写”就行——数据都是走云函数（服务端）读写的，小程序端不直连数据库，权限不影响使用。

### 第二步：导老数据（有老数据才需要，没有就跳过）

老数据还在本地 MySQL（`pet_diary` 库，海盗狗、豆包那些）里，先导出再导入：

```bash
# 在你自己的电脑上跑（云电脑连不上你本地的 MySQL）
node scripts/migrate-mysql-to-cloud.js
```

脚本读 `server/.env` 的 MySQL 配置，只读不写，在 `scripts/cloud-import/` 生成 6 个集合的 JSON 文件和一份 `IMPORT_GUIDE.md`（含每一步和注意事项）。然后按那份指南，在云开发控制台里逐个集合点“导入”，选对应的 JSON 文件。导入时每条记录会自动生成一个 `_id`，我们自己的数字 `id` 字段原样保留，跨表引用（`pet_id`）不变。

注意：头像和就诊照片的文件本身不在导出里——数据库里还指着本地 `/uploads/` 的记录，导完后要重新传一次（指南里有清单和做法；宠物头像在档案页重新选图，就诊照片删掉重建一条）。

另外注意：导出的 JSON 里每个文档都有 `_openid` 字段（先留空），**导入前必须先填上你自己的 OPENID**（小程序里“我的”页 → 点“云同步”，弹窗里会显示；也可以调 `GET /api/whoami`），不然导进去的记录谁都看不到。做法见导出的 `IMPORT_GUIDE.md` 里“导入前先填 _openid”一节。

### 第三步：上传并部署云函数

微信开发者工具里，右键 `cloudfunctions/api` 文件夹 → “上传并部署：云端安装依赖”。第一次部署一定要选“云端安装依赖”（函数里用了 `express`、`wx-server-sdk` 等第三方包）。

改了云函数代码后，同样右键重新上传部署；只改了前端代码不用重复部署云函数。

### 第四步：编译前端，导入开发者工具

```bash
npm install
npm run build:mp-weixin
```

打开微信开发者工具 → 导入项目 → 目录选 `pet-diary/dist/build/mp-weixin` → AppID 选 `wxffdc3a8c1968a2b0` → 导入。左侧模拟器里就能看到四个 tab（今日 / 记录 / 统计 / 我的）。

**真机预览**：开发者工具顶部点“预览”，用登录开发者工具的同一微信号扫码。云开发模式不用改地址、不用勾“不校验合法域名”，真机直接调云函数；头像和就诊照片走云存储，也是 https，不再被 http 拦截。

### 第五步：验证一遍

- 模拟器里：宠物、打卡、提醒、体重曲线、就诊记录是不是都出来了（导了老数据的话）。
- 新建一只宠物、记一次打卡、传一张头像——都成功就说明云函数 + 云数据库 + 云存储全通了。
- 再真机调试一遍：头像、就诊照片要能正常显示。

## 多用户隔离（OPENID）

不用做登录页：微信小程序天然免登录，每个用户都有一个唯一的 OPENID，云函数用 `cloud.getWXContext().OPENID` 识别调用者，用户什么都不用做。

- **云模式**（默认）：所有读写都按 OPENID 隔离。云函数入口（`cloudfunctions/api/index.js`）拿到 OPENID 后经请求头传给 Express，`routes.js` 里所有查询都按 `_openid` 收窄、所有新增都写 `_openid`；更新 / 删除先按 `_openid` 查到记录才动手，不属于自己的按 404 处理（不泄露记录是否存在）。
- **唯一返回 openid 的接口**是 `GET /api/whoami`，返回 `{ openid }`；其他接口返回的数据都去掉 `_id` / `_openid`，前端拿不到别人的 OPENID。
- **导数据**：导入前先在小程序里拿到自己的 OPENID（“我的”页 → 点“云同步”，弹窗里显示；或调 `/api/whoami`），把 6 个 JSON 里的 `_openid` 填成它再导入。没有 `_openid` 的旧记录（比如演示数据团团）在云模式下对谁都不可见，直接在控制台删掉。
- **我的页显示微信身份**：点“我的”页左上角头像，调 `wx.getUserProfile` 授权后显示微信昵称和头像，只存本机（`uni.setStorageSync`），不发给后端；不授权就保持原来的“XX 的主人”。注意 `getUserProfile` 必须在点击手势里调，不能在页面加载时自动调。
- **本地模式**（`src/config.js` 的 `DATA_MODE = 'local'`）：没有微信环境，拿不到 OPENID，不过滤，单人开发用，和原来一样。演示模式逻辑也不动。

## 本地开发（保留，调试后端时用）

本地后端和云函数是**同一份代码**（`cloudfunctions/api/`），区别只是运行位置：云函数跑在微信云上，本地跑在你电脑的 3000 端口。本地不用装 MySQL 也能跑——本地后端连的也是云数据库。

### 第一步：装云函数依赖

```bash
cd cloudfunctions/api
npm install
```

### 第二步：配本地密钥，启动后端

```bash
cd ../../server
cp .env.example .env
# 用文本编辑器打开 .env，填 CLOUD_ENV_ID（已默认填好）和腾讯云 API 密钥对：
# 腾讯云控制台 → 访问管理 → 访问密钥 → API 密钥管理 里新建（和登录小程序的是同一个腾讯云账号）
npm install
npm start
```

看到 `萌宠初养成后端（云数据库）已启动：http://localhost:3000` 即成功。再开一个终端验证：

```bash
curl http://localhost:3000/health
# 应返回 {"status":"ok","db":"connected"}

curl http://localhost:3000/api/pets
# 应返回 {"ok":true,"data":[{"id":1,"name":"团团",...}]}
```

**密钥没配好时**：服务照常启动，`/health` 返回 `"db":"unavailable"`，`/api/*` 返回 503（`DB_UNAVAILABLE`）；前端会自动降级为本地演示数据，页面照常显示、顶部有“演示数据”提示——先看 UI 没问题，但增删改只存本机，不进数据库。

### 第三步：切本地模式，编译

`src/config.js` 里把 `DATA_MODE` 改成 `'local'`，重新编译（`npm run build:mp-weixin`），模拟器就走 `http://localhost:3000`。真机预览本地模式时，才需要把 `API_BASE_URL` 改成电脑局域网 IP（例如 `http://192.168.1.10:3000`），并在开发者工具“详情 → 本地设置”里勾选“不校验合法域名”。改回云开发模式时，把 `DATA_MODE` 改回 `'cloud'` 重新编译即可。

## 打卡配置（每只宠物一份，不再写死）

打卡项不是写在代码里的常量了，是存在云数据库 `checkin_types` 集合里、每只宠物一份的配置：

- 入口：首页“今日待办”右上角“管理 ›”，或“我的 → 打卡配置”。
- 能做的事：新建打卡项（比如给猫加一个“溜猫”：名称填溜猫、图标选猫、打开“显示在今日待办”、保存，首页立刻多一行）、改名、换图标、改提示、开关“显示在今日待办”、开关“同一天重复打卡要先确认”、上下排序、删除。
- 图标：全小程序统一用一套线条图标（`src/static/icons/`，35 个，描边莫兰迪棕 #a08a83），打卡图标不再用 emoji。底部导航 4 个图标在 `src/static/tabs/`（81×81，扁平 SF Symbols 风格：未选中描边莫兰迪棕、选中实心豆沙粉 #c98f8a，爪印 / 日历打勾 / 柱状图 / 人像）。图标存的是 key（如 `bowl`、`yarn`，≤8 字符）；老库里已有的 emoji 图标，前端读出来会自动按 `EMOJI_ICON_MAP` 换成 key，不用手动改库。想加新图标：往 `src/static/icons/` 放同风格透明底 PNG，再把 key 加进 `src/data/checkin-types.js` 的 `ICON_OPTIONS`。
- 首页最多展示 5 项：配置页顶部有“首页展示 X/5 项”计数，右边开关就是选哪 5 项上首页；选满后未上首页的开关会变灰，先关掉一项才能再打开另一项，新建时首页满了会默认不进首页，后端（新建 / 打开开关时）也会拦，返回“首页最多展示 5 项”。首页、记录页、统计页都只取前 5 项。
- 保护历史记录：内置 5 项（喂食 / 喝水 / 铲屎 / 遛狗 / 喂药）不能删除；已经有打卡记录的自定义项也不能删除，只能先隐藏——隐藏后不出现在首页待办和统计里，但仍能在“记一笔”里选到，旧记录的 label 不会丢。
- 防重复以配置为准：`dup_check=1` 的项（喂食 / 喂药默认开）当天重复打卡返回 409，前端弹窗确认后带 `?force=1` 再记；新建时默认不开。
- 老库升级：老数据在本地 MySQL 里时，先跑迁移脚本（见“云开发部署 第二步”）再导入；新宠物 / 导入后没有配置行的宠物，第一次打开打卡配置时，后端会自动按内置 5 项补种。
- 后端连不上时走演示模式：配置存在本机 `pet_diary_checkin_types_v1`，同样能新增 / 隐藏 / 删除，逻辑和后端一致。
- 已知坑（2026-12-09 已修）：微信里 `getStorageSync` 取一个从来没存过的 key 返回的是 `''`（空串）而不是 `null`，旧版 `lsGet` 只判了 `null`，老用户本地已有宠物时 `seedDemoIfEmpty()` 不跑、新 key 从没被种过，`getCheckinTypes()` 里 `''.filter` 就会报 `i.filter is not a function`，打卡配置页显示 0/5、首页待办也空白。现在 `lsGet` 遇到空串 / 非数组会回落到默认值，`getCheckinTypes()` 为空时自动补种内置 5 项，首页拉不到配置时先用内置 5 项顶上，不会再整页空白。

## 接口一览（后端）

接口路径、参数、返回格式和原来（本地 MySQL 版）完全一致；云开发模式下前端用 `wx.cloud.callFunction` 调同一个云函数，本地模式用 `uni.request` 调本地后端。

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/health` | 健康检查：`{ status: 'ok', db: 'connected' }` |
| GET/POST | `/api/pets` | 宠物列表 / 新增宠物 |
| GET/PUT/DELETE | `/api/pets/:id` | 宠物详情 / 修改 / 删除（删宠物时名下的打卡、提醒、体重、就诊记录和云存储文件一起删） |
| GET/POST | `/api/pets/:id/checkin-types` | 打卡类型配置列表 / 新建打卡项 |
| PUT/DELETE | `/api/checkin-types/:id` | 修改打卡项（名称/图标/提示/防重复/是否进首页/排序）/ 删除（内置项、有记录的项会报 400） |
| GET | `/api/pets/:id/checkins?date=yyyy-MM-dd` | 某天打卡记录 |
| POST | `/api/pets/:id/checkins` | 打卡（配置里 `dup_check=1` 的项当天重复返回 409，带 `?force=1` 强制再记） |
| DELETE | `/api/checkins/:id` | 删除打卡 |
| GET/POST | `/api/pets/:id/reminders` | 提醒列表 / 新增提醒 |
| PUT/DELETE | `/api/reminders/:id` | 修改提醒（含完成状态）/ 删除 |
| GET/POST | `/api/pets/:id/weights` | 体重列表 / 记录体重（同步更新宠物当前体重） |
| GET/POST | `/api/pets/:id/visits` | 就诊记录列表 / 新增（药单照片最多 2 张，存 `photo_urls` 数组，`photo_url` 保留第一张兼容老数据） |
| DELETE | `/api/visits/:id` | 删除就诊记录（药单照片文件也一起从云存储删） |
| GET | `/api/pets/:id/stats?days=7` | 统计：各类型次数（按实际类型动态统计，自定义项也计入）、连续打卡天数、近 30 天明细、体重序列 |
| GET | `/api/whoami` | 只返回调用者的 OPENID（导数据填 `_openid` 用） |
| GET | `/api/user/profile` | 当前用户登录状态：`{ loggedIn, openid, user }`（没登录过 `loggedIn:false`） |
| PUT | `/api/user/profile` | 微信授权登录：保存昵称 / 头像（`{ nick_name, avatar_url }`） |
| POST | `/api/user/phone` | 手机号登录：`{ code }`（button `getPhoneNumber` 的 `e.detail.code`）→ 换手机号并存到 users |
| POST | `/api/user/logout` | 退出登录（前端清本机缓存，后端记录保留） |
| POST | `/api/upload` | 就诊照片上传（图片 ≤ 5MB，返回 `{ url: 'cloud://...' }`） |
| POST | `/api/pets/:id/avatar` | 宠物头像上传（本地模式表单字段 `avatar`，云开发模式 JSON body `{ base64, mimetype, filename }`；jpg/png/webp、单张 ≤ 2MB，返回更新后的宠物） |

## 用户登录（微信授权 / 手机号）

两种登录都落到 `users` 集合里的同一条记录，用 `_openid` 做唯一键——**业务数据本来就跟 OPENID 走，
登录只是补一份「人」的资料**（昵称、头像、手机号），不改变数据归属，也不影响没登录过的用户。

| 方式 | 前端 | 后端 |
|---|---|---|
| 微信授权登录 | `<button open-type="chooseAvatar">` + `<input type="nickname">` | `PUT /api/user/profile`，写 `nick_name` / `avatar_url` / `login_type='wechat'` |
| 手机号登录（**当前隐藏**） | `<button open-type="getPhoneNumber">`，拿 `e.detail.code` | `POST /api/user/phone` → `cloud.openapi.phonenumber.getPhoneNumber({ code })` 换号，写 `phone` / `login_type='phone'` |

### 登录门槛（未登录不加载数据、不能写入）

**未登录 / 退出登录后：数据全部清空**（宠物、打卡、统计、提醒都不加载，页面是空态），
**只有重新登录后才会按你账号加载回来**（云端数据从没删过）。写操作则直接跳登录页。三层拦截：

1. **页面入口**：点「添加宠物 / 记一笔 / 记录体重 / 添加提醒 / 添加就诊记录」、点待办行打卡、点已打卡行删除、提醒完成开关、打卡配置里的改/删/排序/首页开关……都先 `requireLogin()`，未登录**直接跳到登录页**（不弹提示框）
2. **数据层**：`src/utils/store.js` 的 13 个写函数（`savePet` `deletePet` `saveCheckinType` `deleteCheckinType` `moveCheckinType` `addCheckin` `deleteCheckin` `saveReminder` `setReminderDone` `deleteReminder` `addWeight` `saveVisit` `deleteVisit`）开头再守一道
3. **云函数**：`cloudfunctions/api/routes.js` 顶部中间件——云模式下所有 `POST/PUT/DELETE` 要求当前 OPENID 在 `users` 里有登录记录，否则 `403 { code:'LOGIN_REQUIRED' }`；只有 `/user/*`（登录本身）和 `/upload`（登录页传头像）放行

登录态判定在 `src/utils/guard.js`：本机没有访客标记 + `GET /api/user/profile` 返回 `loggedIn:true`，结果缓存 15 秒；登录 / 退出 / 跳过登录时清缓存。
守卫抛的错误带 `silent: true`，页面 catch 里看到就不再弹提示。

**「我的」页菜单**只保留：打卡配置、提醒设置、就诊记录、关于我们。
云同步 / 数据导出 / 去广告会员三项已隐藏（对应入口与 `showSync` `showTodo` 函数一并删除）。

**访客状态**：登录资料存在云数据库 `users` 里（按 OPENID 唯一），所以光「返回」是不行的——
服务端那条记录还在，页面照样会显示成已登录。本机因此多一个标记（`src/utils/auth.js` 的 `userGuest`）：
（读数据的函数在 `store.js` 里也接 `isLoggedIn()`：没登录直接返回空数组/空统计，不发请求）

- 登录页**没有**「先不登录」入口了；未登录时点任何添加 / 修改会直接跳到登录页（见下节）
- 点用户卡右侧「退出」→ 二次确认后置访客标记、清本机缓存、**清空页面数据**（宠物列表等立即置空；云数据库里的记录保留，重新登录后自动加载回来）
- 任一登录方式成功 → 清掉标记

页面：`pages/login/login`（我的页点用户卡进入）。头像走云存储（`/api/upload` 存成 `cloud://` fileID），
展示时 `resolveAvatarUrl()` 换成临时链接；手机号返回时脱敏成 `138****8000`，完整号码只回给本人。

**手机号登录现在关着**：`src/config.js` 里 `PHONE_LOGIN_ENABLED = false`，登录页不渲染手机号卡片。
实测本小程序返回 `getPhoneNumber:fail no permission`——「手机号快速验证」能力需要**企业/组织主体 +
微信认证**，个人主体开不了。开通后把开关改成 `true` 就恢复（云函数的 openapi 权限已经声明好了）。

**注意**：手机号一键登录依赖「手机号快速验证」能力，**需要企业/组织主体并在小程序后台
「设置 → 服务内容声明」里开通**。没开通时按钮能点，但会返回 `errCode -604101 / 40002`，
前端会提示"多半是没开通这个能力"，而不是静默失败。
旧的 `getUserProfile`（拿真实头像昵称）现已不可用，返回的是灰头像 + "微信用户"，所以用 chooseAvatar + nickname 输入。

## 关键设计说明

- **防重喂**：打卡类型配置里 `dup_check=1` 的项（喂食、喂药默认开）同一天重复打卡时，后端返回 409（`ALREADY_CHECKED_IN`，附带已有的那条记录：几点、谁记的）；前端弹窗让用户确认后才强制再记。这是调研里“多人合养今天谁喂过”的核心痛点。新建打卡项时可以自己决定开不开防重复。
- **打卡配置**：见上文“打卡配置”一节。`src/data/checkin-types.js` 里的内置 5 项现在只是种子（后端自动补种 / 演示模式本地补种），不再是唯一真相；首页、记录页、统计页、“记一笔”都改成读 `store.getCheckinTypes()` 的动态列表。
- **宠物头像**：宠物档案页点头像可拍照 / 从相册选图。压缩在小程序端做（`uni.compressImage`，质量 80 → 60 → 40 → 20 逐档往下压，压到 ≤2MB 就停手），不引新依赖；后端只收 jpg/png/webp、单张 ≤ 2MB，存到云存储 `avatars/`，`pets.avatar_url` 存 `cloud://` 地址，前端 `<image>` 直接用。换头像、清掉头像、删宠物时，旧头像文件会从云存储上一起删掉（只删 `cloud://` 的文件）。超大图不直接报 400：选图时就多压几档，实在压不下来才弹提示“这张照片太大了，压缩后还是超过 2MB，换一张小一点的照片试试吧”，让用户换张图；上传失败时档案照常保存、留在编辑页重试。后端 2MB 上限只做最后一道兜底。演示模式下头像只存本机临时路径，重启后可能失效，连上后端后请重新上传一次。
- **图片上传的传输方式**：云开发模式下，图片以 base64 放在 `callFunction` 的 body 里传给云函数，云函数收到后（内存接收，不写磁盘）再传云存储。`callFunction` 请求体上限 5MB：2MB 的头像转 base64 约 2.7MB，没问题；就诊照片手机原图常 3-8MB，前端会先压到 ≤3MB 再传（`api.js` 的 `compressForCloud`），云函数那道 5MB 上限做最后一道兜底。云函数返回给小程序的数据上限 1MB——我们的接口返回都是小 JSON，不受影响。
- **云函数超时**：云函数默认 5 秒超时，图片上传 + 冷启动可能超，`cloudfunctions/api/config.json` 里已调到 20 秒；还不够的话去云开发控制台 → 云函数 → `api` → 高级设置里调（最长 60 秒）。
- **时区**：云函数容器是 UTC 时间，统计、连续打卡天数、“今天”都按北京时间（+8）算（`db.js` 的 `todayStr()`），和原来 MySQL 的 `CURDATE()` 一致；前端传的日期本来就是 `yyyy-MM-dd` 字符串，不受影响。
- **提醒**：微信订阅消息一次授权只能推一次，不要承诺“每天自动推送”；到期提醒以小程序内待办为准。
- **红线**：只做记录和提醒，不做疾病诊断、治疗、用药指导；就诊记录只是用户自己拍照存档的病历本。文案里禁用“诊疗”“疗效”“包治”等字眼。
- **就诊照片**：添加就诊记录时药单 / 化验单照片**最多可上传 2 张**（`visit-add` 页 `MAX_PHOTOS = 2`，可选可删，选满后隐藏添加按钮），保存时逐张上传云存储，记录里存 `photo_urls` 数组、`photo_url` 保留第一张兼容老数据；云函数新增接口同样校验最多 2 张，老的单张记录照常显示。
- **就诊详情**：列表点一行弹出自定义详情弹窗（系统弹窗放不下图片），显示日期、医院、事由、医生嘱咐、花费、备注和药单照片（最多 2 张并排显示）；点照片用 `uni.previewImage` 看完整大图（可缩放、左右滑动）；删除就诊记录（或删宠物）时照片文件也一起删掉。列表里有照片的记录会标“📷有照片”。
- **备案以后再做**：发布上线前才需要小程序备案（审核数个工作日到两周）；本地开发、体验版都不需要备案。

## 发布上线（备案通过后）

小程序备案已通过（2026-12）。代码已上传：**版本 1.0.0，包体 ≈445KB**。
上传只到「开发版本」，正式上线还要在 mp.weixin.qq.com 走完下面几步。

### 一、发布前把后台三项配齐（只做一次）

| 项 | 位置 | 说明 |
|---|---|---|
| 服务类目 | 设置 → 基本设置 → 服务类目 | 要和内容一致且不需要资质（记录工具可选「工具 → 效率」这类）；**不要**选宠物诊疗 / 医疗健康类，个人主体也开不了 |
| 用户隐私保护指引 | 设置 → 服务内容声明 → 用户隐私保护指引 | 声明：头像昵称（chooseAvatar / nickname）、相册（选头像和就诊照片）、摄像头（如拍照）。手机号入口已隐藏，不用声明 |
| 服务器域名 | 开发 → 开发管理 | **不用配**：`wx.cloud.callFunction` 不走 request 合法域名，图片也走云存储（云函数里 uploadBuffer） |

### 二、提交审核 → 发布

1. 版本管理 → 开发版本 1.0.0 → 点「设为体验版」→ 加自己为体验成员 → 手机扫码真机自测
   （重点：选头像、加宠物、打卡、提醒、体重、就诊照片上传）
2. 自测没问题 → 「提交审核」，版本描述一句话即可（宠物日常记录工具，数据按微信账号隔离，仅本人可见）
3. 审核通过（通常 1-2 个工作日）→ 版本管理里点「发布」→ 全量发布
4. 发布后：微信搜「萌宠初养成」、扫后台生成的小程序码、或别人分享的卡片，手机上都能打开

### 三、审核/上线注意

- 文案红线：不做诊断 / 治疗 / 用药指导，就诊记录只是拍照存档；页面里出现这些词容易被判资质不符
- 隐私接口没声明会直接退审（chooseAvatar / 选图片最常被卡）
- 云开发是「微信体验版」套餐（3000 资源点/月），发布前在云开发控制台确认环境状态正常；用户多了要换付费套餐
- 云存储权限保持默认的「所有用户可读，仅创建者可读写」——文件是云函数上传的（属主不是用户），改成仅创建者可读会导致 `<image src="cloud://...">` 加载不出来
- 云函数列表里还有一个早期遗留的 `petApi`（现在用的是 `api`），建议在云开发控制台删掉

## 常见问题

**点「手机号一键登录」没反应 / 拿不到手机号**

先在开发者工具 console 看 `[login] getPhoneNumber detail`：

| detail.errMsg | 原因 | 处理 |
|---|---|---|
| `getPhoneNumber:fail no permission` | 小程序没开通「手机号快速验证」能力，客户端连 code 都不给 | 主体改成企业/组织 → 完成微信认证 → 后台「功能 → 手机号快速验证」开通 → 「设置 → 服务内容声明」声明收集手机号 |
| 有 `code` 但后端返回 `errCode -604101 / 40002` | code 无效、过期，或云调用没声明权限 | 重新点一次；确认 `cloudfunctions/api/config.json` 里有 `permissions.openapi: ["phonenumber.getPhoneNumber"]` |
| `errMsg` 里带 `deny` / `cancel` | 用户点了拒绝 | 重新授权 |

`/Users/mymac` 这台机器上的 `wxffdc3a8c1968a2b0` 实测就是第一种（`no permission`），
所以手机号登录现在走不通，**开通能力之前别指望它**；微信授权登录（chooseAvatar + nickname）是通的。



**点「手机号一键登录」没反应 / 拿不到手机号**

先在开发者工具 console 看 `[login] getPhoneNumber detail`：

| detail.errMsg | 原因 | 处理 |
|---|---|---|
| `getPhoneNumber:fail no permission` | 小程序没开通「手机号快速验证」能力，客户端连 code 都不给 | 主体改成企业/组织 → 完成微信认证 → 后台「功能 → 手机号快速验证」开通 → 「设置 → 服务内容声明」声明收集手机号 |
| 有 `code` 但后端返回 `errCode -604101 / 40002` | code 无效、过期，或云调用没声明权限 | 重新点一次；确认 `cloudfunctions/api/config.json` 里有 `permissions.openapi: ["phonenumber.getPhoneNumber"]` |
| `errMsg` 里带 `deny` / `cancel` | 用户点了拒绝 | 重新授权 |

`/Users/mymac` 这台机器上的 `wxffdc3a8c1968a2b0` 实测就是第一种（`no permission`），
所以手机号登录现在走不通，**开通能力之前别指望它**；微信授权登录（chooseAvatar + nickname）是通的。



**首次打开空空如也，没有「团团」了？**

是的，故意的。2026-12-10 起删掉了初始化时的演示数据种子（`store.js` 里的 `seedDemoIfEmpty`）——
云开发模式下 7 个集合一开始都是空的，首页会显示「还没有宠物档案 → 添加第一只宠物」。
不要再往代码里种假宠物：假数据要么漏了 `_openid` 谁都看不见，要么和真实数据混在一起，排查很费劲。

**小程序一直显示演示数据 / 打卡、新增都存不进去**
先看云函数部署了没有：开发者工具里右键 `cloudfunctions/api` → “上传并部署：云端安装依赖”，部署完重新编译小程序。云函数没部署时 `wx.cloud.callFunction` 会失败，前端就降级演示模式。部署成功后，在云开发控制台 → 云函数 → `api` → 日志里能看到调用记录。

**云函数调用失败 / 日志里报数据库错误**
先去云开发控制台 → 数据库，确认 7 个集合都建了（名字别拼错）；再确认数据导进去了（集合里有记录）。集合不存在时接口返回 503（`DB_UNAVAILABLE`），前端降级演示模式，不会崩。

**本地后端启动报云数据库未配置**
`server/.env` 里 `CLOUD_ENV_ID` 和腾讯云 API 密钥对没配好（见“本地开发 第二步”）。密钥在腾讯云控制台 → 访问管理 → 访问密钥 → API 密钥管理 里新建。注意别把 `.env` 发给别人。

**迁移脚本报 `Server requested authentication using caching_sha2_password …`**
MySQL 8 默认用 `caching_sha2_password` 认证，驱动要在无 TLS 的连接上取服务器 RSA 公钥，默认不允许。迁移脚本里已经开了 `allowPublicKeyRetrieval: true`（只连本机 localhost 开发库才开），还报的话重启一下脚本；另一条路是在 MySQL 里把用户改成老认证方式：`ALTER USER 'petdiary'@'localhost' IDENTIFIED WITH mysql_native_password BY '你的密码'; FLUSH PRIVILEGES;`

**迁移脚本报 `connect ECONNREFUSED`**
本地 MySQL 没在跑。先启动 MySQL（Mac 上 `brew services start mysql@8.0`），再确认 `server/.env` 里的 `DB_HOST / DB_PORT / DB_USER / DB_PASSWORD / DB_NAME` 对、本地库已导入 `schema.sql`。

**开发者工具里页面空白 / 提示连不上后端**
云开发模式：先确认云函数已部署（见第一条），再看云函数日志；本地模式：先在终端 `curl http://localhost:3000/health`，通就是前端地址问题（检查 `src/config.js` 的 `DATA_MODE` 和 `API_BASE_URL`），不通就是本地后端没启动。

**编译报找不到模块**
删除 `node_modules` 和 `package-lock.json` 后重新 `npm install`（与能量日记同款依赖：`@dcloudio/uni-app 3.0.0-5020620260917001` + Vite 5.2.8）。云函数依赖报缺失时，去 `cloudfunctions/api/` 里 `npm install`，再重新上传部署（选“云端安装依赖”）。

**改了 AppID 后模拟器还是旧的**
重新 `npm run build:mp-weixin`，开发者工具里点“编译”；还不行就点“清缓存 → 清除全部缓存”再编译。

## 本机合并记录（2026-12-10）

从 `pet-diary (2).zip` 合并到这台 Mac 的本地工程，合并后已经跑通验证。

**结构变化（相对上一版）**

| 项 | 之前 | 现在 |
|---|---|---|
| 云函数 | `cloudfunctions/petApi`（我先前写的 action 分发版） | `cloudfunctions/api`：整个 Express 应用经 `serverless-http` 跑在云函数里，和本地共用同一份代码 |
| 本地后端 | `server/` 自带 `db.js` + `routes.js`，连 MySQL | `server/` 只剩启动器，`node index.js` 加载 `cloudfunctions/api/app.js`，连的是**云数据库** |
| 前端数据层 | `api.js`（HTTP）+ `cloud.js`（云函数）二选一 | `api.js` 内部按 `DATA_MODE` 分发，`cloud.js` 已删除 |
| 数据模式取值 | `'cloud'` / `'api'` | `'cloud'`（默认）/ `'local'` |
| 数据库 | 本地 MySQL `pet_diary` | 云数据库 7 个集合，按 `_openid` 隔离 |

被取代的旧文件已挪到 `/tmp/pd-obsolete/`（`petApi`、`server/db.js`、`server/routes.js`、`src/utils/cloud.js`、旧 `server/uploads`），确认无用后可清掉。合并前的完整备份在 `/tmp/pet-diary-backup-1434.tar.gz`。

**本机已经做完的事**

1. `cloudfunctions/api/` 与 `server/` 的依赖都装好了（158 + 1 个包）
2. 云函数 `api` 已部署到 `cloud1-d6g7htxf10d1eb4f0`（云端安装依赖，`config.json` 超时 20s）
3. 上一版写入的测试数据（团团 + 关联记录）已从 6 个集合清空，避免出现没有 `_openid`、谁都看不到的脏数据
4. `server/.env` 改成新格式（`CLOUD_ENV_ID` + 腾讯云密钥占位），并保留了老 MySQL 那组配置——只有 `scripts/migrate-mysql-to-cloud.js` 还会读它
5. `npm run build:mp-weixin` 之后自动把 `cloudfunctions/` 同步进 `dist/build/mp-weixin/`（`scripts/copy-cloudfunctions.mjs`，这是本机额外加的，压缩包里没有）

**验证结果**

```
GET /api/whoami  → {"ok":true,"data":{"openid":"oaATN5Ji9DP_FTg3ERNENdSxkI5c"}}
POST /api/pets   → 建团团成功，GET /api/pets 只返回它自己
隔离测试          → 手工插入一条 _openid=fake_openid_other_user 的宠物，
                    库里 total=1，但接口只返回 ["团团"]，符合预期（测完已删）
模拟器            → 首页「萌宠初养成」正常，团团 3岁6个月·橘猫 4.2kg，无「演示数据」横幅
```

**还没做的**

- `TENCENTCLOUD_SECRETID/SECRETKEY` 空着：`DATA_MODE='local'` 现在跑不起来（本地启动器直连云数据库需要它）。只用云开发模式的话不受影响。
- 老 MySQL 数据没导：需要先在小程序里拿到自己的 OPENID，填进 `scripts/migrate-mysql-to-cloud.js` 生成的 `scripts/cloud-import/` 清单，再去控制台导入。
- 头像 / 就诊照片仍在老路径 `/uploads/xxx`，需要重新传云存储。
