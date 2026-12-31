# Changelog

## v1.6.3 - 2027-01-01

- Prepare Quest Home Integration and the Vencord Theme SDK v1 for supported status, retaining Default-only Quest Home styling and the existing trusted-local CSS contract.
- Remove unused seasonal theme placeholders. The built-in Dashboard catalogue contains seven themes.
- BetterDiscord is now fully supported on Discord Stable, PTB and Canary, with the shared native Orb eligibility rules and update-notification deduplication. Discord Phoenix is not supported yet.
- Accept OrionQuests v4.12.0 shared game-session scheduler metadata while retaining the v4.10.7 companion minimum.
- Fixed one-click updates on BetterDiscord, which could not run because BetterDiscord does not provide the Node modules the installer required. The signed tag is now verified inside Discord without Git. Earlier builds need one manual upgrade.
- Recognize account enrollment restrictions in Event Log and Notification Center without confusing them with a stopped Orion engine. Use official upstream exclusion API releases in the compatibility matrix.

## v1.6.2 - 2026-12-24

- Ultra is now a regular graphics preset across all seven Dashboard themes. Max remains the default.

- Added Christmas to the Dashboard with six graphics levels, interactive snow on Ultra and account-scoped appearance preferences.
- Updated Obsidian glass and fracture effects. Terminal Ultra now scatters and reassembles the background pixels on pointer entry.
- Added an experimental BetterDiscord PTB build from the same source as Vencord. The shared Dashboard, Quest Home components, notifications and Event Log use host-specific bindings. See [PTB limitations](docs/BETTERDISCORD.md).
- Fixed stale catalogue delivery and cleanup after partial startup. Restored safe settings defaults and isolated update subscribers.
- Preserved event metadata and account ownership across log queries, failed storage reads and clear operations. Added regression coverage for account changes, restart and rollback.

## v1.6.1 - 2026-12-13

- Restored native Quest Home layout compatibility (#40) and profile badge filtering on Discord Stable and Canary (#36).
- Fixed fallback glyphs appearing behind transparent Quest artwork in Notification Center (#38).
- Reused in-flight and recent completed Update Center preflight inspections within the current account session, avoiding redundant checks when reopening the panel (#39).
- Fixed Dashboard theme leakage into Quest Home and its shared controls and popouts (#37).
- Improved localized native Quest Home control and quest action detection on non-English Discord clients (#35).
- Added account-scoped, per-event Notification Center preferences: Notify, Silent and Disabled. Changes apply to new events only without rewriting Event Log history or changing the separate Vencord notification toggles.

## v1.6.0 - 2026-12-02

- Added experimental Ultra Quality effects to the Dashboard of all six built-in themes. If a theme's GPU layer fails or loses its WebGL context, only that layer is removed and the theme's CSS look remains; the saved Ultra selection is not changed. Ultra requires Hardware Acceleration and does not support OpenAsar; QuestUI does not detect either in advance.
- Added the Quest Home Integration preview with Custom, Farming, Minimal and Native presets, account-scoped Apply/Cancel settings and Default as the only selectable Quest Home theme.
- Added the trusted-local, CSS-only Theme SDK v1. It does not support Ultra, Quest Home or BetterDiscord.
- Improved graphics startup, resource ownership, and artwork processing; added opt-in local performance diagnostics.
- QuestUI detects Orion's proposed native Quest exclusion API (nyxxbit/discord-quest-completer#111, still open and unreleased) automatically and keeps its reactive pause fallback until then.
- Redesigned the official-release Update Center with grouped preflight checks, recheck, live installation and rollback milestones, and theme-owned scrollbars. QuestUI retains pinned SSH release verification; Orion retains official upstream release validation without claiming signature authentication.
- Added Windows, macOS and Linux native updater integration CI.
- Hardened release reporter evidence checks, background reload/update scheduling, Notification Center persistence, Event Log read backpressure, and GitHub credential redaction; added focused regression coverage.

## v1.6.0-beta3 - 2026-11-28

- Added five new built-in Dashboard themes alongside Default: **Liquid Glass**, **Obsidian**, **Sakura**, **Terminal**, and **Origami**, each with its own visual identity across the Dashboard, Event Viewer, Notification Center, Update Center, and other UI surfaces, switchable live from the palette button without restarting Discord.
- Added the **Graphics Selector** with **Light**, **Low**, **Medium**, **High**, and **Max** presets, independent **Reduced Motion** controls with system `prefers-reduced-motion` support, and a locked **Ultra** preview.
- Added **Accept All**, sharing the dynamic toolbar batch button with **Claim All**; both batch actions respect active Dashboard filters.
- Added native **Quick Open** for supported Video and Activity Quests.
- Added QuestUI and OrionQuests update notifications to the Notification Center.
- Extended **Ignore** support to **Available** Quests, updated global Resume to skip ignored Quests, blocked per-Quest Resume on ignored Quests until unignored, and added background enforcement that attempts to pause ignored Quests when they become active in Orion (using a reactive fallback until Orion supports native Quest exclusion).
- Improved batch action safety, HTTP 429 / `Retry-After` rate-limit handling, and QuestStore outcome confirmation.
- Improved Ignore persistence (fail-closed read/write handling, shared account snapshots, and 512-Quest / 32-account capacity enforcement) and account isolation.
- Hardened managed updates, checkout provenance validation, and runtime transaction handling.
- Improved Event Viewer storage compaction/validation, structured credential redaction, and diagnostic reports.
- Optimized artwork processing, LRU caching, and resource cancellation/disposal across themes.
- Fixed UI inconsistencies, lifecycle ownership issues, and async race conditions; expanded regression tests (45 test files in CI) and updated project documentation.
- Retained **OrionQuests v4.10.7+** as the minimum supported version (**v4.11.0+** recommended for full scheduler metadata and structured logging); Stable remains **v1.5.1**.

## v1.6.0-beta2 - 2026-11-24

- Refined the Dashboard layout, toolbar, Quest List, status summaries, reward filtering, and update indicators.
- Added native View Code actions for supported claimed Quest rewards.
- Introduced an account-scoped Notification Center backed by sanitized Event Log events, with Quest artwork, unread indicators, and read/clear controls.
- Redesigned Event Log controls, event details, account filtering, severity presentation, and pagination.
- Improved Claim All with individual confirmed reward notifications, partial-success preservation, account ownership checks, and a bounded 1-3 second pause between consecutive native claims.
- Unified Quest artwork and reward presentation, retained safe historical notification metadata, and corrected ambiguous Quest identity resolution.
- Distinguished submitted Quest actions from confirmed outcomes and hardened cancellation, account transitions, background Quest reload, ignored-Quest processing, update checks, and Dashboard notice lifecycles.
- Fixed a settings initialization issue that could interrupt Vencord bootstrap.
- Consolidated Default into a self-contained theme stylesheet set, removed obsolete code and redundant declarations, normalized CSS formatting, and added cross-file ownership verification.
- Expanded regression coverage and reconciled project documentation with the current runtime and theme architecture.
- Retained the legacy version metadata bridge and OrionQuests v4.10.7+ core compatibility baseline. Additional built-in themes and independent Quest Home theming remain future work.

## v1.6.0-beta1 - 2026-11-22

- Introduced the v1.6 default Dashboard redesign with a fixed floating layout, compact toolbar, split Orion Quest and QuestUI status cards, live integration bridge, clickable status summaries, and compact in-Dashboard action feedback while preserving the proven v1.5 normal Quest card geometry.
- Rebuilt Dashboard filtering and sorting around a wide Discord-style filter surface, multi-select status and Quest-type controls, single-choice reward controls, and a stepped cumulative Expired History selector for 7d, 15d, 30d, 90d, and All. Removed the near-duplicate Recommended sort mode and made Expiring Soon the default fallback.
- Added segmented task progress for achievement-style Quests while normal Quests keep the existing progress ring and expiry layout. Refined completed, expired, ignored, and themed Quest-card presentation without changing Discord's underlying Quest state.
- Redesigned Update Center around independent QuestUI and OrionQuests product rows, release dates, release-note and GitHub links, managed update actions, a fallback link to QuestUI settings, and severity-aware update attention on the Quest shortcut.
- Kept managed updater safety behavior intact, including QuestUI signed-release verification, Orion checkout inspection, Keep / Discard and update decisions, build rollback, skip, snooze, and restart flows.
- Updated Dashboard compatibility contracts for the current v1.6 renderer wording and generic settings control, and verified Vencord build/type-check, upstream Orion coexistence, and Stable/Canary Patch Reporter gates on the beta candidate.

## v1.5.1 - 2026-11-11

- Fixed #34 by restoring root `version.ts` as legacy updater compatibility metadata so managed updaters shipped before the v1.5.0 refactor can verify and install the current Stable target without a reclone.
- Kept `src/plugin/version.ts` as the canonical runtime source. The managed updater now prefers the refactored canonical path, falls back to the legacy root path for older official history, and fails closed when both paths exist but disagree.
- Accepted clean official-history checkouts that were manually recovered to the modern-only v1.5.0 layout through Git before this hotfix, while retaining the existing dirty/local-divergence protections.
- Split signed-tag verification from release-version identity validation so missing or mismatched version metadata is reported as a release mismatch instead of an invalid SSH signature.
- Added regression coverage for legacy-only, modern-only, matching bridge, mismatched metadata, missing metadata, and the v1.4.7 legacy target-verification contract.

## v1.5.0 - 2026-11-10

- Reorganized QuestUI into feature-local dashboard, Quest, notification, Event Log, Orion, update, and plugin modules while preserving the compatibility surfaces required by existing Vencord integration points.
- Hardened Orion managed updates with checkout preflight and a known-good Vencord runtime snapshot so target-build failures can restore the previous Orion checkout and runtime without requiring a second rebuild. Unsafe or changed rollback state still fails closed and preserves recovery evidence.
- Split QuestUI and OrionQuests pre-release preferences while preserving the existing QuestUI setting key, and split release-check health so a failed feed no longer erases the other product's successful timestamp, cached release state, or available update.
- Changed New Quest, Ready to Claim, and actionable Problem notification clicks to open the Quest Dashboard when a Dashboard surface is available, with Quest Home retained as the fallback.
- Replaced the old filled Filter/Sort glyphs with lighter rounded-stroke toolbar icons and added a compact gear shortcut that opens QuestUI's native Vencord plugin settings modal directly.
- Added enabled-by-default background Quest-list refresh. It uses Discord's existing native current-Quest fetch path without requiring the Dashboard to be open, defaults to 5 hours, and supports 10m, 20m, 30m, 1h, 2h, 4h, 5h, 12h, and 24h intervals. Newly discovered Quests continue through the existing notification observer.
- Normalized repository text to ASCII hyphens instead of en/em dashes and added a CI contract that rejects their reintroduction in tracked text files.
- Maintainer live Discord/Vencord smoke validation passed on the final beta candidate before Stable promotion. Automated validation covers the full logic suite, background Quest reload scheduling, both managed updater integration suites, Vencord build/type-check, upstream Orion coexistence, and Stable/Canary Patch Reporter gates.

## v1.4.7 - 2026-11-06

- Fixed #32 by restoring the optional Quest top-bar shortcut on current Discord Stable and Canary. The patch now locates Discord's actual window-chrome module through the `"data-window-chrome"` marker and matches the exact `leading/title/trailing/windowKey/className/growLeading` header shape instead of the generic `let{leading` function shape.
- Hardened the Stable and Canary Patch Reporter gate so a QuestUI top-bar patch only passes when the selected module has both the window-chrome marker and the expected header shape. This catches the v1.4.6 false-positive case where the patch applied successfully to an unrelated modal action-bar module.
- Changed the managed QuestUI updater so any clean checkout from the official `Herzchens/QuestUI` origin is trusted when its current HEAD is an ancestor of a freshly fetched official `main`. Updates still land only on the exact commit of a pinned-key, SSH-signed annotated release tag, and the target must be forward from the current checkout and part of official `main`.
- Added managed-checkout preflight to Update Center before enabling `Update now`, added Orion devbuild-style nested checkout coverage, accepted Git worktrees without requiring a physical `.git` directory, and revalidated origin, HEAD, worktree, source ref, and signed target ref immediately before checkout mutation. Update diagnostics now include source provenance and the fetched official-main commit.
- Hardened the failure path reported in #33: QuestUI now snapshots the current known-good Vencord `dist` before checkout mutation and restores that snapshot directly if the target build fails, instead of retrying the same build during rollback. Copied diagnostic reports now include the updater execution trace and native build diagnostic so the original environment/filesystem failure remains visible.
- Verified the full QuestUI logic suite, managed updater integration suite, Vencord build/type-check, upstream Orion coexistence, and semantic Stable/Canary Patch Reporter gates.

## v1.4.6 - 2026-11-05

- Restored the optional top-bar Quest shortcut on current Discord Canary after the previous `.PlatformTypes.WEB` module anchor disappeared.
- Replaced that brittle platform-enum anchor with the header function shape QuestUI actually patches, keeping the existing injection behavior unchanged while matching both current Stable and Canary builds.
- Refreshed the README Dashboard screenshot to the current Stable QuestUI interface.
- Verified build/type-check, upstream Orion coexistence, and both Stable and Canary patch reporters. No new live Discord mutation path is claimed for this compatibility/documentation release.

## v1.4.5 - 2026-10-30

- Fixed #30: restored Quest reward claiming after Discord refactored the native claim action so the public export is now a per-Quest de-duplication wrapper while the marker-bearing implementation remains private inside the same webpack module.
- Kept compatibility with both the previous directly exported claim implementation and the newer wrapper layout without bypassing Discord's de-duplication behavior.
- Updated Vencord compatibility CI to the current `pnpm test:ts` command and updated the reporter guard/self-test to track the new `mapMangledModule` claim resolver.
- Validated the repaired Claim Reward path manually on the current Discord Stable desktop client; the reward claim completed successfully. Build/type-check, upstream Orion coexistence, and Stable/Canary reporter checks also passed.

## v1.4.4 - 2026-10-21

- Updated QuestUI to Vencord's new object-form `showToast({ ... })` API across Quest actions, Claim All, Orion controls, Reload, Update Center, and Event Log. Failure toasts now use Vencord's `critical` variant.
- Added CI compatibility guards that reject the removed `Toasts.Type.*` surface and legacy positional `showToast(message, type, options)` calls.
- Implemented #28: the Dashboard Orb balance is now an accessible shortcut to Discord Shop. Clicking it closes the Quest Dashboard before navigating to `/shop`, while keeping Discord's VirtualCurrencyStore authoritative for the displayed balance.

## v1.4.3 - 2026-10-10

- Fixed #26: successful Quest reward claims could be incorrectly recorded as failed after Vencord removed the old `Toasts.Type.*` API. QuestUI now uses Vencord's current string toast types across Quest actions, Claim All, Orion controls, Reload, Update Center, and Event Log.
- Prevented duplicate Orion Problems notifications when a request-layer `network.failed` event is followed by the owning terminal task event for the same failure. Both structured events remain available in Event Log for diagnostics.
- Added a compatibility guard that rejects obsolete `Toasts.Type.*` usage during CI.
- Existing historical Event Log rows are retained and are not migrated or rewritten automatically; users can clear Event Log manually if they no longer want older diagnostic history.

## v1.4.2 - 2026-09-22

- Changed OrionQuests one-click updates so QuestUI owns the native Git/rebuild workflow instead of requiring an experimental `updateOrionRelease` API from Orion. The updater accepts one official-origin `main` checkout, validates the selected release tag/version against current upstream `main`, preserves the upstream-rewrite recovery case, and updates clean history non-destructively. Dirty or locally divergent `main` now prompts **Keep** or **Discard & update**; Discard revalidates HEAD/upstream/target plus a content-aware local-work fingerprint before reset/clean, while Keep leaves all local work untouched. Vencord rebuilds after update and rolls back the previous commit on target-build failure.
- Expanded managed QuestUI/Orion Event Log audit rows with the selected update strategy, exact version/commit transition, execution phase, sanitized command-oriented trace, build command, rollback path, and native failure diagnostics so successful and failed updates can be reconstructed from **View details**.
- Fixed live Event Log refreshes blanking and repopulating the list whenever a new event arrived. A notification for the current query now refreshes the first page in place; full clearing/loading reset remains reserved for an actual query/filter/sort/account change.
- Reworked Dashboard update status into a compact combined status surface immediately after the QuestUI version chip. The current state now reads **You are up to date**, while update/error/checking states keep explicit state-specific copy without stretching the surface across unused header space. The Update Center uses the same release wording and shows a manual-check warning after the last successful check when scheduled update checks are disabled.
- Added a real-Git Orion updater regression suite and native-bundle assertions alongside the existing signed QuestUI updater coverage.

## v1.4.1 - 2026-09-21

- Added an always-visible header **Claim All N** control for non-ignored Ready rewards. It is disabled at `N = 0` and enabled from one Ready reward onward. One explicit click authorizes a fixed same-account snapshot, claims strictly one at a time through Discord's verified native claim path, advances only after QuestStore confirmation, disables per-card Claim buttons during the batch, and stops without retry on CAPTCHA/verification, account changes, changed Quest state, native failure, or ambiguous submission.

- Added **Notifications • New Quest Available**, enabled by default, using a same-account QuestStore baseline so startup/account hydration and Ignore/Unignore cannot synthesize a backlog alert.
- Changed Ignore lifecycle so Discord **Expired** state immediately ends the local Ignore effect; stale account-scoped ignored IDs are pruned best-effort on Quest/account changes and a periodic expiry sweep.
- Reworked Orb reward presentation around Discord's native Quest multiplier eligibility. QuestUI now distinguishes native `NITRO` and `XBOX_GAME_PASS` sources, restores the Nitro badge for Nitro, shows an **Xbox+** badge with the Xbox brand mark for Game Pass, mirrors Discord's Nitro precedence when both are present, and displays `premiumOrbQuantity` only for accounts Discord says receive the boost. The local Nitro-only `×1.2` calculation is gone.
- Added the v1.4.1 Update Center with discrete `0 / 3h / 6h / 12h / 24h / 3d / 7d` checks, stable/prerelease policy, optional Orion checks, compact settings status, a Dashboard manual Check/Update entry point, and fail-closed managed updater paths.

## v1.4.0 - 2026-09-15

- Added account-scoped **Ignore / Unignore** for enrolled In-Progress Quests, including persisted per-account ignored IDs, a separate **Ignored** catalogue/filter, a dedicated Ignored summary count, and exclusion from the normal Dashboard, shortcut attention, Detailed Status, Quest Home counters, and QuestUI notification attention paths. Ignored Quests keep their real Discord status/progress and no longer inflate **Hidden**. Closes #15.
- Added exact-ID Orion safety for Ignore: when a compatible Orion companion explicitly reports that exact Quest as active (`running` / `queued`, or scheduler `running` / `waiting`), QuestUI pauses that Quest before persisting Ignore. A failed Pause blocks Ignore only while Orion still reports the Quest active; Ignore never performs a global Stop, and Unignore never auto-resumes or starts Orion.
- Hardened Ignore persistence against account-switch and write-failure races. Writes remain scoped to the account that clicked, failed writes re-read persisted state instead of leaving false optimistic state, the write chain recovers after an error, and defensive bounds retain the newest requested Ignore while evicting the oldest stored entry/account when necessary.
- Replaced the text-heavy Ignore/Unignore action with compact eye-off / eye icons, added explicit accessible labels, and visually separated the **Ignored** summary/card treatment from the muted **Hidden** state.
- Added independently configurable **Notifications • Ready to Claim** and **Notifications • Problems**, both enabled by default. Ready-to-Claim notifications require an observed same-account Discord `In Progress → Ready to Claim` transition and never replay startup/hydration/backlog state. Problems are sourced from sanitized Event Log rows, where errors and explicitly terminal warnings are actionable while normal retry/fallback/recovery warnings remain silent. Closes #16.
- Routed notifications through Vencord's Notifications API so delivery follows the user's Vencord/native desktop notification settings and normal notifications remain available in Vencord's Notification Log. Completion notifications open Quest Home; ignored Quests do not generate QuestUI completion/problem attention while ignored.
- Added short-lived problem deduplication, account-reset baselines, and delayed Event Log scans/rechecks so asynchronous desktop persistence does not silently lose a newly actionable notification.
- Expanded pure regression and compatibility coverage for ignored-Quest normalization/bounds, Orion active-state Pause decisions, completion-transition eligibility, problem severity/deduplication, build/type-check, upstream Orion `main` coexistence, and Stable/Canary reporters.

## v1.3.0 - 2026-09-11

- Promoted **Event Log** to a supported QuestUI surface and removed the old preview badge, tooltip, accessibility wording, and stale preview-only styling/documentation.
- Added optional Orion structured-event ingestion through `subscribeEvents()`. Structured code/category/level/failure fields own semantics; the human message remains detail, and recognized console output stays available as a sanitized fallback with short-lived reconciliation to avoid duplicate structured/console twins.
- Added optional live **Orion Scheduler** metadata through `getSchedulerSnapshot()` and `subscribeSchedulerState()`, including game/video lane limits, running/waiting counts, and current per-Quest batch state. The panel remains explicitly unordered and never invents queue position.
- Made Event Log history account-aware. New records capture the Discord account at event creation time; pre-account rows remain visible as clearly marked **LEGACY** history rather than being guessed as belonging to the current account, and account-change diagnostics can show the switched-to username beneath their timestamp.
- Reworked large-log browsing around stable snapshot/cursor pagination in pages of 250 events plus QuestUI-owned windowed rendering. Regression coverage traverses 10,538 events in both Newest and Oldest order with no missing or duplicate IDs.
- Hardened Event Log persistence so malformed historical JSON objects are rejected at the storage boundary instead of reaching sort/render code and crashing the Viewer.
- Added bottom-triggered delayed pagination instead of a spam-clickable load-more button, query-generation guards for search/filter/sort/account changes, and timer cleanup so stale live-refresh work cannot reset a newer query.
- Added a dynamic storage meter for the 10 MiB hard limit / ~5 MiB compaction target, an in-search matching counter, semantic `blocked` highlighting, whole-row category color, stronger account-change color, and a 5→1 confirmation countdown for **Clear log**.
- Kept Orion **v4.10.7+** as the hard core-control baseline. Structured Event Log events and scheduler metadata remain additive, independently detected capabilities rather than a silent minimum-version increase.
- Expanded compatibility coverage for structured Orion events, scheduler metadata, Event Log account isolation, persistence validation, complete pagination, and windowing while retaining Vencord build/type-check, upstream Orion `main` coexistence, and Stable/Canary reporter gates.

## v1.2.1 - 2026-09-10

- Fixed #14: Orion-owned timed Quest cards no longer keep showing Discord's active-desktop optimistic progress after Orion publishes the Quest as queued, paused, or stopped. QuestUI falls back to persisted QuestStore task progress for that inactive Orion-owned work while Orion-running and unrelated Quests retain Discord-native progress behavior.
- Refined connected Orion runtime status to distinguish **Orion Quest Running** from **Orion Quest Idle**; the idle status dot is muted and no longer uses the active connected pulse.

## v1.2.0 - 2026-09-07

- Expanded the Quest Dashboard for the wider v1.2 layout, added the compact Home action, persistent Sort and Filter controls, stable hover hitboxes, and a six-item one-line summary that always shows **Available**, **Ready**, **In Progress**, **Claimed**, **Expired**, and the live **Hidden** count, including zero values.
- Added Dashboard sorting by **Recommended**, **Expiring Soon**, **Highest Orb Reward**, **Shortest Required Time**, **Longest Required Time**, and name A→Z / Z→A. Accepted active Quests (In Progress and Ready) remain pinned above available/history cards regardless of the selected sort mode. Timed sorts compare normalized required seconds and do not treat achievement/count targets as durations.
- Reworked expired-history handling: Quest expiry text now remains visible whenever Discord provides a valid expiry, while the **Expired Age** filter controls which expired cards are shown with 7d, 15d, 30d, 90d, All, and custom-day choices. The recommended filter keeps the 15-day history default.
- Added the current native **Orb balance** to the Dashboard metadata row without polling, optimistic increments, or reward summation; zero remains a real visible balance and Discord's VirtualCurrencyStore remains authoritative.
- Added Orion Quest and QuestUI runtime version metadata with separate Stable / prerelease / unknown channel styling, plus explicit Orion health states. Known Orion versions below **v4.10.7** remain hard-incompatible; compatible older builds continue using available legacy surfaces when newer optional capabilities are absent.
- Added the initial persistent **Event Log** surface for QuestUI and Orion diagnostics. It stores one sanitized `events.jsonl` file, caps it at 10 MiB, compacts old history back to about 5 MiB, groups events by day, supports Search plus Source / Level / Category filters and Newest / Oldest / Errors-first sorting, and provides per-event **View details**.
- Added semantic Orion console classification for runtime cycles, task/enrollment/claim lifecycle, heartbeat/network retries, achievement/bypass fallback, startup/system and patcher diagnostics. The Viewer highlights meaningful status tokens without treating every transient failure/retry as terminal.
- Added one-click sanitized diagnostic reports from warning/error events and detail view, including relevant Quest/error context plus QuestUI, Orion, Discord channel/client, Vencord, platform and runtime information. The Event Log console adapter only captures recognized QuestUI/Orion output and preserves normal DevTools logging.
- Unified Event Log scrolling with the Dashboard's canonical Electron/WebKit scrollbar implementation, including identical thumb states and complete scrollbar-arrow suppression.
- Expanded compatibility coverage with Orb, Dashboard sort, Event Log and version-channel logic tests while retaining Vencord build/type-check, upstream Orion `main` coexistence, and Stable/Canary reporter gates.

## v1.1.2 - 2026-09-06

- Fixed #11's remaining intermittent missed-click behavior by separating shortcut refreshes from the Dashboard's 250ms live-progress clock. The top-bar/settings-bar shortcuts and Quest Home counters now use a store-driven `shortcut` snapshot mode that suppresses progress-only/no-op updates and keeps a one-minute fallback for time-based expiry, while Dashboard/Orion live consumers retain the high-frequency source. The controlled Header Bar Popout ownership from the first fix remains in place.
- Removed the deprecated duplicate OrionQuests `v4.10.7` CI leg and kept the upstream `main` coexistence build/type-check as the maintained companion integration gate.

## v1.1.1 - 2026-09-05

- Hardened Quest shortcut button resolution against the September 2026 Discord header-bar regression reported in #9 by replacing the broad `badgePosition` / `icon` component lookup with the same `HEADER_BAR_BADGE_BOTTOM` + `position:"bottom"` header-button identity currently used by Vencord Toolbox, and synchronized reporter coverage with the new finder.

## v1.1.0 - 2026-09-01

- Added explicit manual **Accept Quest** and **Claim Reward** actions to Dashboard cards, with fresh QuestStore validation, account-scoped duplicate guards, enrollment-block handling, and visible success/failure feedback.
- Added Discord-native enrollment through the client's verified Quest enroll action. The native path owns Discord's duplicate guard, attribution/sealed metadata, Flux/QuestStore updates, and CAPTCHA result instead of QuestUI rebuilding the enroll request.
- Added Discord-native reward claiming through the client's verified claim action and defensive reward-modal target rules. In-game rewards fail closed unless Discord supplies exactly one unambiguous configured platform; malformed/unknown/ambiguous reward data is never guessed.
- Hardened manual actions against account-switch races by checking account identity on QuestStore updates and at the confirmation timeout boundary, and by scoping submitted UI state to the account that made the request.
- Added fail-closed handling for malformed present Quest start/expiry/reward-expiry/enrollment-block timestamps plus bounded duplicate protection for successful or transport-ambiguous submissions not yet reflected in QuestStore.
- Added challenge-safe action handling: QuestUI does not bypass Discord verification, CAPTCHA, age checks, or account safety and never auto-retries failed manual actions.
- Expanded **Dashboard • Orion Integration** for the upstream Orion pause/resume companion surface. QuestUI validates the exact registered Orion command and companion object, re-reads Orion's live engine/task snapshot instead of maintaining a mirror, and delegates engine/global/per-Quest mutations back to Orion's own lifecycle-safe paths.
- Added fixed global header controls in the order **Smart Start/Pause/Resume → Stop → Reload → Filter**. Start and Resume share the exact Play icon, Pause uses a real yellow pause glyph, Stop remains engine shutdown, and both engine controls are disabled once Discord has no Available or In-Progress Quest left.
- Added compact per-Quest Orion controls in the former Accept action slot after enrollment: engine-wide Start while Orion is stopped, exact-ID Pause for RUNNING/QUEUE tasks, and exact-ID Resume for PAUSED tasks. Completion removes the control and exposes Claim Reward normally.
- Changed manual action pending copy from **Working…** to **Processing…** and auto-start Orion only after Discord confirms an explicit QuestUI enrollment in QuestStore.
- Refined the Dashboard heading to **Quest Dashboard** with Discord's native Quest icon, a premium-aware colored Nitro tag, a stronger seamless right-to-left title sweep, and a lower single-line status summary. The summary now always includes a blue **Claimed** count even when Claimed cards are filtered out.
- Refined timed Quest progress copy to `mm:ss / mm:ss`; only the current elapsed value receives completion-stage color while the task label, separator, and target stay neutral. Dashboard expiry copy is hidden when the expiry is more than 15 days away (or more than 15 days in the past).
- Refined the Nitro tag surface to remove the stray colored edge while preserving native Nitro badge artwork when Discord profile data provides it.
- Refined Reload to reuse the Filter button's theme-safe visual skin while keeping its glyph explicitly readable on dark/light themes and during the disabled pending state. Its native request starts immediately, the icon completes at least three full rotations, and it always stops on a rotation boundary instead of snapping from a partial turn.
- Kept Accept/Claim, Orion-control, auto-start failure, and Reload results on Vencord's native toast API rather than a Dashboard-owned feedback surface.
- Reduced the Detailed Status numeric badge to a compact 12px indicator and removed its dark frame so it stays visually subordinate to the 20px Quest icon on custom backgrounds.
- Added pure tests for native enroll result classification, manual-action runtime/listener safety, Orion command/companion validation, Orion global/per-Quest state derivation, and Reload rotation boundaries, plus combined Vencord build/type-check coverage with upstream Orion.
- Added Stable/Canary reporter coverage for the verified native Enroll, Claim, and current-Quest Reload finders.
- Updated project boundaries, contributor guidance, and user documentation for manual Quest actions, Orion Pause/Resume/per-Quest controls, native Quest-list refresh, Dashboard/Nitro/Reload polish, and Vencord-native action feedback.
- Promoted the upstream Orion companion integration to Stable after a live pass with QuestUI `5f11470` + OrionQuests `v4.10.8` on Discord Canary: both plugins built and type-checked cleanly, an already-open Dashboard tracked external `/orion` Start/Pause/Resume/Stop transitions and scheduler growth, and a real video Quest progressed from 0% to 26% with no QuestUI or Orion errors.
- Documented the upgrade caveat that **Dashboard • Mode** defaults to enabled only when no persisted setting overrides it; users who previously stored `false` keep that value and may need to enable Dashboard Mode manually after upgrading.

## v1.0.1

- Added optional Dashboard Mode with a live mini Quest dashboard, progress rings, rewards, expiry information, filtering, and an always-visible link to Discord Quest Home.
- Added Dashboard filters for Quest status, Orb/non-Orb rewards, and Play/Stream/Video/Activity/unknown task types.
- Added optional Detailed Status numeric badges with configurable filtering and priority: In Progress, Ready to Claim, then Available.
- Added shared live QuestStore synchronization so buttons, tooltips, Quest Home counters, and an already-open Dashboard update together from Discord's local Quest state.
- Changed Dashboard progress rings to use Discord's native Quest-card `completedRatio` and `completedRatioDisplay` selector, including Discord's own optimistic/desktop progress state and percent rounding, instead of maintaining a separate QuestUI progress clock.
- Changed multi-option Quest task selection to use Discord's native task-details selector before the local compatibility fallback, keeping the secondary current/target text aligned with the task Discord selected.
- Added Discord-provided Quest artwork with task-type micro badges to Dashboard cards, and reused Discord's own themed Orb component for Orb rewards.
- Fixed Quest artwork loading by resolving Discord Quest asset keys through Discord's native themed Quest asset helper instead of treating asset keys as direct image URLs.
- Changed Dashboard filters into a floating Discord/Vencord popout with a persistent active-state badge, Recommended preset, and Clear all action.
- Replaced the custom Dashboard empty-state drawing with Discord's native Quest icon.
- Refined the Dashboard Filter button with theme-safe brand-tinted borders/shadows and strengthened native scrollbar-arrow suppression.
- Fixed Windows/Electron Dashboard scrollbar arrows by leaving `scrollbar-width`/`scrollbar-color` on their automatic path and letting QuestUI's WebKit scrollbar styling own the controls.
- Fixed the Dashboard scrollbar thumb becoming visually transparent while hovered or dragged by owning normal, hover, and active thumb states in the final scrollbar stylesheet.
- Displayed the eligible Nitro 1.2x Orb Quest multiplier directly in Dashboard reward amounts while keeping Nitro Basic, fractional/credit-only Nitro, and older pre-multiplier Quests at their base Orb reward.
- Fixed eligible full Nitro accounts being missed when `premiumState.subscriptionId` was not hydrated in `UserStore`; Nitro eligibility no longer depends on that optional field.
- Clarified settings dependencies: Quest Home Counters remain fully independent, while Dashboard Mode and Detailed Status are visibly locked when both QuestUI shortcut buttons are disabled.
- Clarified settings hierarchy with explicit parent-prefixed labels for Dashboard and Detailed Status options.
- Refined Dashboard card layout with two-line Quest titles, expiry urgency colors below the progress ring, Orb reward tiers, and more reliable scrollbar-arrow suppression.
- Reorganized plugin settings so Dashboard filters live in the Dashboard filter panel, Detailed Status children are conditional, and disabled feature groups no longer flood the settings modal.
- Refined Dashboard Quest cards, progress state rings, custom scrolling, opaque surfaces, rich status tooltip, arrow alignment, Detailed Status badge placement, and the filtered empty state.
- Added defensive normalization for legacy and `taskConfigV2` Quest task/progress shapes, including Map-backed progress and Orb reward metadata.
- Added filtered empty states, hidden-Quest visibility, expiry urgency, and status/expiry sorting in Dashboard Mode.
- Changed the shortcut attention priority to In Progress, then Ready to Claim, then Available.
- Fixed the settings-bar Quest button losing its class, tooltip, and accessible name.
- Removed the unnecessary settings-bar wrapper and its fragile Discord webpack lookup.
- Documented the webpack lookup coverage requirement in the compatibility reporter.
- Replaced the ambiguous quest store lookup with the exact Discord Flux store lookup.
- Removed the hardcoded settings-panel CSS module key.
- Added periodic quest status refresh for time-based expiry changes.
- Added scheduled Vencord build, type-check, and patch-reporter checks.
- Added UserpluginInstaller and Orion devbuild installation instructions.

## 1.0.0

- Fixed the top-bar button not navigating to Quest Home.
- Switched navigation to Vencord `NavigationRouter.transitionTo("/quest-home")`.
- Broadened status-dot CSS selectors for current Discord builds.
- Tooltip now reports all attention states rather than only the highest-priority one.
