# word-pk 自动化测试

- 运行：`python3 -m pytest -q tests`
- 范围：健康检查与公开接口、管理员/普通用户权限矩阵、单人闯关、词汇本增查与归属隔离、错题本增查改删、签到、留言板与管理员删帖、好友申请/私聊/约战全流程、天梯匹配队列、AI 对战开始/查询/历史、奖励商品与管理员奖品 CRUD、对战结算并发一致性。
- 依赖：本机 `127.0.0.1:82` 服务；测试通过 `docker exec wp_mysql mysql` 读写 MySQL 完成角色提升与测试数据清理（账号密码从项目 `.env` 的 `WP_MYSQL_*` 读取）。
- 可用环境变量：`WORDPK_BASE_URL`、`WORDPK_MYSQL_CONTAINER`、`WORDPK_MYSQL_USER`、`WORDPK_MYSQL_PASSWORD`、`WORDPK_MYSQL_DATABASE`、`CI_SKIP_DB_CLEANUP=1`。
- 每次运行创建 `ci_<随机>_a`（临时提升为管理员）与 `ci_<随机>_b` 两个账号，结束后删除账号及全部关联数据、测试自定义单词和测试奖品。不会调用真实大模型生成（只测试 AI 状态与对局存储流程）。
