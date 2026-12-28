# 论文镜 · 新加坡正式站维护指南

正式站为 https://47.237.162.135/ 。服务器、域名校验、证书、模型密钥及数据库均沿用现有配置。只需在自己的电脑上安装 Node.js 22.13 或更高版本（含 npm）、OpenSSH 客户端和 ssh-keygen。Windows 建议在 WSL 中完成全部步骤。请将源码放入课题组私有仓库，每次上线前保存对应提交。

## 第一次接手

解压后进入含 package.json 的 paperlens-sg 目录。以下命令均在此目录执行。

```sh
node -v
npm ci
npm run sg:key
```

1. 给私钥设置口令。密钥默认保存在自己电脑的 ~/.ssh/paperlens_sg。再次运行会显示已有的公钥和指纹。
2. 只把 ~/.ssh/paperlens_sg.pub 发给老师。双方核对 SHA256 指纹。私钥和口令请自行保管。
3. 老师授权一次后，执行 `npm run sg:status`。返回 service 为 active、health 为 true 时可发布。每位维护者各用一把密钥，授权持续有效，可反复使用。不要将密钥提交到仓库。

## 在本机改代码

```sh
npm run sg:preview
```

打开 http://127.0.0.1:18763/ ，注册临时测试账号。按 Ctrl+C 退出，修改后重新运行即可。预览使用临时数据库，不加载线上账户、模型密钥或邮件服务。完整检测流程在自动化测试中使用模拟模型。

| 想修改的功能 | 从这里开始 |
| --- | --- |
| 登录、账户、站点导航 | standalone/site.tsx、standalone/server.mjs |
| 上传、报告、进度、样式 | app/workspace.tsx、app/report.tsx、app/activity.tsx、app/globals.css、standalone/style.css |
| 检查项、规则、模型请求和流式结果 | app/checks.ts、app/analyze.ts、app/api/papers/route.ts、app/review.ts |
| 风险分级和投稿条件 | app/audit.ts、app/integrity.ts |
| 引用、代码检测、邮件和计费 | standalone/citation-jobs.mjs、code-scan.mjs、submission.mjs、billing.mjs |
| 存储与构建 | standalone/storage.mjs、standalone/build.mjs |

`npm run sg:test` 在干净的临时目录构建前后端，执行规则、计费、引用、引用任务、代码投稿、多用户测试。测试需约 1 GB 以上可用内存，使用合成数据，不调用付费模型。禁止用真实论文或生产密钥做本机测试。不要把日志中的个人数据贴到公开平台。

## 逐项反馈与误报复核

在已完成的个人论文报告中，每张高、中、低风险卡片都可以选择“正确”或“误报”。两种判断都需要说明依据，最多 500 字。保存后能查看、修改或撤回。同一检查项的多条证据共用一条反馈。反馈不改写已生成的报告、PDF 或投稿条件。

- \`standalone/feedback.mjs\` 运行时创建 SQLite 表 \`risk_feedback\`。每份报告的每个检查编号保存一条，删除报告时关联删除。只有报告所有者能读写说明。引用重检后按新核验版本展示反馈。
- 全站后续论文与联合审阅会参考每项的确认数、误报数和最多两个常见原因标签。同一用户对同一编号的多次反馈取最近一次。标签由 \`app/feedback.ts\` 的固定词表提取。跨账号提示不传递用户名、论文、反馈原文。反馈仅用于提醒复核，不能代替本稿证据。
- \`app/review-skill.ts\` 收录汇总口径、基线、统计前提、曲线、位图和 DOI 案例。只对已发给模型的指定类型候选接受逐条排除。全文核验完成、该项未见异常且模型返回匹配的候选编号和排除理由时，原始候选及理由仍可在逐项清单和 PDF 中查看。旧报告保留原结论，需用原稿重检才能应用新规则。

运行 \`npm run sg:test\`。若本机并发上传测试的 TCP 回环连接频繁中断，可用 \`PAPERLENS_TEST_SOCKET=1 npm run sg:test\` 让多用户测试改走临时 Unix 套接字，保留相同 HTTP 请求、负载和断言。

## 发布与回滚

一次只由一人发布。先确认没有进行中的重要审阅，记录当前版本和对应源码提交。重启期间网站会短暂不可用。

```sh
npm run sg:status
npm run sg:publish
```

发布命令会重新构建并运行全部测试。通过后输入 publish 确认。服务器只替换 server.cjs 和 www/，保留现有数据库、原稿、凭据、证书及服务配置。服务启动后检查会话接口、首页和静态文件。请记录返回的 before、current 版本号，并打开正式站验证 HTTPS、登录、历史报告和 PDF 下载。真实送审会计费。

```sh
npm run sg:status
npm run sg:rollback
```

回滚前核对 previous，输入 rollback 确认。服务器只保留上一个代码版本，再次回滚会交换两个版本。启动检查失败时会尝试自动恢复。代码回滚不会撤回数据库写入、已发邮件或模型费用。数据库结构变更必须兼容上一版，破坏性变更应先由管理员做一致性备份。发布程序无法代替数据备份。

## 常见问题

- 连接超时先检查学校网络或云防火墙是否允许本机访问新加坡服务器的 SSH 端口。已有独立授权的跳板机可以运行 `PAPERLENS_JUMP=跳板别名 npm run sg:status`，发布和回滚同样设置。不要使用老师的跳板账号。
- 遇到 Permission denied，先运行 `npm run sg:key` 核对授权指纹。如使用自有 Ed25519 密钥，可为各条命令设置 `PAPERLENS_SSH_KEY`，值为私钥的本地路径。
- 遇到主机密钥不一致，请联系管理员核验。deploy/sg.hosts 存的是服务器的公开主机密钥。请勿禁用主机验证。
- 网络中断后先查 status，再判断是否重试。若 interrupted 为 true、没有健康版本或服务无法恢复，联系管理员。此通道仅支持发布、状态和回滚，不能登录交互式终端。
- 如需离线检查发布内容，执行 `npm run sg:bundle` 生成 outputs/sg-release.json。该命令不会上传。正常上线统一运行 sg:publish。
- 变更服务器系统、证书、密钥、数据库备份或授权名单时联系管理员。网站登录账号与 SSH 发布权限分开管理。密钥丢失请立即通知老师撤销旧公钥。
