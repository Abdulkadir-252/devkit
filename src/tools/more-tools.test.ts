import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { hashText, sameHash } from "./hash.ts";
import { CHARSETS, generatePassword, uuid } from "./random.ts";
import { groupNames, runRegex } from "./regex.ts";
import { decodeUrl, encodeUrl, parseUrl } from "./url.ts";

describe("hash", () => {
  it("matches published test vectors", async () => {
    assert.equal(await hashText("abc", "SHA-256"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    assert.equal(await hashText("abc", "SHA-1"), "a9993e364706816aba3e25717850c26c9cd0d89d");
    assert.equal(await hashText("", "SHA-256"), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  });
  it("compares pasted checksums loosely, but never treats empty as equal", () => {
    assert.ok(sameHash(" SHA256:AB12 ", "ab12"));
    assert.ok(!sameHash("ab13", "ab12"));
    assert.ok(!sameHash("", ""));
  });
});

describe("password", () => {
  it("has the right length and at least one of every chosen set", () => {
    for (let i = 0; i < 200; i++) {
      const { password } = generatePassword({ length: 8, sets: ["lower", "upper", "digits", "symbols"] });
      assert.equal(password.length, 8);
      for (const set of Object.values(CHARSETS)) assert.ok([...password].some((c) => set.includes(c)), password);
    }
  });
  it("can leave out lookalike characters", () => {
    for (let i = 0; i < 50; i++) assert.doesNotMatch(generatePassword({ length: 60, sets: ["lower", "upper", "digits"], avoidLookalikes: true }).password, /[lI1O0o]/);
  });
  it("reports strength, and handles no sets and odd lengths", () => {
    assert.equal(generatePassword({ length: 20, sets: ["digits"] }).bits, 66);
    assert.deepEqual(generatePassword({ length: 20, sets: [] }), { password: "", bits: 0 });
    assert.equal(generatePassword({ length: Number.NaN, sets: ["lower", "digits"] }).password.length, 2);
    assert.equal(generatePassword({ length: 9999, sets: ["lower"] }).password.length, 128);
  });
  it("throws away bytes that would make some characters more likely", () => {
    const bytes = [255, 250, 7]; // for 10 digits only 0–249 are fair
    const { password } = generatePassword({ length: 1, sets: ["digits"] }, (b) => b.fill(bytes.shift()!));
    assert.equal(password, "7");
  });
});

describe("uuid", () => {
  it("sets the version and variant bits", () => {
    assert.match(uuid(4), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.match(uuid(7), /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
  it("puts the time first in version 7 (RFC 9562 example)", () => {
    assert.equal(uuid(7, 0x017f22e279b0, (b) => b.fill(0)).slice(0, 13), "017f22e2-79b0");
    assert.ok(uuid(7, 1000) < uuid(7, 2000));
  });
});

describe("url", () => {
  it("splits a URL and decodes its query", () => {
    const r = parseUrl("https://ada@example.com:8443/a%20b?q=caf%C3%A9+au+lait&q=2&empty=#top");
    assert.ok(r.ok);
    assert.deepEqual(r.parts, [["Scheme", "https"], ["Host", "example.com"], ["Port", "8443"], ["Path", "/a b"], ["Fragment", "top"], ["User", "ada"]]);
    assert.deepEqual(r.params, [["q", "café au lait"], ["q", "2"], ["empty", ""]]);
  });
  it("explains what is wrong", () => {
    assert.match((parseUrl("example.com") as { error: string }).error, /scheme/);
    assert.match((decodeUrl("100%") as { error: string }).error, /position 4/);
    assert.match((decodeUrl("%FF") as { error: string }).error, /UTF-8/);
    assert.equal(encodeUrl("\ud83d").ok, false);
  });
  it("round-trips text", () => {
    const text = "Çankaya & 50% off? ✓ a+b";
    const enc = encodeUrl(text);
    assert.ok(enc.ok);
    assert.deepEqual(decodeUrl(enc.text), { ok: true, text });
    assert.deepEqual(decodeUrl("a+b", false), { ok: true, text: "a+b" });
  });
});

describe("regex", () => {
  it("lists matches with numbered and named groups", () => {
    const r = runRegex("(?<year>\\d{4})-(\\d\\d)", "g", "2026-12 and 2027-01");
    assert.ok(r.ok);
    assert.deepEqual(r.matches.map((m) => [m.index, m.text]), [[0, "2026-12"], [12, "2027-01"]]);
    assert.deepEqual(r.matches[0]!.groups, [{ name: "year", value: "2026" }, { name: "2", value: "12" }]);
  });
  it("stops after one match without g, survives empty matches and caps long lists", () => {
    const one = runRegex("a", "", "aaa");
    assert.ok(one.ok && one.matches.length === 1);
    const empty = runRegex("x*", "g", "ab");
    assert.ok(empty.ok && empty.matches.length === 3);
    const many = runRegex("a", "g", "a".repeat(20), 10);
    assert.ok(many.ok && many.more && many.matches.length === 10);
  });
  it("reports a bad pattern", () => {
    assert.equal(runRegex("(", "g", "x").ok, false);
  });
  it("is not fooled by brackets that are not groups", () => {
    assert.deepEqual(groupNames("\\((a)[(](?:b)(?<c>d)(?<=e)(?!f)"), [null, "c"]);
  });
});
