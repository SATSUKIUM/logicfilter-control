(()=>{
const read=()=>[$("signals").value,$("expr").value];
const show=([s,e])=>"trigger-signals\n"+s.replace(/\)\s*\(/g,")\n(")+"\n\ntrigger-expression\n"+e;
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
let db=null,busy=false,time="",destination="オフライン";
function sync(){
  const local=read();
  $("draft").textContent=show(local);
  $("send").disabled=busy||!db||equal(local,db)||$("result").hidden;
  $("target").textContent=destination+(db?"　取得 "+time:"");
  $("remote").textContent=db?show(db):"未取得";
}
function apply([s,e]){
  $("signals").value=s;
  $("expr").value=e;
  update();
  sync();
}
for(const type of ["input","change","click"]) document.addEventListener(type,sync);
const prefix="logicfilter:";
function names(){
  $("names").replaceChildren(...Object.keys(localStorage).filter(k=>k.startsWith(prefix)).map(k=>new Option(k.slice(prefix.length))));
}
const status=t=>$("state").textContent=t;
function presetAction(save){
  const name=$("name").value.trim();
  if(!name)return status("プリセット名を入力してください");
  const key=prefix+name;
  const stored=localStorage.getItem(key);
  if(save){
    if(stored&&!confirm(name+" を上書きしますか？")) return;
    localStorage.setItem(key,JSON.stringify(read()));
    names();
    status(name+" をこの端末に保存しました");
  }else if(stored){
    apply(JSON.parse(stored));
    status(name+" を読み込みました");
  }else status("プリセットが見つかりません");
}
$("storePreset").onclick=()=>presetAction(true);
$("loadPreset").onclick=()=>presetAction(false);
async function request(mode){
  if(busy)return;
  const local=read();
  const change=mode==="push"?[db,local]:null;
  busy=true;
  sync();
  status("Redis と通信中…");
  try{
    db=await window.__TAURI__.core.invoke("parameters",{change});
    time=new Date().toLocaleTimeString();
    if(mode==="load"&&equal(read(),local)&&!db[1].match(/[\r\n]/))apply(db);
    status(time+"　"+(change?(equal(db,local)?"Push 完了・読み戻し一致":"Push 後の値が異なります"):
      mode==="load"&&equal(read(),db)?"DB から取得しました":"DB 表示のみ更新しました"));
  }catch(err){db=null;status(String(err));}
  finally{busy=false;sync();}
}
$("fetchDb").onclick=()=>request("load");
$("refreshDb").onclick=()=>request("refresh");
$("send").onclick=()=>request("push");
names();
sync();
if(window.__TAURI__){
  window.__TAURI__.core.invoke("destination").then(value=>{
    destination=value;
    request("refresh");
  });
}
else {
  $("fetchDb").disabled=$("refreshDb").disabled=true;
  status("ブラウザプレビュー　DB 操作はデスクトップ版で利用できます");
}
})();
