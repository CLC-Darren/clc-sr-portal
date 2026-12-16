const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {test}=require('node:test');
const source=fs.readFileSync(process.argv[2]||'sr-serve/serve-grid.js','utf8');
function setup({nativeCopy=true,asyncCopy=false}={}){
  const listeners={},calls=[],toasts=[];
  const body={appendChild(el){el.isConnected=true}};
  const nodes={};
  const el=id=>nodes[id]??=( {id,tagName:'BUTTON',offsetParent:{},isConnected:true,addEventListener(type,fn){this[type]=fn},contains:()=>false,style:{},focus(){doc.activeElement=this},blur(){doc.activeElement=body}} );
  let clipboard='';
  const doc={body,activeElement:body,getElementById:el,querySelector:()=>null,
    addEventListener(type,fn){(listeners[type]??=[]).push(fn)},
    createElement(){return {tagName:'TEXTAREA',style:{},focus(){doc.activeElement=this},select(){},remove(){doc.activeElement=body}}},
    execCommand(type){calls.push(type);if(!nativeCopy)return false;clipboard=doc.activeElement.value;return true}};
  const navigator={clipboard:{writeText:async text=>{calls.push('writeText');if(!asyncCopy)throw Error('denied');clipboard=text},readText:async()=>{throw Error('denied')}}};
  const data={weeks:[{a:['甲','丙'],b:['乙','丁']}]};
  const ctx=vm.createContext({document:doc,window:{getSelection:()=>({isCollapsed:true})},navigator,console,
    GRID_COLS:[{type:'editable',key:'a',maxRow:6},{type:'editable',key:'b',maxRow:6}],
    selectionRange:{startR:0,startC:0,endR:1,endC:1},extraRanges:[],internalClipboardTsv:'',
    rosterSchedule:()=>[{realIdx:0}],quarter:()=>data,showToast:t=>toasts.push(t),
    canEditRoster:()=>true,canEditCol:()=>true,saveRosterDraft:()=>{},renderDesktopTable:()=>{},renderMobileCards:()=>{}});
  vm.runInContext(source,ctx);
  const event=(type,props={})=>{const e={defaultPrevented:false,preventDefault(){this.defaultPrevented=true},...props};for(const f of listeners[type]||[])f(e);return e;};
  const keyboard=()=>{const e=event('keydown',{key:'c',ctrlKey:true});if(!e.defaultPrevented)event('copy',{clipboardData:{setData:(type,text)=>{assert.equal(type,'text/plain');clipboard=text}}});return e;};
  return {ctx,doc,calls,toasts,keyboard,event,el,clipboard:()=>clipboard};
}
test('Ctrl+C keeps the trusted browser event and writes rectangular TSV',()=>{
  const s=setup({nativeCopy:false});
  assert.equal(s.keyboard().defaultPrevented,false);
  assert.equal(s.clipboard(),'甲\t乙\n丙\t丁');
  assert.deepEqual(s.calls,[]);
});
test('Cmd+C and multi-range keep sparse TSV',()=>{
  const s=setup({nativeCopy:false});
  s.ctx.selectionRange={startR:1,endR:1,startC:1,endC:1};s.ctx.extraRanges=[{startR:0,endR:0,startC:0,endC:0}];
  assert.equal(s.event('keydown',{key:'c',metaKey:true}).defaultPrevented,false);
  const copy=s.event('copy',{clipboardData:{setData:(type,text)=>assert.equal(text,'甲\t\n\t丁')}});
  assert.equal(copy.defaultPrevented,true);
});
test('context/menu copy uses native copy before Async Clipboard',async()=>{
  const s=setup();await s.ctx.performSelectionCopy();
  assert.equal(s.clipboard(),'甲\t乙\n丙\t丁');assert.deepEqual(s.calls,['copy']);
});
test('API fallback if native copy unavailable',async()=>{
  const s=setup({nativeCopy:false,asyncCopy:true});await s.ctx.performSelectionCopy();
  assert.deepEqual(s.calls,['copy','writeText']);assert.equal(s.clipboard(),'甲\t乙\n丙\t丁');
});
test('both blocked: internal TSV retained and no false success',async()=>{
  const s=setup({nativeCopy:false});await s.ctx.performSelectionCopy();
  assert.equal(s.clipboard(),'');assert.equal(s.ctx.internalClipboardTsv,'甲\t乙\n丙\t丁');assert.match(s.toasts.at(-1),/未能寫入系統剪貼簿/);
});
test('input, contenteditable and actual selected text are not overridden',()=>{
  const s=setup();
  for(const active of [{tagName:'INPUT'},{tagName:'DIV',isContentEditable:true}]){
    s.doc.activeElement=active;
    assert.equal(s.event('copy',{clipboardData:{setData(){assert.fail('native copy overridden')}}}).defaultPrevented,false);
  }
  s.doc.activeElement=s.doc.body;s.ctx.window.getSelection=()=>({isCollapsed:false,toString:()=> '文字'});
  assert.equal(s.event('copy',{clipboardData:{setData(){assert.fail('native copy overridden')}}}).defaultPrevented,false);
});
test('missing clipboardData does not reenter copy handler',()=>{
  const s=setup();s.event('copy');assert.deepEqual(s.calls,[]);assert.match(s.toasts.at(-1),/未能寫入系統剪貼簿/);
});
