// node --test work/bench/localusers/
// The checks and text handling in build.js. The PowerShell template itself is private, so the test that
// runs the finished script in Windows PowerShell sits beside it in the private bench-docs folder.
import test from "node:test";
import assert from "node:assert/strict";
import { buildScript, checkRows, fileText, fillTemplate, makePassword, nameProblem, parsePaste, passwordWarning, psQuote } from "./build.js";

const row = (name, password, more) => Object.assign({ name, password, kind: "Users", neverExpires: true, cannotChange: true }, more);

test("quoting leaves $ and backticks alone and doubles every kind of single quote", () => {
  assert.equal(psQuote("Pa$word`1\""), "'Pa$word`1\"'");
  assert.equal(psQuote("it's"), "'it''s'");
  assert.equal(psQuote("\u2018a\u2019"), "'\u2018\u2018a\u2019\u2019'");
});

test("names Windows refuses are refused here", () => {
  for (const ok of ["jsmith", "Front Desk", "j.smith-2", "a".repeat(20), "Jos\u00e9"]) assert.equal(nameProblem(ok), "", ok);
  for (const bad of ["", "a".repeat(21), "a/b", "a\\b", "a@b", "a:b", "[x]", "dot.", "Guest", "ADMINISTRATOR", "a\tb"]) assert.notEqual(nameProblem(bad), "", bad);
});

test("blank rows are ignored, half-filled and repeated ones are not", () => {
  const c = checkRows([row("", ""), row("ann", ""), row("", "x"), row("Bob", "p"), row("bob ", "p")]);
  assert.equal(c[0].blank, true);
  assert.match(c[1].password, /Enter a password/);
  assert.match(c[2].name, /Enter a username/);
  assert.match(c[3].name, /more than once/);
  assert.match(c[4].name, /more than once/);
});

test("weak passwords get a warning, made ones never do", () => {
  assert.match(passwordWarning("short1!A", "ann"), /Shorter/);
  assert.match(passwordWarning("xxjsmithxx99A!", "jsmith"), /username/);
  assert.match(passwordWarning("alllowercaseletters", "ann"), /three of/);
  for (let i = 0; i < 20000; i++) {
    const p = makePassword("ann");
    assert.equal(p.length, 16);
    assert.equal(passwordWarning(p, "ann"), "");
    assert.doesNotMatch(p, /[0O1lI]/);
  }
});

test("a password that looks like a placeholder or a replace pattern is kept as typed", () => {
  const s = buildScript("{{USERS}} | {{DESCRIPTION}}", [row("ann", "$&{{DESCRIPTION}}$1")], { description: "d", made: "", version: "" });
  assert.ok(s.includes("'$&{{DESCRIPTION}}$1'"));
  assert.ok(s.endsWith("| 'd'"));
  assert.equal(fillTemplate("{{OTHER}}", {}), "{{OTHER}}");
});

test("the preview hides passwords", () => {
  const s = buildScript("{{USERS}}", [row("ann", "secret-one")], { description: "", made: "", version: "", mask: true });
  assert.ok(!s.includes("secret-one"));
  const some = buildScript("{{USERS}}", [row("ann", "secret-one"), row("bob", "secret-two", { shown: true })], { description: "", made: "", version: "", mask: true });
  assert.ok(!some.includes("secret-one") && some.includes("secret-two"));
  const real = buildScript("{{USERS}}", [row("ann", "secret-one", { shown: false })], { description: "", made: "", version: "" });
  assert.ok(real.includes("'secret-one'"), "the real script never depends on what is shown");
});

test("the file starts with a byte order mark and uses Windows line endings", () => {
  assert.equal(fileText("a\nb\r\nc"), "\ufeffa\r\nb\r\nc");
});

test("a pasted column of names, or names and passwords", () => {
  assert.deepEqual(parsePaste("ann\r\n\r\n bob \r\n"), [{ name: "ann", password: "" }, { name: "bob", password: "" }]);
  assert.deepEqual(parsePaste("ann\tp w\nbob\tq"), [{ name: "ann", password: "p w" }, { name: "bob", password: "q" }]);
});
