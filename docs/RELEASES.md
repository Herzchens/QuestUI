# Release channels

## v1.6.3 - Stable

Release source: `main`. The version strings identify the source, not a published release. The published channel is determined by the [latest GitHub release](https://github.com/herzchens/questui/releases/latest).

- Test Vencord and BetterDiscord separately on the supported Discord desktop channels, including Stable, PTB and Canary for BetterDiscord. Verify all seven Dashboard themes across Light, Low, Medium, High, Max and Ultra. Quest Home remains Default only.
- Compare account switching, launchers, refresh, Orb rewards, filters, Event Log, notifications and restart. Confirm explicit action boundaries and exercise failures without changing live Quest progress.
- Confirm the Vencord Theme SDK v1 contract and Quest Home integration before graduation. Verify Orion companion compatibility against v4.10.7, v4.11.8 and v4.12.0.
- BetterDiscord is supported on Stable, PTB and Canary. Discord Phoenix is not supported yet. Build it from the exact reviewed commit before signing the annotated tag. Verify package metadata, then put the lowercase SHA-256 digest of the final bytes, two spaces and `QuestUI.plugin.js` on its own tag message line. Only those exact bytes may be attached. See [the BetterDiscord guide](BETTERDISCORD.md).
- BetterDiscord v1.6.2 and earlier cannot install updates themselves. State in the release notes that they need one manual upgrade.

## Manual BetterDiscord draft

The draft workflow is restricted to main and refuses to prepare a draft if main changes during compatibility testing. The exact tested package must match both source version declarations before any release mutation.

Once the workflow is on the default branch, open **Actions → BetterDiscord draft release → Run workflow**. Select main after promoting the reviewed source. The workflow runs the complete compatibility suite at the selected SHA. Only the draft job receives write access. It uses the tested package from that run and checks the uploaded asset digest. An existing matching tag or release blocks creation. If an upload fails, inspect the draft before retrying.

Confirm that the source SHA in the draft matches the final signed commit. Copy the exact checksum line into the signed annotated tag message, push the verified tag separately and confirm its target before publishing manually. Never let the release form generate an unsigned tag. A draft is invisible to the updater.

## Previous Stable - v1.6.2

- Added the Christmas theme, made Ultra a regular graphics preset and introduced the BetterDiscord PTB build. See the [changelog](../CHANGELOG.md).

## v1.6.1

- Source: `Herzchens/QuestUI` branch `main`.
- The previous release used **v1.6.1**. The published channel is determined by the [latest GitHub release](https://github.com/Herzchens/QuestUI/releases/latest); version metadata alone does not publish a release.
- Restores native Quest Home layout and profile badge compatibility (#36, #40), localized control and action detection (#35), Notification Center artwork rendering (#38), account-session-scoped preflight reuse (#39), and independent Quest Home theme ownership (#37).
- Adds account-scoped per-event Notification Center preferences (Notify, Silent, Disabled), effective for new events only. Event Log history and Vencord notification toggles remain independent.
- Quest Home remains a preview with Default as its only selectable theme. Theme SDK v1, Ultra requirements, BetterDiscord limitations and OrionQuests version requirements remain unchanged from v1.6.0.
- The publishing checklist below applies to the exact final release-prep target; automated compatibility checks do not establish live Discord acceptance.

## Previous Stable - v1.6.0

- Published Stable: **v1.6.0** (2026-12-02).
- Quest Home Integration is a preview, on by default for each account, with Custom (default), Farming, Minimal and Native presets. Only the Default Quest Home theme is selectable. BetterDiscord remains unsupported for this release; its read-only developer preview is not a release artifact.
- Theme SDK v1 is a trusted-local CSS API.
- Ultra requires Hardware Acceleration; OpenAsar is unsupported for Ultra. QuestUI does not detect either condition in advance. If a theme's GPU layer fails or its WebGL context is lost, only that layer is removed and the theme's CSS remains; the saved Ultra selection is not changed. Live performance acceptance and the existing release gates remain required.
- OrionQuests core controls remain **v4.10.7+** (v4.11.0+ for structured events and scheduler tags). Native Quest exclusion depends on upstream nyxxbit/discord-quest-completer#111, which is open and unreleased; QuestUI detects `setExcludedQuests` automatically and otherwise keeps its reactive pause fallback. CI checks the contract against a pinned preview build.
- Official-release Update Center includes grouped preflight, recheck, installation and rollback progress. Signed QuestUI release and official Orion release policies remain unchanged.
- Native updater integration runs on Windows, macOS and Linux. The cross-platform tests are not a substitute for live Discord desktop acceptance.

## Previous Beta - v1.6.0-beta3

- At the time of this beta, published Stable was **v1.5.1**.
- Beta release target: **v1.6.0-beta3** (2026-11-28).
- Like earlier beta releases, the reviewed candidate must be promoted to official `main` before its pinned-key SSH-signed annotated release tag is created, and exact-target Compatibility CI must pass before publication.
- Users will receive this release through Update Center only when QuestUI pre-release updates are enabled.
- Scope includes the six built-in Dashboard themes (Default, Liquid Glass, Obsidian, Sakura, Terminal, Origami), shared Graphics quality and Reduced Motion controls, dynamic Accept All / Claim All batch actions with native mutation guards, fail-closed Ignore persistence with shared account snapshots and Orion exclusion/fallback enforcement, and runtime/diagnostics hardening.
- A public custom-theme API and independent Quest Home theming were not included in this beta; v1.6.0 Stable introduced the trusted-local CSS SDK.
- The legacy root `version.ts` remains compatibility metadata; `src/plugin/version.ts` remains the canonical runtime version source.
- OrionQuests core control compatibility remains v4.10.7+ (v4.11.0+ for structured events and full scheduler tags).

## Previous Beta - v1.6.0-beta2

- At the time of this beta, published Stable was **v1.5.1**.
- Beta release target: **v1.6.0-beta2** (2026-11-24).
- The reviewed release candidate must be promoted to official `main` before its SSH-signed annotated release tag is published.
- Users receive this release through Update Center only when QuestUI pre-release updates are enabled.
- This beta refines the Dashboard, reward filtering, native reward-code actions, Event Log, Update Center, and account-scoped Notification Center.
- Claim All processes a fixed same-account snapshot, records each confirmed reward separately, and pauses 1-3 seconds between consecutive native claims. Verification and uncertain outcomes stop the batch.
- Notification presentation shares native artwork and reward-label logic, with bounded historical metadata and safe fallbacks.
- Default owns its complete stylesheet set. Additional built-in themes, dynamic theme selection, and independent Quest Home theming are not included in this beta.
- The legacy root `version.ts` remains compatibility metadata; `src/plugin/version.ts` remains the canonical runtime version source.
- OrionQuests core compatibility remains v4.10.7+.
- Release validation requires Vencord build/type-check, upstream OrionQuests coexistence, Stable/Canary Patch Reporters, and maintainer live Discord verification.

## Previous Beta - v1.6.0-beta1

- At the time of this beta, published Stable was **v1.5.1**.
- Beta release target: **v1.6.0-beta1** (2026-11-22).
- Beta publication still follows the managed updater trust model: the reviewed candidate must be promoted to official `main` before the signed annotated tag is created. A feature-branch-only tag is not a valid managed-update target.
- Users receive this release through Update Center only when QuestUI pre-release updates are enabled.
- This beta introduces the v1.6 default Dashboard redesign, compact Dashboard notices, split Orion Quest / QuestUI status cards, rebuilt Filter and Sort controls, achievement segmented progress, and the redesigned Update Center with release metadata and severity-aware update attention.
- Normal Quest cards retain the v1.5 card geometry. Event Log refinement, Quest Home theming, additional built-in themes, and further updater source/runtime hardening are not claimed as complete in this beta.
- Automated beta validation must include Vencord build/type-check, upstream OrionQuests `main` coexistence, and Stable/Canary Patch Reporter gates for the exact candidate commit.

QuestUI publishes Stable from `main`. Historical beta/fork pairings are documented only for old release context and are not current installation targets.

## Previous Stable - v1.5.1

- Source: `Herzchens/QuestUI` branch `main`.
- Release target: **v1.5.1** (2026-11-11).
- Fixes #34 by restoring root `version.ts` only as legacy managed-updater compatibility metadata while keeping `src/plugin/version.ts` canonical.
- The current updater reads the refactored canonical path first, falls back to legacy metadata for older official releases, and rejects conflicting canonical/legacy version declarations.
- Clean official-history v1.5.0 checkouts manually recovered with Git are valid upgrade sources even though they do not contain the legacy bridge.
- Release metadata failures are separated from SSH signature failures so diagnostics identify the actual failed contract.
- Stable candidates must remain valid targets for the oldest managed updater still declared supported. The current compatibility floor is the updater shipped in v1.4.7.

## Previous Stable - v1.5.0

- Source: `Herzchens/QuestUI` branch `main`.
- Release target: **v1.5.0** (2026-11-10).
- Reorganizes the plugin into feature-local modules without changing the standalone QuestUI/Orion source boundary.
- Hardens Orion managed-update rollback with checkout preflight and known-good Vencord runtime snapshots while preserving fail-closed handling for unsafe or changed local state.
- Separates QuestUI and OrionQuests pre-release opt-ins and tracks release-check health independently per product.
- Routes New Quest, Ready to Claim, and actionable Problem notification clicks to the Quest Dashboard when a Dashboard surface is available, with Quest Home as the fallback.
- Refreshes Dashboard utility controls with rounded-stroke Sort/Filter icons and a direct QuestUI Settings gear between Filter and Home.
- Adds background native Quest-list refresh, enabled by default at **5h**, with **10m / 20m / 30m / 1h / 2h / 4h / 5h / 12h / 24h** choices. It runs with the Dashboard closed and relies on the existing QuestStore notification observer for newly discovered Quests.
- Keeps Orion core control compatibility at **v4.10.7+** and does not merge QuestUI with Orion farming logic.
- Normalizes tracked text to ASCII hyphens and gates against reintroducing en/em dashes.
- Release preparation includes maintainer live Discord/Vencord smoke validation plus the full logic/updater suites, Vencord build/type-check, upstream Orion coexistence, and Stable/Canary Patch Reporter gates.

## Previous Stable - v1.4.7

- Source: `Herzchens/QuestUI` branch `main`.
- Release target: **v1.4.7** (2026-11-06).
- Fixes #32 by targeting the actual Discord window-chrome module for the optional top-bar Quest shortcut on both current Stable and Canary.
- Adds a semantic Stable/Canary reporter gate that rejects a top-bar patch when the selected module is not the expected window-chrome/header shape.
- Allows managed QuestUI updates from any clean official-origin checkout whose HEAD is in freshly fetched official `main` history, while continuing to require a pinned-key SSH-signed annotated target release on official `main`.
- Preflights QuestUI checkout support before enabling the in-app update action, covers Orion devbuild-style nested checkouts, and revalidates source/target identity immediately before checkout mutation.
- Adds source provenance and the fetched official-main commit to managed update diagnostics.
- Hardens the #33 failure path by snapshotting the current verified Vencord `dist` before checkout mutation and restoring it directly after a target build failure instead of rebuilding the rollback checkout. Copied diagnostic reports now include the updater trace and native diagnostic needed to identify the initiating build failure.
- Orion companion controls continue to require upstream `nyxxbit/discord-quest-completer` **v4.10.7 or newer**; this release does not raise that baseline.
- Release preparation verified the full logic/updater integration suites, Vencord build/type-check, upstream Orion coexistence, and semantic Stable/Canary Patch Reporter gates.

## Earlier Stable - v1.4.6

- Source: `Herzchens/QuestUI` branch `main`.
- Release target: **v1.4.6** (2026-11-05).
- Restored the optional top-bar Quest shortcut on then-current Discord Canary after the previous `.PlatformTypes.WEB` module anchor disappeared.
- Replaced the old platform-enum anchor with a generic header-function shape. Later validation found that this could match an unrelated modal action-bar module while Patch Reporter still reported success; v1.4.7 replaces it with the window-chrome-specific target.
- Refreshed the README Dashboard screenshot to the current Stable QuestUI interface.
- Orion companion controls continue to require upstream `nyxxbit/discord-quest-completer` **v4.10.7 or newer**; this release does not raise that baseline.

## Earlier Stable - v1.4.5

- Source: `Herzchens/QuestUI` branch `main`.
- Release target: **v1.4.5** (2026-10-30).
- Fixes #30 by restoring Quest reward claiming after Discord changed the public claim action from the marker-bearing implementation to a per-Quest de-duplication wrapper.
- Resolves the public claim export from the Quest action module while retaining compatibility with the previous Discord action layout and preserving Discord's new de-duplication wrapper.
- Updates Vencord compatibility CI to the current `pnpm test:ts` command and teaches the reporter guard/self-test to recognize failures of the new `mapMangledModule` claim lookup.
- Orion companion controls continue to require upstream `nyxxbit/discord-quest-completer` **v4.10.7 or newer**; this release does not raise that baseline.
- Release preparation included maintainer live Discord validation of the repaired Claim Reward path on the current Stable desktop client. The reward claim completed successfully. Build/type-check, upstream Orion coexistence, and Stable/Canary reporter checks also passed.

## Earlier Stable - v1.4.4

- Source: `Herzchens/QuestUI` branch `main`.
- Release target: **v1.4.4** (2026-10-21).
- Adapts QuestUI to Vencord's new object-form toast API across Quest actions, Claim All, Orion controls, Reload, Update Center, and Event Log; failure toasts now use the `critical` variant.
- Adds CI guards against both the removed `Toasts.Type.*` surface and legacy positional `showToast(message, type, options)` calls.
- Implements #28 by making the Dashboard Orb balance an accessible Discord Shop shortcut. The Dashboard closes before navigation to `/shop`, and the existing Orb balance fetch/store behavior remains unchanged.
- Orion companion controls continue to require upstream `nyxxbit/discord-quest-completer` **v4.10.7 or newer**; this release does not raise that baseline.
- Release preparation included maintainer live Discord validation of the Orb balance Shop shortcut and automatic Dashboard dismissal. The final v1.4.4 target is gated on build/type-check, upstream Orion coexistence, and Stable/Canary reporter checks.

## Earlier Stable - v1.4.3

- Source: `Herzchens/QuestUI` branch `main`.
- Release target: **v1.4.3** (2026-10-10).
- Restores compatibility with Vencord's current toast API across Quest actions, Claim All, Orion controls, Reload, Update Center, and Event Log.
- Fixes #26, where a successful reward claim could throw during success-toast presentation and then be recorded as `QUEST_CLAIM_FAILED`.
- Prevents duplicate Orion Problems notifications for request-layer `network.failed` events when the owning terminal task event represents the same failure; structured Event Log diagnostics remain intact.
- Adds a CI guard against reintroducing obsolete `Toasts.Type.*` usage.
- Existing historical Event Log rows are retained and are not migrated or rewritten automatically.
- Orion companion controls continue to require upstream `nyxxbit/discord-quest-completer` **v4.10.7 or newer**; this release does not raise that baseline.
- Release preparation included maintainer live Discord validation of the reported Claim Reward path. The final v1.4.3 target is gated on build/type-check, upstream Orion coexistence, and Stable/Canary reporter checks.

## Earlier Stable - v1.4.2

- Source: `Herzchens/QuestUI` branch `main`.
- Release target: **v1.4.2** (2026-09-22).
- Moves OrionQuests one-click source updating into a QuestUI-owned native Git/rebuild path instead of depending on an Orion updater API. Managed updates require exactly one official-origin `main` checkout, validate the selected release tag/version against current upstream `main`, fast-forward clean linear history, and retain guarded recovery for a clean upstream history rewrite.
- Dirty or locally divergent Orion `main` checkouts require an explicit **Keep** or **Discard & update** decision. Discard is bound to the approved branch/HEAD/upstream/target plus a content-aware tracked/index/untracked fingerprint and is revalidated immediately before reset/clean; stale consent fails closed.
- Rebuilds Vencord after a managed update and rolls the Orion checkout back to the previous commit when the target build fails and the checkout still matches the guarded target state.
- Expands managed QuestUI/Orion Event Log details with update method, phase, version/commit transition, sanitized execution trace, build/rollback path, and native diagnostics.
- Fixes same-query live Event Log refreshes so new events refresh in place instead of visibly blanking and repopulating the list.
- Refines Dashboard update status into a compact state surface immediately after the QuestUI version chip; the current state reads **You are up to date**, and manual-only update scheduling keeps an explicit manual-check warning in the Update Center.
- Adds temporary real-Git Orion updater regression coverage plus native-bundle assertions alongside the signed QuestUI updater tests.
- Release preparation included maintainer live Discord validation of the final Dashboard update-status presentation. Build/type-check, upstream Orion coexistence, Stable/Canary reporters, and temporary real-Git updater suites were exercised in CI. A destructive Orion managed update against a real user checkout was not performed as live release evidence.

## Earlier Stable - v1.4.1

- Source: `Herzchens/QuestUI` branch `main`.
- Release target: **v1.4.1** (2026-09-21).
- Adds an always-visible header **Claim All N** control for non-ignored Ready rewards, disabled at `N = 0` and actionable from one Ready reward onward. The click captures a fixed same-account snapshot; each native claim must be store-confirmed before the next, and verification/CAPTCHA or any uncertain state stops the batch without retry.

- Adds **New Quest Available** notifications with startup/account hydration treated as baseline rather than backlog.
- Ends Ignore automatically when Discord reports the Quest **Expired** and prunes stale ignored IDs best-effort without changing Discord Quest state.
- Reads Discord's explicit base/boosted Orb fields and native Quest multiplier eligibility instead of locally multiplying Nitro rewards. The Dashboard shows the existing **Nitro** badge for the Nitro source or **Xbox+** with the Xbox brand mark for the Xbox Game Pass source; native Nitro precedence is preserved if both sources are present.
- Adds the Dashboard/Settings Update Center for manual checks, configurable release-check cadence, prerelease policy, optional Orion checks, and managed fail-closed update execution.
- Release preparation included maintainer live Discord Stable validation of the final Dashboard/header presentation, including the title/Quest-icon layout, Claim All placement/count badge, and Orb balance styling. The sequential Claim All mutation path itself was not separately exercised in that final UI pass; automated regression/CI coverage must not be described as live mutation evidence.

## Earlier Stable - v1.4.0

- Source: `Herzchens/QuestUI` branch `main`.
- Release target: **v1.4.0** (2026-09-15).
- v1.4.0 adds account-scoped **Ignore / Unignore** for enrolled In-Progress Quests. Ignored IDs are persisted per Discord account, remain a QuestUI-local presentation preference rather than a Discord Quest status, and are recoverable through the explicit **Ignored** catalogue.
- The Dashboard summary now always renders seven values: Available, Ready, In Progress, Claimed, Expired, Ignored, and Hidden. Ignored is counted separately and does not inflate Hidden.
- Ignored Quests are excluded from the normal Dashboard list, shortcut attention, Detailed Status, Quest Home counters, and QuestUI notification attention paths while retaining their real Discord status/progress in the Ignored catalogue.
- When compatible Orion explicitly reports the exact Quest as active (`running` / `queued`, or scheduler `running` / `waiting`), Ignore delegates an exact-ID **Pause** before local persistence. If the Pause fails and Orion still reports that Quest active, Ignore fails closed and the card stays visible. Ignore never becomes a global Stop, and **Unignore never auto-resumes or starts Orion**.
- Ignore persistence remains account-scoped across account switches and recovers from failed writes without leaving false optimistic state. Defensive bounds retain the newest requested Ignore while evicting the oldest stored Quest/account entry when necessary.
- The Ignore/Unignore action uses compact eye-off / eye controls with accessible labels; the Ignored summary/card treatment is visually distinct from muted Hidden.
- v1.4.0 adds **Notifications • Ready to Claim** and **Notifications • Problems**. Both are separately configurable and both default to enabled.
- Ready-to-Claim notifications require an observed same-account Discord **In Progress → Ready to Claim** transition. Initial hydration, plugin restart, account switch, Ignore/Unignore hydration, or enabling the setting after completion does not synthesize a completion notification.
- Problems notifications consume sanitized Event Log rows. `error` is actionable; `warning` is actionable only when structured detail explicitly marks it terminal. Normal retries, fallbacks, recoveries, and progress events do not notify.
- QuestUI uses Vencord's Notifications API rather than a companion bot, backend, DM relay, or parallel notification service. Delivery therefore follows Vencord's notification settings, including in-app notifications, native desktop notifications, and the normal Vencord Notification Log.
- Existing Event Log history is a baseline rather than a notification backlog. Problem notifications use short-lived semantic deduplication and delayed desktop Event Log scans/rechecks so asynchronous persistence does not silently lose a newly actionable event.
- Runtime Orion controls still target **OrionQuests v4.10.7 or newer**. Structured Event Log and scheduler capabilities remain additive, independently feature-detected capabilities and do not silently raise the hard core-control minimum.
- The maintained Orion coexistence build/type-check tracks upstream `nyxxbit/discord-quest-completer` `main`.
- During v1.4.0 release preparation, the maintainer confirmed in live Discord that Ignore pauses the intended Orion-controlled Quest and separately confirmed that a real Ready-to-Claim notification was delivered. The Problems notification path was not separately forced in live Discord; its coverage is automated logic/CI evidence only.
- QuestUI and OrionQuests remain separate Vencord userplugins and separate repositories.

### Upgrade note

`Dashboard • Mode` defaults to enabled for fresh settings. Vencord correctly preserves an existing stored value, so users who previously toggled Dashboard Mode off may keep `false` after upgrading and will need to enable Dashboard Mode manually. This is expected persisted-setting behavior, not a regression.

Both new notification categories default to enabled for users without an existing stored override. Notification delivery follows the user's global Vencord notification configuration.

Existing `events.jsonl` history is retained. Rows written before account-aware persistence can still appear as **LEGACY** because the old schema did not record enough ownership information to assign them safely.

Ignored Quest state is stored separately per Discord account. Unignore restores normal QuestUI presentation only; it does not implicitly resume Orion work.

## Previous releases

### v1.3.0 - previous feature release

Promoted **Event Log** to a supported Stable surface, added account-aware persistent history with complete cursor pagination and windowed rendering, consumed optional structured Orion events, and used optional Orion scheduler metadata without raising the v4.10.7 core-control minimum.

### v1.2.1 - previous hotfix

Fixed Orion-owned timed Quest cards retaining Discord's optimistic active-desktop projection after Orion paused/stopped them, and distinguished connected Orion **Running** from **Idle**.

### v1.2.0 - previous feature release

Expanded the Dashboard with persistent sorting/expired-history controls, native Orb/runtime metadata, and the initial persistent Event Log diagnostic surface.

### v1.1.2 - previous hotfix

Fixed the remaining intermittent shortcut activation issue reported in #11 and removed the deprecated duplicate OrionQuests v4.10.7 CI leg while retaining upstream-main coexistence coverage.

### v1.1.1 - previous hotfix

Restored Quest shortcut compatibility after Discord changed the shared Header Bar component identity.

### v1.1.0 - previous feature release

Promoted the full Dashboard, explicit manual Accept/Claim, native Quest-list Reload, and upstream Orion companion controls to Stable.

### v1.1.0-beta.1 - historical prerelease

The old beta paired QuestUI's experimental Orion controls with `Herzchens/discord-quest-completer:feat/per-quest-pause-resume`. That pairing is historical; the companion contract is available upstream.

### v1.0.1 - historical Stable

The earlier Stable release contained the Dashboard/read-only-era feature set before manual Accept/Claim, native Reload, and upstream Orion companion controls were promoted.

## Publishing checklist

1. Merge/promote the reviewed release-prep commit to `main`; release tags must target the final `main` commit, not a feature-branch-only SHA.
2. Confirm the intended release tag does not already exist locally or on the remote, and confirm the local `main` SHA exactly matches `origin/main`.
3. Confirm canonical `src/plugin/version.ts`, legacy compatibility `version.ts`, the changelog, and this document name the intended release version. README is evergreen documentation and is not release-version metadata.
4. Require SSH-signed release commits. Confirm the latest QuestUI Compatibility workflow for the exact release target is green, including build/type-check, Stable/Canary reporters, and the maintained upstream Orion `main` coexistence job.
5. Distinguish automated compatibility evidence from live Discord runtime evidence. State exactly what was and was not manually tested.
6. Create a **signed annotated tag**, verify that its peeled commit is the intended `main` SHA, and verify the signature locally before pushing the tag.
7. Push only the tag after the target/signature checks pass; publishing the GitHub Release is a separate action.
8. Publish a normal release unless the target is intentionally designated as a prerelease.
9. When describing Orion compatibility, distinguish the minimum supported companion baseline (**v4.10.7+**) from the exact Orion version/commit used in any live test.
10. Keep QuestUI and Orion source/license boundaries separate.

Release notes must describe only behavior actually present in the target and testing that was actually performed.
