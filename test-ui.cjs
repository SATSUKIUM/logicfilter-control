const {chromium}=require("playwright"),assert=require("node:assert");
(async()=>{
const b=await chromium.launch({channel:"chrome",headless:true});
try{
const p=await b.newPage();
p.on("pageerror",console.error);
await p.addInitScript(()=>{let db=["(0 0xc0a80101 0 0)","0"];window.__TAURI__={core:{invoke:async(cmd, {change}={})=>cmd==="destination"?"Test DB":change?db=change[1]:db}}});
await p.goto('file://'+process.cwd()+'/ui/index.html');
const defaults=7;
assert.equal(await p.locator('#names option').count(),defaults);
assert(await p.isHidden('#state'));
assert.equal(await p.evaluate(()=>{
  const bottom=document.querySelector('#control>.bar').getBoundingClientRect().bottom;
  return document.querySelector('#control .inputs').getBoundingClientRect().top-bottom;
}),16);
// Use physical coordinates with no locator retries between press and release.
async function singleClick(field,button,edge=false){
  await p.focus(field);
  await p.locator(button).scrollIntoViewIfNeeded();
  const {x,y,width,height}=await p.locator(button).boundingBox();
  await p.mouse.move(x+width/2,y+(edge?0.5:height/2));
  await p.mouse.down();
  assert(await p.evaluate(sel=>document.activeElement.matches(sel),field));
  await p.mouse.up();
}
await p.selectOption('#names','example:3');
await p.fill('#expr','(');
await singleClick('#expr','#loadPreset');
assert.equal(await p.inputValue('#expr'),'0 & 1 & !2');
await p.fill('#signals','bad');
await singleClick('#signals','#loadPreset');
assert(await p.isVisible('#canvas svg'));
await singleClick('#name','#language');
assert.equal(await p.innerText('#language'),'日本語');
await singleClick('#expr','#language',true);
assert.equal(await p.innerText('#language'),'English');
await p.selectOption('#example',{index:0});
await p.dispatchEvent('#example','change');
for(const selector of ['#formula span','.output-formula tspan']){
  const sizes=await p.locator(selector).evaluateAll(nodes=>nodes.map(n=>parseFloat(getComputedStyle(n).fontSize)));
  assert(sizes[0]>sizes[1] && sizes[0]===sizes.at(-1));
}
await p.fill('#expr','((0 & 1) | 0)');
assert(await p.locator('#canvas svg > text tspan').count()>=2);
const snapshot=()=>p.evaluate(()=>['signals','expr','canvas'].map(id=>{
  const el=document.getElementById(id);
  return el.value??el.innerHTML;
}));
for(const i of [1,2,3,4,5,6,0]){
  await p.selectOption('#example',{index:i});
  const expected=await snapshot();
  await p.fill('#expr','(');
  await p.selectOption('#names','example:'+i);
  await p.click('#loadPreset');
  assert.deepEqual(await snapshot(),expected);
  assert(await p.evaluate(()=>{
    const svg=document.querySelector('#canvas svg');
    const area=svg.viewBox.baseVal;
    const lines=Array.from(svg.querySelectorAll('.output-formula text'),n=>n.getBBox());
    return lines.every((r,i)=>r.x+r.width<=area.width && r.y+r.height<=area.height &&
      (!i||r.y>=lines[i-1].y+lines[i-1].height));
  }));
  await p.check('#per32');
  assert(await p.locator('#canvas svg').evaluate(svg=>{
    const center=el=>{const r=el.getBBox();return r.x+r.width/2;};
    const headings=[...svg.querySelectorAll(':scope > text')];
    const aligned=(prefix,selector)=>{
      const title=headings.find(el=>el.textContent.startsWith(prefix));
      const frame=svg.querySelector(selector);
      return Math.abs(center(title)-center(frame))<1 && title.getBBox().y+title.getBBox().height<frame.getBBox().y;
    };
    return aligned("Input","[data-input] rect") && aligned("OUT = ",".lut-parent rect");
  }),"Heading alignment for example "+(i+1));
}
await p.check('#per32');
assert.equal(await p.locator('.diagram-tools #dec').count(),1);
assert.equal(await p.locator('#canvas #dec').count(),0);
const original=await snapshot();
await p.check('#dec');
assert.match(await p.textContent('#canvas'),/192\.168\.1\.1/);
await checkOutput(3,1);
await p.uncheck('#dec');
assert.deepEqual(await snapshot(),original);
// Check the actual SVG geometry. No group OR belongs in a front LUT.
const checkFronts=async expected=>{
  const inside=await p.locator("#canvas svg").evaluate(svg=>{
    const frames=[...svg.querySelectorAll(".lut-front rect")].map(el=>el.getBoundingClientRect());
    const labels=[...svg.querySelectorAll("text")].filter(el=>!el.closest(".lut-front, .slot"));
    return frames.map(f=>labels.filter(el=>{
      const r=el.getBoundingClientRect();
      return r.left<f.right && r.right>f.left && r.top<f.bottom && r.bottom>f.top;
    }).map(el=>el.textContent).sort());
  });
  assert.deepEqual(inside,expected);
  assert.deepEqual(await p.locator(".lut-front text").allTextContents(),
    expected.map((_,bank)=>"Front LUT "+bank));
  // Each slot is plain text just above the horizontal input wire.
  assert(await p.locator("#canvas svg").evaluate(svg=>{
    const wires=[...svg.querySelectorAll(":scope > path")];
    return [...svg.querySelectorAll(".slot")].every(slot=>{
      const r=slot.getBBox();
      return slot.matches("text") && wires.some(wire=>{
        const start=wire.getPointAtLength(0);
        const gap=start.y-r.y-r.height;
        if(gap<2 || gap>9 || start.x>=r.x) return false;
        const end=wire.getPointAtLength(r.x+r.width-start.x);
        return end.y===start.y && Math.abs(end.x-r.x-r.width)<0.1;
      });
    });
  }));
};
// Every group wire, including a repeated reference, joins the parent
// expression at the frame edge without an intermediate group node.
const checkConnections=async count=>{
  const {incoming,outgoing}=await p.locator("#canvas svg").evaluate(svg=>{
    const edge=svg.querySelector(".lut-parent rect").x.baseVal.value;
    const inputs=[...svg.querySelectorAll(":scope > path")].map(path=>path.getPointAtLength(0))
      .filter(pt=>pt.x===edge);
    const ends=[...svg.querySelectorAll(".tr-bit > path")].map(path=>path.getPointAtLength(path.getTotalLength()))
      .filter(pt=>pt.x===edge);
    return {incoming:ends.map(p=>p.y).sort(),outgoing:inputs.map(p=>p.y).sort()};
  });
  assert.equal(incoming.length,count);
  assert.deepEqual(outgoing,incoming);
};
// Bound the parent frame by visible gates and wires, not removed input nodes.
async function checkLayout(expectedGates){
  const layout=await p.locator("#canvas svg").evaluate(svg=>{
    const box=el=>el.getBoundingClientRect();
    const scale=box(svg).width/svg.viewBox.baseVal.width;
    const parent=box(svg.querySelector(".lut-parent rect"));
    const gates=[...svg.querySelectorAll(":scope > g[transform] > path")].map(box)
      .filter(g=>g.left>=parent.left);
    const wires=[...svg.querySelectorAll(":scope > path")].map(box)
      .filter(w=>w.left>=parent.left-0.1 && w.right<=parent.right);
    const content=[...gates,...wires];
    const left=Math.min(...gates.map(g=>g.left))-parent.left;
    const right=parent.right-Math.max(...gates.map(g=>g.right));
    const top=Math.min(...content.map(g=>g.top))-box(svg.querySelector(".lut-parent text")).bottom;
    const bottom=parent.bottom-Math.max(...content.map(g=>g.bottom));
    const headings=[...svg.querySelectorAll(":scope > text")].map(box).filter(t=>t.bottom<box(svg).top+45*scale);
    const fronts=[...svg.querySelectorAll(".lut-front")].every(frame=>{
      const rect=box(frame.querySelector("rect"));
      return rect.width<280*scale && [...frame.querySelectorAll("text")].every(label=>
        box(label).left>rect.left && box(label).right<rect.right);
    });
    return {count:gates.length,fronts,balanced:Math.abs(left-right)<4*scale && Math.min(left,right)>15*scale,
      fits:top>6*scale && top<24*scale && bottom>10*scale && bottom<24*scale,
      spaced:headings.length===2 && headings.every((t,i)=>!i || t.left>headings[i-1].right+8*scale)};
  });
  assert.deepEqual(layout,{count:expectedGates,fronts:true,balanced:true,fits:true,spaced:true});
}
await checkConnections(2);
await checkLayout(1);
const signalNames=bit=>p.locator('.tr-bit[data-bit="'+bit+'"] [data-source]').evaluateAll(nodes=>nodes.map(n=>n.dataset.source));
await checkFronts([["AND","AND","G0-0","G0-1"]]);
assert.equal(await p.getAttribute(".lut-front","data-input-bits"),"3");
assert.equal(await p.getAttribute(".lut-front","data-fired"),"1");
assert.doesNotMatch(await p.textContent("#canvas"),/Indexed Mark|Finish|TR =|Input 0x|Fire 0x|256 × 32 bit/);
await checkOutput(3,1);
assert.deepEqual(await p.locator('.slot').allTextContents(),["bit 0","bit 1","bit 2","bit 3"]);
assert(await p.locator(".tr-bit path").evaluateAll(paths=>
  paths.length>0 && paths.every(el=>/^[MHV0-9. -]+$/.test(el.getAttribute("d")))));
assert.deepEqual(await signalNames(0),["G0-0","G0-1"]);
assert.deepEqual(await signalNames(1),["E","F"]);
assert.equal(await p.locator('#canvas text').filter({hasText:/^OR$/}).count(),2);
// Check both intermediate TR bits and the final result for every input.
async function checkTruth(inputs, secondGroup, final){
  const outputs=await p.evaluate(count=>Array.from({length:2**count},(_,mask)=>{
    document.getElementById("clear").click();
    for(let i=0;i<count;i++) if(mask & (1<<i))
      document.querySelector('[data-input="'+i+'"]').dispatchEvent(new MouseEvent("click",{bubbles:true}));
    const bits=Array.from(document.querySelectorAll(".tr-bit"),n=>n.dataset.value);
    const front=document.querySelector(".lut-front").dataset;
    const shown=[...document.querySelectorAll(".register-bit")].reverse().map(el=>el.textContent);
    return [Number(front.inputBits),Number(front.fired),...bits,shown.join(""),document.querySelector("#canvas").textContent.match(/TRIG = ([01])/)[1]];
  }),inputs);
  for(const [mask,value] of outputs.entries()){
    const g0=(mask&3)===3 || (mask&12)===12;
    const g1=secondGroup(mask);
    const fire=Number((mask&3)===3)+2*Number((mask&12)===12);
    const expected=[g0,g1].map(v=>v?"1":"0");
    assert.deepEqual(value,[mask&15,fire,...expected,expected.join("").padEnd(32,"0"),final(g0,g1)?"1":"0"],"Per32 inputs "+mask);
  }
}
await checkTruth(6,mask=>!!(mask&48),(a,b)=>a&&b);
await p.selectOption('#example',{index:1});
await p.check('#per32');
await checkFronts([]);
await checkLayout(3);
assert.equal(await p.locator("[data-direct]").count(),5);
await p.selectOption('#example',{index:2});
await p.check('#per32');
await checkFronts([["AND","G0-0"]]);
await checkConnections(4);
await checkLayout(3);
assert.deepEqual(await signalNames(0),["G0-0","C"]);
await p.fill('#signals','(0-0 1 0 0) (0-0 1 1 0) (0-1 1 2 0) (0-1 1 3 0) (1 1 4 0) (2 1 5 0)');
await checkFronts([["AND","AND","G0-0","G0-1"]]);
assert.deepEqual(await signalNames(0),["G0-0","G0-1"]);
await p.selectOption('#example',{index:5});
assert(await p.isChecked('#per32'));
await checkFronts([["AND","AND","G0-0","G0-1"]]);
assert.equal(await p.locator('.lut-parent').count(),1);
const sources=bit=>p.locator('.tr-bit[data-bit="'+bit+'"] [data-subtr]').evaluateAll(nodes=>nodes.map(n=>n.dataset.subtr));
assert.deepEqual(await sources(0),["0","0"]);
assert.deepEqual(await sources(1),[]);
assert.equal(await p.locator('.tr-bit[data-bit="1"] [data-direct]').count(),1);
// Example 6 has an OR for G0 and a single direct wire for G1.
const groupLabels=await p.locator("#canvas svg").evaluate(svg=>{
  const labels=[...svg.querySelectorAll("text")];
  const positions=name=>labels.filter(el=>el.textContent===name)
    .map(el=>({x:el.x.baseVal[0].value,y:el.y.baseVal[0].value}));
  const [or]=positions("OR");
  const [g0]=positions("G0"),[g1]=positions("G1");
  const edge=svg.querySelector(".lut-parent rect").x.baseVal.value;
  return positions("G0").length===1 && positions("G1").length===1 &&
    g0.x===or.x && g0.y<or.y && or.x<g1.x && g1.x<edge;
});
assert(groupLabels);
await checkConnections(2);
await checkLayout(2);
const diagram=await p.textContent("#canvas");
assert.match(diagram,/Front LUT/);
assert.equal(await p.textContent(".lut-parent"),"Parent LUT");
await p.click("#language");
assert.equal(await p.textContent("#canvas"),diagram);
await p.click("#language");
const panelWidth=async()=>(await p.locator('#canvas svg').boundingBox()).width;
const normalWidth=await panelWidth();
await p.check('#wide');
assert(await panelWidth()>normalWidth);
assert.equal(await p.locator('.per32-note').count(),0);
const checkPanelBelow=async()=>{
  const viewer=await p.locator('#viewer').boundingBox();
  const panel=await p.locator('#control').boundingBox();
  assert(panel && panel.y>=viewer.y+viewer.height);
  assert.equal(panel.width,viewer.width);
  assert(await p.isVisible('#loadPreset'));
  assert(await p.isEditable('#expr'));
};
await checkPanelBelow();
await p.fill('#expr','(');
assert(await p.isHidden('#result'));
await checkPanelBelow();
await p.selectOption('#names','example:5');
await p.click('#loadPreset');
assert.equal(await p.textContent('#canvas'),diagram);
assert(await p.isChecked('#wide'));
await checkPanelBelow();
await p.uncheck('#wide');
assert.equal(await panelWidth(),normalWidth);
assert((await p.locator('#control').boundingBox()).x < (await p.locator('#viewer').boundingBox()).x);
assert.match(await p.textContent('#canvas'),/TRIG = 1/);
await p.click('[data-input="4"]');
assert.match(await p.textContent('#canvas'),/TRIG = 0/);
await p.uncheck('#per32');
assert(await p.isHidden('#register'));
assert.equal(await p.locator('.lut-front').count(),0);
assert.match(await p.textContent('#canvas'),/TRIG = 0/);
// Both ANDs in SubTR 0 can set G0. G1 must suppress either contribution.
await p.check('#per32');
await checkTruth(5,mask=>!!(mask&16),(a,b)=>a&&!b);
// Check group bits from the wires independently of visible labels.
async function checkOutput(mask,trigger){
  const value=await p.locator('.tr-bit').evaluateAll(bits=>
    bits.reduce((m,b)=>m+Number(b.dataset.value)*2**Number(b.dataset.bit),0));
  assert.equal(value,mask);
  const cells=await p.locator('#register .register-bit').evaluateAll(els=>els.map(el=>
    [Number(el.dataset.bit),el.textContent,el.classList.contains("high")]));
  assert.deepEqual(cells,Array.from({length:32},(_,i)=>{
    const bit=31-i, on=(mask>>>bit)&1;
    return [bit,String(on),!!on];
  }));
  assert((await p.textContent('#canvas')).includes('TRIG = '+trigger));
}
// Example 7 duplicates ch 4 in both banks. One click changes both inputs.
await p.selectOption('#example',{index:6});
assert(await p.isChecked('#per32'));
await checkFronts([["AND","G0-0"],["AND","G0-1"]]);
assert.deepEqual(await sources(0),["0","1"]);
assert.deepEqual(await sources(1),[]);
assert.equal(await p.locator('.tr-bit[data-bit="1"] [data-direct]').count(),1);
assert.equal(await p.locator('#canvas text').filter({hasText:/^OR$/}).count(),1);
const shared=p.locator('[data-key="1/4/0"]');
assert.equal(await shared.count(),2);
await checkOutput(0x00000001,1);
await shared.last().click();
assert.deepEqual(await shared.evaluateAll(es=>es.map(e=>e.getAttribute("aria-pressed"))),["false","false"]);
await checkOutput(0x00000000,0);
await p.click('#clear');
for (const ch of [4,5,6,7,8]) await p.locator('[data-key="1/'+ch+'/0"]').first().click();
await checkOutput(0x00000001,1);
await p.click('#all');
await checkOutput(0x00000003,0);
await p.fill('#expr','31');
await p.fill('#signals','(31-0 1 0 -1) (31-0 1 0 -1) (31-0 1 0 1)');
assert.equal(await p.locator('.slot').count(),2);
await p.click('#all');
assert.equal(await p.getAttribute(".lut-front","data-fired"),"1");
await checkOutput(0x80000000,1);
await p.selectOption('#example',{index:4});
await p.check('#per32');
assert(await p.isEnabled('#save'));
await checkLayout(4);
await checkFronts(Array.from({length:5},(_,i)=>["AND","G"+i+"-0"]));
assert(await p.locator('.lut-front').evaluateAll(frames=>frames.every(el=>
  el.dataset.inputBits==="255" && el.dataset.fired==="1")));
await checkOutput(0x0000001F,1);
// Dropping any one of the 40 physical inputs must break the coincidence.
const keys=await p.locator('#canvas [data-key]').evaluateAll(es=>es.map(e=>e.dataset.key));
assert.deepEqual(keys,Array.from({length:40},(_,i)=>[0xc0a80101+Math.floor(i/20),i%20,0].join("/")));
for (const key of keys) {
  const input=p.locator('[data-key="'+key+'"]');
  await input.dispatchEvent('click');
  assert.match(await p.textContent('#canvas'),/TRIG = 0/,key);
  await input.dispatchEvent('click');
  assert.match(await p.textContent('#canvas'),/TRIG = 1/,key);
}
// Retain the overflow check on an explicitly invalid nine-input AND.
await p.fill('#signals',await p.inputValue('#signals')+'\n(0-0 0xc0a80101 20 0)');
assert.match(await p.innerText('#message'),/8入力/);
assert(await p.isDisabled('#save'));
await p.uncheck('#per32');
assert(await p.isVisible('#canvas svg'));
await p.selectOption('#example',{index:0});
await p.fill('#name',await p.locator('#names option').first().innerText());
await singleClick('#name','#storePreset');
await p.reload();
assert.equal(await p.locator('#names option').count(),defaults+1);
await p.selectOption('#names',{index:defaults});
await p.click('#pull');
assert(await p.isDisabled('#send'));
await p.click('#loadPreset');
await p.evaluate(()=>{
  window.pushes=0;
  const api=window.__TAURI__.core,invoke=api.invoke;
  api.invoke=(cmd,args)=>{if(args?.change)window.pushes++;return invoke(cmd,args)};
});
await p.focus('#expr');
await p.locator('#send').scrollIntoViewIfNeeded();
const box=await p.locator('#send').boundingBox();
await p.mouse.move(box.x+box.width/2,box.y+15);
await p.mouse.down();
await p.mouse.move(1,1);
await p.mouse.up();
assert.equal(await p.evaluate(()=>window.pushes),0);
await singleClick('#expr','#send');
assert.equal(await p.evaluate(()=>window.pushes),1);
assert.equal(await p.innerText('#remote'),'trigger-signals\n'+await p.inputValue('#signals')+'\n\ntrigger-expression\n'+await p.inputValue('#expr'));
assert((await p.locator('#control').boundingBox()).x < (await p.locator('#viewer').boundingBox()).x);
await p.fill('#signals','(0 0xc0a80101 0 0)');
await p.fill('#expr','0');
assert(await p.isVisible('#canvas svg'));
assert.equal(await p.innerText('#formula'),'OUT = A');
const color=()=>p.locator('#language').evaluate(el=>getComputedStyle(el).color);
assert.equal(await color(),'rgb(46, 45, 44)');
await p.hover('#language');
assert.equal(await color(),'rgb(255, 255, 255)');
await p.click('#language');
assert.equal(await p.innerText('#language'),'日本語');
assert.deepEqual(await p.locator('#control>.bar button').allTextContents(),['Load preset','Save preset']);
assert.equal(await p.innerText('.preset-heading h2'),'Presets');
assert.equal(await p.innerText('#dbHeading'),'Database');
const [push,pull]=await Promise.all(['#send','#pull'].map(id=>p.locator(id).boundingBox()));
assert(push.x<pull.x && push.y===pull.y);
assert.equal(await p.getAttribute('#name','placeholder'),'Preset name');
assert.equal(await p.getAttribute('#names optgroup:first-child','label'),'Default presets');
await p.selectOption('#names','example:3');
await p.click('#loadPreset');
assert(await p.locator('#loadPreset').evaluate(el=>el.classList.contains('pressed')));
assert.equal(await p.inputValue('#expr'),'0 & 1 & !2');
assert(await p.isVisible('#state'));
assert.match(await p.innerText('#state'),/^Loaded 4/);
await p.fill('#name','English test');
await singleClick('#name','#storePreset');
assert.match(await p.innerText('#state'),/^Saved English test/);
await p.evaluate(()=>{
  const api=window.__TAURI__.core,invoke=api.invoke;
  api.invoke=(...args)=>new Promise(resolve=>window.finishRead=()=>resolve(invoke(...args)));
});
await p.click('#pull');
assert(await p.isDisabled('#pull'));
assert.equal(await p.innerText('#dbState'),'Contacting Redis…');
await p.evaluate(()=>window.finishRead());
await p.waitForFunction(()=>!document.querySelector('#pull').disabled);
assert.match(await p.innerText('#dbState'),/Loaded from DB/);
await p.click('#language');
assert.match(await p.innerText('#dbState'),/DB から取得/);
assert.equal(await p.innerText('#dbHeading'),'データベース');
await p.fill('#expr','(');
assert(await p.isDisabled('#send'));
await p.fill('#expr','!0');
assert(await p.isEnabled('#send'));
const beforeDelete=await snapshot();
const remote=await p.innerText('#remote');
await p.click('#deletePreset');
assert.match(await p.innerText('#deleteQuestion'),/English test/);
await p.keyboard.press('Escape');
assert.equal(await p.locator('#names option').count(),defaults+2);
await p.click('#deletePreset');
await p.click('#confirmDelete');
await p.waitForFunction(n=>document.querySelector('#names').options.length===n,defaults+1);
assert(await p.isDisabled('#deletePreset'));
assert.deepEqual(await snapshot(),beforeDelete);
assert.equal(await p.innerText('#remote'),remote);
assert.equal(await p.evaluate(()=>window.pushes),1);
await p.reload();
assert.equal(await p.locator('#names option').count(),defaults+1);
assert.equal(await p.evaluate(()=>localStorage.getItem('logicfilter:English test')),null);
await p.check('#per32');
assert.equal(await p.textContent('#registerTitle'),'uint32_t* TimeRegion');
assert.deepEqual(await p.locator('#register > span').allTextContents(),['G31','G0']);
for(const width of [1480,1230,900,390,320]){
 await p.setViewportSize({width,height:900});
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 assert(await p.locator('#registerBits').evaluate(grid=>{
   const cells=[...grid.querySelectorAll('b')];
   const boxes=cells.map(cell=>cell.getBoundingClientRect());
   return cells.length===32 && cells.every((cell,i)=>{
     const box=boxes[i],style=getComputedStyle(cell);
     return box.top===boxes[0].top && (!i || box.left===boxes[i-1].right) &&
       style.borderRadius==="0px" &&
       style.borderLeftWidth===([8,16,24].includes(i)?"3px":"1px") &&
       /^[01]$/.test(cell.textContent) && box.left>=0 && box.right<=innerWidth;
   });
 }));
}
await p.uncheck("#per32");
await p.evaluate(()=>{
  window.__TAURI__.core.invoke=async()=>{throw "LF_REDIS_URL 未設定（オフライン）"};
});
await p.click('#pull');
await p.click('#loadPreset');
assert.match(await p.innerText('#state'),/読み込みました/);
assert.match(await p.innerText('#dbState'),/LF_REDIS_URL 未設定/);
await p.click('#language');
assert.match(await p.innerText('#dbState'),/offline/);
console.log("UI PASS")
}finally{await b.close()}
})();
