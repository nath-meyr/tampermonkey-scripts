# Tampermonkey scripts

One folder per tool: `<tool>/<tool>.user.js` plus `<tool>/README.md` (what it does, how to configure, version history). The `.user.js` suffix makes Tampermonkey offer the install. The root README is only an index: one row per tool with its install link.

## Documenting a script

Every tool's README says, in French, for the colleagues who install it:

- **What it does**: one sentence on the page it runs on and the problem it solves, then one bullet per feature.
- **How to use it**: where the UI appears and what each control does.
- **How to configure it**, if it has settings, and where they are stored.
- **A screenshot** (`<tool>/screenshot.png`) of the tool at work, taken on a public page: the repo is public, so never capture a private repository, a name or an avatar.
- **Version history**: one row per `@version`, mirrored in `<tool>/CHANGELOG.json`.

Add a row for the tool in the root README's table. When a change adds, removes or changes a feature, update the README in the same commit, and retake the screenshot if the UI changed.

## Changing a script

- Always bump `@version` in the header. Tampermonkey only updates when the version is higher.
- Versions follow the calendar: `YYYY.MM.N`, where `N` counts the releases of that script in that month, starting at 1 (`2026.12.1`, `2026.12.2`, then `2027.1.1` in January). No leading zero on the month. Each script counts on its own. Never go back to a lower number: installs would stop updating.
- Keep `@updateURL` and `@downloadURL` on `https://raw.githubusercontent.com/nath-meyr/tampermonkey-scripts/main/<tool>/<tool>.user.js`.
- Add a row to the tool's version history in its README, and the same release at the top of `<tool>/CHANGELOG.json`.
- Check syntax with `node --check <file>` before committing.
- UI text in the scripts is French. Build DOM with the local `h()` helper, never `innerHTML` (GitHub's CSP and Trusted Types).

## Changelog

Each tool has `<tool>/CHANGELOG.json`, newest release first, so a script can one day fetch it from `https://raw.githubusercontent.com/nath-meyr/tampermonkey-scripts/main/<tool>/CHANGELOG.json` and show what changed since the installed version:

```json
{ "tool": "<tool>", "releases": [ { "version": "2026.12.2", "date": "2026-12-14", "changes": ["Phrase courte en français, pour les utilisateurs"] } ] }
```

`version` matches `@version` exactly. `date` is the release day (`YYYY-MM-DD`), `null` only for old releases whose date is unknown. Write `changes` for the colleagues who use the tool, one change per item, without internal details. Keep it valid JSON.

## Moving a script

Installed copies fetch updates from the `@updateURL` they were installed with. Never move or rename a published `.user.js` without leaving a copy at the old path whose header points to the new URL, or those installs stop updating silently.

## Branch rules

`main` is protected by a ruleset: no direct push, no force-push, no deletion, changes land through a pull request with one approval. The repository admin can bypass it.

## Legacy redirect (do not edit)

Gist `29c894e3ec1eec3aa1e5d54c1789f62d` holds v4.4, whose `@updateURL` points at `pr-review-filter/pr-review-filter.user.js`. It only moves old gist installs over to this repo.

Secret gist `222dc66c791c79b551fca2b96b29e125` holds github-tracking v1.0.1, whose `@updateURL` points at `github-tracking/github-tracking.user.js`. Same role.
