import { decodeBase64, encodeBase64 } from "../tools/base64.ts";
import { contains, parseCidr } from "../tools/cidr.ts";
import { describeCron, nextRuns, parseCron } from "../tools/cron.ts";
import { lintDockerfile } from "../tools/dockerfile.ts";
import { HASHES, hashText, sameHash, type HashName } from "../tools/hash.ts";
import { formatJson } from "../tools/json.ts";
import { decodeJwt } from "../tools/jwt.ts";
import { CHARSETS, generatePassword, uuid, type Charset } from "../tools/random.ts";
import { MAX_MATCHES, type RegexResult } from "../tools/regex.ts";
import { describeTimestamp, parseTimestamp } from "../tools/timestamp.ts";
import { decodeUrl, encodeUrl, parseUrl } from "../tools/url.ts";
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
          h("section", {}, h("h2", { class: "sub" }, "Header"), pre(JSON.stringify(jwt.header, null, 2))),
          h("section", {}, h("h2", { class: "sub" }, "Payload (claims)"), pre(JSON.stringify(jwt.payload, null, 2))),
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
        h("h2", { class: "sub" }, "Next runs"),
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

// ---------------------------------------------------------------- URL

const urlTool: Tool = {
  id: "url",
  name: "URL encoder",
  group: "Data",
  summary: "Encode or decode text for a URL, or split a link into its parts and query values.",
  render(root) {
    const samples = { parse: "https://shop.example.com/search?q=t%C3%BCrk+kahvesi&page=2&sort=price#results", encode: "türk kahvesi & lokum", decode: "t%C3%BCrk+kahvesi" };
    const mode = h("select", {}, h("option", { value: "parse" }, "Split a URL"), h("option", { value: "encode" }, "Encode text"), h("option", { value: "decode" }, "Decode text"));
    const input = textarea(samples.parse, 4);
    const out = output();
    // Swap the example when the mode changes, but never replace something the user typed.
    mode.addEventListener("change", () => {
      if (Object.values(samples).includes(input.value)) input.value = samples[mode.value as keyof typeof samples];
    });
    root.append(field("What to do", mode), field("Input", input), out);
    live([mode, input], () => {
      out.replaceChildren();
      if (mode.value === "parse") {
        const r = parseUrl(input.value);
        if (!r.ok) return void out.append(errorBox(r.error));
        out.append(table(r.parts), h("h2", { class: "sub" }, "Query values"), r.params.length ? table(r.params) : h("p", { class: "muted" }, "This URL has no query."));
        return;
      }
      const r = mode.value === "encode" ? encodeUrl(input.value) : decodeUrl(input.value);
      if (!r.ok) return void out.append(errorBox(r.error));
      out.append(h("div", { class: "bar" }, h("span", { class: "muted" }, `${r.text.length} characters`), copyButton(() => r.text)), pre(r.text));
    });
  },
};

// ---------------------------------------------------------------- Regex

const regexTool: Tool = {
  id: "regex",
  name: "Regex tester",
  group: "Data",
  summary: "Try a JavaScript regular expression on your own text and see every match and group.",
  render(root) {
    const pattern = h("input", { type: "text", value: "(?<user>[\\w.+-]+)@(?<domain>[\\w-]+(?:\\.[\\w-]+)+)", autocomplete: "off", spellcheck: "false" });
    const flags = [["g", "All matches"], ["i", "Ignore case"], ["m", "^ and $ match each line"], ["s", ". matches new lines"]].map(([flag, label]) => ({ flag: flag!, label: label!, box: h("input", { type: "checkbox", checked: flag === "g" }) }));
    const text = textarea("Contact ada@example.com or grace.hopper@navy.example.org.\nNo address here.", 6);
    const out = output();
    root.append(
      field("Pattern", pattern),
      h("fieldset", { class: "checks" }, h("legend", {}, "Options"), ...flags.map((f) => h("label", {}, f.box, ` ${f.label}`))),
      field("Text", text),
      out,
    );

    let worker: Worker | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = () => {
      worker?.terminate();
      worker = undefined;
      clearTimeout(timer);
    };
    const show = (r: RegexResult) => {
      if (!r.ok) return void out.replaceChildren(errorBox(r.error));
      const n = r.matches.length;
      const marked: Array<Node | string> = [];
      let at = 0;
      for (const m of r.matches) {
        if (m.text === "") continue;
        marked.push(text.value.slice(at, m.index), h("mark", {}, m.text));
        at = m.index + m.text.length;
      }
      marked.push(text.value.slice(at));
      out.replaceChildren(
        h("div", { class: "bar" }, h("span", { class: n ? "badge ok" : "badge warn" }, n === 0 ? "No matches" : `${n}${r.more ? "+" : ""} ${n === 1 ? "match" : "matches"}`), r.more ? h("span", { class: "muted" }, `Showing the first ${MAX_MATCHES}`) : null),
        n ? h("pre", { class: "code", tabindex: "0" }, ...marked) : "",
        ...r.matches.slice(0, 50).filter((m) => m.groups.length).map((m, i) => h("section", {}, h("h2", { class: "sub" }, `Match ${i + 1} at position ${m.index}`), table(m.groups.map((g) => [g.name, g.value ?? "(did not take part)"])))),
      );
    };
    live([pattern, text, ...flags.map((f) => f.box)], () => {
      stop();
      if (!pattern.value) return void out.replaceChildren(h("p", { class: "muted" }, "Type a pattern to see its matches."));
      worker = new Worker(new URL("./regex.worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = (e: MessageEvent<RegexResult>) => {
        stop();
        show(e.data);
      };
      timer = setTimeout(() => {
        stop();
        out.replaceChildren(errorBox("Stopped after 2 seconds. This pattern backtracks too much on this text; look for repeats inside repeats, such as (a+)+."));
      }, 2000);
      worker.postMessage({ pattern: pattern.value, flags: flags.filter((f) => f.box.checked).map((f) => f.flag).join(""), text: text.value });
    });
  },
};

// ---------------------------------------------------------------- Hash

const hashTool: Tool = {
  id: "hash",
  name: "Hash generator",
  group: "Security",
  summary: "SHA checksums of text, and a quick way to compare one with a checksum you were given.",
  render(root) {
    const input = textarea("Hello world", 5);
    const expected = h("input", { type: "text", autocomplete: "off", spellcheck: "false" });
    const out = output();
    root.append(field("Text", input), field("Compare with (optional)", expected, "Paste a checksum to see if any of the results match it."), h("div", { class: "alert info" }, "Never store passwords with these: they are too fast to guess. Use Argon2 or bcrypt."), out);
    let run = 0;
    live([input, expected], async () => {
      const mine = ++run;
      const results = await Promise.all(HASHES.map(async (name): Promise<[HashName, string]> => [name, await hashText(input.value, name)]));
      if (mine !== run) return; // newer text is being hashed
      const match = results.find(([, digest]) => sameHash(expected.value, digest));
      out.replaceChildren(
        expected.value.trim() ? h("div", { class: match ? "alert ok" : "alert error" }, match ? `It matches the ${match[0]} checksum.` : "It matches none of these checksums.") : "",
        table(results.map(([name, digest]) => [name === "SHA-1" ? "SHA-1 (outdated)" : name, h("span", {}, digest, " ", copyButton(() => digest))])),
      );
    });
  },
};

// ---------------------------------------------------------------- Passwords and UUIDs

const passwordTool: Tool = {
  id: "password",
  name: "Password generator",
  group: "Security",
  summary: "Strong random passwords from your browser's secure random source. They are never sent or saved.",
  render(root) {
    const length = h("input", { type: "range", min: 8, max: 64, value: 20 });
    const shown = h("output", { class: "muted" });
    const labels: Record<Charset, string> = { lower: "a–z", upper: "A–Z", digits: "0–9", symbols: "Symbols" };
    const sets = (Object.keys(CHARSETS) as Charset[]).map((id) => ({ id, box: h("input", { type: "checkbox", checked: true }) }));
    const lookalikes = h("input", { type: "checkbox" });
    const again = h("button", { type: "button", class: "ghost" }, "New password");
    const out = output();
    root.append(
      field("Length", length), shown,
      h("fieldset", { class: "checks" }, h("legend", {}, "Characters"), ...sets.map((s) => h("label", {}, s.box, ` ${labels[s.id]}`)), h("label", {}, lookalikes, " Avoid lookalikes (l, I, 1, O, 0)")),
      again, out,
    );
    const render = () => {
      shown.textContent = `${length.value} characters`;
      const chosen = sets.filter((s) => s.box.checked).map((s) => s.id);
      if (!chosen.length) return void out.replaceChildren(errorBox("Choose at least one kind of character."));
      const { password, bits } = generatePassword({ length: Number(length.value), sets: chosen, avoidLookalikes: lookalikes.checked });
      const [cls, word] = bits >= 80 ? ["ok", "Strong"] : bits >= 60 ? ["warn", "Fair"] : ["bad", "Weak"];
      out.replaceChildren(h("div", { class: "bar" }, h("span", { class: `badge ${cls}` }, word!), h("span", { class: "muted" }, `about ${bits} bits`), copyButton(() => password)), pre(password, "code large"));
    };
    again.addEventListener("click", render);
    live([length, lookalikes, ...sets.map((s) => s.box)], render, 0);
  },
};

const uuidTool: Tool = {
  id: "uuid",
  name: "UUID generator",
  group: "Data",
  summary: "Make random (v4) or time-ordered (v7) UUIDs, one or many at a time.",
  render(root) {
    const version = h("select", {}, h("option", { value: "4" }, "Version 4: fully random"), h("option", { value: "7" }, "Version 7: sorts by time, good for database keys"));
    const count = h("select", {}, ...[1, 5, 10, 50].map((n) => h("option", { value: n, selected: n === 5 }, String(n))));
    const again = h("button", { type: "button", class: "ghost" }, "Make new ones");
    const out = output();
    root.append(h("div", { class: "row" }, field("Version", version), field("How many", count)), again, out);
    const render = () => {
      const list = Array.from({ length: Number(count.value) }, () => uuid(version.value === "7" ? 7 : 4)).join("\n");
      out.replaceChildren(h("div", { class: "bar" }, copyButton(() => list, count.value === "1" ? "Copy" : "Copy all")), pre(list));
    };
    again.addEventListener("click", render);
    live([version, count], render, 0);
  },
};

export const TOOLS: Tool[] = [jsonTool, base64Tool, urlTool, regexTool, uuidTool, timestampTool, jwtTool, hashTool, passwordTool, cronTool, cidrTool, dockerTool];
