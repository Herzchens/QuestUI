<div align="center">

# QuestUI

A live Quest Dashboard for Vencord and BetterDiscord.

[![Release](https://img.shields.io/github/v/release/Herzchens/QuestUI?include_prereleases&label=Release&color=3B82F6)](https://github.com/Herzchens/QuestUI/releases)
[![Stars](https://img.shields.io/github/stars/Herzchens/QuestUI?label=Stars&color=5865F2)](https://github.com/Herzchens/QuestUI/stargazers)
[![Vencord](https://img.shields.io/badge/Vencord-Userplugin-3B82F6)](https://vencord.dev/)
[![BetterDiscord](https://img.shields.io/badge/BetterDiscord-supported-3B82F6)](docs/BETTERDISCORD.md)
![Discord Phoenix](https://img.shields.io/badge/Discord%20Phoenix-not%20yet-ED4245)
[![License](https://img.shields.io/github/license/Herzchens/QuestUI?label=License&color=3B82F6)](LICENSE)

<!-- Release badge color by stage: alpha = ED4245 (red), beta = FEE75C (yellow), stable = 3B82F6 (blue). Change color= in the Release badge when the stage changes. -->

[Integrate](#-integrate-with-questui) · [Features](#-features) · [Themes](#-themes-and-graphics) · [Quest Home](#-quest-home-integration) · [Orion](#-orion-integration) · [Install](#-installation) · [Troubleshooting](#-troubleshooting) · [FAQ](#-faq) · [Issues](https://github.com/Herzchens/QuestUI/issues)

</div>

QuestUI runs as a Vencord userplugin or a BetterDiscord desktop plugin. BetterDiscord is supported on Discord Stable, PTB and Canary. Discord Phoenix is not supported yet. Both builds share one Dashboard with live progress, Orb rewards, expiry timers, notifications and diagnostics. The goal is simple: you don't need to open Discord's Quest Home if you can do everything in the Dashboard. I still improve the native Quest Home in case you don't like the Dashboard.

QuestUI is a UI and diagnostics layer, not a Quest-completion engine. It reflects Discord's real state. Accepting Quests and claiming rewards only happens when you explicitly authorize it. Beyond that it only does housekeeping: refreshing the Quest list, checking for updates, sending notifications and, with Orion, enforcing Ignore.

| ✅ QuestUI does | ❌ QuestUI does not |
| --- | --- |
| Display live Quest state, rewards, progress and expiry timers | Generate Quest progress |
| Run Discord's native actions when you click them: Accept, Accept All, Claim, Claim All, Reload, View Code, Quick Open | Spoof games or streams |
| Show a status indicator for new 🔴, in-progress 🟡 and ready-to-claim 🟢 Quests | Farm in the background |
| Notify you and log diagnostics | Accept or claim without your authorization |
| Update itself and OrionQuests through a guarded Update Center | Bypass Discord challenges or CAPTCHAs |

Pair it with [OrionQuests](#-orion-integration) and QuestUI becomes the only window you need: open it, accept Quests, claim rewards. Control stays in your hands.

> [!WARNING]
> Client mods like Vencord are against Discord's Terms of Service, and QuestUI cannot promise that using one is safe for your account. Use them at your own risk. QuestUI itself does not generate Quest progress, spoof activities or bypass verification challenges.

## 🔗 Integrate with QuestUI

> [!IMPORTANT]
> Want to use QuestUI as the UI layer for your own plugin? Open an issue to discuss integration surfaces.

<p align="center">
  <a href="https://github.com/Herzchens/QuestUI/issues/new"><img src="https://img.shields.io/badge/Open_an_issue-Discuss_integration-5865F2?style=for-the-badge&logo=github&logoColor=white" alt="Open an issue to discuss integration"></a>
</p>

For an existing example of a companion integration, see [Orion Integration](#-orion-integration). To add a visual theme from your own userplugin, see the [Theme SDK](docs/THEME_SDK.md).

## ✨ Features

Status colors used across QuestUI: 🟡 In Progress · 🟢 Ready to Claim · 🔴 Available

### 🖥️ Dashboard Mode and Legacy Mode

- **Dashboard Mode (default):** a floating **Quest Dashboard** with live cards, a compact toolbar and a one-row status summary. It also shows your live Discord Orb balance and has a shortcut to Discord's Shop / Market.
- Achievement Quests show segmented progress. The header shows QuestUI's runtime version and the health of the Orion integration.
- **Legacy Mode:** turn Dashboard Mode off in plugin settings to keep only Discord's native Quest Home shortcut and status indicators.
- **Toolbar order** (Orion controls appear only when a compatible OrionQuests is installed): Start / Pause / Resume, Stop, Claim All / Accept All, Reload, Update, Event Log, a notice area for short messages, then Market and Home on the right. Quest List, Sort and Filter sit on their own row.
- **Compact notices:** short-lived successful actions inside the Dashboard show in a small notice area. Failures and uncertain outcomes use Vencord toasts instead.

### 💎 Orb rewards and multiplier

QuestUI shows the base and boosted reward quantities that Discord provides (`orbQuantity` and `premiumOrbQuantity`). It does not multiply or grant Orbs itself. It prefers Discord's native multiplier classifier and falls back to reading Discord's own perk data when the classifier is unavailable.

The **Nitro** or **Xbox+** badge in the header shows which subscription source gives your account the Orb multiplier (Nitro wins when both apply). A Nitro tier without the multiplier keeps a plain Nitro identity badge. Go by the amounts on the cards: QuestUI shows the boosted quantity only when Discord says your account receives it.

<table align="center">
  <tr>
    <td align="center"><img src="docs/images/theme-default-standard.png" width="260" alt="Standard account"><br><sub><b>Standard</b></sub></td>
    <td align="center"><img src="docs/images/theme-default-nitro.png" width="260" alt="Nitro multiplier"><br><sub><b>Nitro (1.2x)</b></sub></td>
    <td align="center"><img src="docs/images/theme-default-xbox.png" width="260" alt="Xbox Game Pass multiplier"><br><sub><b>Xbox Game Pass (1.2x)</b></sub></td>
  </tr>
</table>

### 🗂️ Categories, filters and sorting

- **Quick categories:** `All`, `Available`, `Ready`, `In Progress`, `Claimed`, `Expired`, `Ignored`, `Hidden`. Each is an always-visible counter and an instant view, including when the count is zero. The five Discord status counts come from the full live snapshot, Ignored is a separate count of your local choices, and Hidden counts only non-ignored Quests removed by your filters.
- **Filters (multi-select):** status, Quest type (Play, Stream, Video, Activity, Other), reward category (Orbs, Collectibles, In-Game Rewards, Custom), Expired History window (7d, 15d, 30d, 90d, All; the default is All) and the separate Ignored catalogue.
- **Sorting:** Expiring Soon (default), Highest Orb Reward, Shortest or Longest Required Time, Name A-Z or Z-A. In Progress and Ready Quests stay pinned above the rest in every sort mode.
- Quests with a valid expiry from Discord always show their expiry.

### 🎁 Accept, Claim and batch actions

**Accept Quest** and **Claim Reward** are explicit per-card actions that run Discord's own native enrollment and claim code. QuestUI does not fall back to handmade requests if a native action cannot be found. The toolbar also has a dynamic batch button:

- At least one Quest is Ready to Claim: it shows **Claim All**.
- No Quest is Ready: it switches to **Accept All**.
- No eligible Quest remains: it stays **Accept All**, disabled.

Both batch actions take a snapshot of your active filters at the moment you click, and skip Ignored and hidden Quests. If you filter to Orbs, only Orb Quests are accepted or claimed. Quests that become eligible later are never added without another click.

Safeguards:
- Requests run one at a time, with a random 1 to 3 second pause between them.
- Quest eligibility and account identity are rechecked before each action.
- Results are confirmed through Discord's QuestStore instead of assuming a request succeeded.
- Rate limits (HTTP 429, `Retry-After`) are detected and respected.
- The batch stops on account change, state mismatch, an uncertain result, or a CAPTCHA/verification prompt. Results already confirmed are kept.
- A single lock prevents overlapping batches and clicks on per-card buttons while a batch or an uncertain submission is pending.
- Failed manual actions are never retried automatically.
- **Claim All does not solve CAPTCHAs for you.**

Accepting a single Quest from its card can start a compatible idle Orion engine once Discord confirms the enrollment. Accept All does not start Orion.

### 🙈 Ignore Quest and Auto-ignore

- **Account-scoped Ignore / Unignore** for Available and In Progress Quests. Ignore is a local preference only. It never changes the Quest on Discord's side. Each account can ignore up to 512 Quests, across up to 32 accounts. When the limit is reached QuestUI refuses new exclusions instead of silently dropping old ones. (You will almost never reach that limit.)
- **Auto-ignore excluded rewards:** enable the checkbox in the Dashboard Reward filter to exclude Quests without any selected reward type. The active selection is account-scoped, separate from display-only filters, and changes only through the Reward section. Manual Ignore and Unignore exceptions stay independent. Turning Auto-ignore off restores the display-only selection, and selecting All clears automatic exclusions. QuestUI never starts or resumes a Quest because of Auto-ignore.
- Ignored Quests leave the main list, attention dots, Detailed Status, Quest Home counters and QuestUI notifications. They stay in the Ignored catalogue until they are claimed or expire, then the entry is pruned.
- Ignored Quests are skipped by batch actions and by global Resume, and per-Quest Resume is blocked. Unignore a Quest before you accept or resume it. Unignore never starts or resumes anything by itself.
- Persistence is fail-closed: a failed storage read or write never drops existing exclusions, and Ignore-dependent actions wait until the stored state is readable.
- **With OrionQuests:** see [Ignore and Orion](#ignore-and-orion).

### 🚀 Quick Open, View Code and Reload

- **Quick Open:** launch enrolled, in-progress desktop video modals (`WATCH_VIDEO`) or Discord Activity hooks (`PLAY_ACTIVITY`, `ACHIEVEMENT_IN_ACTIVITY`) straight from the card, with no external links. Other task types stay plain text. QuestUI rechecks the account, task and enrollment at click time and never enrolls you to launch.
- **View Code:** native reward-code access on supported claimed Quest cards.
- **Manual Reload:** triggers Discord's native current-Quest fetch without reloading the client.
- **Automatic Reload:** on by default every 5 hours (choices: 10m, 20m, 30m, 1h, 2h, 4h, 5h, 12h, 24h). It runs silently even while the Dashboard is closed and shares one freshness timestamp with Manual Reload.

### 🚦 Status Indicator

- An optional Quest shortcut in Discord's top bar and/or bottom control bar.
- **Detailed Status attention priority:** 🟡 In Progress, 🟢 Ready to Claim, 🔴 Available (ignored Quests excluded), plus color-coded counters on Discord's Quest Home links.
- **Update Indicator:** a dot colored by update severity when a QuestUI or OrionQuests update is available.

### 🔔 Notifications and Notification Center

- **Notification Center:** an account-scoped inbox backed by sanitized Event Log events, with Quest artwork for supported events and per-account unread, read and clear state. It lists new Quests, confirmed Accept and Claim results (one row per Quest), actionable failures, and update notices. Clearing the inbox never deletes Event Log history, and one account never sees another account's feed.
- **Notification Center preferences:** open the Settings gear inside the Center to configure each of its 13 event types independently. **Notify** (default) adds an unread entry, **Silent** keeps the entry without an unread alert, and **Disabled** omits new events from the Center. Preferences are saved per Discord account and apply only to new events. They do not change existing inbox history, Event Log entries or the separate Vencord notification toggles.
- **Notifications:** three independent toggles (New Quest Available, Ready to Claim, Problems), delivered through Vencord's Notifications API. Depending on your Vencord notification settings they appear as in-app toasts or native desktop notifications. Existing history is never replayed as new notifications on startup, account switch or when you turn a setting on.

### 🧾 Event Viewer

- Shows QuestUI and Orion events only, with no Discord console spam.
- Search, Source / Level / Category filters, account-aware filtering, sorting (newest, oldest, errors first), cursor pagination (250 events per page) and windowed rendering for very large logs.
- Technical detail stays behind **View details**. Warning and error rows can copy a sanitized diagnostic report. You can also open the log folder or clear the current account's events from the viewer.
- Tokens and credentials are redacted before events are saved locally to `QuestUI/events.jsonl`. The log is compacted from 10 MiB back toward 5 MiB. Legacy rows whose owner cannot be proven stay unscoped.

> [!IMPORTANT]
> Redaction cannot guarantee coverage of every edge case. Review copied reports before sharing them publicly, and report any pattern that slipped through.

### 🛠️ Update Center

Supports QuestUI and OrionQuests, each with its own status card, release channel, release-check health and last successful check. Open it from the Dashboard toolbar or QuestUI's plugin settings.

- **Check frequency:** manual only, or every 3h, 6h (default), 12h, 24h, 3d or 7d. With manual only, nothing checks until you do.
- **Update channels:** QuestUI and OrionQuests each have their own pre-release setting. You can opt in to pre-releases for one and not the other.
- **Skip / Snooze:** Skip ignores that version. Snooze postpones it for 1 day.
- **Grouped preflight:** before an update is offered, the Update Center checks Environment (platform, Git, Node.js, Vencord source, write access), Repository (official origin, branch, HEAD, history, versions), Release Verification (eligibility, authentication, metadata, target commit, tag), Working Tree & Safety (update lock, Git state, local work, ignored-file collisions, revalidation) and Recovery Readiness (current Vencord runtime and recovery storage). You can recheck after fixing a problem, and a warning asks you to confirm with **Still Update?**.
- **Preflight reuse:** reopening the Update Center reuses ongoing inspections and recent results for the same account session and product. Press **Recheck** for a fresh inspection; installation safety checks still apply.
- **Live installation progress:** the update shows each stage as it happens: prepare, snapshot, checkout, build, postflight and finalize. You must restart Discord afterwards.
- **QuestUI self-update:** requires a clean checkout of the official history and a release tag signed with QuestUI's pinned SSH key, on official `main`. Dirty local work is never discarded. QuestUI snapshots the working Vencord build first and restores it if the new build fails.
- **OrionQuests update:** validates the target tag, version and ancestry against upstream `main`. Orion's upstream tags are not signed by a pinned key, so QuestUI does not claim cryptographic verification for Orion. A dirty or divergent checkout asks you to **Keep** or **Discard & update**. Keep changes nothing. Discard only runs after QuestUI rechecks the exact state you were shown. Orion also snapshots the known-good build and rolls back if the build fails, as long as the checkout is still safe to restore. If your local state changed during the update, it refuses to roll back rather than overwrite newer work.

## 🎨 Themes and Graphics

### Built-in themes

Seven built-in themes, including Christmas, switchable from the palette button in the Dashboard. Each has its own layout, artwork and motion, not just a recolor of Default, and each also styles the Event Viewer, Notification Center and Update Center. Your choice is saved per Discord account.

<table align="center">
  <tr>
    <td align="center"><img src="docs/images/theme-default-nitro.png" width="280" alt="Default theme"><br><sub><b>Default</b><br>Clean, Discord-style layout</sub></td>
    <td align="center"><img src="docs/images/theme-liquid-glass.png" width="280" alt="Liquid Glass theme"><br><sub><b>Liquid Glass</b><br>Translucent, layered surfaces</sub></td>
    <td align="center"><img src="docs/images/theme-obsidian.png" width="280" alt="Obsidian theme"><br><sub><b>Obsidian</b><br>Black volcanic glass with illuminated fractures</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/images/theme-sakura.png" width="280" alt="Sakura theme"><br><sub><b>Sakura</b><br>Lacquer, silk and twilight scenery</sub></td>
    <td align="center"><img src="docs/images/theme-terminal.png" width="280" alt="Terminal theme"><br><sub><b>Terminal</b><br>Retro computing, pixel-art look</sub></td>
    <td align="center"><img src="docs/images/theme-origami.png" width="280" alt="Origami theme"><br><sub><b>Origami</b><br>Folded paper and creases</sub></td>
  </tr>
  <tr>
    <td colspan="3" align="center"><img src="docs/images/theme-christmas.png" width="280" alt="Christmas Dashboard with red and green embroidered Quest cards"><br><sub><b>Christmas</b><br>Velvet, gold embroidery and winter ornaments</sub></td>
  </tr>
</table>

Themes change only how QuestUI looks. They never change Quest state, which actions are allowed, or Orion behavior.

### Graphics Selector

The Graphics Selector next to the palette button sets one graphics quality for all themes. Each theme renders it in its own way. The setting is saved per Discord account.

| Level | What it means |
| --- | --- |
| `Light` | Low quality plus Reduced Motion |
| `Low` | Performance: no ambient artwork or artwork color sampling |
| `Medium` | Balanced |
| `High` | High quality |
| `Max` | Maximum quality using standard CSS and canvas techniques (default) |
| `Ultra` | Optional GPU-rendered effects, described below |

Reduced Motion can be turned on independently of the quality level, except in Ultra, where QuestUI's own toggle is locked. QuestUI always follows your operating system's reduced-motion preference as well, and that setting wins. Light includes Reduced Motion.

QuestUI keeps its image and color caches bounded and cancels pending artwork work when you close the Dashboard or change theme, so lower levels do less background work.

<p align="center">
  <img src="docs/images/graphics-quality-selector.png" width="420" alt="QuestUI Graphics Selector" />
</p>

### Ultra Quality

Ultra uses theme-specific WebGL or canvas rendering. Native buttons, text and click targets stay in place, and no effect reads Quest data or changes it. Each theme has its own Ultra look, all in the Dashboard and its panels:

- **Default:** a glass cover with soft emissive light, contact shadows and light pulses that follow Quest status colors.
- **Liquid Glass:** a flowing liquid surface that reacts to your pointer, with lens-like edges and light that follows the flow.
- **Obsidian:** illuminated fractures in black volcanic glass. Click the card background to open a singularity and draw the fragments back together.
- **Sakura:** lacquer with a clearcoat shine, gold and shell inlays, and drifting petals driven by a simple wind model.
- **Terminal:** moving the mouse onto a card scatters its background pixels. They reassemble on the Max grid while the thumbnail and controls stay in place.
- **Christmas:** embroidered cards and ornaments with falling snow. Sweep accumulated snow off the edges with the pointer.
- **Origami:** real-time folded paper, with small paper animals and landscapes that have depth.

**Requirements:**

- Discord's **Hardware Acceleration** must be on, and a WebGL-capable GPU is needed.
- **OpenAsar is not supported** for Ultra. Use Discord's original `app.asar`.
- Ultra is the most demanding level. If your machine struggles, use Max or lower. Real-world performance depends on your GPU and display.

> [!WARNING]
> To use Ultra, restore Discord's original app.asar, enable Hardware Acceleration in User Settings (Advanced or Appearance > Advanced, depending on your client), and restart Discord. Use Max or lower if you need to keep OpenAsar or turn acceleration off. Or feel free to fix OpenAsar's GPU issues yourself if you're feeling adventurous. :)

**What happens when Ultra cannot start.** QuestUI does not detect your GPU, Hardware Acceleration or OpenAsar in advance. It tries to start the effect and, if the GPU layer fails to compile or the WebGL context is lost, it removes that layer and keeps the theme's normal CSS look. A warning is written to the developer console. Your Graphics selection stays on Ultra and is not rewritten, so the next time the layer starts successfully it works again. Pick a lower level yourself if you do not want to retry. With Reduced Motion, Ultra renders static material instead of animation.

Ultra does not apply to Quest Home, and the Theme SDK cannot provide Ultra effects.

For developers, you can enable local-only performance measurements by setting `data-questui-performance="true"` on the document element. Nothing is sent anywhere.

## 🏠 Quest Home Integration

QuestUI can enhance Discord's own Quest Home page without replacing it. It wraps the native page, so Discord's cards, scrolling, search and actions keep working.

Quest Home Integration is **on by default** for each account. Use the Settings gear in the Quest Home header to open **Quest Home Settings**, which opens beside the page (as an overlay on narrow windows). Switch the integration on or off in the editor. Changes are previewed live. They only save when you press **Apply**, and **Cancel** discards them. Settings are stored per Discord account.

The Quest Home header also gets Reload, Update Center, Event Log and Notification Center shortcuts, and Accept All / Claim All follow the same rules as in the Dashboard. The Claimed count comes from Discord's own history.

**Layout presets**

| Preset | What you get |
| --- | --- |
| **Custom** (default) | Integration on, with every switch below under your control. Starts with the status summary, Orion controls and batch actions on, and the QuestUI hero banner shown. |
| **Farming** | Status summary, Orion controls and batch actions on, hero banner hidden, for a compact working view. |
| **Minimal** | Integration on, but with the status summary, Orion controls and batch actions off, and the hero banner hidden. |
| **Native** | Integration off. Discord's page, untouched by the layout. |

Presets only change layout. They never start, accept or claim anything, and they never change Ignore. Old "Focus" settings are migrated to Custom.

**Customization** (Custom preset)

- **Layout and visibility:** QuestUI hero banner or Discord's native banner or no banner, Featured Section (hiding it merges its Quests into the regular list), Quest Status Summary, Orb balance in the header and section headings.
- **Discord promotions:** the Friends List and Members List promotions, the Account Panel promotion and Quest progress, and the Quest and Orbs profile badges can each be shown or hidden. Other creatives and badges are left alone.
- **Quest cards:** status colors, Quest type badge, Orion status badge, hiding Nitro reward boost text, and reduced visual clutter. Card density: Compact, Comfortable or Large.
- **Behavior:** the integration itself, Orion controls and Batch actions.

**Current limitations**

- Only the **Default** Quest Home theme is available. The theme picker also shows previews of the six other built-in Dashboard themes, but they are display only and cannot be selected.
- The Claimed tab stays Discord's native one.
- Quest Home relies on patches into Discord's current page code, so a Discord update can break it until QuestUI is updated.

## 🔌 Orion Integration

QuestUI detects [OrionQuests](https://github.com/nyxxbit/discord-quest-completer) automatically when a compatible build is installed next to it. No pairing step is needed. You can switch the integration off in QuestUI's plugin settings if you prefer standalone UI mode.

**Supported versions:** OrionQuests **v4.10.7 or newer** is required for the core controls. **v4.11.0 or newer** adds structured events and scheduler tags. **v4.11.8 or newer** supports native Quest exclusion, and **v4.12.0** adds shared game sessions. QuestUI's CI builds against upstream `main` and a pinned official release.

| Capability | OrionQuests |
| --- | --- |
| Global Start / Pause / Resume / Stop, per-Quest Pause / Resume | v4.10.7+ |
| Per-Quest state tags (STARTED, WAITING, PAUSED, STOPPED) | v4.10.7+ from control state, real scheduler tags need v4.11.0+ |
| Structured Event Log entries and scheduler metadata | v4.11.0+ |
| Native Quest exclusion for Ignore | v4.11.8+ |
| Shared game-session scheduler metadata | v4.12.0+ |

QuestUI does not keep its own copy of Orion's state, and it never starts Quests itself. Starting and stopping is delegated to Orion, and QuestUI never changes Orion's settings or enables and disables the plugin.

> [!WARNING]
> The OrionQuests Bundle (standalone or prebuilt) is not supported. Use a Vencord source checkout or Orion's devbuild installer.

### Ignore and Orion

When you Ignore a Quest, QuestUI saves your choice first and then tells Orion.

- **Legacy reactive fallback:** QuestUI watches for ignored Quests that become active in Orion and tries to pause them through the companion controls. An ignored Quest can run briefly before QuestUI catches it, and the pause can fail if the controls are unavailable. A saved Ignore is never undone because a pause failed.
- **Native exclusion:** Orion v4.11.8 introduced the account-scoped `setExcludedQuests(accountId, questIds)` API in [#111](https://github.com/nyxxbit/discord-quest-completer/pull/111).
- **Automatic detection:** QuestUI looks for a `setExcludedQuests` function on Orion and uses it only when it returns `true` synchronously. It re-sends the full list regularly while connected. When it works, QuestUI stops using the pause fallback. Older or incompatible companion surfaces keep the legacy fallback. CI checks the native contract against a pinned official release.

## 📦 Installation

| Host | Status |
| --- | --- |
| Vencord | Supported |
| BetterDiscord (Stable, PTB, Canary) | Supported |

### BetterDiscord desktop

1. Open [GitHub Releases](https://github.com/Herzchens/QuestUI/releases) and choose a release that includes **`QuestUI.plugin.js`**. If the asset is absent, see the [source build instructions](docs/BETTERDISCORD.md).
2. In BetterDiscord, open **Settings → BetterDiscord → Plugins → Open Plugins Folder**. Back up any existing copy outside that folder.
3. Place `QuestUI.plugin.js` in the folder and enable **QuestUI**. Keep the filename unchanged. The source archive and Vencord plugin directory cannot be installed here.

The plugin runs on Discord Stable, PTB and Canary. See [BetterDiscord capabilities, updates and limitations](docs/BETTERDISCORD.md). Do not run both QuestUI builds in the same Discord installation.

### Vencord requirements

- A Vencord source build. Userplugins cannot be loaded by prebuilt installers, browser extensions or the OrionQuests Bundle. See Vencord's official [custom plugins guide](https://docs.vencord.dev/installing/custom-plugins/).
- [Git](https://git-scm.com/), [Node.js](https://nodejs.org/) (current LTS) and [pnpm](https://pnpm.io/), the same toolchain Vencord needs to build from source.
- Discord desktop with Vencord injected. Quick Open targets desktop video modals and Activity hooks.

Platforms: QuestUI is designed with Windows, macOS and Linux in mind, and its updater is tested on all three in CI. It includes native modules and managed updates, so behavior can differ between systems and compatibility is not guaranteed on every one. CI is not a substitute for testing in the real Discord desktop client. If something fails on yours, open an issue with your OS and an Event Viewer report. Orion's devbuild installer path below is Windows only (PowerShell and `UPDATE.cmd`).

### QuestUI

With UserpluginInstaller, use the repository URL on the default `main` branch:

```text
https://github.com/Herzchens/QuestUI
```

Manually from Vencord source:

```bash
cd Vencord/src/userplugins
git clone --branch main https://github.com/Herzchens/QuestUI.git QuestUI
cd ../..
pnpm build
pnpm inject
```

### QuestUI + OrionQuests

They stay separate userplugins. Use upstream OrionQuests v4.10.7+ (v4.11.0+ recommended for scheduler tags and structured logging).

Sibling install in a normal Vencord source checkout:

```bash
cd Vencord/src/userplugins
git clone https://github.com/Herzchens/QuestUI.git QuestUI
git clone https://github.com/nyxxbit/discord-quest-completer.git OrionQuests
cd ../..
pnpm build
pnpm test:ts
pnpm inject
```

With Orion's devbuild installer (Windows):

```powershell
git clone https://github.com/Herzchens/QuestUI.git "$env:LOCALAPPDATA\OrionVencord\src\userplugins\QuestUI"
```

Then run `UPDATE.cmd` from the devbuild installer folder you originally extracted. It rebuilds Vencord with QuestUI included.

### Updating

> [!TIP]
> Use the Update Center when you can. Open it from the Dashboard toolbar or QuestUI's plugin settings. It verifies signed releases and rebuilds Vencord for you. In most cases there is no need to delete and re-clone QuestUI for a new release.

Manual updates. The Update Center installs signed releases as a detached checkout, so after a managed update `src/userplugins/QuestUI` may be in detached HEAD state, where a plain `git pull --ff-only` fails. Run `git status` first and commit, stash or move any local changes.

If the checkout is on `main`:

```bash
git -C src/userplugins/QuestUI pull --ff-only
pnpm build
pnpm inject
```

If `git status` says `HEAD detached`:

```bash
git -C src/userplugins/QuestUI fetch origin
git -C src/userplugins/QuestUI switch main
git -C src/userplugins/QuestUI pull --ff-only
pnpm build
pnpm inject
```

> [!WARNING]
> A manual pull skips the Update Center's signature and provenance checks. If the Update Center rejects a release, do not pull around it. Open an issue instead.

Orion devbuild installer (Windows): run `UPDATE.cmd` if your installer updates sibling userplugins (look for `Updating other userplugins in this checkout...`). Otherwise update QuestUI as above, using the path below, then run `UPDATE.cmd`:

```powershell
git -C "$env:LOCALAPPDATA\OrionVencord\src\userplugins\QuestUI" pull --ff-only
```

If `src/userplugins/QuestUI` is not a Git checkout, move it aside instead of deleting it, then clone again.

## 🧪 BetterDiscord desktop

QuestUI supports BetterDiscord on Discord Stable, PTB and Canary. It shares the Dashboard, seven themes, graphics, Quest actions and diagnostic views with the Vencord build. Host settings, storage and package installation use BetterDiscord APIs. Read the [BetterDiscord guide](docs/BETTERDISCORD.md) for updates, building from source and limitations.

## 🔒 Security

QuestUI cannot make a client mod safe. What it does to limit its own risk:

- Every mutation needs your click and goes through Discord's own native actions. Challenges are never solved, bypassed or retried.
- Updates are verified before anything is changed, and a failed build is rolled back where the checkout is still safe to restore.
- Ignore, appearance, Notification Center and Quest Home settings are stored per account, and tokens and credentials are redacted from the Event Log and diagnostic reports.

Automated tests and CI cannot replace testing in a live Discord client.

## 🩺 Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| No Dashboard, only a Quest shortcut | Dashboard Mode is off, so QuestUI is in Legacy Mode | Enable Dashboard Mode in QuestUI's plugin settings |
| QuestUI missing after install | Not built or injected, or the plugin is disabled | Run `pnpm build` and `pnpm inject`, restart Discord, then enable QuestUI in Vencord plugins |
| Orion controls do not appear | Orion too old, Bundle build, or integration toggled off | Use upstream Orion v4.10.7+ from source (v4.11.0+ recommended), and check the integration toggle |
| An ignored Quest briefly started in Orion | The Orion fallback is reactive | Expected until Orion releases native exclusion. QuestUI attempts to pause it once it detects it. If it stays active, pause it from Orion and check that the companion controls are available |
| Quest list looks stale | Last refresh was a while ago | Use Reload, or lower the automatic reload interval (minimum 10m) |
| Ultra looks flat or has no animated effects | Hardware Acceleration is off, OpenAsar is installed, the GPU failed to start the effect, or Reduced Motion is active | Check the Ultra requirements and restart Discord. If the effect cannot run, QuestUI keeps the theme's normal look. Use Max or lower to stop it retrying |
| Animations are still reduced with Reduced Motion turned off | Your system's reduced-motion preference still applies, or Graphics is set to Light, which includes Reduced Motion | Pick a Graphics level above Light, then check your OS animation setting (see below) |
| Quest Home looks like plain Discord | Integration is off, the Native preset is selected, or settings have an unapplied draft | Open Quest Home Settings, enable the integration and press Apply |
| Cannot accept or resume a Quest | The Quest is Ignored | Unignore it first |
| Claim All stopped midway | Account change, state mismatch, rate limit, or a CAPTCHA/verification prompt | Finish any verification in Discord, wait out the rate limit, then run it again. Results already confirmed are kept |
| Update Center refuses to update QuestUI | Dirty checkout, history that is not official, or an unsigned release target | Commit, stash or move local changes, then press Recheck. Do not bypass a failed signature or provenance check with `git pull`. Open an issue |
| `git pull --ff-only` fails after an update | The checkout is in detached HEAD state | See [Updating](#updating) |
| No notifications | The category is toggled off, or Vencord notification settings block them | Check QuestUI's three notification toggles and Vencord's notification settings |
| Missing or silent Notification Center entries | The event type is set to Disabled or Silent | Open the Center's Settings gear and select Notify for that event type; changes apply to new events only |

Where to find your OS animation setting (QuestUI follows it, so animations stay reduced while it asks for reduced motion):
- **Windows 11:** Settings > Accessibility > Visual effects > turn Animation effects on
- **Windows 10:** Settings > Ease of Access > Display > turn Show animations in Windows on
- **macOS:** System Settings > Accessibility > Display > turn Reduce motion off (on newer versions it is under Accessibility > Motion)
- **GNOME:** Settings > Accessibility > Seeing > turn Reduced animation off (older versions: GNOME Tweaks > General > Animations)
- **Other Linux desktops:** look for an animations or reduce-motion option in your desktop's accessibility or appearance settings

Reporting a bug? Open an [issue](https://github.com/Herzchens/QuestUI/issues) and attach a report from the Event Viewer. Review it for sensitive data first.

## ❓ FAQ

<details>
<summary><b>Does QuestUI complete Quests for me?</b></summary>
<br>
No. It shows Discord's real Quest state, never generates progress, and accepts Quests or claims rewards only with your explicit authorization.
</details>

<details>
<summary><b>Is it safe to use? Can I get banned?</b></summary>
<br>
Nobody can promise that. Client mods like Vencord break Discord's Terms of Service, and QuestUI adds nothing that makes that safe. QuestUI is designed not to farm, spoof or bypass anything, and it only triggers Discord's own actions when you click. You still use it at your own risk.
</details>

<details>
<summary><b>Do I need OrionQuests?</b></summary>
<br>
No. QuestUI works standalone. OrionQuests only adds the companion controls listed in <a href="#-orion-integration">Orion Integration</a>.
</details>

<details>
<summary><b>Will Claim All claim everything?</b></summary>
<br>
Only Quests that are Ready to Claim and match your active filters when the batch starts. Ignored Quests are skipped, and it stops on CAPTCHA or verification prompts without solving them.
</details>

<details>
<summary><b>Does clearing the Notification Center delete my logs?</b></summary>
<br>
No. Clearing the inbox only affects that account's unread, read and clear state. Event Log history is kept in <code>QuestUI/events.jsonl</code>.
</details>

<details>
<summary><b>Can I create custom themes?</b></summary>
<br>
Yes, through the supported CSS-only Theme SDK v1 for trusted local Vencord userplugins. It does not download themes, run theme scripts, expose Quest or Orion state, or provide Ultra effects, Quest Home theming or BetterDiscord support. Custom CSS is not a security sandbox: it can hide or imitate controls and request network URLs, so only install themes you have reviewed. See the <a href="docs/THEME_SDK.md">Theme SDK guide</a> for registration, constraints and lifecycle.
</details>

<details>
<summary><b>Why are Ultra Quality effects missing, slow, or broken?</b></summary>
<br>
Ultra needs Hardware Acceleration and does not support OpenAsar. Restore Discord's original app.asar, enable Hardware Acceleration under User Settings (Advanced or Appearance > Advanced), and restart Discord. If the GPU effect cannot start, QuestUI keeps the theme's normal look and leaves your Graphics setting on Ultra. It does not switch quality for you, so choose Max or lower if you want to stop it from retrying.
</details>

<details>
<summary><b>Does Quest Home Integration replace Discord's Quest page?</b></summary>
<br>
No. It decorates and reorganizes the native page, and Discord's own cards and actions stay in charge. Choose the Native preset or disable the integration in Quest Home Settings, then press Apply to go back to Discord's page.
</details>

<details>
<summary><b>Does BetterDiscord work?</b></summary>
<br>
Yes, on Stable, PTB and Canary. Install <code>QuestUI.plugin.js</code> from a release that includes it, or follow the <a href="docs/BETTERDISCORD.md">source build guide</a>. Discord Phoenix is not supported yet.
</details>

<details>
<summary><b>What does the author get out of making QuestUI?</b></summary>
<br>
Just a resinless person waiting for their Original Resin to regenerate.
</details>

## 🙏 Credits

QuestUI is maintained by [Herzchens](https://github.com/Herzchens).

It began by extracting and refactoring the small Quest shortcut and status-dot surface from [nicola02nb/completeDiscordQuest](https://github.com/nicola02nb/completeDiscordQuest). The completion engine was not carried over. The rest of QuestUI's implementation was developed independently: the Dashboard, themes, graphics and motion controls, Quest Home Integration, Quest cards, manual and batch actions, Event Log, notifications, Notification Center, updater and reward filtering. The Orion companion features build on OrionQuests' companion APIs, shaped through upstream collaboration with nyxxbit.

Thanks to:
- **nicola02nb** for the original shortcut icon and status-dot seed.
- **[nyxxbit](https://github.com/nyxxbit)** for upstream collaboration, companion API review, live integration testing and keeping OrionQuests compatible with QuestUI.
- **[EtorixDev](https://github.com/EtorixDev)** for [Questify](https://github.com/EtorixDev/questify), whose code I read to speed up the development of Quest Home Integration.
- **The Vencord contributors** for the plugin framework.

Third-party material used in QuestUI, including Phosphor Icons, the Discord logo path from Vencord's BetterSessions plugin, the FoldLab fold-spec crane geometry and historical Questify styling attribution, is listed with licenses in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

QuestUI is maintained independently and is not affiliated with or endorsed by `completeDiscordQuest`, OrionQuests, Discord or Vencord.

## 📄 License

See [LICENSE](LICENSE).
