import { defineConfig, type Plugin } from "vite";

// Strict Content-Security-Policy for the production build: no inline scripts and
// no network access at all (connect-src 'none') — the tools cannot send your data anywhere.
// Not used in dev, where Vite injects inline styles for hot reload.
const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; " +
  "connect-src 'none'; object-src 'none'; base-uri 'self'; form-action 'none'";

const csp = (): Plugin => ({
  name: "devkit-csp",
  apply: "build",
  transformIndexHtml: (html) => html.replace("<head>", `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
});

// Served from https://abdulkadir-252.github.io/devkit/ on GitHub Pages.
export default defineConfig({
  base: process.env.BASE_PATH ?? "/devkit/",
  plugins: [csp()],
  build: { target: "es2022", sourcemap: true },
});
