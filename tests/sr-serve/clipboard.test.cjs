const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {test}=require('node:test');
const source=fs.readFileSync(process.argv[2]||'sr-serve/serve-grid.js','utf8');
function setup({nativeCopy=true,asyncCopy=false,editable=false}={}){
  const listeners={},calls=[],toasts=[];
  const body={appendChild(el){el.isConnected=true}};
  const nodes={};
  const el=id=>nodes[id]??=( {id,tagName:'BUTTON',offsetParent:{},isConnected:true,addEventListener(type,fn){this[type]=fn},contains:()=>false,style:{},value:'',open:false,showModal(){this.open=true},select(){this.selected=true},focus(){doc.activeElement=this},blur(){doc.activeElement=body}} );
  let clipboard='';
  const doc={body,activeElement:body,getElementById:el,querySelector:s=>s==='dialog[open]'&&el('serve-copy-dialog').open?el('serve-copy-dialog'):null,
    querySelectorAll:()=>[], addEventListener(type,fn){(listeners[type]??=[]).push(fn)},
    createElement(){return {tagName:'TEXTAREA',style:{},focus(){doc.activeElement=this},select(){},remove(){doc.activeElement=body}}},
    execCommand(type){calls.push(type);if(!nativeCopy)return false;clipboard=doc.activeElement.value;return true}};
  const navigator={clipboard:{writeText:async text=>{calls.push('writeText');if(!asyncCopy)throw Error('denied');clipboard=text},readText:async()=>{throw Error('denied')}}};
  const data={weeks:[{a:['甲','丙'],b:['乙','丁'],songs:{fast:'快歌甲',slow1:'慢歌乙',slow2:'慢歌丙'}}]};
  const ctx=vm.createContext({document:doc,window:{getSelection:()=>({isCollapsed:true})},navigator,console,setTimeout,
    GRID_COLS:[{type:'editable',key:'a',maxRow:6},{type:'editable',key:'b',maxRow:6}],
    selectionRange:{startR:0,startC:0,endR:1,endC:1},extraRanges:[],internalClipboardTsv:'',isDraggingSelection:false,autoScrollRafId:null,
    rosterSchedule:()=>[{realIdx:0}],quarter:()=>data,showToast:t=>toasts.push(t),
    canEditRoster:()=>editable,canEditCol:()=>editable,saveRosterDraft:()=>{},renderDesktopTable:()=>{},renderMobileCards:()=>{}});
  vm.runInContext(source,ctx);
  const event=(type,props={})=>{const e={defaultPrevented:false,preventDefault(){this.defaultPrevented=true},...props};for(const f of listeners[type]||[])f(e);return e;};
  const keyboard=()=>{const e=event('keydown',{key:'c',ctrlKey:true});if(!e.defaultPrevented)event('copy',{clipboardData:{setData:(type,text)=>{assert.equal(type,'text/plain');clipboard=text}}});return e;};
  return {ctx,doc,calls,toasts,keyboard,event,el,clipboard:()=>clipboard};
}
test('Ctrl+C keeps the trusted browser event and writes rectangular TSV',()=>{
  const s=setup({nativeCopy:false});
  assert.equal(s.keyboard().defaultPrevented,false);
  assert.equal(s.clipboard(),'甲\t乙\n丙\t丁');
  assert.deepEqual(s.calls,['writeText','copy']);
});
test('Cmd+C and multi-range keep sparse TSV',()=>{
  const s=setup({nativeCopy:false});
  s.ctx.selectionRange={startR:1,endR:1,startC:1,endC:1};s.ctx.extraRanges=[{startR:0,endR:0,startC:0,endC:0}];
  assert.equal(s.event('keydown',{key:'c',metaKey:true}).defaultPrevented,false);
  const copy=s.event('copy',{clipboardData:{setData:(type,text)=>assert.equal(text,'甲\t\n\t丁')}});
  assert.equal(copy.defaultPrevented,true);
});
test('context/menu copy attempts API immediately AND synchronous native copy, even unsigned',async()=>{
  const s=setup();await s.ctx.performSelectionCopy();
  assert.equal(s.clipboard(),'甲\t乙\n丙\t丁');assert.deepEqual(s.calls,['writeText','copy']);
});
test('API fallback if native copy unavailable',async()=>{
  const s=setup({nativeCopy:false,asyncCopy:true});await s.ctx.performSelectionCopy();
  assert.deepEqual(s.calls,['writeText','copy']);assert.equal(s.clipboard(),'甲\t乙\n丙\t丁');
});
test('both blocked: internal TSV retained and no false success',async()=>{
  const s=setup({nativeCopy:false});await s.ctx.performSelectionCopy();
  assert.equal(s.clipboard(),'');assert.equal(s.ctx.internalClipboardTsv,'甲\t乙\n丙\t丁');assert.match(s.toasts.at(-1),/無法自動寫入剪貼簿/);assert.equal(s.el('serve-copy-dialog').open,true);assert.equal(s.el('serve-copy-text').value,'甲\t乙\n丙\t丁');assert.equal(s.el('serve-copy-text').selected,true);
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
  const s=setup();s.event('copy');assert.deepEqual(s.calls,[]);assert.equal(s.toasts.length,0);
});

test('manual copy in read-only mode preserves TSV and native textarea copy',()=>{
  const s=setup();
  s.el('cell-ctx-manual-copy').click();
  assert.equal(s.el('serve-copy-dialog').open,true);
  assert.equal(s.el('serve-copy-text').value,'甲\t乙\n丙\t丁');
  assert.equal(s.el('serve-copy-text').selected,true);
  s.doc.activeElement.tagName='TEXTAREA';
  assert.equal(s.event('copy',{clipboardData:{setData(){assert.fail('manual selection overwritten')}}}).defaultPrevented,false);
  s.el('serve-copy-dialog').close();
  assert.equal(s.el('serve-copy-text').value,'');
});
test('anonymous paste and clear cannot change roster',async()=>{
  const s=setup();
  s.ctx.applyRectangularPaste('丟棄');
  await s.ctx.performSelectionPaste();
  assert.equal(s.ctx.performSelectionClear(),false);
  assert.match(s.toasts.at(-1),/唯讀/);
  assert.equal(s.ctx.buildSelectedRangeTsv().tsvText,'甲\t乙\n丙\t丁');
});
test('keyboard with all routes denied opens manual fallback',async()=>{
  const s=setup({nativeCopy:false});
  await s.ctx.performSelectionCopy({keyboard:true});
  assert.equal(s.el('serve-copy-dialog').open,true);
  assert.equal(s.el('serve-copy-text').value,'甲\t乙\n丙\t丁');
});
test('authorized editor can paste external tabular data without bypassing column permissions',()=>{
  const s=setup({editable:true});
  s.ctx.canEditCol=key=>key==='a';
  s.ctx.applyRectangularPaste('新甲\t新乙\n新丙\t新丁');
  assert.equal(s.ctx.buildSelectedRangeTsv().tsvText,'新甲\t乙\n新丙\t丁');
  assert.match(s.toasts.at(-1),/已貼上 2 格/);
});
test('authorized edit mode can copy the selected grid',async()=>{
  const s=setup({editable:true,asyncCopy:true});
  await s.ctx.performSelectionCopy();
  assert.equal(s.clipboard(),'甲\t乙\n丙\t丁');
});

test('read-only merged song rows paste their three titles from keyboard, menu and manual copy',async()=>{
  const s=setup({asyncCopy:true});
  s.ctx.selectionRange={startR:3,endR:5,startC:0,endC:0};
  const expected='快歌甲\n慢歌乙\n慢歌丙';
  assert.equal(s.keyboard().defaultPrevented,false);
  assert.equal(s.clipboard(),expected);
  await s.ctx.performSelectionCopy();
  assert.equal(s.clipboard(),expected);
  s.el('cell-ctx-manual-copy').click();
  assert.equal(s.el('serve-copy-text').value,expected);
});
test('partial intersection and sparse selection copy one title per merged row',()=>{
  const s=setup();
  s.ctx.selectionRange={startR:3,endR:4,startC:1,endC:3};
  assert.equal(s.ctx.buildSelectedRangeTsv().tsvText,'快歌甲\t\t\n慢歌乙\t\t');
  s.ctx.extraRanges=[{startR:3,endR:3,startC:0,endC:1}];
  assert.equal(s.ctx.buildSelectedRangeTsv().tsvText,'快歌甲\t\t\t\n\t慢歌乙\t\t');
});
test('blank-only selection preserves the clipboard and cannot report successful copy',async()=>{
  const s=setup({asyncCopy:true});
  await s.ctx.performSelectionCopy();
  const previous=s.clipboard(), calls=s.calls.length;
  s.ctx.selectionRange={startR:2,endR:2,startC:0,endC:1};
  assert.equal(s.keyboard().defaultPrevented,true);
  await s.ctx.performSelectionCopy();
  s.el('cell-ctx-manual-copy').click();
  assert.equal(s.clipboard(),previous);
  assert.equal(s.calls.length,calls);
  assert.equal(s.el('serve-copy-dialog').open,false);
  assert.match(s.toasts.at(-1),/沒有可複製的文字/);
});

test('outside pointer clears all ranges, and Delete/Backspace/paste cannot change a formerly selected cell',()=>{
  const s=setup({editable:true});
  s.ctx.extraRanges=[{startR:0,endR:0,startC:1,endC:1}];
  s.event('pointerdown',{target:{closest:()=>null},button:0});
  assert.equal(s.ctx.selectionRange,null);assert.equal(s.ctx.extraRanges.length,0);
  assert.equal(s.ctx.buildSelectedRangeTsv().tsvText,'');
  for(const key of ['Delete','Backspace','a','x','Enter','F2','ArrowDown']) assert.equal(s.event('keydown',{key}).defaultPrevented,false,key);
  assert.equal(s.event('paste',{clipboardData:{getData:()=> '禁止'}}).defaultPrevented,false);
  s.ctx.applyRectangularPaste('禁止');
  assert.equal(s.ctx.performSelectionClear(),false);
  s.ctx.selectionRange={startR:0,startC:0,endR:1,endC:1};
  assert.equal(s.ctx.buildSelectedRangeTsv().tsvText,'甲\t乙\n丙\t丁');
});
