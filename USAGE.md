# Task Push (DingTalk) · User Guide

[English](USAGE.md) | [中文](使用说明.md)

> Obsidian desktop.

## 1. Install

### Community plugins

Settings → Community plugins → Browse → search for **Task Push (DingTalk)** → Install → Enable.

### Manual

1. Create `<vault>/.obsidian/plugins/task-push-dingtalk/`
2. Copy `main.js`, `manifest.json`, `styles.css` into it
3. Settings → Community plugins → turn off Restricted mode → enable **Task Push (DingTalk)**

## 2. First-time setup

Open Settings → Task Push (DingTalk). The page is organised in collapsible sections.

### 2.1 Add a channel

| Field | Notes |
| --- | --- |
| Type | Group bot / Enterprise app / Personal account (DingTalk CLI) |
| Webhook | Group → Settings → Bots → custom bot |
| Secret | Only when the bot uses **Sign** as its security setting |
| Client ID / Secret / robotCode | Enterprise app only |

Click **Test** — a message arrives if the channel works.

### 2.2 Fill in the roster

Type rows by hand or click **Import** and paste a CSV / TSV / JSON:

```csv
name,mobile,dingtalkUserId,department,enabled,note
Alice,13800000000,manager1234,R&D,true,
*,,,,true,manager
```

- The name must match `#owner/name` exactly
- Group @ needs the mobile number; direct messages need the userId
- **Backfill userIds** resolves every missing userId from the mobile number

### 2.3 Check the plans

Two plans are pre-created: `Daily task reminders` (weekdays 09:30) and `Daily summary` (weekdays 18:30).

- **Scope** — whole vault / folder / tag
- **Delivery** — direct message / group @ / both
- **Channels** — which channels this plan uses

Click **Preview** to inspect the output, **Run now** to send once.

## 3. Writing tasks

```markdown
- [ ] Submit the quarterly report 📅 2026-12-15 #owner/Alice
- [x] API integration ✅ 2026-12-17 #owner/Bob
- [ ] Update the deploy guide 📅 2026-12-16
```

| Form | Notes |
| --- | --- |
| `#owner/Alice` | Recommended, one owner per task |
| `[owner:: Alice]` | Dataview inline field |
| `👤 Alice` | Emoji form |
| `frontmatter owner: Alice` | Default owner for the whole file |
| Trailing `@Alice`, `Alice-...`, `...-Alice` | Short forms, must exist in the roster |

Obsidian Tasks metadata is supported: `📅` due, `⏳` scheduled, `🛫` start, `✅` done, `⏫🔼🔽⏬` priority.

## 4. Plan types

| Type | What it sends | Best for |
| --- | --- | --- |
| Summary | One report: totals, completed, overdue, per-owner breakdown | Managers |
| Per-owner dispatch | One message per person, starting with their name | Telling people their own work |
| Status list | One message grouped by file and heading, marked 🔴🟡🟠⚪ with owners | Posting an overview in a group |
| Overdue reminder | One message per person with overdue tasks only | Chasing |

Status list date priority: `📅 due` → `⏳ scheduled` → `🛫 start` → `@{YYYY-MM-DD}`.

## 5. Commands

| Command | Action |
| --- | --- |
| Preview: open task grouping | Shows what each owner would receive |
| Preview: summary report | Previews the daily report |
| Send now: task reminders | Runs one dispatch |
| Send now: summary report | Runs one summary |
| Test all channels | Sends a test through every channel |

## 6. How it runs

- Starts automatically when Obsidian opens; the status bar shows the next scheduled push
- Plans missed while Obsidian was closed are caught up within 12 hours, marked as catch-up
- Quiet hours (default 22:00–08:00) postpone pushes
- Deduplication: the same plan, person and task set is not sent twice within 12 hours

## 7. Troubleshooting

| Message | Meaning | Fix |
| --- | --- | --- |
| No usable channel | The plan's channels are all disabled, or none are selected | Enable the channel or tick it in the plan |
| Delivery is “group @” but the selected channel has no group bot | Personal account and enterprise app are DM-only | Switch the plan to direct message, or tick a group bot |
| All tasks are unassigned | No owner was detected | Tag tasks, or configure folder / tag rules |
| Owner not found in the roster | Typo, or the person is missing from the roster | Add the person or fix the name |
| Skipped for more than 12 hours | Obsidian was closed too long | Run it manually |
| Skipped as duplicate | Already sent within the dedupe window | Manual runs ignore deduplication |

## 8. Data

Credentials live in `.obsidian/plugins/task-push-dingtalk/data.json` (plain text). Do not commit or share it.
