import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkStudents, csvCell, parseCsv, toCsv } from "../src/lib/csv";
import { createToken, readToken } from "../src/lib/token";
import { generatePin, isObviousPin } from "../src/lib/pin";
import { seal, unseal } from "../src/lib/seal";
import { questionFileSchema, toQuestionRow } from "../src/lib/question-file";
import { base32, codeAt, inFours, matchStep, newBackupCode, tidyPassword } from "../src/lib/totp";

const sample = () => JSON.parse(readFileSync("tests/sample-test.json", "utf8"));

describe("PINs", () => {
  it.each(["0000", "1111", "1234", "4321", "1212", "1122"])("treats %s as obvious", (p) => {
    expect(isObviousPin(p)).toBe(true);
  });
  it.each(["4827", "9035", "1357"])("allows %s", (p) => expect(isObviousPin(p)).toBe(false));
  it("always makes 4 digits that are not obvious", () => {
    for (let i = 0; i < 5000; i++) {
      const p = generatePin();
      expect(p).toMatch(/^\d{4}$/);
      expect(isObviousPin(p)).toBe(false);
    }
  });
});

describe("sealed PINs", () => {
  const key = Buffer.alloc(32, 7).toString("base64url");
  it("opens again with the same key and student only", () => {
    const sealed = seal("4827", "student-1", key);
    expect(unseal(sealed, "student-1", key)).toBe("4827");
    expect(unseal(sealed, "student-2", key)).toBeNull();
    expect(unseal(sealed, "student-1", Buffer.alloc(32, 8).toString("base64url"))).toBeNull();
    expect(unseal("v1.broken", "student-1", key)).toBeNull();
  });
  it("looks different every time, so equal PINs cannot be spotted", () => {
    expect(seal("4827", "s", key)).not.toBe(seal("4827", "s", key));
  });
});

describe("question file", () => {
  it("accepts the sample test and keeps <table> as plain text", () => {
    const file = questionFileSchema.parse(sample());
    expect(file.tests[0].questions).toHaveLength(15);
    const row = toQuestionRow(file.tests[0].questions[1], "t", 2);
    expect(row.options[2]).toEqual({ id: "c", text: "<table>" });
    expect(row.correct_option_id).toBe("c");
  });
  it("rejects a wrong number of options, and an answer that is not an option", () => {
    const a = sample();
    a.tests[0].questions[0].options.pop();
    expect(questionFileSchema.safeParse(a).success).toBe(false);
    const b = sample();
    b.tests[0].questions[2].answer = "C"; // true/false has only A and B
    expect(questionFileSchema.safeParse(b).success).toBe(false);
  });
});

describe("CSV", () => {
  it("reads quotes, commas, Windows line ends and Excel's marker", () => {
    expect(parseCsv('\uFEFFa,b\r\n"x, ""y""",2\r\n\r\n')).toEqual([["a", "b"], ['x, "y"', "2"]]);
  });
  it.each(["=1+1", "+1", "-1", "@SUM(A1)", " =1"])("stops %s running as a formula", (v) => {
    expect(csvCell(v)).toBe(`'${v}`);
  });
  it("leaves numbers alone and survives a round trip", () => {
    expect(csvCell(-1)).toBe("-1");
    expect(parseCsv(toCsv([["A, B", 3]]))).toEqual([["A, B", "3"]]);
  });
  it("accepts a good class list and reports each bad row", () => {
    const head = "section,roll_no,name\n";
    expect(checkStudents(head + "a,1,Asha\n8-B,2,Dev", new Set())).toEqual({
      errors: [], students: [{ section: "A", roll_no: 1, name: "Asha" }, { section: "B", roll_no: 2, name: "Dev" }] });
    const bad = checkStudents(head + "D,1,X\nA,0,X\nA,5,\nA,6,X\nA,6,Y\nA,7,Z", new Set(["A-7"]));
    expect(bad.errors.map((e) => e.row)).toEqual([2, 3, 4, 6, 7]);
    expect(checkStudents("name,roll\nX,1", new Set()).errors).toHaveLength(1);
  });
});

describe("student session token", () => {
  const secret = "s".repeat(43);
  it("works for 60 minutes and no longer", () => {
    const t = createToken("id", 1, secret, 0);
    expect(readToken(t, secret, 59 * 60_000)).toMatchObject({ sid: "id", ver: 1 });
    expect(readToken(t, secret, 60 * 60_000)).toBeNull();
  });
  it("refuses changed, badly signed or broken tokens", () => {
    const [, mac] = createToken("id", 1, secret).split(".");
    const forged = Buffer.from(JSON.stringify({ sid: "other", ver: 1, exp: Date.now() + 1e6 })).toString("base64url");
    for (const t of [`${forged}.${mac}`, createToken("id", 1, "x".repeat(43)), "a.b", "a", "", undefined])
      expect(readToken(t, secret)).toBeNull();
  });
});

describe("authenticator codes", () => {
  const secret = Buffer.from("12345678901234567890");
  // The reference values of RFC 6238, last 6 digits.
  it.each([[59, "287082"], [1111111109, "081804"], [1111111111, "050471"], [1234567890, "005924"], [2000000000, "279037"], [20000000000, "353130"]])(
    "at second %i the code is %s", (t, code) => {
      expect(codeAt(secret, Math.floor(t / 30))).toBe(code);
      expect(matchStep(secret, code, t * 1000)).toBe(Math.floor(t / 30));
    });
  it("accepts a phone clock that is 30 seconds off, not more", () => {
    const now = 3_000_000;
    for (const off of [-1, 0, 1]) expect(matchStep(secret, codeAt(secret, 100 + off), now)).toBe(100 + off);
    for (const off of [-2, 2]) expect(matchStep(secret, codeAt(secret, 100 + off), now)).toBeNull();
    for (const bad of ["", "28708", "2870822", "abcdef"]) expect(matchStep(secret, bad, now)).toBeNull();
  });
  it("writes the key the way the app reads it", () => {
    expect(base32(secret)).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
  });
  it("makes backup codes that work with or without dashes, and leaves a password alone", () => {
    const code = newBackupCode();
    expect(code).toMatch(/^[A-Z2-7]{20}$/);
    expect(newBackupCode()).not.toBe(code);
    expect(tidyPassword(inFours(code).toLowerCase())).toBe(code);
    expect(tidyPassword("57se-0236-kd36-1by8-cset")).toBe("57SEO236KD36IBYBCSET");
    expect(tidyPassword("my old-password 1")).toBe("my old-password 1");
  });
});
