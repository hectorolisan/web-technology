# Web Technology

Minimal Chrome and Brave extension to find out what a website is built with, versions included: CMS, ecommerce, page builders, frameworks, libraries, languages, databases, servers, CDN, analytics, payments, SEO and more than 100 categories.

- **Manifest V3** — a popup and a service worker, nothing leaves the browser.
- **[webappanalyzer](https://github.com/enthec/webappanalyzer)** — community fingerprints for more than 7,700 technologies, updated every week.
- **Vite** + **TypeScript** — build, no framework, no runtime dependencies.
- **Tailwind CSS 4** — design tokens, light/dark mode following the system.
- **Fontsource** — self-hosted fonts.
- **sharp** — turns the logos into 32 px WebP files.
- **Vitest** — unit tests; **Oxlint** + **Prettier** — linting and formatting.
- **pnpm** — package manager.

![cover](./public/cover.webp)

## Usage

1. Open any website. The number on the icon is how many technologies were found.
2. Click the icon to see them by category, with their versions. Each name links to its website.
3. Click **Copiar lista** to copy everything as Markdown.

A percentage next to a name means the evidence is weak. If the extension was installed after the page was opened, reload the page to detect its server too.

> Tested on Windows 11 with Chrome for Testing 159.

### What it looks at

| Source                      | Examples                           |
| :-------------------------- | :--------------------------------- |
| Response headers, cookies   | Nginx, PHP, Cloudflare             |
| HTML, metas, text, elements | WordPress, Elementor, Yoast SEO    |
| Scripts and styles          | React, Bootstrap, Tailwind CSS     |
| JavaScript variables        | jQuery, Vue.js, Google Tag Manager |
| Implied by another one      | WordPress → PHP and MySQL          |

A site can hide its technologies or remove their versions, and what only runs on the server cannot be seen. DNS records are not checked, because that would send the sites you visit to a third party.

### Permissions

| Permission             | Why                                                      |
| :--------------------- | :------------------------------------------------------- |
| Access to all websites | Analyze each page when it loads and count what was found |
| `webRequest`           | Read the response headers of the page (never modified)   |
| `cookies`              | Read cookie names and values, `HttpOnly` ones included   |
| `scripting`            | Read the page and its JavaScript variables               |
| `storage`              | Keep the headers in memory until the tab is closed       |

## Installation

1. Download `web-technology-vX.Y.Z.zip` from the [latest release](https://github.com/hectorolisan/web-technology/releases/latest) and unzip it.
2. Open `chrome://extensions` (or `brave://extensions`) and enable **Developer mode**.
3. Click **Load unpacked** and select the unzipped folder.

## Data

The fingerprints, categories and logos come from [enthec/webappanalyzer](https://github.com/enthec/webappanalyzer), the open continuation of Wappalyzer, licensed under GPL-3.0. The commit in use is in [`src/data/source.json`](./src/data/source.json).

Every Monday a workflow checks if there are new commits. If there are, it regenerates the data, runs the tests and commits the result to `main`. Installed copies get it with the next release. To do it by hand, run `pnpm sync`.

`src/extra.ts` adds a few fingerprints that are missing there, such as the versions of React and Vue.js in modern bundles.

## Project Structure

```
/
├── .github/workflows/
│   ├── ci.yml              # Lint, format, test and build
│   ├── release.yml         # Zip + GitHub release on v* tags
│   └── update-data.yml     # Weekly fingerprints update
├── public/
│   ├── cover.webp
│   ├── icons/              # Extension icons (PNG only)
│   ├── logos/              # Technology logos (generated)
│   └── manifest.json       # Extension manifest, holds the version
├── scripts/
│   ├── compact.ts          # Validate and trim each fingerprint
│   └── sync.ts             # Download webappanalyzer and build data and logos
├── src/
│   ├── data/               # Fingerprints and categories (generated)
│   ├── analyze.ts          # Gather everything from a tab and detect
│   ├── background.ts       # Response headers and the count on the icon
│   ├── categories.ts       # Category names in Spanish
│   ├── detect.ts           # Detection engine
│   ├── extra.ts            # Own fingerprints
│   ├── main.ts             # Entry: fonts, styles and popup
│   ├── page.ts             # Functions that run inside the page
│   ├── popup.ts            # Results by category and copy
│   └── style.css           # Tailwind + design tokens
├── index.html              # Popup markup and credits
├── AGENTS.md
├── LICENSE
├── package.json
└── vite.config.ts
```

Tests live next to each file as `*.test.ts`.

## Available Scripts

| Command             | Action                                                       |
| :------------------ | :----------------------------------------------------------- |
| `pnpm install`      | Install all dependencies                                     |
| `pnpm dev`          | Serve the popup as a page at `localhost:5173`                |
| `pnpm build`        | Type-check and build the unpacked extension into `./dist`    |
| `pnpm lint`         | Run Oxlint                                                   |
| `pnpm format`       | Format with Prettier                                         |
| `pnpm format:check` | Check formatting                                             |
| `pnpm test`         | Run Vitest                                                   |
| `pnpm sync`         | Update fingerprints and logos (`--force` to regenerate them) |

> You can also use `npm` or `bun` if you prefer.

## Releasing

Bump `version` in `public/manifest.json`, commit, then push the matching tag (`v1.2.3`). The release workflow fails if they differ.

## License

[GPL-3.0](./LICENSE), the same as the fingerprints. Logos and names belong to their owners and are only used to identify each technology.

---

Developed by Héctor Olivares Sánchez.
Inspired by [Wappalyzer](https://chromewebstore.google.com/detail/wappalyzer-technology-pro/gppongmhjkpfnbhagpmjfkannfbllamg).
