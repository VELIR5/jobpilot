# JobPilot

[![CI](https://github.com/VELIR5/jobpilot/actions/workflows/ci.yml/badge.svg)](https://github.com/VELIR5/jobpilot/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![版本](https://img.shields.io/github/package-json/v/VELIR5/jobpilot)](https://github.com/VELIR5/jobpilot)

[English](README.md) · [在线演示](https://job.vcrelay.com) · [Issues](https://github.com/VELIR5/jobpilot/issues)

JobPilot 是面向个人求职者的中文工作台。用一份看板管理外部职位和匹配岗位，把简历核对、申请、面试准备和下次联系放在同一处。

[下载版本](https://github.com/VELIR5/jobpilot/releases) · [上线与升级指南](docs/LAUNCH.md) · [产品调研](docs/MARKET.md) · [更新日志](CHANGELOG.md)

![JobPilot 公开体验页](data/screenshots/workspace-web.png)

## 无需安装的离线版

从 [Releases](https://github.com/VELIR5/jobpilot/releases) 下载 `JobPilot-0.2.2-Offline.html`，用现代浏览器打开。可添加职位、追踪阶段、对照个人经历、导出日历、备份和恢复。默认使用当前浏览器存储，若存储受限则进入临时模式。备份为明文 JSON，请妥善保管。离线版不含在线搜索、账户同步、发信或支付。可用 `npm run build:offline` 自行生成。

**受邀站点升级前**，请先用受保护的配置副本运行 `npm run gate:set` 设置新访问密码，在切换版本时应用新配置，保留原有会话密钥。旧版访问密码摘要已停用。小程序与服务端需要配套升级。详见[升级清单](docs/LAUNCH.md)。

## 0.2.2 使用流程

新安装默认使用个人工具模式。如需运营岗位推荐或邮件代投，请分别按[上线指南](docs/LAUNCH.md)配置并验收后启用。匹配详情可举报异常职位，运营方可暂停展示及投递。

1. 访问 `/welcome`，直接粘贴两段文字对照岗位关键词。该区域仅在浏览器内计算。
2. 邮箱验证码或 Google 授权登录。可直接在看板记录职位、跟进日期、面试阶段和笔记，按日期查看跟进事项，并将筛选结果一次导出到日历。网页版和离线版可以通过看板备份互相迁移，合并会跳过已有记录。
3. 如需匹配，上传 PDF、DOCX 或 TXT 简历并确认信息，填写目标城市、岗位方向、行业和工作方式。系统对新鲜岗位评分，保留前 30 条，支持查看已浏览但未投递的职位。
4. 核对来源、收件人与简历附件。网页可经最终确认发信，也可在官方入口申请。小程序仅创建任务，网页负责发送。
5. 在「我的」下载简历原件、切换已确认简历、删除未被任务引用的简历、导出结构化数据、退出所有设备、解除绑定、管理订单或注销。微信首次绑定需在网页生成一次性码，5 分钟内使用。

自托管默认包含岗位准备清单。可选付费方案为支付宝单次购买 30 天，不自动续费。默认不收款。正式上线前先运行 `npm run preflight:production`，并按[指南](docs/LAUNCH.md)验收。线上地址可能仍运行早期版本，使用 `npm run release:status` 核实。

## 安全边界

JobPilot 选择如实返回较少结果，而不是用虚构结果补足数量。

- 外部岗位源和岗位内容都被视为不可信输入。
- 岗位必须通过配置的来源、URL、城市和结构校验，才能成为正式结果。
- 系统不会猜测招聘邮箱、公司、岗位、URL、任职条件或送达结果。
- 没有直接核验招聘邮箱的岗位只能作为手动或官方入口操作，不能自动发邮件。
- 真实邮件投递必须经过用户选择、最终确认、有效发信配置和幂等任务控制。
- 测试和 CI 使用模拟适配器，不发送真实邮件，也不读取用户简历进行搜索。
- 不绕过登录、验证码、访问频率限制、访问控制或招聘网站规则。

## 环境要求

- Node.js 22.16 或更高版本。内置 SQLite 运行时要求 Node 22。
- npm，以及安装锁定依赖所需的网络连接。
- 启用岗位推荐时，需要由管理员在 `config/job-feeds.json` 配置至少一个公开岗位源，或明确配置后台联网采集器。
- 启用 Google 登录时需要 Google Cloud OAuth 凭据。
- 启用微信登录交换时需要微信小程序凭据。
- 邮箱验证码与平台统一代发使用 Resend。必须至少配置一个可用的验证通道才能登录。

## 生成下载包

在装好依赖的干净 Git 工作区执行 `npm run package:release`。该命令使用支持 `git archive --mtime` 的 Git 版本，从当前提交生成服务端源码包、小程序源码包、离线单文件和 `SHA256SUMS.txt`，输出在 `output/release/v<版本号>/`。使用服务端 ZIP 运行项目无需 Git，解压安装依赖后也可以用 `npm run build:offline` 单独生成离线文件。

## 本地开发

```powershell
npm ci
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
# 设置开发地址及认证通道，填写会话密钥和访问设置
npm run preflight
npm run db:push
npm run dev
```

打开 `http://localhost:3000`。`.env`、数据库、上传文件和日志都被 Git
忽略，不得提交。

自托管时，岗位库调度器使用以下配置：

| 变量 | 用途 |
| --- | --- |
| `JOBPILOT_SESSION_SECRET` | 保护会话摘要和加密授权，使用持久化高强度随机值。 |
| `JOBPILOT_ACCESS_PASSWORD_HASH` | 受邀站点的访问密码摘要，使用 `npm run gate:set` 在本机设置。 |
| `JOBPILOT_PUBLIC_SIGNUP` | 设为 1 可关闭共用访问门槛，邮箱身份仍需验证。 |
| `JOBPILOT_CATALOG_REFRESH_MINUTES` | 后台更新间隔，默认 60 分钟。 |
| `JOBPILOT_CATALOG_STALE_HOURS` | 岗位未再次出现后仍可检索的时间，默认 48 小时。 |
| `JOBPILOT_CATALOG_MAX_ACTIVE_JOBS` | 岗位库有效岗位上限，默认 5000。 |
| `JOBPILOT_JOB_FEEDS` | 可选的内联 JSON 岗位源配置；未设置时使用 `config/job-feeds.json`。 |

全部变量和安全说明见 [`.env.example`](.env.example)。管理员岗位源配置见
[`docs/JOB_CATALOG.md`](docs/JOB_CATALOG.md)。使用线上服务的普通用户不需要配置这些值。

## 生产启动

```powershell
npm ci
npm run db:push
npm run build
npm run start
```

`next start` 启动时只加载一次生产构建。修改服务端代码或环境配置后，必须
重新构建并重启进程。部署时应使用 HTTPS 和独立的访问控制；隧道只提供传输，
不能替代身份认证和租户隔离。

服务启动后会自动运行岗位库调度器。也可以交给进程管理器单独运行：

```powershell
npm run catalog:worker
```

## 微信小程序

1. 将 [`miniapp/`](miniapp/) 导入微信开发者工具。
2. 将 `project.config.json` 中的占位 AppID 换成自己的 AppID。
3. 在 [`miniapp/config.js`](miniapp/config.js) 中设置生产 HTTPS API 地址。
4. 在微信平台配置合法 request/upload 域名。
5. 真机测试前运行 `npm run check:miniapp`。

小程序包不包含邮件密钥、数据库、简历或服务端会话密钥。微信
真实登录、上传、页面跳转和设备验收仍必须在微信开发者工具和真机中完成。

## 许可证和安全

JobPilot 使用 [MIT License](LICENSE) 发布。安全问题请私下联系仓库维护者。
