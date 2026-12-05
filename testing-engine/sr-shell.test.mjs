import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const source=read('js/attendance-shell.js');
const html=read('attendance.html');
function fixture(search='',withAuth=true){
 const tabs=['scan','history','labels'].map(name=>({dataset:{tab:name},attrs:{},events:{},setAttribute(k,v){this.attrs[k]=v},addEventListener(k,v){this.events[k]=v},focus(){this.focused=true}}));
 const nodes=Object.fromEntries(['panel-scan','panel-history','panel-labels','meeting-date','history-from','history-to','gateChecking','gateLogin','app'].map(x=>[x,{}]));
 let onAccess;
 runInNewContext(source,{document:{getElementById:id=>nodes[id],querySelectorAll:()=>tabs},location:{search},URLSearchParams,Intl,Date,window:withAuth?{SR:{onAccess(fn){onAccess=fn;}}}:{}});
 return {tabs,nodes,access:value=>onAccess(value)};
}
test('attendance tabs, deep link, date and authorization callback',()=>{
 const {tabs,nodes,access}=fixture('?tab=labels');
 assert.equal(tabs[2].attrs['aria-selected'],'true');assert.equal(nodes['panel-labels'].hidden,false);assert.equal(nodes['panel-scan'].hidden,true);
 assert.match(nodes['meeting-date'].value,/^\d{4}-\d{2}-\d{2}$/);assert.equal(nodes['history-to'].value,nodes['meeting-date'].value);assert.ok(nodes['history-from'].value.endsWith('-01'));
 access({canView:false});assert.equal(nodes.app.hidden,true);assert.equal(nodes.gateLogin.hidden,false);
 access({canView:true});assert.equal(nodes.app.hidden,false);assert.equal(nodes.gateLogin.hidden,true);
 tabs[2].events.keydown({key:'ArrowRight',preventDefault(){}});assert.equal(tabs[0].attrs['aria-selected'],'true');assert.equal(tabs[0].focused,true);
 tabs[1].events.click();assert.equal(nodes['panel-history'].hidden,false);
});
test('invalid deep link falls back, missing auth fails closed in shell',()=>{
 assert.equal(fixture('?tab=bad').tabs[0].attrs['aria-selected'],'true');
 assert.match(fixture('',false).nodes.gateChecking.textContent,/無法載入/);
 assert.match(html,/id="app"[^>]*hidden|hidden[^>]*id="app"/);
});
test('SR local script references and current cell editor adapter exist',()=>{
 for(const page of ['attendance.html','sr-serve/index.html']){
  const text=read(page);for(const match of text.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/g)){
   const src=match[1].split('?')[0];if(/^(https?:|\/\/)/.test(src))continue;
   assert.doesNotThrow(()=>readFileSync(new URL(src,new URL('../'+page,import.meta.url))));
  }
 }
 assert.match(read('sr-serve/serve-editbar.js'),/CLCCellEditor\.mount/);
});
