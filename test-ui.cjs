const {chromium}=require("playwright"),assert=require("node:assert");
(async()=>{
const b=await chromium.launch({channel:"chrome",headless:true});
try{
const p=await b.newPage();
p.on("pageerror",console.error);
await p.addInitScript(()=>{let db=["(0 0xc0a80101 0 0)","0"];window.__TAURI__={core:{invoke:async(cmd, {change}={})=>cmd==="destination"?"Test DB":change?db=change[1]:db}}});
await p.goto('file://'+process.cwd()+'/ui/index.html');
assert.equal(await p.locator('#names option').count(),5);
const snapshot=()=>p.evaluate(()=>['signals','expr','canvas'].map(id=>{
  const el=document.getElementById(id);
  return el.value??el.innerHTML;
}));
for(const i of [1,2,3,4,0]){
  await p.selectOption('#example',{index:i});
  const expected=await snapshot();
  await p.fill('#expr','(');
  await p.selectOption('#names','example:'+i);
  await p.click('#loadPreset');
  assert.deepEqual(await snapshot(),expected);
}
await p.fill('#name',await p.locator('#names option').first().innerText());
await p.click('#storePreset');
await p.reload();
assert.equal(await p.locator('#names option').count(),6);
await p.selectOption('#names',{index:5});
await p.click('#fetchDb');
assert(await p.isDisabled('#send'));
await p.click('#loadPreset');
await p.click('#send',{timeout:2000});
assert.equal(await p.innerText('#remote'),'trigger-signals\n'+await p.inputValue('#signals')+'\n\ntrigger-expression\n'+await p.inputValue('#expr'));
assert((await p.locator('#control').boundingBox()).x < (await p.locator('#viewer').boundingBox()).x);
await p.fill('#signals','(0 0xc0a80101 0 0)');
await p.fill('#expr','0');
assert(await p.isVisible('#canvas svg'));
assert.equal(await p.innerText('#formula'),'OUT = A');
const color=()=>p.locator('#language').evaluate(el=>getComputedStyle(el).color);
assert.equal(await color(),'rgb(21, 72, 107)');
await p.hover('#language');
assert.equal(await color(),'rgb(255, 255, 255)');
await p.click('#language');
assert.equal(await p.innerText('#language'),'日本語');
await p.click('#language');
await p.fill('#expr','(');
assert(await p.isDisabled('#send'));
await p.fill('#expr','0');
assert(await p.isEnabled('#send'));
for(let width of [1230,390]){
 await p.setViewportSize({width,height:900});
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
}
console.log("UI PASS")
}finally{await b.close()}
})();
