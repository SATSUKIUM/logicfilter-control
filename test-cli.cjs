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
assert.equal(per32.match(/class="lut-front"/g).length,1);
assert.equal(per32.match(/stroke-dasharray/g).length,2);
for (const part of ["SubTR 0","5/8 inputs","256 × 32 bit","Front LUT","Parent LUT · 4 × 1 bit","TR[0]","TR[1]",">NOT<","Indexed Mark","Finish","Mask 0x00000000"]) {
  assert.ok(per32.includes(part),part);
}
assert.doesNotMatch(per32,/tr-mask|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u);
assert.equal(per32.match(/>OR</g).length,1);
const repeated=draw("0 | 0",signals);
assert.equal(repeated.match(/>AND</g).length,2);
assert.equal(repeated.match(/TR\[0\]/g).length,1);
assert.match(repeated,/>Unused</);
assert.doesNotMatch(draw("0","(0 1 7 0)"),/>OR</);
const five=draw("31","(31 1 0 0) (31 1 8 0) (31 1 16 0) (31 1 24 0) (31 1 32 0)");
assert.equal(five.match(/data-subtr=/g).length,1);
assert.equal(five.match(/>OR</g).length,1);
assert.match(five,/TR\[31\]/);
assert.match(draw("RPN 0 8 &"),/Parent LUTs/);
assert.doesNotMatch(draw("0"),/lut-front|tr-bit/);
assert.match(draw("31","(31 1 255 0)"),/1\/8 inputs/);
assert.match(draw("0","(0-1 1 7 0) (0-1 1 8 0)"),/2\/8 inputs/);
assert.match(draw("0","(0-1 1 0 0)"),/1\/8 inputs/);
const mixed=draw("0 & 1","(0-0 1 0 0) (0-0 2 0 0) (0-1 1 1 0) (0-1 2 1 0) (1 1 2 0) (1 2 2 0)");
assert.equal(mixed.match(/lut-front/g).length,1);
assert.match(mixed,/6\/8 inputs/);
assert.equal(mixed.match(/>OR</g).length,2);
// Direct inputs take slots, and a full bank can still reuse a signal.
const subgroup=(id,start,count)=>Array.from({length:count},(_,i)=>"(0-"+id+" "+(1+i%2)+" "+(start+i)+" 0)").join(" ");
const eight=subgroup(0,0,5)+" "+subgroup(1,5,3);
const packed=draw("0",eight+" (0 2 9 0)");
assert.equal(packed.match(/lut-front/g).length,2);
assert.match(packed,/8\/8 inputs/);
assert.match(packed,/1\/8 inputs/);
assert.equal(draw("0",eight+" (0 1 0 0)").match(/lut-front/g).length,1);
assert.equal(draw("0",eight+" "+subgroup(2,8,2)).match(/lut-front/g).length,2);
const shared=draw("0",subgroup(0,0,5)+" "+subgroup(1,0,2)+" "+subgroup(1,5,3));
assert.equal(shared.match(/lut-front/g).length,1);
assert.match(shared,/8\/8 inputs/);
assert.equal(draw("0",subgroup(0,0,5)+" "+subgroup(1,0,2).replace(" 0)"," 1)")+" "+subgroup(1,5,3)).match(/lut-front/g).length,2);
assert.match(draw("0",subgroup(0,0,8)+" (0-0 1 0 0)"),/8\/8 inputs/);
for (const [raw,message] of [[subgroup(0,0,9),/前段LUT/],["(0 1 256 0)",/255/]]) {
  const result=run("--per32","0","-s",raw);
  assert.equal(result.status,1);
  assert.match(result.stderr,message);
  assert.equal(result.stdout,"");
}
assert.equal(run("0","-s","(0 1 256 0)").status,0);

// Signed delay, numeric FEM order, stable ties, direct inputs and an unused
// parent. A duplicated row neither takes a bit nor changes term order.
const {compile,per32Plan}=require("./ui/circuit.js");
const raw="(31 2 4 0) (1-0 10 0 0) (0-0 2 3 -1) (0-0 2 3 -1) (1-0 2 3 1) (0-0 2 3 -3) (31 10 0 0)";
for (const expr of ["0 & 1","31 | 1 | 0","1 | 1"]) {
  const {blocks}=per32Plan(compile(raw,expr));
  assert.equal(blocks.length,1);
  assert.deepEqual([...blocks[0].slots.keys()],["2/3/1","10/0/0","2/3/-3","2/3/-1","2/4/0"]);
  for (let i=0;i<256;i++) {
    assert.equal(blocks[0].table[i],((i&3)===3?2:0)+((i&12)===12?1:0)+(i&18?0x80000000:0));
  }
}
console.log("CLI PASS");
