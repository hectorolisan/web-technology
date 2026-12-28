# AGENTS.md

This file provides guidance to coding agents when working with code in this repository.

## Project

**Web Technology** is a Manifest V3 extension for Chrome and Brave: it detects the technologies of each page, with their
versions, and shows them by category. Vite + TypeScript + Tailwind CSS 4, no framework, no runtime dependencies. All
visible content is in Spanish. Licensed under GPL-3.0 because it ships the fingerprints of `enthec/webappanalyzer`.

## Commands

pnpm is the package manager (`pnpm-lock.yaml` is committed; npm/bun also work).

- `pnpm dev` — serves the popup as a normal page at localhost:5173 (layout only, there is no `chrome` API there)
- `pnpm build` — type-check + unpacked extension in `./dist` (load it from `chrome://extensions`)
- `pnpm lint` — Oxlint
- `pnpm format` / `pnpm format:check` — Prettier
- `pnpm test` — Vitest, node environment by default; DOM tests opt into jsdom with `// @vitest-environment jsdom`
- `pnpm sync` — downloads webappanalyzer and regenerates `src/data` and `public/logos` (about a minute; does nothing if
  the commit in `src/data/source.json` is the latest, unless `--force`)

CI: `.github/workflows/ci.yml` runs lint, format check, tests and build on PRs and `main`. Actions are pinned to a SHA.
No Dependabot: dependencies are updated by hand. `pnpm-workspace.yaml` sets `minimumReleaseAge: 1440` (no package
published less than a day ago).

Data: `.github/workflows/update-data.yml` runs `pnpm sync` every Monday and commits to `main` only if tests and build pass.

Release: bump `version` in `public/manifest.json` (its only home, `package.json` has none), then push the tag
`v<version>`. `.github/workflows/release.yml` checks that both match and publishes the zip.

## Architecture

`background.ts` saves the response headers of each tab and, when a page finishes loading, calls `analyzeTab()`
(`analyze.ts`) for the count on the icon. `popup.ts` calls the same function with `deep`. There are no messages between
them. `analyzeTab()` gathers the signals (headers, cookies, page, globals) and `detect.ts`, which is pure, decides.

- **`page.ts` functions are injected as text**: they cannot use imports or anything outside their own body. `readPage`
  runs in the isolated world; `readGlobals` runs in the page's own world, the only one that sees its variables.
- **Page data is untrusted**: everything is clipped, rendered with `textContent`, and never used as a URL. Patterns get
  their `+` and `*` bounded in `parse()` so that a hostile page cannot freeze the extension.
- **The dataset is untrusted too**: `scripts/compact.ts` validates every pattern, website and logo name. An error stops
  the sync and nothing is committed.
- **`deep`** also reads same-origin script and style files from the browser cache, where many versions are. It is only
  for the popup: too slow for every page load.
- **Never edit `src/data` or `public/logos` by hand**: the next sync overwrites them. Missing fingerprints go in
  `src/extra.ts`, checked on a real site first.
- **Pattern syntax** is the one of webappanalyzer: `regex\\;version:\\1\\;confidence:50`. `properties` in `dom` rules
  accept a key prefix and a path (`__vue_app__.version`), which upstream does not.
- **Not supported from upstream**: `dns`, `certIssuer`, `probe` and `robots`. They need a third party or extra requests.
- **Selectors run in 10 ms slices** (`requestIdleCallback`), so the page stays responsive.
- **Categories**: each technology is shown only under its first one. Names are translated in `categories.ts`; a new
  upstream category shows its English name until it is added.
- **Permissions**: `src/manifest.test.ts` enforces the list.
- **CSP**: `public/manifest.json` only allows the extension's own files. No inline scripts or styles, no `data:` URLs
  (hence `assetsInlineLimit: 0`) and no network.
- **Tests** mock `chrome`. Check changes to detection by hand on real sites: WordPress, Shopify, Next.js, Vue.js.
- **Body font**: Chrome injects its own unlayered `body` font on extension pages, so ours is set outside `@layer`.
- **Icons**: PNG only, black rounded square like the other extensions. Chrome does not accept SVG or WebP.
- **Design tokens**: same system as `color-picker`, in `src/style.css`. Light/dark follows `prefers-color-scheme`. Use
  the tokens, not hardcoded colors. Logos keep a white background: many are black.

## Conventions

- Conventional Commits, in English, lowercase, no body.
- Features go in a `feat/<slug>` branch with a pull request; everything else goes straight to `main`.
- Code, comments and docs in English.
