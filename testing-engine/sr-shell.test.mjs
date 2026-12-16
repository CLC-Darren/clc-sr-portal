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

test('attendance stable QR identity and display codes round-trip',()=>{
 const ctx={};runInNewContext(read('js/attendance-identity.js'),ctx);
 const I=ctx.SRAttendanceIdentity;
 assert.equal(I.memberCode({memberNo:'*123',gender:'男'}),'M.0123');
 assert.equal(I.memberCode({memberNo:'123',gender:'女'}),'F.0123');
 assert.equal(I.memberCode({memberNo:'123',gender:'男'}),'');
 assert.equal(I.memberCode({memberNo:''}),'');
 assert.equal(I.memberCode({memberNo:'10000'}),'');
 assert.equal(I.parse(I.payload('PersonAbc123')),'PersonAbc123');
 assert.equal(I.parse('M.0123'),null);
 assert.equal(I.parse('CLC-SR:1:../invalid'),null);
 const qr=runInNewContext(read('js/vendor/qrcode.js')+'\nqrcode',{})(0,'M');
 qr.addData(I.payload('PersonAbc123'));qr.make();
 const module={exports:{}};
 runInNewContext(read('js/vendor/jsQR.js'),{module,exports:module.exports});
 const decoder=module.exports;
 const scale=5, margin=4, dim=(qr.getModuleCount()+margin*2)*scale;
 const rgba=new Uint8ClampedArray(dim*dim*4);
 for(let y=0;y<dim;y++)for(let x=0;x<dim;x++){
   const r=Math.floor(y/scale)-margin,c=Math.floor(x/scale)-margin;
   const dark=r>=0&&c>=0&&r<qr.getModuleCount()&&c<qr.getModuleCount()&&qr.isDark(r,c);
   const pos=(y*dim+x)*4;rgba[pos]=rgba[pos+1]=rgba[pos+2]=dark?0:255;rgba[pos+3]=255;
 }
 assert.equal(decoder(rgba,dim,dim,{inversionAttempts:'dontInvert'}).data,I.payload('PersonAbc123'));
});

test('Thursday morning default, per-meeting record path, duplicate guard and history',async()=>{
 const nodes=new Map();
 const node=()=>({value:'',hidden:false,disabled:false,style:{},children:[],handlers:{},
  addEventListener(k,v){this.handlers[k]=v},replaceChildren(...c){this.children=c},append(...c){this.children.push(...c)}});
 const $=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id)};
 $('meeting-date').value=$('history-from').value=$('history-to').value='2026-12-17';
 const doc={getElementById:$,createElement:node,addEventListener(){}};
 const members=[{id:'p1',data:()=>({name:'測試一',groupId:'g1',memberNo:'*123',gender:'男'})},{id:'p2',data:()=>({name:'測試二',groupId:'g2'})}];
 const groups=[{id:'g1',data:()=>({name:'甲組'})},{id:'g2',data:()=>({name:'乙組'})}];
 const rows=new Map(), reads=[],writes=[],listeners=[];
 let onAccess,scan;
 function query(path,scope){
  const docs=()=>path==='persons'?members:path==='groups'?groups:[...(rows.get(path)||[])];
  const snap=()=>({docs:docs().filter(d=>!scope||d.data().groupId===scope),metadata:{fromCache:false,hasPendingWrites:false}});
  return {where(k,op,v){return query(path,v)},get:async()=>{reads.push(path);return snap()},
   onSnapshot(opts,cb){const fn=()=>cb(snap());listeners.push(fn);fn();return ()=>{const n=listeners.indexOf(fn);if(n>=0)listeners.splice(n,1);}},
   doc(id){return {collection:n=>query(path+'/'+id+'/'+n),set:async data=>{
     const records=rows.get(path)||[];if(records.some(d=>d.id===id))throw Error('duplicate');
     writes.push(path+'/'+id);records.push({id,data:()=>data});rows.set(path,records);listeners.slice().forEach(fn=>fn());
   }}}
  };
 }
 const ctx={};runInNewContext(read('js/attendance-identity.js'),ctx);
 const win={SRAttendanceIdentity:ctx.SRAttendanceIdentity,SRCamera:class{constructor(v,cb){scan=cb}stop(){}async start(){return true}},
  db:{collection:n=>query(n)},SR:{onAccess:cb=>onAccess=cb,serverTime:()=>123},auth:{currentUser:{uid:'mock'}},addEventListener(){}};
 runInNewContext(read('js/attendance-app.js'),{document:doc,window:win,MutationObserver:class{observe(){}},Date});
 assert.equal($('at-meeting').value,'thursday-am');assert.equal($('at-meeting').children.length,1);
 assert.equal($('at-meeting').children[0].textContent,'週四早上聚會');assert.equal($('at-history-meeting').value,'thursday-am');
 await onAccess({canView:true,isAdmin:false,isViewer:false,scopeGroups:['g1']});
 await scan(ctx.SRAttendanceIdentity.payload('p2'));assert.equal(writes.length,0);
 await scan(ctx.SRAttendanceIdentity.payload('p1'));await scan(ctx.SRAttendanceIdentity.payload('p1'));
 assert.equal(writes.length,1);assert.equal(writes[0],'attendanceMeetings/thursday-am/days/2026-12-17/records/p1');
 assert.equal($('at-present').textContent,'1');
 await $('at-query').handlers.click();assert.ok(reads.includes('attendanceMeetings/thursday-am/days/2026-12-17/records'));
 assert.match($('at-history-results').children[0].children[0].textContent,/週四早上聚會/);
 $('at-meeting').value='not-approved';$('at-meeting').handlers.change();assert.equal($('at-start').disabled,true);
 await scan(ctx.SRAttendanceIdentity.payload('p1'));assert.equal(writes.length,1);
 assert.match(read('firestore.rules'),/knownAttendanceMeeting\(meetingId\).*?thursday-am/);
});

test('attendance rules insertion preserves unique existing matches and complete date regex',()=>{
 const rules=read('firestore.rules');
 assert.equal((rules.match(/match \/intakes\/\{docId\}/g)||[]).length,1);
 assert.equal((rules.match(/match \/careRecords\/\{docId\}/g)||[]).length,1);
 assert.ok(rules.includes("day.matches('^[0-9]{4}-[0-9]{2}-[0-9]{2}$')"));
 assert.equal((rules.match(/match \/attendanceMeetings\/\{meetingId\}\/days\/\{day\}\/records\/\{personId\}/g)||[]).length,1);
});
