import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { decodeBase64, encodeBase64 } from "./base64.ts";
import { contains, parseCidr } from "./cidr.ts";
import { describeCron, nextRuns, parseCron } from "./cron.ts";
import { lintDockerfile, parseDockerfile } from "./dockerfile.ts";
import { formatJson } from "./json.ts";
import { decodeJwt } from "./jwt.ts";
import { parseTimestamp, relativeTime } from "./timestamp.ts";

const ok = <T extends { ok: boolean }>(r: T) => {
  assert.equal(r.ok, true, JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};

describe("base64", () => {
  it("round-trips non-ASCII text", () => {
    const encoded = encodeBase64("Merhaba dünya ✓");
    assert.equal(ok(decodeBase64(encoded)).text, "Merhaba dünya ✓");
  });
  it("makes and reads URL-safe Base64 without padding", () => {
    const encoded = encodeBase64("??>>", true);
    assert.equal(encoded, "Pz8-Pg");
    assert.equal(ok(decodeBase64(encoded)).text, "??>>");
  });
  it("shows binary data as hex", () => {
    const r = ok(decodeBase64("//79"));
    assert.equal(r.isText, false);
    assert.equal(r.text, "ff fe fd");
  });
  it("rejects invalid input", () => {
    assert.equal(decodeBase64("abc$").ok, false);
    assert.equal(decodeBase64("abcde").ok, false);
  });
});

describe("jwt", () => {
  const b64url = (o: object) => encodeBase64(JSON.stringify(o), true);
  const make = (payload: object, header: object = { alg: "HS256", typ: "JWT" }) => `${b64url(header)}.${b64url(payload)}.sig`;
  const now = new Date("2026-06-01T12:00:00Z");

  it("decodes claims and converts times", () => {
    const r = ok(decodeJwt(make({ sub: "42", iat: 1780000000, exp: 1790000000 }), now));
    assert.equal(r.jwt.payload.sub, "42");
    assert.equal(r.jwt.times.expiresAt?.toISOString(), "2026-09-21T14:13:20.000Z");
    assert.equal(r.jwt.status, "valid-time");
  });
  it("detects expired and not-yet-valid tokens", () => {
    assert.equal(ok(decodeJwt(make({ exp: 1700000000 }), now)).jwt.status, "expired");
    assert.equal(ok(decodeJwt(make({ nbf: 1900000000, exp: 1950000000 }), now)).jwt.status, "not-yet-valid");
  });
  it('warns about alg "none" and a missing exp', () => {
    const r = ok(decodeJwt(make({ sub: "x" }, { alg: "none" }), now));
    assert.equal(r.jwt.warnings.length, 2);
  });
  it("accepts a Bearer prefix", () => {
    assert.equal(decodeJwt(`Bearer ${make({ exp: 1790000000 })}`, now).ok, true);
  });
  it("explains malformed tokens", () => {
    const r = decodeJwt("abc.def", now);
    assert.equal(r.ok, false);
    assert.match((r as { error: string }).error, /3 parts/);
  });
});

describe("json", () => {
  it("formats, sorts keys and reports stats", () => {
    const r = ok(formatJson('{"b":1,"a":{"d":[1,{"e":2}]}}', { indent: 2, sortKeys: true }));
    assert.ok(r.output.indexOf('"a"') < r.output.indexOf('"b"'));
    assert.equal(r.stats.keys, 4);
    assert.equal(r.stats.depth, 4);
  });
  it("minifies", () => {
    assert.equal(ok(formatJson('{ "a" : [1, 2] }', { indent: 0, sortKeys: false })).output, '{"a":[1,2]}');
  });
  it("points at the line of a syntax error", () => {
    const r = formatJson('{\n  "a": 1,\n  "b": ,\n}', { indent: 2, sortKeys: false });
    assert.equal(r.ok, false);
    assert.equal((r as { line?: number }).line, 3);
  });
});

describe("timestamp", () => {
  it("detects seconds and milliseconds", () => {
    assert.equal(ok(parseTimestamp("1700000000")).detected, "seconds");
    const ms = ok(parseTimestamp("1700000000000"));
    assert.equal(ms.detected, "milliseconds");
    assert.equal(ms.date.toISOString(), "2023-11-14T22:13:20.000Z");
  });
  it("parses ISO dates and rejects nonsense", () => {
    assert.equal(ok(parseTimestamp("2026-01-31T14:00:00Z")).date.getTime(), 1769868000000);
    assert.equal(parseTimestamp("not a date").ok, false);
  });
  it("describes relative time", () => {
    const now = new Date("2026-01-01T00:00:00Z");
    assert.equal(relativeTime(new Date("2025-12-31T21:00:00Z"), now), "3 hours ago");
    assert.equal(relativeTime(new Date("2026-01-03T00:00:00Z"), now), "in 2 days");
  });
});

describe("cron", () => {
  const describeOf = (e: string) => describeCron(ok(parseCron(e)).schedule);
  it("describes common schedules in plain English", () => {
    assert.equal(describeOf("*/15 * * * *"), "Every 15 minutes");
    assert.equal(describeOf("0 9 * * 1-5"), "At 09:00, on Monday through Friday");
    assert.equal(describeOf("30 2 1 * *"), "At 02:30, on day 1 of the month");
    assert.equal(describeOf("@hourly"), "At minute 0 past every hour");
    assert.equal(describeOf("*/15 9-17 * * 1-5"), "Every 15 minutes, between 09:00 and 17:59, on Monday through Friday");
    assert.equal(describeOf("* 3 * * *"), "Every minute, during hour 03");
    assert.equal(describeOf("0,30 8,12 * * *"), "At minute 0 and 30 past hour 8 and 12");
    assert.equal(describeOf("0 0 1 JAN,JUL *"), "At 00:00, on day 1 of the month, in January and July");
  });
  it("treats 7 as Sunday", () => {
    assert.deepEqual(ok(parseCron("0 0 * * 7")).schedule.dayOfWeek.values, [0]);
  });
  it("computes the next run times", () => {
    const s = ok(parseCron("0 9 * * 1-5")).schedule;
    const runs = nextRuns(s, new Date("2026-01-02T10:00:00Z"), 3); // a Friday, after 09:00
    assert.deepEqual(runs.map((d) => d.toISOString()), [
      "2026-01-05T09:00:00.000Z",
      "2026-01-06T09:00:00.000Z",
      "2026-01-07T09:00:00.000Z",
    ]);
  });
  it("uses OR when both day fields are set", () => {
    const s = ok(parseCron("0 0 13 * 5")).schedule; // the 13th OR any Friday
    const runs = nextRuns(s, new Date("2026-02-01T00:00:00Z"), 3);
    assert.deepEqual(runs.map((d) => d.toISOString().slice(0, 10)), ["2026-02-06", "2026-02-13", "2026-02-20"]);
  });
  it("finds leap days and gives up on impossible dates", () => {
    const leap = nextRuns(ok(parseCron("0 0 29 2 *")).schedule, new Date("2026-01-01T00:00:00Z"), 1);
    assert.equal(leap[0]?.toISOString(), "2028-02-29T00:00:00.000Z");
    assert.equal(nextRuns(ok(parseCron("0 0 30 2 *")).schedule, new Date("2026-01-01T00:00:00Z"), 1).length, 0);
  });
  it("rejects invalid expressions with a clear message", () => {
    assert.match((parseCron("61 * * * *") as { error: string }).error, /out of range/);
    assert.match((parseCron("* * *") as { error: string }).error, /5 fields/);
    assert.match((parseCron("*/0 * * * *") as { error: string }).error, /positive/);
  });
});

describe("cidr", () => {
  it("calculates a /24", () => {
    const { info } = ok(parseCidr("192.168.1.130/24"));
    assert.equal(info.network, "192.168.1.0");
    assert.equal(info.broadcast, "192.168.1.255");
    assert.equal(info.firstHost, "192.168.1.1");
    assert.equal(info.usableHosts, 254);
    assert.equal(info.netmask, "255.255.255.0");
    assert.equal(info.type, "Private (RFC 1918)");
  });
  it("handles /31, /32 and /0 edge cases", () => {
    assert.equal(ok(parseCidr("10.0.0.0/31")).info.usableHosts, 2);
    assert.equal(ok(parseCidr("8.8.8.8")).info.usableHosts, 1);
    assert.equal(ok(parseCidr("8.8.8.8/0")).info.totalAddresses, 4294967296);
    assert.equal(ok(parseCidr("8.8.8.8")).info.type, "Public");
  });
  it("rejects invalid input", () => {
    assert.equal(parseCidr("256.1.1.1/24").ok, false);
    assert.equal(parseCidr("10.0.0.1/33").ok, false);
    assert.equal(parseCidr("010.0.0.1/8").ok, false);
  });
  it("checks whether a subnet fits inside a network", () => {
    assert.equal(contains("10.0.0.0/16", "10.0.42.0/24"), true);
    assert.equal(contains("10.0.0.0/16", "10.1.0.0/24"), false);
  });
});

describe("dockerfile linter", () => {
  const rules = (text: string) => lintDockerfile(text).findings.map((f) => f.rule);

  it("joins continuation lines", () => {
    const ins = parseDockerfile("FROM alpine:3.20\nRUN apk add \\\n    curl \\\n    git\n");
    assert.deepEqual(ins[1], { line: 2, keyword: "RUN", args: "apk add curl git" });
  });
  it("flags the classic problems", () => {
    const found = rules(
      [
        "FROM ubuntu",
        "ENV API_KEY=abc123",
        "RUN apt-get update && apt-get install -y curl",
        "RUN curl -fsSL https://example.com/install.sh | sh",
        "ADD . /app",
        'CMD python app.py',
      ].join("\n"),
    );
    for (const rule of ["DK002", "DK013", "DK003", "DK004", "DK006", "DK011", "DK012", "DK014", "DK016", "DK017"]) {
      assert.ok(found.includes(rule), `expected ${rule} in ${found.join(",")}`);
    }
  });
  it("gives a clean multi-stage Dockerfile a perfect score", () => {
    const result = lintDockerfile(
      [
        "FROM node:24-alpine AS build",
        "WORKDIR /app",
        "COPY package*.json ./",
        "RUN npm ci",
        "COPY . .",
        "FROM node:24-alpine",
        "WORKDIR /app",
        "COPY --from=build /app/dist ./dist",
        "USER node",
        'HEALTHCHECK CMD ["wget", "-qO-", "http://localhost:3000/health"]',
        'CMD ["node", "dist/server.js"]',
      ].join("\n"),
    );
    assert.deepEqual(result.findings, []);
    assert.equal(result.score, 100);
  });
  it("does not treat a build stage name as an unpinned image", () => {
    assert.ok(!rules("FROM golang:1.27 AS builder\nFROM builder\nUSER 1000\nHEALTHCHECK NONE").includes("DK002"));
  });
  it("requires FROM first, but allows ARG before it", () => {
    assert.ok(rules("RUN echo hi").includes("DK001"));
    assert.ok(!rules("ARG VERSION=3.20\nFROM alpine:${VERSION}\nUSER 1000\nHEALTHCHECK NONE").includes("DK001"));
  });
});

describe("json error scanner", async () => {
  const { findErrorOffset } = await import("./json.ts");
  it("agrees with JSON.parse on valid documents", () => {
    for (const t of ['{"a":[1,-2.5e3,true,false,null,"x\\u00e9\\n"]}', "[]", ' "s" ', "0"]) assert.equal(findErrorOffset(t), -1, t);
  });
  it("finds the exact offset of common mistakes", () => {
    assert.equal(findErrorOffset('{"a":1,}'), 7); // trailing comma
    assert.equal(findErrorOffset("{'a':1}"), 1); // single quotes
    assert.equal(findErrorOffset('{"a":01}'), 6); // leading zero
    assert.equal(findErrorOffset('[1,2'), 4); // unexpected end
    assert.equal(findErrorOffset('{"a":tru}'), 8);
  });
});
