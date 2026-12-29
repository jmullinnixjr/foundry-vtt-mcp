# Agent instructions: James's fork of foundry-vtt-mcp

This is James's fork of `adambdooley/foundry-vtt-mcp`. It carries custom features on top of upstream (prototype-token updates, `upload-asset`, `create-scene` with a `maps` destination). Keep them when syncing with upstream.

## How James runs this (read before answering any bridge question)

- **Foundry is hosted on The Forge (cloud).** World: Silver Dragon (dnd5e, Foundry v14). James is the GM. Foundry is never installed on the Mac mini, PC or phone, and there is no local Foundry data folder to look for.
- **The Mac mini runs only the MCP bridge backend**, from `~/Projects/DnD-OS/foundry-vtt-mcp` on branch `master`, as the LaunchAgent `com.jmullinnix.foundry-mcp-backend` (ports 31414 local, 31415, 31416). Logs: `~/Library/Logs/foundry-mcp/`.
- **The Forge game tab in a browser on the mini connects to the backend** over WebRTC (31416). It must be open for any Foundry tool to work.
- Uploaded files come back as `assets.forge-vtt.com` URLs. They work as actor, token and scene image paths.

## Updating

- **Server change:** on the mini, `git pull`, `npm ci`, `npm run build`, then `launchctl kickstart -k gui/$(id -u)/com.jmullinnix.foundry-mcp-backend`. Reload the Forge tab afterwards. A Claude or Codex session that started before the restart keeps the old tool list; start a fresh one.
- **Module change (`packages/foundry-module`):** build, then zip `module.json dist lang styles templates scripts` from `packages/foundry-module`. James uploads the zip to Forge by hand. That is his preferred method.
- **Never use Foundry's "Update" button for this module.** `module.json`'s manifest and download URLs point at upstream, so an update replaces the fork's build and drops its features.

## Syncing with upstream

Merge `upstream/master` into a `claude/<topic>` branch, keep both sides in conflicts, run `npm run build` and `npm test`, and open a PR into `master` for James to merge.

## Keeping docs current

- **One home per fact.** This file covers how James runs the fork. Link to it from elsewhere instead of copying it.
- **Docs are part of done.** A pull request that changes how the bridge runs or updates also fixes this file, and the vault's `System/Setup/foundry-bridge.md` through a matching pull request there. If nothing needs changing, write "Docs: none needed" in the description.
