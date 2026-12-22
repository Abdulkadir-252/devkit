# DevKit — developer & DevOps tools in your browser

[![CI and deploy](https://github.com/Abdulkadir-252/devkit/actions/workflows/deploy.yml/badge.svg)](https://github.com/Abdulkadir-252/devkit/actions/workflows/deploy.yml)

**Live site: https://abdulkadir-252.github.io/devkit/**

Seven everyday tools for developers and DevOps engineers. **Everything runs in your browser** — the page's security policy (`connect-src 'none'`) blocks all network requests, so pasted tokens and configs physically cannot be sent anywhere.

| Tool | What it does |
|---|---|
| **JSON formatter** | Validate, pretty-print, minify, sort keys. A hand-written scanner points to the exact line and column of an error. |
| **Base64** | Encode/decode standard and URL-safe Base64 with full UTF-8 (Turkish letters, emoji); binary data is shown as hex. |
| **Timestamp converter** | Unix seconds ↔ milliseconds ↔ ISO 8601, auto-detected, with relative time ("3 hours ago"). |
| **JWT decoder** | Header and claims, expiry status, and warnings for `alg: none` or a missing `exp`. Clearly says decoding ≠ verifying. |
| **Cron explainer** | Plain-English description and the next run times (UTC or local). Supports lists, ranges, steps, names, `@daily`, and the day-of-month/day-of-week OR rule. |
| **Subnet calculator** | IPv4 CIDR: network, broadcast, host range, masks, private/public type, and "does this subnet fit in my VPC?". |
| **Dockerfile linter** | 17 rules for security and image size: root user, unpinned images, secrets in `ENV`, `curl \| sh`, apt cache, shell-form `CMD`… with a score and a fix for each. |

## Engineering

- **TypeScript + Vite, no UI framework.** 26 KB of JavaScript. Each tool's logic is a pure, framework-free module in `src/tools/`; the UI in `src/ui/` only renders results.
- **XSS-safe rendering.** All output is built with DOM nodes and `textContent` — never `innerHTML` — so hostile input cannot inject markup.
- **Strict Content-Security-Policy** in production: no inline scripts, no network access.
- **Tested.** 32 unit tests (`node --test`, run directly on TypeScript) cover edge cases such as leap-day cron schedules, /31 and /32 subnets, multi-stage Dockerfiles and malformed tokens.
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
src/tools/   pure logic: base64, jwt, json, timestamp, cron, cidr, dockerfile (+ tests)
src/ui/      DOM helpers and one view per tool
src/main.ts  hash router (#/cron) and theme switch
```

---

Built with AI-assisted development.
