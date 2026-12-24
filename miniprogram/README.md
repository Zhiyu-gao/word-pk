# 单词大作战 · 微信小程序端

原生微信小程序（WXML / WXSS / JS，无构建步骤），与 Web 端共用同一个 FastAPI 后端（默认 `http://127.0.0.1:8001`），账号、词库、错题本、词汇本、闯关进度、好友关系和实时对战全部互通。

## 目录结构

```
miniprogram/
├── app.js / app.json / app.wxss    全局入口、12 个页面与 4 个 tabBar（首页/对战/错题本/我的）
├── project.config.json             开发者工具工程配置（appid: touristappid，可换成自己的）
├── sitemap.json
├── utils/
│   ├── config.js                   服务器地址（storage key: serverUrl）、apiUrl / wsUrl
│   ├── session.js                  token / user 存取、ensureLogin
│   ├── request.js                  wx.request / wx.uploadFile 封装：自动带 Bearer、401 清登录态回登录页、错误提示中文化
│   ├── ws.js                       wx.connectSocket 封装：25s 心跳、65s 无 pong 重连、断线 2s 重连
│   ├── api.js                      authApi / wordApi / vocabBookApi / gameApi / checkInApi / friendApi / duelApi / aiApi / mistakeApi / ocrApi
│   ├── constants.js                难度、词库来源、AI 等级兜底、选项字母
│   └── format.js                   iOS 安全的日期解析（手动拆 YYYY-MM-DD HH:mm:ss）与展示格式化
└── pages/
    ├── login/                      登录 / 注册 + 可展开服务器设置
    ├── index/                      首页：用户卡片、挑战提醒、AI 对战（选词库来源+难度+AI 强度）、AI 闯关
    ├── ai-battle/                  AI 对战：计时、作答反馈、结算逐题回顾；异常退出后可从 activeBattle 恢复
    ├── ai-challenge/               闯关关卡列表（解锁状态、星级、最佳成绩）
    ├── ai-run/                     闯关答题页
    ├── duel/                       好友对战大厅：好友/搜索/申请/收到的挑战/最近战绩，发起挑战底部弹窗
    ├── duel-battle/                实时对战：双方同题、等待对方提示、WS 刷新 + 2.5s 轮询兜底、900ms 自动下一题、认输
    ├── mistakes/                   错题本：统计、手动添加、批量导入、📷 手写本拍照识别导入、AI 生成强化词库、掌握/移回/删除
    ├── vocab-books/                词汇本：新建、展开详情、加词、📷 手写生词本拍照识别导入
    ├── study/                      学习模式：卡片背词，来源可选官方/错题本/词汇本/混合，「不认识」自动进错题本
    ├── ranking/                    排行榜
    └── profile/                    我的：统计、签到、入口菜单、连接信息、退出登录
```

## 本地运行

1. 在项目根目录执行 `./start-all.sh`，启动文本模型（8081）、多模态视觉模型 Qwen3.5-4B（8082，手写识别用）、后端（8001，监听 `0.0.0.0`）和 Web 前端（5174）。脚本会打印本机局域网 IP，例如 `192.168.2.13`。
2. 打开微信开发者工具 → 导入项目 → 目录选 `miniprogram/`。
3. AppID 用测试号（`project.config.json` 里已写 `touristappid`），勾选「不校验合法域名、web-view（业务域名）、TLS 版本以及 HTTPS 证书」（配置里已设 `urlCheck: false`）。
4. **模拟器运行**：默认服务器地址 `http://127.0.0.1:8001` 即可直接用。
5. **真机预览 / 真机调试**：手机和电脑连同一个 Wi-Fi，在登录页展开「服务器设置」，把地址改成 `http://<电脑局域网IP>:8001`（如 `http://192.168.2.13:8001`）并保存。iPhone 上若打不开，检查 macOS 防火墙是否放行了 Python / node。
6. 注册或登录后即可使用；同一个账号在 Web 端（`http://<局域网IP>:5174` 或本机 `http://127.0.0.1:5174`）和小程序端同时登录，可以自己和自己对战测试（需要两个账号互相加好友）。

## 手写本拍照识别（小程序端）

- 入口：错题本页「📷 手写本拍照识别」、词汇本展开详情里的「📷 手写生词本拍照导入」。
- 流程：`wx.chooseMedia`（拍照/相册，compressed）→ `wx.uploadFile` 到 `POST /api/ocr/handwriting`（字段名 `file`，带 Authorization 头）→ 返回候选词列表（约 3–6 秒）→ 页面内可改字、补释义、取消勾选 → 错题本走 `/api/mistakes/import`（`source: 'ocr'`，来源显示「手写识别」），词汇本逐个 `POST /api/vocab-books/{id}/words`。
- 依赖后端视觉模型（8082）在线；若没启动会提示“手写识别模型未启动”。

## 上线前需要改的配置

| 项目 | 当前 | 上线要求 |
| --- | --- | --- |
| AppID | `touristappid`（测试号） | 在 `project.config.json` 换成自己的小程序 AppID |
| 后端地址 | `utils/config.js` 默认 `http://127.0.0.1:8001` | 改成已备案的 HTTPS 域名，如 `https://api.example.com`，或在登录页「服务器设置」里填；后端需同时部署视觉模型（Qwen3.5-4B，可走 vLLM/Ollama，通过 `OCR_LLM_BASE_URL` 指向它） |
| 合法域名 | 未配置 | 微信公众平台 → 开发管理 → 开发设置 → 服务器域名：`request 合法域名` 加 `https://api.example.com`，`socket 合法域名` 加 `wss://api.example.com` |
| HTTPS / WSS | 本机是 HTTP / WS | 需要给后端配 Nginx/Caddy 反向代理 + 证书，`/ws` 升级为 WebSocket；`utils/config.js` 会自动把 `https` 换成 `wss` |
| 隐私与类目 | 无 | 涉及用户账号，按微信要求配置用户隐私保护指引；不要选择需要资质的类目 |

## iPhone / iPad 模拟与真机

- **iPhone 和 iPad 共用同一套小程序页面**：`app.json` 已开启 `"resizable": true`，iPad 上支持全屏与横竖屏自适应；样式统一使用 `rpx` 相对单位。
- **微信开发者工具模拟器**：导入 `miniprogram/` 后，在工具栏「机型」下拉里分别选 **iPhone 15 Pro**（手机端）和 **iPad Pro 11**（平板端）即可切换模拟；默认服务器 `http://127.0.0.1:8001` 可直接用。
- **真机（iPhone / iPad）**：点「预览」生成二维码，用微信扫码打开；手机/iPad 与电脑连同一 Wi-Fi，在登录页「服务器设置」填 `http://<电脑局域网IP>:8001`（例如 `http://192.168.2.13:8001`）。
- **没有微信开发者工具时**：可直接用 iPhone/iPad 的 Safari 打开 Web 端 `http://<电脑局域网IP>:5174`，功能与小程序端基本一致。

## iOS 端注意点

- **日期解析**：iOS 的 JavaScriptCore 不支持 `new Date('2026-01-01 08:00:00')` 这种带空格的格式（会得到 `Invalid Date`），`utils/format.js` 里已改为手动拆年月日时分秒构造，页面里不要直接 `new Date(字符串)`。
- **底部安全区**：`app.wxss` 已给固定底栏加 `padding-bottom: env(safe-area-inset-bottom)`，iPhone 全面屏不会被 Home 指示条挡住。
- **网络**：真机不能访问 `127.0.0.1`（那是手机自己），必须改登录页的服务器地址为电脑局域网 IP。
- **登录态**：token 存本地 storage，401 或用户不存在时 `request.js` 会清掉登录态并 `reLaunch` 回登录页。

## WebSocket 实时对战说明

- 连接：`wx.connectSocket({ url: ws://host:8001/ws?token=JWT })`，全局只在 `app.js` 维护一条连接。
- 心跳：每 25 秒发 `{"type":"ping"}`，65 秒没收到 `pong` 主动断开重建；断线后 2 秒自动重连。
- 事件：`challenge_received`、`challenge_accepted`、`challenge_cancelled`、`challenge_rejected`、`duel_started`、`duel_answered`、`duel_forfeited`、`friend_request_received`、`friend_request_accepted`。
- 对战页收到 `challenge_accepted` 会自动跳转到对战页；对手作答后通过 `duel_answered` 刷新进度，同时每 2.5 秒拉一次 `/api/duel/status/{id}` 作为丢包兜底。

## 未覆盖的功能

兑奖中心、留言板、管理后台暂未做小程序页面（后端接口保留，Web 端可用）。