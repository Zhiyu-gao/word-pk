# 单词大作战 · word-pk

英语单词学习 + 对战小游戏：React (Vite) 前端 + FastAPI 后端 + 本地 MLX 大模型。

## 一键启动

```bash
cd ~/Documents/word-pk
chmod +x start-all.sh
./start-all.sh
```

启动后访问 <http://127.0.0.1:5174>。

| 服务 | 地址 | 说明 |
| --- | --- | --- |
| 前端页面 | http://127.0.0.1:5174 | 由 `frontend/server.mjs` 托管构建产物，并把 `/api`、`/ws` 反向代理到后端 |
| 后端 API | http://127.0.0.1:8001 | FastAPI + MySQL（生产 `word_pk` 库，容器 `wp_mysql`；本地开发可回退 SQLite） |
| 本地大模型 | http://127.0.0.1:8081/v1 | Qwen3.5-0.8B-4bit（MLX，OpenAI 兼容接口），当 AI 对战/闯关对手 |
| 本地视觉模型 | http://127.0.0.1:8082/v1 | Qwen3.5-4B-MLX-4bit（MLX，自带视觉，OpenAI 兼容接口），手写本拍照识别 |

单独启动模型：`~/mlx-qwen/start-qwen08.sh`（文本模型，端口 8081）、`~/mlx-qwen-vlm/start-qwen-vl.sh`（多模态视觉模型 Qwen3.5-4B，端口 8082，复用本机缓存权重约 2.3GB）。
后端通过环境变量 `AI_LLM_BASE_URL` / `AI_LLM_MODEL` / `AI_LLM_ENABLED` 可覆盖模型地址与开关；模型未启动时会自动降级为规则引擎，不影响对局。

## 玩法

- **AI 对战**：首页选词库难度 + AI 强度（Lv.1 青铜陪练 → Lv.5 钻石词魔），每局 10 题、每题 13 秒。答对得 `10 + 剩余秒数` 分；每题由本地 Qwen3.5-0.8B 真实作答，耗时计入 AI 的答题时间，低等级 AI 有一定“手滑”概率。
- **单词闯关**：10 关副本，从 CET-4 到 IELTS/GRE 逐关变难。每关 5 题，答对达到过关线即通关；击败守关 Boss 加 1 星、全对再加 1 星，首次通关送积分并解锁下一关。
- **好友对战**：保留原有 WebSocket 实时好友对战。
- **天梯随机匹配（Elo）**：首页「天梯随机匹配」按钮入队，系统按 Elo 天梯分 + 动态分差窗口（±100 起，每秒 +10，封顶 ±400）+ 词库来源偏好匹配真人，匹配成功自动进入对战；等满 30 秒没人可一键转 AI 对战。对战、AI 对战、弃权都会结算 Elo 分（初始 1200，段位 青铜→钻石），排行榜按天梯分排序。
- **个性化强化词库 v2**：错题本「AI 生成强化词库」升级为多因子打分 + MMR 多样性重排：按遗忘曲线挑复习错题，按“词形相似度（编辑/2-gram/前后缀/同根）+ zipf 难度高斯拟合”打基础分，再按错题等级分布分配名额并用 MMR 去重，每个推荐词的打分明细写入词汇本 `meta.recommendations`，可直接拿去匹配/对战 PK。
- **词库**：基础 5000 词（CET-4 基础/核心、CET-6、TOEFL、IELTS/GRE 各 1000 词），另有我的词汇本自定义词库；可用后台常驻生成器让官方词库**持续自动扩充**（见下文「词库持续生成」）。
- **错题本**：在 AI 对战、单词闯关、好友对战、单人练习、跨端对战中答错/超时的词会自动收录；也可在「错题本」页手动添加、批量导入或**拍照上传手写本**。同一个词连续答对 2 次自动标记为已掌握。首页好友对战和 AI 对战都可以选「我的错题本」出题；错题本页还能点「AI 生成强化词库」，由本地模型诊断错题难度并混入同难度/形近同根词，生成一本可反复使用的词汇本（在「我的词汇本」里选）。
- **手写本拍照识别（OCR）**：错题本页点「拍照上传手写本」、词汇本详情页点「拍照上传手写生词本」，拍/传一张手写笔记本照片，本地多模态模型 Qwen3.5-4B 识别出英文单词和中文释义（热态约 6 秒/张，首次冷加载约 14 秒），再按 5000 词词库自动纠错（形近错字自动改并标「已纠正」、不在词库的标「词库外」需补释义），在预览里勾选/改字后一键导入错题本（来源记为「手写识别」）或当前词汇本；照片只在内存里处理、不落盘。

## 核心算法说明

匹配算法（Elo 天梯 + 动态扩展窗口 + 30 秒 AI 兜底）与错题本个性化词库算法（多因子 + MMR）的公式、流程、复杂度、仿真结果见 [`docs/算法设计.md`](docs/算法设计.md)。离线复现：

```bash
cd backend
.venv/bin/python scripts/eval_algorithms.py
```

## 常用接口

- `GET /api/health`：查看词库数量与本地模型在线状态
- `GET /api/match/profile`、`POST /api/match/queue`、`GET /api/match/status`、`POST /api/match/cancel`、`GET /api/match/leaderboard`：天梯分/段位、入队匹配、查询等待状态、取消匹配、天梯排行榜
- `GET /api/ai/status`：AI 模型名称、是否在线、5 个 AI 等级参数
- `POST /api/ai/battle/start`、`POST /api/ai/battle/{id}/answer`：AI 对战开局与答题
- `GET /api/ai/challenge/stages`、`POST /api/ai/challenge/stages/{id}/start`、`POST /api/ai/challenge/runs/{id}/answer`：单词闯关
- `GET/POST /api/mistakes/`、`POST /api/mistakes/import`（`source` 可为 `import`/`ocr`）、`POST /api/mistakes/generate-bank`、`GET /api/mistakes/generated-books`、`POST /api/mistakes/{id}/master`、`DELETE /api/mistakes/{id}`：错题本与 AI 强化词库
- `GET /api/ocr/status`、`POST /api/ocr/handwriting`（multipart 字段 `file`）：手写本照片识别，返回候选单词列表（`word/meaning/level_name/in_dictionary/corrected_from/need_meaning`），不写库

### 视觉模型 / 服务器部署

后端通过环境变量 `OCR_LLM_BASE_URL`（默认 `http://127.0.0.1:8082/v1`）、`OCR_LLM_MODEL`（默认 `mlx-community/Qwen3.5-4B-MLX-4bit`）、`OCR_LLM_TIMEOUT`（默认 120 秒）调用视觉模型，只要求对方兼容 `/v1/chat/completions` 且支持 `image_url` 传 base64 图片。部署到 Linux 服务器时：用 vLLM（如 `vllm serve Qwen/Qwen3.5-4B --port 8082`）或 Ollama、llama.cpp server 起一个支持图像输入的多模态模型服务，把 `OCR_LLM_BASE_URL` / `OCR_LLM_MODEL` 指过去即可，后端代码不用改。

## 词库持续生成（后台常驻）

`backend/scripts/` 里有一套「官方词库持续扩充」后台进程，按用户选择默认不设上限、一直生成，可随时暂停/停止：

```bash
cd backend
./scripts/wordgen.sh start     # 启动后台常驻循环（关终端也继续跑，nohup + 独立进程）
./scripts/wordgen.sh status    # 查看运行状态、已生成数量、各等级词量、最近一批词
./scripts/wordgen.sh pause     # 暂停（当前批次写完后停住，让出 8082 给拍照识别/对战）
./scripts/wordgen.sh resume    # 恢复
./scripts/wordgen.sh stop      # 优雅退出（当前批次写完后退出），再次 start 会断点续跑
./scripts/wordgen.sh log 50    # 看最近 50 行日志
./scripts/wordgen.sh once      # 只跑一批看效果（前台执行）
```

工作方式：
- **候选词来源**：本机 `wordfreq` 英语词频库 + `nltk` WordNet 词表，过滤停用词/脏词/专有名词/英文人名/复数与屈折变形（said、getting、years 这类不要），只挑还没收录过的真词（初始约 2.2 万个候选），避免模型瞎编假单词。
- **词条内容**：每批 6 个词交给本地 `Qwen3.5-4B`（8082）生成中文释义、音标、例句并严格校验（释义必须含中文、音标格式合法、例句必须包含该单词）；模型漏词/不合格时回退 WordNet 中文释义，再不行就跳过，绝不写垃圾。
- **等级判定**：按 wordfreq 词频指数（zipf，0~8）映射难度：≥5.0 → Lv1 CET4 基础；4.5~5.0 → Lv2 CET4 核心；4.0~4.5 → Lv3 CET6；3.5~4.0 → Lv4 TOEFL；<3.5 → Lv5 IELTS/GRE。越往后新增的词越偏难，不会把生僻词塞进低等级。
- **节奏与并发**：每批约 5~7 秒生成 + 休息 `WORDGEN_INTERVAL` 秒（默认 8 秒），折合约 25 词/分钟、约 1500 词/小时；批间休息是为了别把用于拍照识别的 8082 长时间占满（生成请求进行中上传照片时，OCR 最多等十几秒）。
- **断点续跑**：进度写在 `backend/wordgen/state.json`，已入库的词不会重复插入（唯一键 + 小写查重）；日志在 `backend/wordgen/daemon.log`；启动前的原库备份在 `backend/wordgen/word_pk.backup-before-wordgen.db`。
- **可调环境变量**：`WORDGEN_LLM_BASE_URL` / `WORDGEN_LLM_MODEL`（默认 8082 的 Qwen3.5-4B）、`WORDGEN_BATCH_SIZE`（默认 6）、`WORDGEN_INTERVAL`（默认 8 秒）、`WORDGEN_MIN_ZIPF`（默认 2.0，越高词越常见）、`WORDGEN_SCAN_LIMIT`（词频扫描范围，默认 20 万，池子用尽会自动翻倍到 80 万）。

## 重新导入词库（可选）

```bash
cd backend
.venv/bin/python -c "from src.seed_official_words import seed_official_words; seed_official_words()"
.venv/bin/python -m src.seed_wordnet_official_words   # 用 WordNet 扩到每级 1000 词
```

## 开发模式

```bash
cd backend && .venv/bin/python -m uvicorn src.main:app --reload --host 127.0.0.1 --port 8001
cd frontend && npm run dev   # Vite 开发服务器，代理到 8001
```

## 多端：Web + 微信小程序

同一个后端（8001）同时服务 Web 端（React）和微信小程序端（`miniprogram/`，原生 WXML/WXSS/JS，无需构建）。两端共用账号、词库、错题本、词汇本、单词闯关进度和好友关系，Web 端与小程序端可以互相加好友、互相发起实时对战。

`start-all.sh` 已把后端和前端都监听在 `0.0.0.0`，启动后会打印本机局域网 IP（如 `http://192.168.2.13:8001`）。小程序端功能与 Web 端对应：

- 登录 / 注册（可在登录页展开设置服务器地址）
- 首页：AI 对战（官方词库 / 我的错题本 / 我的词汇本 / 混合）、单词闯关、快捷入口
- 对战：好友列表与在线状态、搜索加好友、好友申请、收到的挑战、发起挑战（4 种词库来源）、最近战绩；接受挑战后自动进入实时对战（WebSocket 推送 + 2.5 秒兜底轮询）
- 错题本：统计、手动添加、批量导入、AI 生成强化词库、标记掌握 / 移回 / 删除
- 词汇本：新建、加词、查看 AI 生成词库
- 学习模式：「不认识」自动记入错题本
- 排行榜、我的（签到、统计、退出登录）

小程序导入与真机/上线配置见 [`miniprogram/README.md`](miniprogram/README.md)。