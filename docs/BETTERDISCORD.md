# BetterDiscord desktop (acceptance build)

This desktop acceptance build accepts `discord.com`, `ptb.discord.com` and `canary.discord.com`. Live validation on each channel is required before official support. The plugin directory may be shared by BetterDiscord installations. Keep a backup outside the plugins folder and do not run both QuestUI builds in the same Discord installation.

Automated tests exercise the generated package with simulated Discord and BetterDiscord bindings in Chromium. They cover 42 Dashboard theme and graphics combinations, account switching, native-style settings, refresh, reward display, restart and startup rollback. Live Discord discovery, authorization dialogs and signed package replacement still require separate verification. No public package or store listing is assumed.

When a published release includes `QuestUI.plugin.js`, follow the [installation instructions](../README.md#-installation). Maintainers can [prepare a draft](RELEASES.md#manual-betterdiscord-draft) with the tested file. A draft is not a public download.

To build from source, run this from the Vencord checkout with dependencies installed.

    node src/userplugins/QuestUI/scripts/buildBetterDiscord.mjs dist/QuestUI.plugin.js

Copy only the plugin file to the BetterDiscord plugin directory on the test installation. Do not install the source patch for runtime testing.

## Shared Dashboard

The BetterDiscord entry mounts QuestDashboardShell and QuestDashboard. Those components own the header, status strip, summary, hidden view, filtering, sorting, scene ordering, card list and Orb balance. Update Center, Orion status, the reload button, Event Log, Notification Center and its preferences use the same source components as Vencord. The package build verifies that shared UI modules contributed code. The adapter supplies a store snapshot, React bindings and rendering lifecycle. The top launcher aligns the right edge below its button. The settings bar launcher aligns the left edge above its button. Escape and outside clicks dismiss the surface. The launcher shortcuts follow Dashboard Mode. There is no global keyboard shortcut.

Discord component discovery uses the Vencord signatures for the header button, Quest icon, Orb icon and profile badge utilities. If unavailable, the launcher can fall back to a text button, icons can be absent and Nitro uses the shared fallback. The shared balance service requests missing balance data through Discord’s native action. The adapter requests the current user’s missing Nitro profile through the native profile action. Availability depends on native module discovery in the installed Discord build. Store listeners are released on unmount.

## Limits

The shared QuestCardActions, QuickOpenTitle and bulk controls can invoke Discord actions after a user click. Verify enrollment, reward dialogs, claim and video/activity opening on the target channel before relying on them. Manual Ignore is stored locally by account in BetterDiscord Data. Theme and quality are stored per account with a legacy fallback. Dashboard filters, sort and launcher settings remain installation-wide. No Vencord data is imported. The host Settings page uses shared shortcut and prerelease definitions and the original update status control. Refresh uses the native Discord reload action. Search is confined to Event Log. The adapter resolves the same completion hook by signature. The shared Quest Home layout and tile decorators depend on Discord exporting the matching components. If discovery fails, the native layout remains. Category rendering needs native results. Batch actions require verified native scope. The adapter does not rewrite private Discord functions for heading and promotion changes. Orion controls depend on a compatible enabled BetterDiscord companion. Structured companion events are supported. Separate Orion updates and console capture are not included. Counters use the shared four-status renderer on Quest Home links and recover after link content or href changes. The launcher uses the same 20px icon and 12px detailed count styling as Vencord. Detailed Status supports the shared priority order and custom status, task and reward filters. Native notifications require existing browser permission and otherwise fall back to a toast. The native BetterDiscord settings panel reuses shared option descriptions, the update control and background refresh scheduler. The status strip displays the latest check. The notification feed is limited to eligible local events.

## Update Center and Event Log

Use Check now to query the latest 100 public GitHub releases of Herzchens/QuestUI, including previews when enabled in settings. Only releases with an uploaded QuestUI.plugin.js asset qualify. The default check interval is six hours while running. Package checks use the release API and do not pull or build source. Select 0 for manual checks. A successful check with no eligible newer package is current, even if GitHub only has source releases.

### Private package installation

Update now uses the shared SSH tag verifier against the official QuestUI repository in a temporary bare Git directory. It never checks out Stable, runs a Vencord build or changes the Vencord working tree. The signed, annotated release tag must contain a separate line with the lower-case SHA-256 digest, two spaces and QuestUI.plugin.js. Upload that same prebuilt file as the release asset. The name, version, digest, account and installed bytes must still match before replacement. A verified package is staged on the same filesystem and renamed over QuestUI.plugin.js, then the host is asked to reload it.

This acceptance build depends on desktop Node APIs, Git, SSH verification and network access. If unavailable use the release link and replace the plugin manually. Package checks and the shared tag verifier have been tested separately. No live signed release was installed. This private build is not suitable for BetterDiscord store submission. See https://docs.betterdiscord.app/plugins/publishing/guidelines.

Event Log uses the shared viewer, filtering, pagination, report and details UI. BetterDiscord Data keeps up to 300 events per account for store unavailability, refresh requests, Ignore changes and update checks. Open Event Log folder opens the BetterDiscord plugins directory containing QuestUI.config.json or displays its location if opening is unavailable. Clear removes only the current account’s records. A storage failure must not report a successful clear. No Vencord history is imported.

## Verification

CI uses simulated BetterDiscord and Discord components. The packaged browser suite runs the full PTB fixture and launcher, Dashboard and teardown smoke tests on Stable and Canary hostnames. Check native icons, Nitro, balance, theme popouts, both launcher placements, actual navigation and long-list performance on each live client. Compare between clients with the same theme, quality, zoom and filters. Restart and verify ignored items remain scoped to the right account.
