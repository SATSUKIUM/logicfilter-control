(()=>{
const read=()=>[$("signals").value,$("expr").value];
const show=([s,e])=>"trigger-signals\n"+s.replace(/\)\s*\(/g,")\n(")+"\n\ntrigger-expression\n"+e;
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
let db=null,busy=false,time="",destination="オフライン";
const messages={
  "オフライン":"Offline",
  "接続先不明":"Unknown destination",
  "Redis 接続失敗":"Redis connection failed",
  "通信設定失敗":"Connection setup failed",
  "空の値です":"Empty parameter",
  "Push 結果不明。DB を再確認してください":"Push result unknown. Refresh the DB view.",
  "DB が変更されました。再取得してください":"DB changed. Reload before pushing.",
  "DB 読取失敗。キーと両フィールドを確認してください":"DB read failed. Check the key and both fields.",
  "LF_REDIS_URL 未設定（オフライン）":"LF_REDIS_URL is not set (offline)",
  "通信処理失敗":"Communication failed"
};
const translate=value=>tr(value,messages[value]??value);
let dbNotice=()=>"";
function dbStatus(ja,en){
  dbNotice=typeof ja==="function"?ja:()=>tr(ja,en);
  $("dbState").textContent=dbNotice();
}
let notice=()=>"";
function status(ja,en){
  notice=typeof ja==="function"?ja:()=>tr(ja,en);
  $("state").textContent=notice();
}
function sync(){
  $("pull").disabled=busy||!window.__TAURI__;
  const local=read();
  $("send").disabled=busy||!db||equal(local,db)||$("result").hidden;
  $("target").textContent=destination==="オフライン"?"":translate(destination)+(db?tr("　取得 "," · Retrieved ")+time:"");
  $("remote").textContent=db?show(db):tr("未取得","Not loaded");
}
function apply([s,e]){
  $("signals").value=s;
  $("expr").value=e;
  update();
  sync();
}
for(const id of ["signals","expr"]) $(id).addEventListener("input",sync);
$("example").addEventListener("change",sync);
$("per32").addEventListener("change",sync);
$("restore").addEventListener("click",sync);
const prefix="logicfilter:";
function names(selected=$("names").value){
  const defaults=document.createElement("optgroup");
  defaults.label=tr("標準プリセット","Default presets");
  Array.from($("example").options).forEach((o,i)=>defaults.append(new Option(o.text,"example:"+i)));
  const saved=document.createElement("optgroup");
  saved.label=tr("保存済み","Saved presets");
  for(const k of Object.keys(localStorage).filter(k=>k.startsWith(prefix)).sort()){
    saved.append(new Option(k.slice(prefix.length),k));
  }
  $("names").replaceChildren(defaults);
  if(saved.children.length)$("names").append(saved);
  if(selected)$("names").value=selected;
  updateDelete();
}
function updateDelete(){
  $("deletePreset").disabled=!$("names").value.startsWith(prefix);
}
$("names").addEventListener("change",updateDelete);
const dialog=$("deleteDialog");
$("deletePreset").onclick=()=>{
  const key=$("names").value;
  if(!key.startsWith(prefix))return;
  const name=key.slice(prefix.length);
  $("deleteQuestion").textContent=tr("「"+name+"」をこの端末から削除しますか？","Delete “"+name+"” from this device?");
  dialog.returnValue="";
  dialog.onclose=()=>{
    if(dialog.returnValue!=="delete")return;
    localStorage.removeItem(key);
    if($("name").value.trim()===name)$("name").value="";
    names("example:"+$("example").selectedIndex);
    status("「"+name+"」を削除しました","Deleted “"+name+"”");
  };
  dialog.showModal();
};
function localize(){
  names();
  $("send").title=tr("編集値を Redis に書き込む","Write edited values to Redis");
  $("pull").title=tr("Redis の値で編集欄を置き換える","Replace edited values with values from Redis");
  $("names").setAttribute("aria-label",tr("プリセット","Preset"));
  $("name").placeholder=tr("保存名","Preset name");
  $("name").setAttribute("aria-label",$("name").placeholder);
  $("state").textContent=notice();
  $("dbState").textContent=dbNotice();
  sync();
}
$("language").addEventListener("click",localize);
// Keep focus stable until release. Only a completed click may run an action.
const editing=()=>document.activeElement?.matches("#control input, #control textarea");
document.addEventListener("mousedown",event=>{
  if(event.button===0 && editing() && event.target.closest("button:enabled")){
    event.preventDefault();
  }
},true);
document.addEventListener("click",event=>{
  if(editing() && event.target.closest("button:enabled")) document.activeElement.blur();
},true);
document.addEventListener("click",event=>{
  const button=event.target.closest("button");
  if(!button)return;
  button.classList.remove("pressed");
  void button.offsetWidth;
  button.classList.add("pressed");
  setTimeout(()=>button.classList.remove("pressed"),350);
});
function presetAction(save){
  const choice=$("names").value;
  if(!save&&choice.startsWith("example:")){
    $("example").selectedIndex=Number(choice.slice(8));
    preset();
    sync();
    $("name").value="";
    const option=$("example").selectedOptions[0];
    return status(()=>tr(option.text+" を読み込みました","Loaded "+option.text));
  }
  const name=save?$("name").value.trim():choice.slice(prefix.length);
  if(!name)return status("プリセット名を入力してください","Enter a preset name");
  const key=prefix+name;
  const stored=localStorage.getItem(key);
  if(save){
    if(stored&&!confirm(tr(name+" を上書きしますか？","Overwrite "+name+"?"))) return;
    localStorage.setItem(key,JSON.stringify(read()));
    names(key);
    status(name+" をこの端末に保存しました","Saved "+name+" on this device");
  }else if(stored){
    apply(JSON.parse(stored));
    $("name").value=name;
    status(name+" を読み込みました","Loaded "+name);
  }else status("プリセットが見つかりません","Preset not found");
}
$("storePreset").onclick=()=>presetAction(true);
$("loadPreset").onclick=()=>presetAction(false);
async function request(mode){
  if(busy)return;
  const local=read();
  const change=mode==="push"?[db,local]:null;
  busy=true;
  sync();
  dbStatus("Redis と通信中…","Contacting Redis…");
  try{
    db=await window.__TAURI__.core.invoke("parameters",{change});
    time=new Date().toLocaleTimeString();
    if(mode==="load"&&equal(read(),local)&&!db[1].match(/[\r\n]/))apply(db);
    const result=change?(equal(db,local)?["Push 完了・読み戻し一致","Push verified"]:["Push 後の値が異なります","Readback differs after push"]):
      mode==="load"&&equal(read(),db)?["DB から取得しました","Loaded from DB"]:["DB 表示のみ更新しました","DB view refreshed"];
    dbStatus(...result.map(text=>time+"  "+text));
  }catch(err){db=null;dbStatus(()=>translate(String(err)));}
  finally{busy=false;sync();}
}
$("pull").onclick=()=>request("load");
$("send").onclick=()=>request("push");
busy=!!window.__TAURI__;
localize();
if(window.__TAURI__){
  dbStatus("接続先を確認中…","Checking destination…");
  window.__TAURI__.core.invoke("destination").then(value=>{
    destination=value;
    busy=false;
    request("refresh");
  }).catch(err=>{busy=false;sync();dbStatus(()=>translate(String(err)));});
}
else {
  dbStatus("ブラウザプレビュー　DB 操作はデスクトップ版で利用できます","Browser preview · DB controls require the desktop app");
}
})();
