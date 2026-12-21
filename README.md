# Task Push (DingTalk)

Push your Obsidian tasks to DingTalk on a schedule — as a group bot, as an enterprise app robot, or **as yourself** through the DingTalk CLI.

[English](README.md) | [中文说明](README.zh-CN.md)

> Reads [Obsidian Tasks](https://github.com/obsidian-tasks-group/obsidian-tasks) syntax without modifying your notes.  
> **Desktop only** (Windows / macOS / Linux) — scheduled delivery needs Obsidian running.

## Features

- **Scheduled digests** — daily / weekly / cron, with totals, completed and overdue counts, and a per-owner breakdown
- **Per-owner dispatch** — one message per person, starting with their name, sent only to them
- **Status list** — tasks grouped by file and heading, each marked 🔴 overdue / 🟡 due today / 🟠 due within 7 days / ⚪ no due date, together with its owner
- **Three channels**
  - Group bot (webhook + HMAC signing, no admin rights needed)
  - Enterprise app robot (true direct messages, needs an admin-created app)
  - **Your own DingTalk account** through the DingTalk CLI — recipients see the message from you, not from a bot
- **Four ways to assign an owner** — inline tag, trailing name, file tag rule, folder rule
- **@ mentions in groups** — by mobile number
- **Customizable templates** with `{{placeholders}}`, overridable per plan
- **Automatic userId lookup** — a mobile number is resolved to a DingTalk userId on the fly
- Deduplication, quiet hours, retries and a send log

## Install

### From the community directory

Search for **Task Push (DingTalk)** in Settings → Community plugins.

### Manual

1. Download `main.js`, `manifest.json` and `styles.css` from the latest release
2. Put them in `<vault>/.obsidian/plugins/task-push-dingtalk/`
3. Enable **Task Push (DingTalk)** in Settings → Community plugins

### From source

```bash
git clone https://github.com/dhstone1/obsidian-task-push
cd obsidian-task-push
npm install
npm run build
node scripts/install.mjs "E:\path\to\vault"   # optional: install straight into a vault
```

## Quick start

### 1. Create a DingTalk group bot

Group → Settings → Bots → Add a custom bot → pick **Sign** as the security setting → copy the webhook and the `SEC` secret.

### 2. Add the channel in the plugin

Settings → Task Push (DingTalk) → Add channel → paste the webhook and secret → **Test**.

### 3. Fill in the roster

Manual editing, or import a CSV:

```csv
name,mobile,dingtalkUserId,department,enabled,note
Alice,13800000000,manager1234,R&D,true,
Bob,13900000000,,Product,true,group @ only
*,,,,true,fallback / manager
```

- Group @ needs a **mobile number**; direct messages need the **DingTalk userId**
- A row whose name is `*` is the manager / fallback recipient
- Missing userIds are resolved automatically from the mobile number

### 4. Assign owners

```markdown
- [ ] Submit the quarterly report 📅 2026-12-15 #owner/Alice
- [ ] Review the API docs @Bob
- [ ] Update the deploy guide
```

## Owner detection

Matched in order, first hit wins:

```
1. #owner/name    [owner:: name]    👤name
2. End of line:   @name   负责人：name   #name   task-name   name-task   (name)
3. frontmatter    owner: name
4. File tag rule
5. Folder rule
```

- Trailing `@name` and `#name` must exist in the roster, so date annotations such as `@{2026-11-06}` are never mistaken for owners
- Folder rules use the longest matching path and take precedence over tag rules
- A name that is not in the roster is treated as *unassigned* and reported in the log

**Unassigned tasks are not sent by default.** Change the plan option to *send to fallback* to deliver them.

## Message formats

**Status list** — one message, grouped by file

```
📡 Weekly work status (owner reminder) (2026-12-18)
Data intake (quick notes)

• 🔴 Quality data (overdue 12-17, owner: @Bob)
• 🟡 Add issue type 2026-12-18 (due today, owner: @Bob)
```

**Per-owner dispatch** — one message per person, starting with their name

```
Bob, you have 2 open tasks (1 overdue):

• 🔴 Quality data (overdue 12-17)
• 🟡 Add issue type 2026-12-18 (due today)

—— Task Push · 09:30
```

## Templates

Each message body can be customized with `{{placeholders}}`, and overridden per plan:

| Template | Controls |
| --- | --- |
| Status list | the 📡 file-grouped message |
| Personal digest | “Bob, you have N open tasks” |
| Overdue reminder | overdue tasks only |
| Summary report | the statistics report |
| Footer | the content of `{{footer}}` |

Common placeholders: `{{owner}}` `{{count}}` `{{items}}` `{{overdueNote}}` `{{groups}}` `{{summaryLine}}` `{{byOwner}}` `{{title}}` `{{date}}` `{{time}}` `{{footer}}`. The settings page lists every placeholder and offers *Restore defaults*.

## Sending as yourself

Requires the DingTalk CLI on the same machine:

```bash
npm install -g dingtalk-workspace-cli
dws auth login
```

Then add a channel of type **Personal account (DingTalk CLI)**. Messages are delivered from the logged-in account, and the *AI tag* toggle controls whether DingTalk marks them as AI-sent.

Your organisation must allow CLI data access; otherwise `dws auth login` reports *no CLI data access permission* and the channel cannot be used.

## Commands

| Command | Action |
| --- | --- |
| Preview: open task grouping | Shows what each owner would receive |
| Preview: summary report | Previews the daily report |
| Send now: task reminders | Runs one dispatch immediately |
| Send now: summary report | Runs one summary immediately |
| Test all channels | Sends a test message through every channel |

## DingTalk endpoints

| Purpose | Endpoint |
| --- | --- |
| Group bot | `POST https://oapi.dingtalk.com/robot/send?access_token=` |
| App access token | `POST https://api.dingtalk.com/v1.0/oauth2/accessToken` |
| Direct message (up to 20 users) | `POST https://api.dingtalk.com/v1.0/robot/oToMessages/batchSend` |
| Mobile to userId | `POST https://oapi.dingtalk.com/topapi/v2/user/getbymobile` |

## Network and data

The plugin reaches the network only when you have configured a channel and a push runs. There is no telemetry.

| Remote service | Purpose | Data sent |
| --- | --- | --- |
| `oapi.dingtalk.com/robot/send` | Group bot push | message body |
| `api.dingtalk.com/v1.0/robot/oToMessages/batchSend` | Direct message | message body, recipient userId |
| `api.dingtalk.com/v1.0/oauth2/accessToken` | App credential exchange | Client ID / Secret |
| `oapi.dingtalk.com/topapi/v2/user/getbymobile` | Mobile to userId lookup | mobile number |

The plugin does **not** read files outside your vault and never uploads note contents; only the rendered reminder text is sent to DingTalk.

## Credentials

Webhooks, signing secrets and client secrets are stored in plain text in `<vault>/.obsidian/plugins/task-push-dingtalk/data.json`, which is excluded by `.gitignore`. Never commit or share that file.

## Development

```bash
npm run typecheck   # tsc --noEmit
npm run build       # type check + esbuild bundle
npm run dev         # watch mode
```

Standalone self-test, without Obsidian:

```bash
npx esbuild scripts/selftest.ts --bundle --platform=node --format=esm --outfile=m0/selftest.mjs
node m0/selftest.mjs
```

See [开发者说明.md](开发者说明.md) for the module layout and [需求说明书-v1.0.md](需求说明书-v1.0.md) for the specification (both in Chinese).

## License

[MIT](LICENSE)
