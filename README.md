# DevKit — developer & DevOps tools in your browser

[![CI and deploy](https://github.com/Abdulkadir-252/devkit/actions/workflows/deploy.yml/badge.svg)](https://github.com/Abdulkadir-252/devkit/actions/workflows/deploy.yml)

**Live site: https://abdulkadir-252.github.io/devkit/**

Twelve everyday tools for developers and DevOps engineers. **Everything runs in your browser** — the page's security policy (`connect-src 'none'`) blocks all network requests, so pasted tokens and configs physically cannot be sent anywhere.

| Tool | What it does |
|---|---|
| **JSON formatter** | Validate, pretty-print, minify, sort keys. A hand-written scanner points to the exact line and column of an error. |
| **Base64** | Encode/decode standard and URL-safe Base64 with full UTF-8 (Turkish letters, emoji); binary data is shown as hex. |
| **URL encoder** | Encode and decode text, or split a link into its parts and decoded query values. |
| **Regex tester** | Highlights every match and lists named and numbered groups. Runs in a worker that is stopped after 2 seconds, so a runaway pattern cannot freeze the page. |
| **UUID generator** | Random (v4) or time-ordered (v7) UUIDs, up to 50 at once. |
| **Timestamp converter** | Unix seconds ↔ milliseconds ↔ ISO 8601, auto-detected, with relative time ("3 hours ago"). |
| **JWT decoder** | Header and claims, expiry status, and warnings for `alg: none` or a missing `exp`. Clearly says decoding ≠ verifying. |
| **Hash generator** | SHA-256, SHA-512, SHA-384 and SHA-1 of text, with a checksum comparison. |
| **Password generator** | Unbiased random passwords with a strength estimate and an option to avoid lookalike characters. |
| **Cron explainer** | Plain-English description and the next run times (UTC or local). Supports lists, ranges, steps, names, `@daily`, and the day-of-month/day-of-week OR rule. |
| **Subnet calculator** | IPv4 CIDR: network, broadcast, host range, masks, private/public type, and "does this subnet fit in my VPC?". |
| **Dockerfile linter** | 17 rules for security and image size: root user, unpinned images, secrets in `ENV`, `curl \| sh`, apt cache, shell-form `CMD`… with a score and a fix for each. |

## Engineering

- **TypeScript + Vite, no UI framework.** About 35 KB of JavaScript (14 KB compressed). Each tool's logic is a pure, framework-free module in `src/tools/`; the UI in `src/ui/` only renders results.
- **XSS-safe rendering.** All output is built with DOM nodes and `textContent` — never `innerHTML` — so hostile input cannot inject markup.
- **Strict Content-Security-Policy** in production: no inline scripts, no network access.
- **Tested.** 47 unit tests (`node --test`, run directly on TypeScript) cover edge cases such as leap-day cron schedules, /31 and /32 subnets, multi-stage Dockerfiles and malformed tokens.
- **CI/CD.** GitHub Actions runs the tests and a type-checked production build on every push and pull request, then deploys `main` to GitHub Pages.
- **Accessible.** Keyboard navigation, visible focus, skip link, labelled fields, live regions for results, light/dark themes, mobile layout.

## Run locally

```bash
npm install
npm run dev     # http://localhost:5173/devkit/
npm test        # unit tests
npm run build   # type check + production build into dist/
```

## Project structure

```
src/tools/   pure logic, one file per tool (+ tests)
src/ui/      DOM helpers and one view per tool
src/main.ts  hash router (#/cron) and theme switch
```

---

Built with AI-assisted development.
