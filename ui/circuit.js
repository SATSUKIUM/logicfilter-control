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
// Draw the logical terms that set each TR bit. A subgroup AND and a
// direct input are distinct sources even if the CPU folds them into one entry.
function per32Plan({root, rows, unused}) {
  const ids=[], groups=new Map();
  function visit(n) {
    if (!n.label) return n.children.forEach(visit);
    ids.push(Number(n.label.slice(1)));
    if (!n.key) groups.set(n.label,n);
  }
  visit(root);
  for (const g of unused) groups.set(g.label,g);
  const span=Math.max(...ids)-Math.min(...ids)+1;
  if (!rows.length) return {span};

  const keys=[...new Set(rows.map(r=>r.key))];
  const channel=k=>Number(k.split("/")[1]);
  const fixed=new Set(keys.map(k=>k.split("/")[0])).size===1 &&
    new Set(keys.map(channel)).size===keys.length && keys.every(k=>channel(k)<40);
  const blocks=[], direct=[], subgroups=[];
  let maxTerms=0;
  for (const group of groups.values()) {
    maxTerms=Math.max(maxTerms,group.children.length);
    for (const term of group.children) {
      const signals=term.children || [term];
      const bank=fixed ? Math.floor(channel(signals[0].key)/8) : null;
      if (signals.length===1) {
        direct.push({label:group.label,term:signals[0],bank});
        continue;
      }
      const keys=new Set(signals.map(r=>r.key));
      check(keys.size<=8,term.label+tr(" の AND は8入力を超えるため、前段LUTに収まりません。"," has more than 8 inputs and cannot fit in a front LUT."));
      check(!fixed || signals.every(r=>Math.floor(channel(r.key)/8)===bank),
        term.label+tr(" の AND は ch/8 の区画をまたぐため、1つの前段LUTに収まりません。"," crosses ch/8 banks and cannot fit in a single front LUT."));
      subgroups.push({label:group.label,term,bank,keys});
    }
  }
  // Keep hardware channel banks when defined. Otherwise illustrate a packing
  // of whole ANDs, sharing identical (FEM, channel, offset) input bits.
  if (!fixed) subgroups.sort((a,b)=>b.keys.size-a.keys.size);
  for (const source of subgroups) {
    const {bank,keys}=source;
    let block=blocks.find(b=>fixed ? b.bank===bank : new Set([...b.keys,...keys]).size<=8);
    if (!block) {
      block={bank,terms:[],keys:new Set()};
      blocks.push(block);
    }
    for (const k of keys) block.keys.add(k);
    block.terms.push(source);
  }
  if (fixed) blocks.sort((a,b)=>a.bank-b.bank);
  return {span,fixed,blocks,direct,maxTerms,pins:ids.map(id=>"G"+id)};
}
const active = new Set();
let decimal = false;
function diagram(model, expr, interactive=false, per32=false) {
  const entry = row=>decimal ? row.decimal : row.entry;
  expr=expr.replace(/\d+/g, id=>"G"+Number(id));
  const {root, rows, unused} = model;
  const left = Math.max(278,...rows.map(r=>Math.max(r.entry.length,r.decimal.length)*8.5+80));
  const plan=per32 ? per32Plan(model) : null;
  const split=!!plan?.pins;
  // Each group has one TR bit, even when the parent expression reads it twice.
  const nets=new Map(), pitch=split?Math.max(76,12*(plan.maxTerms-1)+20):76;
  if (split) {
    for (const label of [...plan.pins,...unused.map(g=>g.label)]) {
      if (!nets.has(label)) nets.set(label,{sources:[],pins:[]});
    }
    plan.pins.forEach((label,i)=>nets.get(label).pins.push(i));
  }
  const forks=[...nets.values()].filter(net=>net.pins.length>1).length;
  const frontWidth=plan?.blocks?.length ? (plan.fixed?326:218) : 0;
  const x=d=>split && d>2 ? pinX+138*(d-2) : left+138*d;
  const ink = "#2e2d2c", green = "#17593e";
  let y=plan?122:86, wires="", nodes="", index=0;
  let inParent=false, frames="", diagramBottom=0;
  const text=(a,b,t,size=13,color=ink,anchor="middle") =>
    '<text x="'+a+'" y="'+b+'" text-anchor="'+anchor+'" font-size="'+size+'" fill="'+color+'">'+t+'</text>';
  const gateHeight=count=>Math.max(22,(count-1)*6);
  const inputOffset=(i,count,h)=>count===1?0:(i/(count-1)-.5)*h*1.45;
  function place(n) {
    if (inParent && n.label) {
      const {on}=nets.get(n.label), color=on?green:ink;
      nodes+='<rect x="'+(pinX-30)+'" y="'+(y-14)+'" width="60" height="28" rx="14" stroke="'+color+
        '" stroke-width="2" fill="'+(on?"#72cf9d":"#fff")+'"/>'+text(pinX,y+5,n.label,14,color);
      y+=pitch;
      return {x:pinX+30,y:y-pitch,on};
    }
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
    const a=split && !inParent ? left+frontWidth/2+8 : x(n.depth), b=(inputs[0].y+inputs.at(-1).y)/2;
    const on=n.op==="!"?!inputs[0].on:n.op==="&"?inputs.every(c=>c.on):inputs.some(c=>c.on);
    const pass=inputs.length===1 && n.op!=="!";
    const h=gateHeight(inputs.length);
    inputs.forEach((p,i)=>{
      const dy=inputOffset(i,inputs.length,h);
      const bend=a-82+Math.abs(dy)*46/h;
      wires+='<path d="M'+p.x+' '+p.y+' H'+bend+' V'+(b+dy)+' H'+(a-20)+'" stroke="'+(p.on?green:"#b8bdbd")+'" stroke-width="'+(p.on?2.8:1.7)+'" fill="none"/>';
    });
    return gate(n,a,b,h,pass,on);
  }
  function gate(n,a,b,h,pass,on) {
    const color=on?green:ink;
    const shape=n.op==="&" ? 'M-34 -'+h+' H0 C46 -'+h+' 46 '+h+' 0 '+h+' H-34 Z':
      n.op==="|" ? 'M-36 -'+h+' Q13 -'+h+' 36 0 Q13 '+h+' -36 '+h+' Q-15 0 -36 -'+h+' Z':
      'M-34 -23 L25 0 L-34 23 Z M35 0 A5 5 0 1 1 25 0 A5 5 0 1 1 35 0';
    nodes+='<g transform="translate('+a+' '+b+')" stroke="'+color+'" stroke-width="2" fill="'+(on?"#72cf9d":"#fff")+'">'+
      (pass?'<rect x="-34" y="-14" width="68" height="28" rx="14"/>':'<path d="'+shape+'"/>')+'</g>'+
      text(a+(n.op==="!"?-14:0),b+5,pass?n.label:({"&":"AND","|":"OR","!":"NOT"})[n.op],n.op==="!"?11:14,color);
    if(!pass && n.label) nodes+=text(a,b-h-7,n.label,12,ink);
    return {x:a+(pass?34:n.op==="|"?36:35),y:b,on};
  }
  function drawTR(firstY) {
    const wire=(d,high)=>'<path d="'+d+'" fill="none" stroke="'+(high?green:"#969f9f")+'" stroke-width="'+(high?2.8:1.7)+'"/>';
    let spare=plan.pins.length;
    const routes=[];
    for (const net of nets.values()) {
      const {sources,pins}=net;
      net.cy=firstY+(pins.length ? pins[0] : spare++)*pitch;
      sources.forEach((p,i)=>{
        p.end=net.cy+inputOffset(i,sources.length,gateHeight(sources.length));
        routes.push(p);
      });
    }
    // Orthogonal routing: turn inner wires first. Reuse a vertical track
    // only for disjoint runs, keeping crossings distinct from junctions.
    const tracks=[];
    const order=p=>p.y<p.end ? -p.y : p.y;
    for (const p of routes.sort((a,b)=>order(a)-order(b))) {
      const lo=Math.min(p.y,p.end), hi=Math.max(p.y,p.end);
      let lane=0;
      while (tracks[lane]?.some(t=>lo<t.hi+6 && hi>t.lo-6)) lane++;
      (tracks[lane]??=[]).push({lo,hi});
      p.lane=lane;
    }
    const start=left+frontWidth+12;
    const trX=start+Math.max(154,96+12*tracks.length);
    const pinX=trX+178+forks*12;
    const spacing=Math.min(22,(trX-60-start)/tracks.length);
    let fork=0;
    for (const [label,net] of nets) {
      const {sources,pins,cy}=net;
      const bit=label.slice(1);
      const on=sources.some(p=>p.on);
      net.on=on;
      const h=gateHeight(sources.length);
      const merge=sources.length>1;
      // Route each subgroup or direct input to its own gate input. The white
      // clearance at crossings distinguishes them from junction dots.
      wires+='<g class="tr-bit" data-bit="'+bit+'" data-value="'+Number(on)+'">';
      for (const p of sources) {
        const bend=(start+trX-50)/2+(p.lane-(tracks.length-1)/2)*spacing;
        const path='M'+start+' '+p.y+' H'+bend+' V'+p.end+' H'+(trX-50);
        const bank=p.bank===null ? "" : ' data-subtr="'+p.bank+'"';
        wires+='<g data-source="'+p.source+'"'+bank+'>'+wire('M'+p.x+' '+p.y+' H'+start,p.on)+
          '<path d="'+path+'" fill="none" stroke="white" stroke-width="6"/>'+
          wire(path+' H'+(merge?trX-20:trX+36),p.on)+'</g>';
      }
      if (merge) gate({op:"|"},trX,cy,h,false,on);
      nodes+=text(trX+74,cy-9,'TR['+bit+']',14,on?green:ink);
      wires+=wire('M'+(trX+36)+' '+cy+' H'+(pins.length?pinX-30:pinX-58),on);
      if (!pins.length) nodes+=text(pinX-46,cy+5,"Unused",13,"#963d21","start");
      if (pins.length>1) {
        const branch=trX+110+12*fork++;
        const last=firstY+pins.at(-1)*pitch;
        wires+=wire('M'+branch+' '+cy+' V'+last,on);
        for (const i of pins) {
          const row=firstY+i*pitch;
          if (row!==cy) wires+=wire('M'+branch+' '+row+' H'+(pinX-30),on);
          if (row!==last) nodes+='<circle cx="'+branch+'" cy="'+row+'" r="4" fill="'+(on?green:"#969f9f")+'"/>';
        }
      }
      wires+='</g>';
    }
    return pinX;
  }
  function frame(kind,a,b,right,bottom,label) {
    const front=kind==="front", color=front?"#126a79":"#6846a0";
    frames+='<g class="lut-'+kind+'"><rect x="'+a+'" y="'+b+'" width="'+(right-a)+'" height="'+(bottom-b)+
      '" rx="12" fill="'+(front?"#f1fafb":"#f8f5fd")+'" stroke="'+color+
      '" stroke-width="2.4" stroke-dasharray="1 6" stroke-linecap="round"/>'+
      text(a+14,b+23,label,14,color,"start")+'</g>';
  }
  if (split) {
    const top=y-62;
    function connect({label,term,bank}) {
      nets.get(label).sources.push({...place(term),bank,source:term.label});
    }
    for (const {bank,terms,keys} of plan.blocks) {
      const start=y-62;
      terms.forEach(connect);
      const detail=bank===null ? " · "+keys.size+"/8 inputs" : " · SubTR "+bank+" · ch "+(8*bank)+"–"+(8*bank+7)+" · 256 × 32 bit";
      frame("front",left+16,start,left+frontWidth,y-14,"Front LUT"+detail);
      y+=64;
    }
    // The OR gate collects all sources outside the front frames. Direct
    // signals do not pass through a subgroup gate.
    if (plan.direct.length && plan.blocks.length) y-=30;
    plan.direct.forEach(connect);
    const span=(plan.pins.length+unused.length-1)*pitch;
    const base=Math.max(y-(plan.direct.length?14:78),top+110+span);
    y=(top+base-span)/2+12;
    diagramBottom=base+18;
  }
  const pinX=split?drawTR(y):0;
  const parentRight=split ? Math.max(x(root.depth)+61,pinX+112) : x(root.depth)+60;
  const trigX=plan ? parentRight+152 : x(root.depth)+165;
  const width = trigX+140;
  const parentTop=y-62;
  inParent=split;
  const out=place(root), color=out.on?green:"#42413f";
  if (plan) {
    const label=plan.span<=8 ? "Parent LUT · "+(2**plan.span)+" × 1 bit" :
      "Parent LUTs + combine";
    const lastPin=y-(split?pitch:49);
    frame("parent",split?pinX-56:5,parentTop,parentRight,lastPin+35,label);
  }
  nodes+='<path stroke="'+color+'" stroke-width="3" d="M'+out.x+' '+out.y+' H'+(trigX-52)+'"/>'+
    '<rect x="'+(trigX-52)+'" y="'+(out.y-18)+'" width="104" height="36" rx="7" fill="'+color+'"/>'+
    text(trigX,out.y+5,"TRIG = "+Number(out.on),14,"white");
  // Keep the expanded expression in the output column, clear of the wires.
  const lines=formatExpression("OUT = "+formula(root),true,31);
  nodes += '<g class="output-formula">' + lines.map((part,i) =>
    text(trigX,out.y+46+i*32,part,13,ink)
  ).join(" ") + "</g>";
  const bottom = out.y+46+lines.length*32;
  if (!plan) for (const group of unused) {
    y+=30;
    const p=place(group);
    nodes+=text(p.x+15,p.y+5,"Unused",13,"#963d21","start");
  }
  const hint="Show FEM IDs in dotted decimal";
  const control=interactive ? `<g id="dec" transform="translate(-88 0)" role="switch" tabindex="0" aria-checked="${decimal}" aria-label="${hint}" style="cursor:pointer">
    <title>${hint}</title>
    <rect x="154" y="6" width="91" height="34" fill="transparent"/>
    <rect x="161" y="13" width="36" height="20" rx="10" fill="${decimal?green:"#606566"}"/>
    <circle cx="${decimal?187:171}" cy="23" r="7" fill="white"/>
    ${text(205,28,"dec",13,ink,"start")}</g>` : "";
  const topLabel=plan ? text(166,29,"Per32  ·  "+(split?"Logical view":"Parent only"),13,ink,"start") :
    rows.length ? text(x(1),29,"Subgroup",13)+text(x(2),29,"Group",13) : "";
  const title=text(16,29,"Input",14,ink,"start")+control+topLabel+
    text(x(2)+86,29,formatExpression("OUT = "+expr,true)[0],13,ink,"start");
  const w=Math.max(width,x(2)+160+expr.length*9);
  const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+w+' '+Math.max(y,bottom,diagramBottom)+'" font-family="Noto Serif,Noto Serif JP,serif" font-weight="600">'+
    title+'<path stroke="#ced3d1" d="M14 45 H'+(w-14)+'"/>'+frames+wires+nodes+'</svg>';
  return {svg,w,on:out.on};
}
const examples=[
  ["0-0 0-0 0-1 0-1 1 1","0 & 1",[0,1,4]],
  ["0 1 2 2 3","(0 & 1) | (2 & 3)",[2,4]],
  ["0-0 0-0 0 1 1 2","(0 & 1) | (2 & 1)",[0,1,3]],
  ["0 1 2","0 & 1 & !2",[0,1]],
  ["","0 & 1",Array.from({length:40},(_,i)=>i)],
  ["0-0 0-0 0-1 0-1 1","0 & !1",[0,1]]
];
let current;
function preset() {
  const i=$("example").selectedIndex;
  const [ids,expr,on]=examples[i];
  $("per32").checked=i===5;
  const lines = (i===4?Array.from({length:40},(_,j)=>Math.floor(j/20)+"-0"):ids.split(" ")).map((id,j)=>{
    if (i===5) return "("+id+" 1 "+[0,1,8,9,10][j]+" 0)";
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
  const {svg}=diagram(current,$("expr").value.trim(),true,$("per32").checked);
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
$("per32").onchange=()=>update(null);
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
  a.href=URL.createObjectURL(new Blob([diagram(current,$("expr").value.trim(),false,$("per32").checked).svg],{type:"image/svg+xml"}));
  a.download="trigger-circuit.svg";
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
preset();
}
