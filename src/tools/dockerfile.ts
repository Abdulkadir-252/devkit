export type Severity = "error" | "warning" | "info";

export interface Finding {
  rule: string;
  severity: Severity;
  line: number;
  message: string;
  fix: string;
}

export interface Instruction {
  line: number; // 1-based line where the instruction starts
  keyword: string; // upper-case, e.g. RUN
  args: string; // continuation lines joined
}

/** Split a Dockerfile into instructions, joining "\" continuation lines and skipping comments. */
export function parseDockerfile(text: string): Instruction[] {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const out: Instruction[] = [];
  let current: Instruction | null = null;
  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (current) {
      if (line.startsWith("#")) return; // comments inside continuations are ignored by Docker
      const continued = line.endsWith("\\");
      current.args += " " + (continued ? line.slice(0, -1) : line).trim();
      if (!continued) {
        out.push(current);
        current = null;
      }
      return;
    }
    if (line === "" || line.startsWith("#")) return;
    const m = /^(\S+)\s*(.*)$/.exec(line)!;
    const args = m[2] ?? "";
    const continued = args.endsWith("\\");
    const ins: Instruction = { line: i + 1, keyword: m[1]!.toUpperCase(), args: (continued ? args.slice(0, -1) : args).trim() };
    if (continued) current = ins;
    else out.push(ins);
  });
  if (current) out.push(current);
  return out;
}

const SECRET_NAME = /(PASSWORD|PASSWD|SECRET|TOKEN|API_?KEY|PRIVATE_?KEY|ACCESS_?KEY)/i;
const WEIGHT: Record<Severity, number> = { error: 20, warning: 8, info: 3 };

export function lintDockerfile(text: string): { findings: Finding[]; score: number; instructions: number } {
  const ins = parseDockerfile(text);
  const findings: Finding[] = [];
  const add = (rule: string, severity: Severity, line: number, message: string, fix: string) =>
    findings.push({ rule, severity, line, message, fix });

  const firstReal = ins.find((i) => i.keyword !== "ARG");
  if (!firstReal || firstReal.keyword !== "FROM") {
    add("DK001", "error", firstReal?.line ?? 1, "The Dockerfile must start with FROM (only ARG may come before it).", "Add a FROM line, e.g. FROM node:24-alpine.");
  }

  const stageNames = new Set<string>();
  let lastUser: Instruction | undefined;
  let prev: Instruction | undefined;

  for (const i of ins) {
    const args = i.args;
    switch (i.keyword) {
      case "FROM": {
        const [image, , alias] = args.split(/\s+/);
        if (alias) stageNames.add(alias.toLowerCase());
        const img = (image ?? "").replace(/^--platform=\S+\s*/, "");
        const isStage = stageNames.has(img.toLowerCase()) || img === "scratch" || img.startsWith("$");
        if (!isStage && !img.includes("@sha256:")) {
          const tag = img.includes(":") ? img.slice(img.lastIndexOf(":") + 1) : "";
          if (tag === "" || tag === "latest") {
            add("DK002", "warning", i.line, `Image "${img}" is not pinned to a version${tag ? " (:latest moves)" : ""}.`, "Pin a version tag such as python:3.12-slim, or a digest, for repeatable builds.");
          }
        }
        lastUser = undefined; // USER resets per stage
        break;
      }
      case "USER":
        lastUser = i;
        break;
      case "RUN": {
        if (/apt-get\s+(-\S+\s+)*install/.test(args)) {
          if (!/--no-install-recommends/.test(args)) add("DK003", "info", i.line, "apt-get install without --no-install-recommends pulls in extra packages.", "Add --no-install-recommends to keep the image small.");
          if (!/rm\s+-rf\s+\/var\/lib\/apt\/lists/.test(args)) add("DK004", "warning", i.line, "The apt package lists are left in the image layer.", "End the same RUN with && rm -rf /var/lib/apt/lists/*.");
        }
        if (/apt-get\s+(-\S+\s+)*(dist-)?upgrade/.test(args)) add("DK005", "warning", i.line, "Upgrading all packages makes builds unpredictable.", "Use a newer base image instead of apt-get upgrade.");
        if (/(curl|wget)\b[^|]*\|\s*(ba|z)?sh\b/.test(args)) add("DK006", "warning", i.line, "Piping a downloaded script straight into a shell runs unverified code.", "Download, verify a checksum, then run it.");
        if (/(^|&&|;)\s*cd\s+/.test(args)) add("DK007", "info", i.line, "cd inside RUN only lasts for that one command.", "Use WORKDIR to change directory.");
        if (/\bsudo\b/.test(args)) add("DK008", "warning", i.line, "sudo is not needed in a Dockerfile and hides privilege problems.", "Run as root for the step, then switch with USER.");
        if (/pip3?\s+install/.test(args) && !/--no-cache-dir/.test(args)) add("DK009", "info", i.line, "pip keeps its download cache in the image.", "Add --no-cache-dir.");
        if (/\bnpm\s+install\b/.test(args) && !/\bnpm\s+install\s+(-g|--global)\b/.test(args)) add("DK010", "info", i.line, "npm install can change versions between builds.", "Use npm ci with a package-lock.json.");
        if (prev?.keyword === "RUN") add("DK011", "info", i.line, "Consecutive RUN instructions each create a layer.", "Combine related commands with && in one RUN.");
        break;
      }
      case "ADD": {
        const isUrl = /https?:\/\//.test(args);
        add("DK012", isUrl ? "info" : "warning", i.line, isUrl ? "ADD with a URL cannot verify the download." : "ADD also unpacks archives and fetches URLs, which can surprise.", isUrl ? "Use RUN curl with a checksum check." : "Use COPY for local files.");
        break;
      }
      case "ENV":
      case "ARG": {
        const name = args.split(/[=\s]/)[0] ?? "";
        const hasValue = /[=\s]\S/.test(args.slice(name.length));
        if (SECRET_NAME.test(name) && (hasValue || i.keyword === "ENV")) {
          add("DK013", "error", i.line, `"${name}" looks like a secret baked into the image; anyone with the image can read it.`, "Pass secrets at runtime, or use BuildKit secrets (RUN --mount=type=secret).");
        }
        break;
      }
      case "CMD":
      case "ENTRYPOINT":
        if (!args.startsWith("[")) add("DK014", "info", i.line, `${i.keyword} in shell form runs under /bin/sh, so the app does not receive stop signals.`, `Use exec form: ${i.keyword} ["executable", "arg"].`);
        break;
      case "MAINTAINER":
        add("DK015", "info", i.line, "MAINTAINER is deprecated.", 'Use LABEL org.opencontainers.image.authors="...".');
        break;
    }
    prev = i;
  }

  if (ins.some((i) => i.keyword === "FROM")) {
    if (!lastUser || /^(root|0)(:|$)/.test(lastUser.args)) {
      add("DK016", "warning", lastUser?.line ?? ins[ins.length - 1]!.line, "The final image runs as root.", "Create a user and add USER appuser near the end.");
    }
    if (!ins.some((i) => i.keyword === "HEALTHCHECK")) {
      add("DK017", "info", ins[ins.length - 1]!.line, "No HEALTHCHECK: Docker cannot tell if the app inside is stuck.", "Add HEALTHCHECK CMD curl -f http://localhost:PORT/health || exit 1 (or rely on Kubernetes probes).");
    }
  }

  findings.sort((a, b) => a.line - b.line || a.rule.localeCompare(b.rule));
  const score = Math.max(0, 100 - findings.reduce((sum, f) => sum + WEIGHT[f.severity], 0));
  return { findings, score, instructions: ins.length };
}
