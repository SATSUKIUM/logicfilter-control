"use strict";
let english = false;
const tr = (ja,en) => english ? en : ja;
const $ = id => document.getElementById(id);
function check(ok, message) { if (!ok) throw Error(message); }
function alias(i) {
  return (i >= 26 ? alias(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + i % 26);
}
function number(s) {
  check(/^(?:0x[\da-f]+|0[0-7]*|[1-9]\d*)$/i.test(s), tr("数値を確認してください　","Check the number: ") + s);
  const x = /^0\d/.test(s) ? parseInt(s, 8) : Number(s);
  check(x <= 0xffffffff, tr("数値が大きすぎます　","Number too large: ") + s);
  return x;
}
function compile(raw, expression) {
  const rows = [], groups = new Map(), used = new Set();
  const entries = raw?.match(/\([^()]*\)|[^\s]+/g) || [];
  check(raw === undefined || entries.length, tr("trigger-signals を入力してください。","Enter trigger-signals."));
  for (const entry of entries) {
    const fields = entry.slice(1,-1).trim().split(/\s+/);
    check(entry.startsWith("(") && entry.endsWith(")") && fields.length === 4,
      tr("各入力を括弧付きの4項目で指定してください　","Use four fields in parentheses for each input: ") + entry);
    const [id,fem,ch,shift] = fields;
    const parts = id.split("-").map(number), [g,s] = parts;
    check(g < 32 && parts.length <= 2 && s !== 0xffffffff, tr("グループ指定を確認してください　","Check the group ID: ") + id);
    const delta = number(shift.replace(/^[+-]/,"")) * (shift.startsWith("-") ? -1 : 1);
    check(delta >= -2147483648 && delta <= 2147483647, tr("オフセットが範囲外です。","Offset out of range."));
    const address = number(fem);
    const dotted = [24,16,8,0].map(bits=>(address >>> bits) & 255).join(".");
    const key = [address, number(ch), delta].join("/");
    const row = {key, label:alias(rows.length), entry:"("+fields.join(" ")+")", decimal:"("+[id,dotted,ch,shift].join(" ")+")", depth:0};
    rows.push(row);
    if (!groups.has(g)) groups.set(g, new Map());
    const branches = groups.get(g), branch = s === undefined ? row : s;
    if (!branches.has(branch)) branches.set(branch, []);
    branches.get(branch).push(row);
    check(branches.get(branch).length <= 31, tr("サブグループの入力は31個までです。","A subgroup accepts at most 31 inputs."));
  }
  const gate = (op, children, label="", depth=1+Math.max(...children.map(c=>c.depth))) =>
    ({op, children, label, depth});
  function group(g) {
    if (raw === undefined) {
      check(g < 32, tr("グループ番号は 0〜31 です。","Group IDs must be 0–31."));
      return {key:"G"+g, label:"G"+g, entry:"", decimal:"", depth:0};
    }
    check(groups.has(g), "G"+g+tr(" に対応する入力がありません。"," has no inputs."));
    used.add(g);
    const branches = Array.from(groups.get(g), ([s, inputs]) =>
      typeof s === "number" ? gate("&",inputs,"G"+g+"-"+s,1) : inputs[0]);
    return gate("|",branches,"G"+g,2);
  }
  const stack = [], ops = [], priority = {"!":3,"&":2,"|":1,"(":0};
  const rpn = /^(RPN|rpn)\s/.test(expression.trim());
  const source = expression.trim().replace(/^(RPN|rpn)\s+/,"");
  const tokens = source.match(/\d+|\S/g) || [];
  check(tokens.length < 512, tr("式が長すぎます。","The expression is too long."));
  const invalid = tr("trigger-expression の演算子、括弧、グループ番号を確認してください。","Check the operators, parentheses and group IDs in trigger-expression.");
  function apply(op) {
    const n = op === "!" ? 1 : 2;
    check(priority[op] && stack.length >= n, invalid);
    stack.push(gate(op, stack.splice(-n)));
  }
  let operand = true;
  for (const t of tokens) {
    if (/^\d+$/.test(t)) {
      check(rpn || operand,invalid);
      stack.push(group(Number(t)));
      operand = false;
    } else if (rpn) apply(t);
    else if (t === "(" || t === "!") {
      check(operand, invalid);
      ops.push(t);
    } else if (t === ")") {
      check(!operand,invalid);
      while (ops.length && ops.at(-1)!=="(") apply(ops.pop());
      check(ops.pop()==="(",invalid);
    } else {
      check(!operand && (t==="&" || t==="|"),invalid);
      while (ops.length && priority[ops.at(-1)] >= priority[t]) apply(ops.pop());
      ops.push(t);
      operand = true;
    }
  }
  while (ops.length) apply(ops.pop());
  check(stack.length===1,invalid);
  const unused = [...groups.keys()].filter(g=>!used.has(g));
  return {rows, root:stack[0], unused:unused.map(group)};
}
function formula(node) {
  if (node.key) return node.label;
  const parts = node.children.map(formula);
  if (node.op==="!") return "!"+parts[0];
  return parts.length===1 ? parts[0] : "("+parts.join(" "+node.op+" ")+")";
}
// Size each pair from its contents, before breaking the SVG into lines.
function formatExpression(source,svg=false,limit=Infinity){
  const stack=[], heights=[];
  for(let i=0;i<source.length;i++){
    if(source[i]==="(") stack.push({start:i,height:0});
    if(source[i]!==")"||!stack.length) continue;
    const pair=stack.pop();
    heights[pair.start]=heights[i]=pair.height;
    const parent=stack.at(-1);
    if(parent) parent.height=Math.max(parent.height,pair.height+1);
  }
  const lines=[""];
  let width=0;
  for(const match of source.matchAll(/\S+/g)){
    const word=match[0];
    if(width && width+1+word.length>limit){lines.push("");width=0;}
    if(width){lines[lines.length-1]+=" ";width++;}
    width+=word.length;
    lines[lines.length-1]+=word.split("").map((ch,j)=>{
      const h=heights[match.index+j];
      if(!h) return ch==="&"?"&amp;":ch==="<"?"&lt;":ch;
      const extra=0.9*h/(h+3);
      return svg
        ? '<tspan font-size="'+(13*(1+extra))+'" baseline-shift="'+(-4.5*extra)+'">'+ch+'</tspan>'
        : '<span style="font-size:'+(1+extra)+'em;vertical-align:'+(-0.35*extra/(1+extra))+'em;line-height:1">'+ch+'</span>';
    }).join("");
  }
  return lines;
}
const active = new Set();
let decimal = false;
function diagram(model, expr, interactive=false) {
  const entry = row=>decimal ? row.decimal : row.entry;
  expr=expr.replace(/\d+/g, id=>"G"+Number(id));
  const {root, rows, unused} = model;
  const left = Math.max(278,...rows.map(r=>Math.max(r.entry.length,r.decimal.length)*8.5+80));
  const x = d=>left+138*d;
  const trigX = x(root.depth)+165;
  const width = trigX+140;
  const ink = "#2e2d2c", green = "#17593e";
  let y=86, wires="", nodes="", index=0;
  const text=(a,b,t,size=13,color=ink,anchor="middle") =>
    '<text x="'+a+'" y="'+b+'" text-anchor="'+anchor+'" font-size="'+size+'" fill="'+color+'">'+t+'</text>';
  function place(n) {
    if (n.key) {
      const on=active.has(n.key), color=on?green:"#606566";
      nodes+='<g role="button" tabindex="0" aria-pressed="'+on+'" data-input="'+index+++'" data-key="'+n.key+'" style="cursor:pointer">'+
        '<rect x="14" y="'+(y-18)+'" width="'+(left-14)+'" height="36" rx="7" stroke="'+color+'" fill="'+(on?"#d4f1df":"#eeeeee")+'"/>'+
        '<circle cx="31" cy="'+y+'" r="5" stroke="'+color+'" fill="'+(on?green:"white")+'"/>'+
        text(52,y+5,n.label,14,color)+text(74,y+5,entry(n),13,ink,"start")+'</g>';
      y+=49;
      return {x:left,y:y-49,on};
    }
    const inputs=n.children.map(place);
    const a=x(n.depth), b=(inputs[0].y+inputs.at(-1).y)/2;
    const on=n.op==="!"?!inputs[0].on:n.op==="&"?inputs.every(c=>c.on):inputs.some(c=>c.on);
    const color=on?green:ink, pass=inputs.length===1 && n.op!=="!";
    const h=Math.max(22, (inputs.length-1)*6);
    inputs.forEach((p,i)=>{
      const dy=inputs.length===1?0:(i/(inputs.length-1)-.5)*h*1.45;
      const bend=a-82+Math.abs(dy)*46/h;
      wires+='<path d="M'+p.x+' '+p.y+' H'+bend+' V'+(b+dy)+' H'+(a-20)+'" stroke="'+(p.on?green:"#b8bdbd")+'" stroke-width="'+(p.on?2.8:1.7)+'" fill="none"/>';
    });
    const shape=n.op==="&" ? 'M-34 -'+h+' H0 C46 -'+h+' 46 '+h+' 0 '+h+' H-34 Z':
      n.op==="|" ? 'M-36 -'+h+' Q13 -'+h+' 36 0 Q13 '+h+' -36 '+h+' Q-15 0 -36 -'+h+' Z':
      'M-34 -23 L25 0 L-34 23 Z M35 0 A5 5 0 1 1 25 0 A5 5 0 1 1 35 0';
    nodes+='<g transform="translate('+a+' '+b+')" stroke="'+color+'" stroke-width="2" fill="'+(on?"#72cf9d":"#fff")+'">'+
      (pass?'<rect x="-34" y="-14" width="68" height="28" rx="14"/>':'<path d="'+shape+'"/>')+'</g>'+
      text(a+(n.op==="!"?-14:0),b+5,pass?n.label:({"&":"AND","|":"OR","!":"NOT"})[n.op],n.op==="!"?11:14,color);
    if(!pass && n.label) nodes+=text(a,b-h-7,n.label,12,ink);
    return {x:a+(pass?34:n.op==="|"?36:35),y:b,on};
  }
  const out=place(root), color=out.on?green:"#42413f";
  nodes+='<path stroke="'+color+'" stroke-width="3" d="M'+out.x+' '+out.y+' H'+(trigX-52)+'"/>'+
    '<rect x="'+(trigX-52)+'" y="'+(out.y-18)+'" width="104" height="36" rx="7" fill="'+color+'"/>'+
    text(trigX,out.y+5,"TRIG = "+Number(out.on),14,"white");
  // Keep the expanded expression in the output column, clear of the wires.
  const lines=formatExpression("OUT = "+formula(root),true,31);
  nodes += '<g class="output-formula">' + lines.map((part,i) =>
    text(trigX,out.y+46+i*32,part,13,ink)
  ).join(" ") + "</g>";
  const bottom = out.y+46+lines.length*32;
  for (const group of unused) {
    y+=30;
    const p=place(group);
    nodes+=text(p.x+15,p.y+5,tr("未接続","Unused"),13,"#963d21","start");
  }
  const hint=tr("FEM ID をドット区切りの10進数で表示","Show FEM IDs in dotted decimal");
  const control=interactive ? `<g id="dec" transform="translate(-88 0)" role="switch" tabindex="0" aria-checked="${decimal}" aria-label="${hint}" style="cursor:pointer">
    <title>${hint}</title>
    <rect x="154" y="6" width="91" height="34" fill="transparent"/>
    <rect x="161" y="13" width="36" height="20" rx="10" fill="${decimal?green:"#606566"}"/>
    <circle cx="${decimal?187:171}" cy="23" r="7" fill="white"/>
    ${text(205,28,"dec",13,ink,"start")}</g>` : "";
  const title=text(16,29,"Input",14,ink,"start")+control+(rows.length ? text(x(1),29,"Subgroup",13)+text(x(2),29,"Group",13) : "")+
    text(x(2)+86,29,formatExpression("OUT = "+expr,true)[0],13,ink,"start");
  const w=Math.max(width,x(2)+160+expr.length*9);
  const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+w+' '+Math.max(y,bottom)+'" font-family="Noto Serif,Noto Serif JP,serif" font-weight="600">'+
    title+'<path stroke="#ced3d1" d="M14 45 H'+(w-14)+'"/>'+wires+nodes+'</svg>';
  return {svg,w,on:out.on};
}
const examples=[
  ["0-0 0-0 0-1 0-1 1 1","0 & 1",[0,1,4]],
  ["0 1 2 2 3","(0 & 1) | (2 & 3)",[2,4]],
  ["0-0 0-0 0 1 1 2","(0 & 1) | (2 & 1)",[0,1,3]],
  ["0 1 2","0 & 1 & !2",[0,1]],
  ["","0 & 1",Array.from({length:40},(_,i)=>i)]
];
let current;
function preset() {
  const i=$("example").selectedIndex;
  const [ids,expr,on]=examples[i];
  const lines = (i===4?Array.from({length:40},(_,j)=>Math.floor(j/20)+"-0"):ids.split(" ")).map((id,j)=>{
    const [f,ch,shift]=i===4?[Math.floor(j/20),j%20,0]:i===2?
      [[0,0,0],[1,0,-2],[0,1,0],[0,2,0],[1,2,0],[0,1,-3]][j]:
      [j%2,Math.floor(j/2),j===1?-2:0];
    return "("+id+" 0xc0a8010"+(f+1)+" "+ch+" "+shift+")";
  });
  $("signals").value=lines.join("\n");
  $("expr").value=expr;
  update(on);
}
function render() {
  const {svg}=diagram(current,$("expr").value.trim(),true);
  $("canvas").innerHTML=svg;
}
function update(initial=[]) {
  try{
    current=compile($("signals").value,$("expr").value);
    if (initial !== null) {
      active.clear();
      for(const i of initial) active.add(current.rows[i].key);
    }
    $("formula").innerHTML=formatExpression("OUT = "+formula(current.root))[0];
    $("message").textContent=current.unused.length?tr("未接続　","Unused: ")+current.unused.map(g=>g.label).join(", "):"";
    render();
    $("result").hidden=false;
    $("save").disabled=$("print").disabled=false;
  }catch(e){
    $("result").hidden=true;
    $("save").disabled=$("print").disabled=true;
    $("message").textContent=e.message;
  }
}
function toggle(event) {
  if(event.target.closest("#dec")){
    decimal=!decimal;
    render();
    if(event.type==="keydown") $("dec").focus();
    return;
  }
  const item=event.target.closest("[data-key]");
  if (!item) return;
  const {key,input}=item.dataset;
  if(active.has(key)) active.delete(key); else active.add(key);
  render();
  if(event.type==="keydown") $("canvas").querySelector('[data-input="'+input+'"]').focus();
}
if (typeof module !== "undefined" && module.exports) {
  module.exports = {compile, diagram};
} else {
  initBrowser();
}
function initBrowser() {
$("canvas").onclick=toggle;
$("canvas").onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();toggle(e);}};
$("clear").onclick=()=>{active.clear();render();};
$("all").onclick=()=>{current.rows.forEach(r=>active.add(r.key));render();};
$("example").onchange=$("restore").onclick=preset;
$("expr").oninput=$("signals").oninput=()=>update();
const translations = Array.from(document.querySelectorAll("[data-en]"), el=>[el,el.innerHTML]);
$("language").onclick=()=>{
  english=!english;
  document.documentElement.lang=tr("ja","en");
  document.title=tr("トリガー回路図","Trigger circuit")+" | LogicFilter";
  $("language").lang=tr("en","ja");
  $("language").textContent=tr("English","日本語");
  $("example").setAttribute("aria-label",tr("設定例","Examples"));
  for (const [el,ja] of translations) {
    if(english) el.textContent=el.dataset.en;
    else el.innerHTML=ja;
  }
  update(null);
};
$("print").onclick=()=>window.print();
$("save").onclick=()=>{
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([diagram(current,$("expr").value.trim()).svg],{type:"image/svg+xml"}));
  a.download="trigger-circuit.svg";
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
preset();
}
