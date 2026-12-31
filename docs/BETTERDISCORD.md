# BetterDiscord desktop

QuestUI supports BetterDiscord on Discord Stable, PTB and Canary. Discord Phoenix is not supported yet. The Dashboard, seven themes, graphics presets, Quest actions, Notification Center and Event Log come from the same source as the Vencord build.

## Install

1. Download **`QuestUI.plugin.js`** from [GitHub Releases](https://github.com/Herzchens/QuestUI/releases). Keep the filename.
2. In BetterDiscord, open **Settings → BetterDiscord → Plugins → Open Plugins Folder**.
3. Move the file into that folder and enable **QuestUI**.

BetterDiscord installations can share one plugins folder. Keep backups outside it, and do not run the Vencord and BetterDiscord builds of QuestUI in the same Discord installation.

## Update

QuestUI checks GitHub releases every six hours while Discord is running. You can change the interval, set it to 0 for manual checks only, or press **Check now** in the Update Center. Prereleases are offered only if you enable them.

**Update now** downloads the release, verifies it against the maintainer's signed tag, replaces the plugin file and reloads QuestUI. It needs no Git or other tools. If it fails, your installed file is left as it was: download the release and replace the file yourself. If the message says the package was installed but the reload failed, restart Discord.

> **On v1.6.2 or earlier?** Those versions cannot install updates. Replace the file by hand once.

## Differences from the Vencord build

- Settings, ignored Quests and Event Log are stored in BetterDiscord. Nothing is imported from Vencord.
- The Event Log keeps up to 300 entries per account and has no console capture.
- Orion controls need a compatible OrionQuests companion for BetterDiscord. QuestUI does not update it.
- The Theme SDK is Vencord-only.
- Quest Home Integration depends on the components your Discord build exposes. If they cannot be found, Discord's own layout stays. Discord's page headings and promotions are not changed.
- Accept All and Claim All stay unavailable unless QuestUI can verify which Quests they apply to.
- System notifications need notification permission. Without it you get an in-app message.
- There is no global keyboard shortcut.

Discord updates can temporarily hide icons or native features. Please [report it](https://github.com/Herzchens/QuestUI/issues) if they do not come back.

## For developers

Build from a Vencord checkout with dependencies installed:

```bash
node src/userplugins/QuestUI/scripts/buildBetterDiscord.mjs dist/QuestUI.plugin.js
```

Copy only that file into BetterDiscord. The build fails if the bundle requires a Node module that BetterDiscord does not provide.

### Package verification

The signed, annotated release tag must contain a line with the lowercase SHA-256 digest of the package, two spaces and `QuestUI.plugin.js`. Attach exactly those bytes to the release; see [the release draft steps](RELEASES.md#manual-betterdiscord-draft).

The updater reads the tag from the GitHub API, verifies its SSH signature with WebCrypto against the pinned maintainer key, downloads the asset through `BdApi.Net.fetch`, and checks the name, version, digest, account and installed file before replacing it. These rules live in `src/updates/package/` and are host-independent, so another host only supplies file and network access.

QuestUI is not listed in the BetterDiscord store, which does not accept [self-updating plugins](https://docs.betterdiscord.app/plugins/publishing/guidelines).

### Testing

CI runs the built package in Chrome with simulated Discord and BetterDiscord APIs on all three hostnames, including every theme and graphics combination. It cannot cover live module discovery or Discord's authorization dialogs, so before a release check on a live client:

- icons, Nitro badge and Orb balance;
- both launcher positions, popouts and navigation;
- Accept and Claim dialogs, and opening videos and Activities;
- scrolling long lists at the same theme, quality and zoom;
- ignored Quests staying with the right account after a restart.
