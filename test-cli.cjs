const assert = require("node:assert/strict");
const {spawnSync} = require("node:child_process");
const {join} = require("node:path");
const run = (...args) => spawnSync(process.execPath, [join(__dirname,"logicfilter-diagram"), ...args], {encoding:"utf8"});
const simple = run("0 & !1");
assert.equal(simple.status, 0, simple.stderr);
for (const part of ["<svg ", ">G0<", ">G1<", ">AND<", ">NOT<", "&amp;", "</svg>"]) {
  assert.ok(simple.stdout.includes(part), part);
}
const full = run("-s", "(0-1 10 1 0) (0-1 10 2 -1) (1 10 3 0)", "-e", "RPN 0 1 |");
assert.equal(full.status, 0, full.stderr);
assert.match(full.stdout, /\(0-1 10 2 -1\)/);
assert.match(full.stdout, />OR</);
for (const args of [["32"], ["0 &"], ["1", "-s", "(0 10 0 0)"], ["0", "-s", ""], []]) {
  const result = run(...args);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, "");
  assert.ok(result.stderr);
}
console.log("CLI PASS");
