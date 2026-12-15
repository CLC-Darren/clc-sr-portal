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


test('groups: hidden toast cannot leave a visible strip',()=>{
 const css=read('css/sr-ui.css');
 assert.match(css,/\.sr-toast\s*\{[^}]*opacity:\s*0;\s*visibility:\s*hidden/);
 assert.match(css,/\.sr-toast\.show\s*\{[^}]*opacity:\s*1;\s*visibility:\s*visible/);
});
test('groups: show pending until atomic group and scope commit; warn on leave and report failure',async()=>{
 const script=read('groups.html').match(/<script>\s*(\(function \(\) \{[\s\S]*?)<\/script>/)[1];
 const nodes={}; const node=id=>nodes[id] ||= {value:'',events:{},classList:{add(){},toggle(){}},querySelector(){return node('addButton')},addEventListener(k,v){this.events[k]=v}};
 let groupWatch,districtWatch,access,leave,release,reject,staged=[],commits=0;
 const batch={update(ref,data){staged.push([ref,data])},commit(){commits++;return new Promise((res,rej)=>{release=res;reject=rej})}};
 const SR={onAccess(fn){access=fn},watchGroups(fn){groupWatch=fn;return ()=>{}},watchDistricts(fn){districtWatch=fn;return ()=>{}},isStaffGroup:()=>false,esc:String,stamp:()=>({}),toast(){},async recomputeAllScopes(groups,shared){assert.equal(shared,batch);assert.equal(groups[0].districtId,'d2');shared.update('scope',{scopeGroups:['g1']})}};
 const window={SR,db:{batch:()=>batch,collection:n=>({doc:id=>n+'/'+id})},addEventListener(k,fn){if(k==='beforeunload')leave=fn}};
 runInNewContext(script,{window,document:{getElementById:node,querySelectorAll:()=>[]},console:{error(){},warn(){}}});
 access({canView:true,isAdmin:true,isStaff:false}); groupWatch([{id:'g1',name:'G',districtId:'d1'}]);districtWatch([{id:'d1',name:'D1'},{id:'d2',name:'D2'}]);
 const event={target:{dataset:{gdistrict:'g1'},value:'d2'}};
 const op=node('groupList').events.change(event);
 assert.match(node('saveStatus').textContent,/儲存中/);
 let prevented=false;leave({preventDefault(){prevented=true}});assert.equal(prevented,true);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(commits,1);assert.equal(staged.length,2);
 release();await op;assert.match(node('saveStatus').textContent,/已儲存/);
 prevented=false;leave({preventDefault(){prevented=true}});assert.equal(prevented,false);
 const op2=node('groupList').events.change(event);await new Promise(resolve=>setImmediate(resolve));
 reject(new Error('offline'));await op2;assert.match(node('saveStatus').textContent,/儲存失敗/);
});
test('scope recomputation can stage writes without committing the caller batch',async()=>{
 const fn=read('js/sr-data.js').match(/SR\.recomputeAllScopes = async function \(groups, sharedBatch\) \{[\s\S]*?\n  \};/)[0];
 let commits=0,updates=0;const batch={update(){updates++},async commit(){commits++}};
 const SR={computeScope:()=>['g1'],serverTime:()=>0};
 const window={db:{batch:()=>batch,collection:()=>({get:async()=>({docs:[{data:()=>({leadGroups:['g1'],scopeGroups:[]})}]})})}};
 runInNewContext(fn,{SR,window});
 assert.equal(await SR.recomputeAllScopes([],batch),1);assert.equal(updates,1);assert.equal(commits,0);
 assert.equal(await SR.recomputeAllScopes([]),1);assert.equal(updates,2);assert.equal(commits,1);
});
