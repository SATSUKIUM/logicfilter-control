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
    const channel = number(ch);
    const key = [address, channel, delta].join("/");
    const row = {key, fem:address, ch:channel, delta, label:alias(rows.length), entry:"("+fields.join(" ")+")", decimal:"("+[id,dotted,ch,shift].join(" ")+")", depth:0};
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
// Mirror per32::Plan(pack=true). The controller has one common time window,
// so (FEM, channel, signed offset) identifies a signal within this diagram.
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

  // The first row of each term defines Config order, independent of which
  // parents the expression reads, in which order, or how many times.
  const order=new Map(rows.map((r,i)=>[r,i]));
  const terms=[];
  let labelLength=1;
  for (const group of groups.values()) {
    for (const term of group.children) {
      const inputs=term.children || [term];
      const unique=new Map();
      for (const row of inputs) {
        check(row.ch<256,tr("Per32 のチャンネルは 0〜255 です。","Per32 channels must be 0–255."));
        const prev=unique.get(row.key);
        if (prev) prev.label+="/"+row.label;
        else unique.set(row.key,{...row});
      }
      check(unique.size<=8,term.label+tr(" の AND は8入力を超えるため、前段LUTに収まりません。"," has more than 8 inputs and cannot fit in a front LUT."));
      const signals=[...unique.values()].sort((a,b)=>a.fem-b.fem || a.ch-b.ch || a.delta-b.delta);
      for (const s of signals) labelLength=Math.max(labelLength,s.label.length);
      terms.push({label:group.label,term,signals,first:order.get(inputs[0])});
    }
  }
  terms.sort((a,b)=>b.signals.length-a.signals.length || a.first-b.first);
  const blocks=[], direct=[];
  const maxSources=Math.max(...Array.from(groups.values(),g=>g.children.length));
  for (const {label,term,signals} of terms) {
    if (signals.length===1) {
      direct.push({label,term:signals[0]});
      continue;
    }
    // A bank has eight input slots and one independent output per AND.
    let block=blocks.find(b=>b.outputs.length<32 &&
      b.slots.size+signals.filter(s=>!b.slots.has(s.key)).length<=8);
    if (!block) {
      block={bank:blocks.length,slots:new Map(),outputs:[],table:new Uint32Array(256)};
      blocks.push(block);
    }
    const {slots,outputs,table}=block;
    let required=0;
    for (const s of signals) {
      if (!slots.has(s.key)) slots.set(s.key,slots.size);
      s.slot=slots.get(s.key);
      required|=1<<s.slot;
    }
    const fireBit=1<<outputs.length;
    for (let x=0;x<256;x++) if ((x&required)===required) table[x]|=fireBit;
    outputs.push({label,term:{...term,children:signals}});
  }
  return {span,blocks,direct,labelLength,maxSources,pins:ids.map(id=>"G"+id)};
}
const active = new Set();
let decimal = false;
function diagram(model, expr, interactive=false, per32=false) {
  const entry = row=>decimal ? row.decimal : row.entry;
  expr=expr.replace(/\d+/g, id=>"G"+Number(id));
  const {root, rows, unused} = model;
  const plan=per32 ? (model.plan ??= per32Plan(model)) : null;
  const split=!!plan?.pins;
  // A repeated signal in one AND has one bit and may have several aliases.
  const aliasWidth=split ? (plan.labelLength-1)*12 : 0;
  const left = Math.max(278,...rows.map(r=>Math.max(r.entry.length,r.decimal.length)*8.5+80))+aliasWidth;
  // Each group has one TR bit, even when the parent expression reads it twice.
  const nets=new Map();
  const mergeGroups=split && plan.maxSources>1;
  const pitch=mergeGroups ? Math.max(72,12*(plan.maxSources-1)+24) : 56;
  if (split) {
    for (const label of [...plan.pins,...unused.map(g=>g.label)]) {
      if (!nets.has(label)) nets.set(label,{sources:[],pins:[]});
    }
    plan.pins.forEach((label,i)=>nets.get(label).pins.push(i));
  }
  const forks=[...nets.values()].filter(net=>net.pins.length>1).length;
  const frontWidth=plan?.blocks?.length ? 268 : 0;
  const maskX=Math.max(330,left+frontWidth+14);
  // Depth 2 ends at the group wire. Only actual parent gates need columns.
  const parentStep=116;
  const gateSpan=split ? Math.max(0,root.depth-3)*parentStep : 0;
  const parentWidth=Math.max(182,gateSpan+132);
  const x=d=>split && d>2 ? pinX+(parentWidth-gateSpan)/2+(d-3)*parentStep : left+138*d;
  const ink = "#2e2d2c", green = "#17593e";
  let y=plan?122:86, wires="", nodes="", index=0;
  let inParent=false, frames="", diagramBottom=0;
  let parentTop=Infinity, parentBottom=-Infinity;
  function includeParentRow(center,halfHeight) {
    parentTop=Math.min(parentTop,center-halfHeight);
    parentBottom=Math.max(parentBottom,center+halfHeight);
  }
  const text=(a,b,t,size=13,color=ink,anchor="middle") =>
    '<text x="'+a+'" y="'+b+'" text-anchor="'+anchor+'" font-size="'+size+'" fill="'+color+'">'+t+'</text>';
  const gateHeight=count=>Math.max(22,(count-1)*6);
  const inputOffset=(i,count,h)=>count===1?0:(i/(count-1)-.5)*h*1.45;
  function place(n) {
    if (inParent && n.label) {
      // The group is already labeled at its source. Continue its wire
      // from the frame edge directly into the parent expression.
      includeParentRow(y,0);
      const pin={x:pinX,y,on:nets.get(n.label).on};
      y+=pitch;
      return pin;
    }
    if (n.key) {
      const on=active.has(n.key), color=on?green:"#606566";
      nodes+='<g role="button" tabindex="0" aria-pressed="'+on+'" data-input="'+index+++'" data-key="'+n.key+'" style="cursor:pointer">'+
        '<rect x="14" y="'+(y-18)+'" width="'+(left-14)+'" height="36" rx="7" stroke="'+color+'" fill="'+(on?"#d4f1df":"#eeeeee")+'"/>'+
        '<circle cx="31" cy="'+y+'" r="5" stroke="'+color+'" fill="'+(on?green:"white")+'"/>'+
        text(52+aliasWidth/2,y+5,n.label,14,color)+text(74+aliasWidth,y+5,entry(n),13,ink,"start")+'</g>';
      if (n.slot!==undefined) {
        nodes+='<g class="slot" data-slot="'+n.slot+'"><rect x="'+(left+29)+'" y="'+(y-12)+
          '" width="48" height="24" rx="5" fill="'+(on?"#d4f1df":"#fff")+'" stroke="#126a79"/>'+
          text(left+53,y+4,"bit "+n.slot,12,"#126a79")+'</g>';
      }
      y+=49;
      return {x:left,y:y-49,on};
    }
    const inputs=n.children.map(place);
    const a=split && !inParent ? left+166 : x(n.depth), b=(inputs[0].y+inputs.at(-1).y)/2;
    const on=n.op==="!"?!inputs[0].on:n.op==="&"?inputs.every(c=>c.on):inputs.some(c=>c.on);
    const pass=inputs.length===1 && n.op!=="!";
    const h=gateHeight(inputs.length);
    if (inParent) includeParentRow(b,n.op==="!" ? 23 : h);
    inputs.forEach((p,i)=>{
      const dy=inputOffset(i,inputs.length,h);
      const bend=inParent ? Math.max(a-66,(p.x+a-36)/2) : a-82+Math.abs(dy)*46/h;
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
    const trX=start+Math.max(74,58+12*tracks.length)+(mergeGroups?40:0);
    const labelX=trX+(mergeGroups?54:12);
    const branchX=labelX+28;
    const pinX=Math.max(branchX+16+forks*12,maskX+134);
    const spacing=Math.min(22,(trX-60-start)/tracks.length);
    let fork=0;
    for (const [label,net] of nets) {
      const {sources,pins,cy}=net;
      const bit=label.slice(1);
      const on=sources.some(p=>p.on);
      net.on=on;
      if (on) trMask=(trMask | (1<<Number(bit)))>>>0;
      const h=gateHeight(sources.length);
      const merge=sources.length>1;
      // Merge all AND results and direct inputs for this parent. The white
      // clearance at crossings distinguishes them from junction dots.
      wires+='<g class="tr-bit" data-bit="'+bit+'" data-value="'+Number(on)+'">';
      for (const p of sources) {
        const bend=(start+trX-50)/2+(p.lane-(tracks.length-1)/2)*spacing;
        const path='M'+start+' '+p.y+' H'+bend+' V'+p.end+' H'+(trX-50);
        const pathType=p.bank===undefined ? ' data-direct="true"' :
          ' data-subtr="'+p.bank+'" data-fire="'+p.fire+'"';
        wires+='<g data-source="'+p.source+'"'+pathType+'>'+wire('M'+p.x+' '+p.y+' H'+start,p.on)+
          '<path d="'+path+'" fill="none" stroke="white" stroke-width="6"/>'+
          wire(path+' H'+(merge?trX-20:trX+36),p.on)+'</g>';
      }
      if (merge) gate({op:"|",label},trX,cy,h,false,on);
      else nodes+=text(labelX,cy-9,label,14,on?green:ink);
      wires+=wire('M'+(trX+36)+' '+cy+' H'+pinX,on);
      if (!pins.length) nodes+=text(pinX+10,cy+5,"Unused",13,"#963d21","start");
      if (pins.length>1) {
        const branch=branchX+12*fork++;
        const last=firstY+pins.at(-1)*pitch;
        wires+=wire('M'+branch+' '+cy+' V'+last,on);
        for (const i of pins) {
          const row=firstY+i*pitch;
          if (row!==cy) wires+=wire('M'+branch+' '+row+' H'+pinX,on);
          if (row!==last) nodes+='<circle cx="'+branch+'" cy="'+row+'" r="4" fill="'+(on?green:"#969f9f")+'"/>';
        }
      }
      wires+='</g>';
    }
    return pinX;
  }
  function frame(kind,a,b,right,bottom,label,detail="") {
    const front=kind==="front", color=front?"#126a79":"#6846a0";
    frames+='<g class="lut-'+kind+'"><rect x="'+a+'" y="'+b+'" width="'+(right-a)+'" height="'+(bottom-b)+
      '" rx="12" fill="'+(front?"#f1fafb":"#f8f5fd")+'" stroke="'+color+
      '" stroke-width="2.4" stroke-dasharray="1 6" stroke-linecap="round"/>'+
      (split && !front ? text((a+right)/2,b+23,label,14,color) : text(a+14,b+23,label,14,color,"start"))+detail+'</g>';
  }
  const hex=(n,width)=>"0x"+n.toString(16).toUpperCase().padStart(width,"0");
  let trMask=0;
  if (split) {
    const top=y-62;
    for (const {bank,slots,outputs,table} of plan.blocks) {
      const start=y-62;
      let input=0;
      for (const [key,slot] of slots) if (active.has(key)) input|=1<<slot;
      const fired=table[input];
      y+=18;
      outputs.forEach(({label,term},fire)=>{
        const pos=place(term);
        const on=!!(fired & (1<<fire));
        nets.get(label).sources.push({...pos,on,bank,fire,source:term.label});
      });
      const title="Front LUT · SubTR "+bank+" · "+slots.size+"/8 inputs";
      const detail=text(left+30,start+45,"Input "+hex(input,2)+"   →   Fire "+hex(fired,8),13,"#126a79","start");
      frame("front",left+16,start,left+frontWidth,y-14,title,detail);
      y+=64;
    }
    if (plan.direct.length && plan.blocks.length) y-=30;
    for (const {label,term} of plan.direct) {
      nets.get(label).sources.push({...place(term),source:term.label});
    }
    const span=(plan.pins.length+unused.length-1)*pitch;
    const base=Math.max(y-(plan.direct.length?14:78),top+110+span);
    y=(top+base-span)/2+10;
    diagramBottom=base+18;
  }
  const pinX=split?drawTR(y):0;
  const parentRight=split ? pinX+parentWidth : x(root.depth)+60;
  const trigX=split ? parentRight+138 : plan ? parentRight+152 : x(root.depth)+165;
  const width = trigX+140;
  if (!split) parentTop=y-62;
  inParent=split;
  const out=place(root), color=out.on?green:"#42413f";
  if (plan) {
    const label=plan.span<=8 ? "Parent LUT · "+(2**plan.span)+" × 1 bit" :
      "Parent LUTs + combine";
    // Fit the frame to the wires and gate outlines, with room for the title.
    frame("parent",split?pinX:5,split?parentTop-42:parentTop,parentRight,
      split?parentBottom+16:y-14,label);
  }
  nodes+='<path stroke="'+color+'" stroke-width="3" d="M'+out.x+' '+out.y+' H'+(trigX-52)+'"/>'+
    '<rect x="'+(trigX-52)+'" y="'+(out.y-18)+'" width="104" height="36" rx="7" fill="'+color+'"/>'+
    text(trigX,out.y+5,"TRIG = "+Number(out.on),14,"white");
  // Keep the expanded expression in the output column, clear of the wires.
  const expanded="OUT = "+formula(root);
  // Balance short two-line expressions instead of leaving a single operand.
  let lines=formatExpression(expanded,true,31);
  if (split && lines.length===2) {
    const balanced=formatExpression(expanded,true,Math.ceil(expanded.length/2));
    if (balanced.length===2) lines=balanced;
  }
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
  const topLabel=split ? text(166,29,"Per32  ·  Indexed Mark",13,ink,"start")+
    (frontWidth ? text(left+(frontWidth+16)/2,29,"256 × 32 bit per front LUT",13,"#126a79") : "")+
    text(maskX,29,"TR = "+hex(trMask,8),13,ink,"start")+
    text(pinX+10,29,"Finish  ·  after all FEMs",13,"#6846a0","start") :
    plan ? text(166,29,"Per32  ·  Parent only",13,ink,"start") :
    rows.length ? text(x(1),29,"Subgroup",13)+text(x(2),29,"Group",13) : "";
  const exprX=split ? pinX+198 : x(2)+86;
  const title=text(16,29,"Input",14,ink,"start")+control+topLabel+
    text(exprX,29,formatExpression("OUT = "+expr,true)[0],13,ink,"start");
  const w=Math.max(width,exprX+74+expr.length*9);
  const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+w+' '+Math.max(y,bottom,diagramBottom)+'" font-family="Noto Serif,Noto Serif JP,serif" font-weight="600">'+
    title+'<path stroke="#ced3d1" d="M14 45 H'+(w-14)+'"/>'+frames+wires+nodes+'</svg>';
  return {svg,w,on:out.on};
}
const examples=[
  ["0-0 0-0 0-1 0-1 1 1","0 & 1",[0,1,4]],
  ["0 1 2 2 3","(0 & 1) | (2 & 3)",[2,4]],
  ["0-0 0-0 0 1 1 2","(0 & 1) | (2 & 1)",[0,1,3]],
  ["0 1 2","0 & 1 & !2",[0,1]],
  // Separate parents keep all 40 signals mandatory when each AND fits one LUT.
  ["","0 & 1 & 2 & 3 & 4",Array.from({length:40},(_,i)=>i)],
  ["0-0 0-0 0-1 0-1 1","0 & !1",[0,1]],
  ["0-0 0-0 0-0 0-0 0-0 0-1 0-1 0-1 0-1 0-1 1","0 & !1",[0,1,2,3,4]]
];
let current;
function preset() {
  const i=$("example").selectedIndex;
  const [ids,expr,on]=examples[i];
  $("per32").checked=i===5 || i===6;
  const lines = (i===4?Array.from({length:40},(_,j)=>Math.floor(j/8)+"-0"):ids.split(" ")).map((id,j)=>{
    if (i===5) return "("+id+" 1 "+[0,1,8,9,10][j]+" 0)";
    if (i===6) return "("+id+" 1 "+(j<5?j:j-1)+" 0)";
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
  module.exports = {compile, diagram, per32Plan};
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
