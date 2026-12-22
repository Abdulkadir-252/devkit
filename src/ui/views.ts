import { decodeBase64, encodeBase64 } from "../tools/base64.ts";
import { contains, parseCidr } from "../tools/cidr.ts";
import { describeCron, nextRuns, parseCron } from "../tools/cron.ts";
import { lintDockerfile } from "../tools/dockerfile.ts";
import { formatJson } from "../tools/json.ts";
import { decodeJwt } from "../tools/jwt.ts";
import { describeTimestamp, parseTimestamp } from "../tools/timestamp.ts";
import { copyButton, errorBox, field, h, live, table } from "./dom.ts";

export interface Tool {
  id: string;
  name: string;
  group: "Data" | "Security" | "DevOps";
  summary: string;
  render: (root: HTMLElement) => void;
}

const textarea = (value: string, rows = 8, extra: Record<string, string> = {}) =>
  h("textarea", { rows, spellcheck: "false", autocomplete: "off", ...extra }, value);

const pre = (text: string, cls = "code") => h("pre", { class: cls, tabindex: "0" }, text);

const output = () => h("div", { class: "output", "aria-live": "polite" });

// ---------------------------------------------------------------- JSON

const jsonTool: Tool = {
  id: "json",
  name: "JSON formatter",
  group: "Data",
  summary: "Validate, pretty-print, minify and sort JSON. Errors point to the exact line and column.",
  render(root) {
    const input = textarea('{"service":"api","replicas":3,"ports":[8080,9090],"env":{"LOG_LEVEL":"info"}}', 10);
    const indent = h("select", {}, h("option", { value: "2" }, "2 spaces"), h("option", { value: "4" }, "4 spaces"), h("option", { value: "0" }, "Minify"));
    const sort = h("input", { type: "checkbox" });
    const out = output();
    root.append(
      field("JSON input", input),
      h("div", { class: "row" }, field("Indent", indent), h("label", { class: "check" }, sort, " Sort keys A–Z")),
      out,
    );
    live([input, indent, sort], () => {
      const r = formatJson(input.value, { indent: Number(indent.value), sortKeys: sort.checked });
      out.replaceChildren();
      if (!r.ok) {
        const where = r.line ? ` (line ${r.line}, column ${r.column})` : "";
        out.append(errorBox(`Invalid JSON${where}: ${r.error}`));
        return;
      }
      out.append(
        h("div", { class: "bar" }, h("span", { class: "badge ok" }, "Valid JSON"), h("span", { class: "muted" }, `${r.stats.keys} keys · depth ${r.stats.depth} · ${r.stats.bytes} bytes`), copyButton(() => r.output)),
        pre(r.output),
      );
    });
  },
};

// ---------------------------------------------------------------- Base64

const base64Tool: Tool = {
  id: "base64",
  name: "Base64",
  group: "Data",
  summary: "Encode and decode Base64 and Base64URL, with full UTF-8 support (Turkish, emoji…).",
  render(root) {
    const mode = h("select", {}, h("option", { value: "encode" }, "Encode text → Base64"), h("option", { value: "decode" }, "Decode Base64 → text"));
    const urlSafe = h("input", { type: "checkbox" });
    const input = textarea("Merhaba dünya! Hello world ✓", 6);
    const out = output();
    root.append(h("div", { class: "row" }, field("Mode", mode), h("label", { class: "check" }, urlSafe, " URL-safe (Base64URL)")), field("Input", input), out);
    live([mode, urlSafe, input], () => {
      out.replaceChildren();
      if (mode.value === "encode") {
        const enc = encodeBase64(input.value, urlSafe.checked);
        out.append(h("div", { class: "bar" }, h("span", { class: "muted" }, `${enc.length} characters`), copyButton(() => enc)), pre(enc));
      } else {
        const r = decodeBase64(input.value);
        if (!r.ok) return void out.append(errorBox(r.error));
        out.append(
          h("div", { class: "bar" }, h("span", { class: r.isText ? "badge ok" : "badge warn" }, r.isText ? "UTF-8 text" : "Binary data (shown as hex)"), h("span", { class: "muted" }, `${r.bytes.length} bytes`), copyButton(() => r.text)),
          pre(r.text),
        );
      }
    });
  },
};

// ---------------------------------------------------------------- Timestamp

const timestampTool: Tool = {
  id: "timestamp",
  name: "Timestamp converter",
  group: "Data",
  summary: "Convert Unix seconds or milliseconds to dates and back. Detects which one you pasted.",
  render(root) {
    const input = h("input", { type: "text", value: String(Math.floor(Date.now() / 1000)), autocomplete: "off" });
    const now = h("button", { type: "button", class: "ghost small", onclick: () => { input.value = String(Math.floor(Date.now() / 1000)); input.dispatchEvent(new Event("input")); } }, "Now");
    const out = output();
    root.append(h("div", { class: "row end" }, field("Unix timestamp or date", input, "e.g. 1767225600, 1767225600000 or 2026-01-01T00:00:00Z"), now), out);
    live([input], () => {
      out.replaceChildren();
      const r = parseTimestamp(input.value);
      if (!r.ok) return void out.append(errorBox(r.error));
      const d = describeTimestamp(r.date);
      const label = { seconds: "Unix seconds", milliseconds: "Unix milliseconds", "date-string": "Date text" }[r.detected];
      out.append(
        h("p", { class: "muted" }, `Read as: ${label}`),
        table([
          ["ISO 8601 (UTC)", h("span", {}, d.iso, " ", copyButton(() => d.iso))],
          ["Unix seconds", h("span", {}, String(d.unixSeconds), " ", copyButton(() => String(d.unixSeconds)))],
          ["Unix milliseconds", String(d.unixMilliseconds)],
          ["UTC", d.utc],
          ["Your local time", d.local],
          ["Relative", d.relative],
        ]),
      );
    });
  },
};

// ---------------------------------------------------------------- JWT

const b64json = (o: object) => encodeBase64(JSON.stringify(o), true);
// A demo token: Base64URL header + payload, and a fake signature.
const SAMPLE_JWT = [
  b64json({ alg: "HS256", typ: "JWT" }),
  b64json({ sub: "1234567890", name: "Ayşe Yılmaz", role: "admin", iat: 1767225600, exp: 1798761600 }),
  "c2lnbmF0dXJlLW5vdC12ZXJpZmllZA",
].join(".");

const jwtTool: Tool = {
  id: "jwt",
  name: "JWT decoder",
  group: "Security",
  summary: "Read a JSON Web Token's header and claims, see when it expires, and spot unsafe settings.",
  render(root) {
    const input = textarea(SAMPLE_JWT, 5);
    const out = output();
    root.append(
      h("div", { class: "alert info" }, "Decoding is not verifying: anyone can create a token with any claims. Verify the signature on your server — and never paste a signing secret into a website."),
      field("Token", input, 'A "Bearer " prefix is fine.'),
      out,
    );
    live([input], () => {
      out.replaceChildren();
      if (!input.value.trim()) return;
      const r = decodeJwt(input.value);
      if (!r.ok) return void out.append(errorBox(r.error));
      const { jwt } = r;
      const status = {
        "valid-time": ["badge ok", `Not expired — expires ${jwt.times.expiresAt?.toLocaleString()}`],
        expired: ["badge bad", `Expired ${jwt.times.expiresAt?.toLocaleString()}`],
        "not-yet-valid": ["badge warn", `Not valid until ${jwt.times.notBefore?.toLocaleString()}`],
        "no-expiry": ["badge warn", "No expiry"],
      }[jwt.status] as [string, string];
      out.append(
        h("div", { class: "bar" }, h("span", { class: status[0] }, status[1])),
        ...jwt.warnings.map((w) => h("div", { class: "alert warn" }, w)),
        h("div", { class: "grid2" },
          h("section", {}, h("h3", {}, "Header"), pre(JSON.stringify(jwt.header, null, 2))),
          h("section", {}, h("h3", {}, "Payload (claims)"), pre(JSON.stringify(jwt.payload, null, 2))),
        ),
        table([
          ["Issued at (iat)", jwt.times.issuedAt?.toISOString() ?? "—"],
          ["Not before (nbf)", jwt.times.notBefore?.toISOString() ?? "—"],
          ["Expires (exp)", jwt.times.expiresAt?.toISOString() ?? "—"],
        ]),
      );
    });
  },
};

// ---------------------------------------------------------------- Cron

const cronTool: Tool = {
  id: "cron",
  name: "Cron explainer",
  group: "DevOps",
  summary: "Turn a cron expression into plain English and see the next times it will run.",
  render(root) {
    const input = h("input", { type: "text", value: "*/15 9-17 * * 1-5", autocomplete: "off", spellcheck: "false", class: "mono" });
    const tz = h("select", {}, h("option", { value: "utc" }, "UTC (servers, Kubernetes CronJobs)"), h("option", { value: "local" }, "My local time"));
    const examples = h("div", { class: "chips" }, ...["0 * * * *", "0 9 * * 1-5", "*/5 * * * *", "0 0 1 * *", "30 2 * * 0", "@daily"].map((e) =>
      h("button", { type: "button", class: "chip", onclick: () => { input.value = e; input.dispatchEvent(new Event("input")); } }, e),
    ));
    const out = output();
    root.append(
      h("div", { class: "row" }, field("Cron expression", input, "minute  hour  day-of-month  month  day-of-week"), field("Time zone", tz)),
      examples,
      out,
    );
    live([input, tz], () => {
      out.replaceChildren();
      const r = parseCron(input.value);
      if (!r.ok) return void out.append(errorBox(r.error));
      const runs = nextRuns(r.schedule, new Date(), 6, tz.value as "utc" | "local");
      const fmt = (d: Date) => (tz.value === "utc" ? d.toISOString().replace("T", " ").slice(0, 16) + " UTC" : d.toLocaleString());
      out.append(
        h("p", { class: "big" }, `“${describeCron(r.schedule)}”`),
        h("h3", {}, "Next runs"),
        runs.length ? h("ol", { class: "runs" }, ...runs.map((d) => h("li", {}, fmt(d)))) : h("div", { class: "alert warn" }, "This schedule never fires in the next 5 years (for example, 30 February)."),
      );
    });
  },
};

// ---------------------------------------------------------------- CIDR

const cidrTool: Tool = {
  id: "cidr",
  name: "Subnet calculator",
  group: "DevOps",
  summary: "IPv4 CIDR maths: network, broadcast, host range and size — and whether a subnet fits in a VPC.",
  render(root) {
    const input = h("input", { type: "text", value: "10.0.42.17/20", autocomplete: "off", class: "mono" });
    const outer = h("input", { type: "text", value: "10.0.0.0/16", autocomplete: "off", class: "mono" });
    const out = output();
    root.append(h("div", { class: "row" }, field("Address / prefix", input), field("Check it fits inside (optional)", outer)), out);
    live([input, outer], () => {
      out.replaceChildren();
      const r = parseCidr(input.value);
      if (!r.ok) return void out.append(errorBox(r.error));
      const i = r.info;
      const fits = outer.value.trim() ? contains(outer.value, i.cidr) : null;
      out.append(
        fits === null ? "" : h("div", { class: fits ? "alert ok" : "alert warn" }, fits ? `${i.cidr} fits inside ${outer.value.trim()}.` : `${i.cidr} does NOT fit inside ${outer.value.trim()}.`),
        table([
          ["Network (CIDR)", h("span", {}, i.cidr, " ", copyButton(() => i.cidr))],
          ["Netmask", i.netmask],
          ["Wildcard mask", i.wildcard],
          ["Binary mask", h("code", {}, i.binaryMask)],
          ["Network address", i.network],
          ["Broadcast address", i.broadcast],
          ["Usable host range", `${i.firstHost} – ${i.lastHost}`],
          ["Usable hosts", i.usableHosts.toLocaleString()],
          ["Total addresses", i.totalAddresses.toLocaleString()],
          ["Address type", i.type],
        ]),
      );
    });
  },
};

// ---------------------------------------------------------------- Dockerfile

const SAMPLE_DOCKERFILE = `FROM python:latest
ENV API_KEY=changeme
RUN apt-get update && apt-get install -y curl
RUN pip install -r requirements.txt
ADD . /app
CMD python /app/main.py`;

const dockerTool: Tool = {
  id: "dockerfile",
  name: "Dockerfile linter",
  group: "DevOps",
  summary: "Check a Dockerfile for security and size problems: root user, unpinned images, baked-in secrets and more.",
  render(root) {
    const input = textarea(SAMPLE_DOCKERFILE, 12, { class: "mono" });
    const out = output();
    root.append(field("Dockerfile", input), out);
    live([input], () => {
      out.replaceChildren();
      if (!input.value.trim()) return;
      const { findings, score, instructions } = lintDockerfile(input.value);
      const grade = score >= 90 ? "ok" : score >= 60 ? "warn" : "bad";
      out.append(
        h("div", { class: "bar" }, h("span", { class: `badge ${grade}` }, `Score ${score}/100`), h("span", { class: "muted" }, `${instructions} instructions · ${findings.length} findings`)),
        findings.length === 0
          ? h("div", { class: "alert ok" }, "No problems found. Nice, production-ready Dockerfile.")
          : h("ul", { class: "findings" }, ...findings.map((f) =>
              h("li", { class: `finding ${f.severity}` },
                h("div", { class: "finding-head" }, h("span", { class: `sev ${f.severity}` }, f.severity), h("code", {}, f.rule), h("span", { class: "muted" }, `line ${f.line}`)),
                h("p", {}, f.message),
                h("p", { class: "fix" }, "Fix: ", f.fix),
              ),
            )),
      );
    });
  },
};

export const TOOLS: Tool[] = [jsonTool, base64Tool, timestampTool, jwtTool, cronTool, cidrTool, dockerTool];
