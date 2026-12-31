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
const signals="(0-0 1 0 0) (0-0 1 1 0) (0-1 1 8 0) (0-1 1 9 0) (1 1 10 0)";
const draw=(expr,raw)=> {
  const result=run("--per32",expr,...(raw?["-s",raw]:[]));
  assert.equal(result.status,0,result.stderr);
  return result.stdout;
};
assert.doesNotMatch(full.stdout,/stroke-dasharray/);
const per32=draw("0 & !1",signals);
assert.equal(per32.match(/class="lut-front"/g).length,2);
assert.equal(per32.match(/stroke-dasharray/g).length,3);
for (const part of ["ch 0–7","ch 8–15","256 × 32 bit",'class="tr-mask"',"親LUT · 4 × 1 bit",">NOT<"]) {
  assert.ok(per32.includes(part),part);
}
assert.equal(draw("0 | 0",signals).match(/>AND</g).length,2);
assert.match(draw("RPN 0 8 &"),/親LUT群/);
assert.doesNotMatch(draw("0"),/lut-front|tr-mask/);
assert.match(draw("31","(31 1 39 0)"),/SubTR 4/);
assert.match(draw("0","(0-1 1 0 0) (0-1 2 0 0)"),/仮配置/);
assert.match(draw("0","(0-1 1 0 0) (0-1 1 0 -2)"),/仮配置/);
for (const raw of ["(0-1 1 7 0) (0-1 1 8 0)",
  Array.from({length:9},(_,i)=>"(0-1 1 "+i+" 0)").join(" ")]) {
  const result=run("--per32","0","-s",raw);
  assert.equal(result.status,1);
  assert.match(result.stderr,/前段LUT/);
  assert.equal(result.stdout,"");
}
console.log("CLI PASS");
