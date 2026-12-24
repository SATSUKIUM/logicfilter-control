const {chromium}=require("playwright"),assert=require("node:assert");
(async()=>{
const b=await chromium.launch({channel:"chrome",headless:true});
try{
const p=await b.newPage();
p.on("pageerror",console.error);
await p.addInitScript(()=>{let db=["(0 0xc0a80101 0 0)","0"];window.__TAURI__={core:{invoke:async(cmd, {change}={})=>cmd==="destination"?"Test DB":change?db=change[1]:db}}});
await p.goto('file://'+process.cwd()+'/ui/index.html');
await p.fill('#name','test');
await p.click('#storePreset');
await p.click('#fetchDb');
assert(await p.isDisabled('#send'));
await p.click('#loadPreset');
await p.click('#send',{timeout:2000});
assert.equal(await p.innerText('#remote'),await p.innerText('#draft'));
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
