# Tampermonkey scripts

One userscript per file at the repo root, named `<name>.user.js` (the `.user.js` suffix makes Tampermonkey offer the install).

## Changing a script

- Always bump `@version` in the header. Tampermonkey only updates when the version is higher.
- Keep `@updateURL` and `@downloadURL` on `https://raw.githubusercontent.com/nath-meyr/tampermonkey-scripts/main/<file>`.
- Check syntax with `node --check <file>` before committing.
- UI text in the scripts is French. Build DOM with the local `h()` helper, never `innerHTML` (GitHub's CSP and Trusted Types).
- A new script gets a row in the README table with its install link.

## Branch rules

`main` is protected by a ruleset: no direct push, no force-push, no deletion, changes land through a pull request with one approval. The repository admin can bypass it.

## Legacy

`pr-review-filter.user.js` was first published in gist `29c894e3ec1eec3aa1e5d54c1789f62d`. That gist's last version only redirects updates here; do not edit it again.
