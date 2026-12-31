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
// Count distinct input bits in single-bank diagrams, including shared signals.
const slotCount=svg=>new Set(Array.from(svg.matchAll(/data-slot="(\d+)"/g),m=>m[1])).size;
const per32=draw("0 & !1",signals);
assert.equal(per32.match(/class="lut-front"/g).length,1);
assert.equal(per32.match(/stroke-dasharray/g).length,2);
assert.equal(slotCount(per32),4);
for (const part of [">Front LUT 0<",">Parent LUT<",">G0<",">G1<",">NOT<",">G0-0<",">G0-1<"]) {
  assert.ok(per32.includes(part),part);
}
assert.doesNotMatch(per32,/Input 0x|Fire 0x|Per32|Indexed Mark|Finish|TR =|256 × 32 bit|Fire\[|TR\[|tr-mask|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u);
assert.equal(per32.match(/>OR</g).length,1);
const repeated=draw("0 | 0",signals);
assert.equal(repeated.match(/>AND</g).length,2);
assert.equal(repeated.match(/>G0</g).length,1);
assert.match(repeated,/>Unused</);
assert.match(repeated,/<circle [^>]*r="4"/);
assert.doesNotMatch(repeated,/rx="14"/);
assert.doesNotMatch(draw("0","(0 1 7 0)"),/>OR</);
const five=draw("31","(31 1 0 0) (31 1 8 0) (31 1 16 0) (31 1 24 0) (31 1 32 0)");
assert.doesNotMatch(five,/lut-front|data-subtr=|data-slot=/);
assert.equal(five.match(/data-direct=/g).length,5);
assert.equal(five.match(/>OR</g).length,1);
assert.equal(five.match(/>G31</g).length,1);
assert.match(draw("RPN 0 8 &"),/Parent LUTs/);
assert.doesNotMatch(draw("0"),/lut-front|tr-bit/);
assert.doesNotMatch(draw("31","(31 1 255 0)"),/lut-front/);
assert.equal(slotCount(draw("0","(0-1 1 7 0) (0-1 1 8 0)")),2);
assert.doesNotMatch(draw("0","(0-1 1 0 0)"),/lut-front/);
const mixed=draw("0 & 1","(0-0 1 0 0) (0-0 2 0 0) (0-1 1 1 0) (0-1 2 1 0) (1 1 2 0) (1 2 2 0)");
assert.equal(mixed.match(/lut-front/g).length,1);
assert.equal(slotCount(mixed),4);
assert.equal(mixed.match(/>OR</g).length,2);
// Direct inputs never consume slots, even when a signal also feeds an AND.
const subgroup=(id,start,count)=>Array.from({length:count},(_,i)=>"(0-"+id+" "+(1+i%2)+" "+(start+i)+" 0)").join(" ");
const eight=subgroup(0,0,5)+" "+subgroup(1,5,3);
const packed=draw("0",eight+" (0 2 9 0)");
assert.equal(packed.match(/lut-front/g).length,1);
assert.equal(slotCount(packed),8);
assert.equal(packed.match(/data-direct=/g).length,1);
assert.equal(draw("0",eight+" (0 1 0 0)").match(/lut-front/g).length,1);
const twoBanks=draw("0",eight+" "+subgroup(2,8,2));
assert.equal(twoBanks.match(/lut-front/g).length,2);
assert.deepEqual(twoBanks.match(/>Front LUT [0-9]+</g),[">Front LUT 0<",">Front LUT 1<"]);
const shared=draw("0",subgroup(0,0,5)+" "+subgroup(1,0,2)+" "+subgroup(1,5,3));
assert.equal(shared.match(/lut-front/g).length,1);
assert.equal(slotCount(shared),8);
assert.equal(draw("0",subgroup(0,0,5)+" "+subgroup(1,0,2).replace(" 0)"," 1)")+" "+subgroup(1,5,3)).match(/lut-front/g).length,2);
assert.equal(slotCount(draw("0",subgroup(0,0,8)+" (0-0 1 0 0)")),8);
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
  const {blocks,direct}=per32Plan(compile(raw,expr));
  assert.equal(blocks.length,1);
  assert.deepEqual([...blocks[0].slots.keys()],["2/3/1","10/0/0","2/3/-3","2/3/-1"]);
  assert.deepEqual(direct.map(d=>[d.label,d.term.key]),[["G31","2/4/0"],["G31","10/0/0"]]);
  assert.deepEqual(blocks[0].outputs.map(o=>o.label),["G1","G0"]);
  for (let i=0;i<256;i++) {
    assert.equal(blocks[0].table[i],((i&3)===3?1:0)+((i&12)===12?2:0));
  }
}
// Changing the parent or adding direct inputs cannot alter the front table.
// Exercise unpreset IDs, multiple FEMs, overlap, duplicates and the output limit.
for (const g of [0,7,19,31]) {
  const terms="("+g+"-3 2 7 0) ("+g+"-3 1 7 0) ("+g+"-9 2 7 0) ("+g+"-9 3 7 0)";
  for (const extra of ["","("+g+" 1 7 0) ("+g+" 2 7 -1)"]) {
    const {blocks,direct}=per32Plan(compile(terms+extra,String(g)));
    assert.equal(blocks.length,1);
    assert.equal(blocks[0].slots.size,3);
    assert.equal(direct.length,extra?2:0);
    assert.deepEqual(blocks[0].outputs.map(o=>o.term.label),["G"+g+"-3","G"+g+"-9"]);
    for (let x=0;x<256;x++)
      assert.equal(blocks[0].table[x],Number((x&3)===3)+2*Number((x&6)===6));
  }
}
const many=Array.from({length:33},(_,i)=>subgroup(i,0,2)).join(" ");
const banks=per32Plan(compile(many,"0")).blocks;
assert.deepEqual(banks.map(b=>b.table[3]),[0xffffffff,1]);
console.log("CLI PASS");
