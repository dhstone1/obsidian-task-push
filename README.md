# Task Push (DingTalk)

Push your Obsidian tasks to DingTalk on a schedule — either to a group bot, or as a private message from an enterprise app robot.

- **Scheduled digests**: daily / weekly / cron, summarizing totals, completed and overdue tasks
- **Per-owner dispatch**: one message per person, starting with their name
- **Status list**: tasks grouped by file and heading, marked 🔴 overdue / 🟡 due today / 🟠 due in 7 days / ⚪ no due date, with the owner
- **Three DingTalk channels**: group webhook (with HMAC signing), enterprise app robot, or your own DingTalk account via the DingTalk CLI
- **Send as yourself** (optional): with the DingTalk CLI installed and logged in, messages arrive from your own account instead of a bot
- **Owner detection**: inline `#owner/name`, trailing `@name`, file tags, or folder rules
- **Customizable templates** with `{{placeholders}}`
- **Desktop only**: scheduled delivery needs Obsidian running

### Install

1. Download `main.js`, `manifest.json`, `styles.css` from the latest release
2. Put them in `<vault>/.obsidian/plugins/task-push-dingtalk/`
3. Enable **Task Push (DingTalk)** in Settings → Community plugins

### Quick start

1. Add a DingTalk group bot (group → settings → bots → custom bot → copy webhook), paste it into the plugin settings
2. Fill in the roster (name / mobile / DingTalk userId), or import a CSV
3. Tag tasks with `#owner/name`, then hit **Preview** and **Run now**

### Network use

The plugin talks only to DingTalk endpoints (`oapi.dingtalk.com`, `api.dingtalk.com`) when you configure a channel and a push runs. No telemetry. Credentials are stored in `data.json` inside the plugin folder; never commit that file.

---

## 中文说明

把 Obsidian 里的任务按负责人拆分，定时推送到钉钉群或私聊。

> 支持 [Obsidian Tasks](https://github.com/obsidian-tasks-group/obsidian-tasks) 的任务语法，只读解析，不修改你的笔记。  
> **仅支持桌面端**（Windows / macOS / Linux），移动端后台会被系统挂起，无法保证定时推送。

## 特性

- **定时汇总**：每天/每周/cron 触发，生成任务日报（总量、完成、逾期、按人汇总）
- **按人分派**：把未完成任务拆成一人一条，**消息开头即负责人姓名**，只发给本人
- **状态清单**：按「文件 + 看板分组」汇总，逐条标注 🔴已逾期 / 🟡今天到期 / 🟠7天内到期 / ⚪无期限，并带上责任人
- **钉钉双通道**：
  - 群机器人（Webhook + 加签，零管理员权限，5 分钟可用）
  - 企业内部应用机器人（真正的私聊，需管理员创建应用）
- **四种负责人归属**：行内标记 / 行尾姓名 / 文件标签规则 / 文件夹规则
- **群内 @ 本人**：按手机号精确 @ 到责任人
- **本地运行**：不依赖任何服务器，Obsidian 打开即生效
- 去重、静默时段、失败重试、发送日志

## 安装

### 手动

1. 下载 `main.js`、`manifest.json`、`styles.css`
2. 放到 `<你的库>/.obsidian/plugins/task-push-dingtalk/`
3. 设置 → 第三方插件 → 关闭安全模式 → 启用 **Task Push (DingTalk)**

### 从源码

```bash
git clone <repo>
cd obsidian-task-push
npm install
npm run build          # 生成 main.js
node scripts/install.mjs "E:\path\to\vault"   # 可选：直接装进库里
```

## 快速开始

### 1. 加一个钉钉群机器人

钉钉群 → 群设置 → 机器人 → 添加「自定义机器人」→ 安全设置选**加签** → 复制 Webhook 和 `SEC` 密钥。

### 2. 插件里配置通道

设置 → 任务助手（钉钉）→ 新增通道 → 粘贴 Webhook 与密钥 → **测试发送**。

### 3. 填人员名册

支持 CSV 批量导入：

```csv
姓名,手机号,钉钉用户ID,部门,是否启用,备注
张三,13800000000,manager1234,研发,是,
李四,13900000000,,产品,是,仅群内@
*,,,,是,兜底/管理者
```

- 群内 @ 需要**手机号**；私聊需要**钉钉用户ID**
- 姓名填 `*` 表示管理者/兜底接收人

### 4. 给任务标负责人

```markdown
- [ ] 提交季度报表 📅 2026-12-15 #owner/张三
- [ ] 质差派发-李四
- [ ] 王五-增加问题类型
```

## 负责人识别规则

按顺序匹配，命中即停：

```
① #owner/姓名   [owner:: 姓名]   👤姓名
② 行尾：@姓名   负责人：姓名   #姓名   任务-姓名   姓名-任务   （姓名）
③ frontmatter owner: 姓名
④ 文件标签规则
⑤ 文件夹规则
```

- 行尾 `@姓名` 和 `#姓名` 必须是名册中已有的名字，否则不识别（避免把 `@{2026-11-06}` 这类日期标注当成负责人）
- 文件夹规则取路径最长匹配；文件夹规则整体优先于标签规则
- 名册里找不到的姓名 → 按「未分配」处理并在日志提示

**未分配的任务默认不发送**，只有把计划的「未分配」选项改成「发给兜底人」才会投递。

## 消息形态

**状态清单**（按文件分组，一条消息看全局）

```
📡 无线工作进度（责任人提醒）（2026-12-18）
数据增加（极简通知）

• 🔴 质差数据（已逾期12-17，负责：@刘斌）
• 🟡 增加问题类型 2026-12-18（今天到期，负责：@刘斌）
```

**按人分派**（一人一条，开头即本人姓名）

```
刘斌，你有 2 项未完成（1 项已逾期）：

1. [逾期] 质差数据 截止 12-17（逾期 1 天）
```

## 消息模板

四类消息正文都可用 `{{占位符}}` 自定义，计划级可单独覆盖：

| 模板 | 控制 |
| --- | --- |
| 状态清单 | 📡 按文件分组那条 |
| 个人待办 | 「XX，你有 N 项未完成」 |
| 逾期提醒 | 只发逾期任务 |
| 汇总日报 | 统计日报 |
| 页脚 | `{{footer}}` 的内容 |

常用占位符：`{{owner}}` `{{count}}` `{{items}}` `{{overdueNote}}` `{{groups}}` `{{summaryLine}}` `{{byOwner}}` `{{title}}` `{{date}}` `{{time}}` `{{footer}}`。设置页内置完整清单与「恢复默认」。

## 命令

| 命令 | 作用 |
| --- | --- |
| 预览：未完成任务分组 | 弹窗显示每个负责人会收到什么 |
| 预览：汇总报告 | 预览日报 |
| 立即发送：待办提醒 | 立即执行一次分派 |
| 立即发送：汇总报告 | 立即执行一次汇总 |
| 测试全部通道 | 逐个通道发测试消息 |

## 钉钉接口

| 用途 | 接口 |
| --- | --- |
| 群机器人 | `POST https://oapi.dingtalk.com/robot/send?access_token=` |
| 应用 accessToken | `POST https://api.dingtalk.com/v1.0/oauth2/accessToken` |
| 单聊（≤20 人） | `POST https://api.dingtalk.com/v1.0/robot/oToMessages/batchSend` |
| 手机号→userId | `POST https://oapi.dingtalk.com/topapi/v2/user/getbymobile` |

## 网络与数据

插件只在**你配置了通道并触发推送**时发起网络请求，不包含任何遥测或统计。

| 远程服务 | 用途 | 发送内容 |
| --- | --- | --- |
| `oapi.dingtalk.com/robot/send` | 群机器人推送 | 消息正文 |
| `api.dingtalk.com/v1.0/robot/oToMessages/batchSend` | 企业内部应用私聊 | 消息正文、接收人 userId |
| `api.dingtalk.com/v1.0/oauth2/accessToken` | 换取应用访问凭证 | Client ID / Secret |
| `oapi.dingtalk.com/topapi/v2/user/getbymobile` | 手机号换 userId | 手机号 |

插件**不读取** Obsidian 库以外的任何文件，也不会上传你的笔记原文；只有渲染后的提醒文本会发往钉钉。

## 数据安全

凭证（Webhook、加签密钥、Client Secret）以明文保存在 `<库>/.obsidian/plugins/task-push-dingtalk/data.json`，该文件已被 `.gitignore` 排除，**切勿提交到 Git 或分享**。

## 开发

```bash
npm run typecheck   # tsc --noEmit
npm run build       # 类型检查 + esbuild 打包
npm run dev         # watch 模式
```

自测脚本（脱离 Obsidian 运行）：

```bash
npx esbuild scripts/selftest.ts --bundle --platform=node --format=esm --outfile=m0/selftest.mjs
node m0/selftest.mjs
```

目录结构与实现说明见 [开发者说明.md](开发者说明.md)，需求见 [需求说明书-v1.0.md](需求说明书-v1.0.md)。

## 许可

[MIT](LICENSE)