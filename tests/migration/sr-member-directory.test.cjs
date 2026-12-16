const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname,'../../js/sr-roster.js'),'utf8');
function harness(mode = 'members') {
  const el = { addEventListener(){}, classList:{add(){},remove(){},toggle(){}}, parentElement:{}, after(){}, appendChild(){} };
  const doc = {body:{dataset:{mode}}, getElementById:()=>el, querySelector:()=>el, querySelectorAll:()=>[], addEventListener(){}};
  const SR={onAccess(){}, byName:(a,b)=>a.name.localeCompare(b.name), byMemberNo:()=>0, statusOf:p=>p.status||'', phoneDigits:v=>String(v||'').replace(/\D/g,''), personWho:()=>'', esc:v=>String(v), DEFAULT_OPTIONS:{statuses:['聚會小組','只來聚會']}, INTAKE_STATUSES:['未處理']};
  const ctx={document:doc,window:{SR,matchMedia:()=>({matches:true}),addEventListener(){}}};
  vm.createContext(ctx);
  const hook = 'globalThis.probe = { filter, memberFilters, visible, unpackPhotos, galleryHtml, quickCamera, setData(p,g,a){persons=p;groups=g;groupMap=Object.fromEntries(g.map(x=>[x.id,x]));access=a||{isAdmin:true,isStaff:true,scopeGroups:[]};} };';
  vm.runInContext(source.replace(/\}\)\(\);\s*$/,hook+'})();'),ctx);
  return ctx.probe;
}
test('member multi-selection, no values, all values and sorting preserve existing default',()=>{
  const p=harness(), rows=[{id:'1',name:'A',groupId:'g1',status:'聚會小組'},{id:'2',name:'B',groupId:'g2',status:'只來聚會'},{id:'3',name:'C',groupId:'g3',status:'聚會小組'}];
  p.setData(rows,[{id:'g1',name:'B'},{id:'g2',name:'A'},{id:'g3',name:'C'}]);
  const ids=()=>Array.from(p.visible(),x=>x.id);
  assert.deepEqual(ids(),['1','3']);
  p.memberFilters.group=['g1','g2'];p.memberFilters.status=['聚會小組','只來聚會']; assert.deepEqual(ids(),['1','2']);
  p.filter.sort='group-asc';assert.deepEqual(ids(),['2','1']);
  p.filter.sort='group-desc';assert.deepEqual(ids(),['1','2']);
  p.memberFilters.group=[];assert.deepEqual(ids(),[]);
  p.memberFilters.group=null;p.memberFilters.status=null;assert.equal(ids().length,3);
});
test('legacy cover is retained, maximum three photographs; quick camera requires permission and no cover',()=>{
  const p=harness(), image='data:image/jpeg;base64,a';
  p.setData([],[]);
  const legacy={id:'p',name:'A',photoThumb:image};
  assert.equal(p.unpackPhotos(legacy,{data:image}).length,1);
  const extra={data:image,thumb:image};
  assert.equal(p.unpackPhotos(legacy,{data:image,extra:[extra,extra,extra]}).length,3);
  assert.match(p.galleryHtml(p.unpackPhotos(legacy,{data:image,extra:[extra]})),/下一張照片/);
  assert.equal(p.quickCamera(legacy),'');
  assert.match(p.quickCamera({id:'p',name:'A'}),/data-quick-photo/);
  p.setData([],[],{isAdmin:false,isStaff:false,scopeGroups:[]});
  assert.equal(p.quickCamera({id:'p',name:'A'}),'');
});
test('intakes retain legacy single-selection and do not show quick camera',()=>{
  const p=harness('intakes');
  p.setData([{id:'1',name:'A',groupId:'g1',status:'未處理'},{id:'2',name:'B',groupId:'g2',status:'未處理'}],[{id:'g1',name:'A'},{id:'g2',name:'B'}]);
  p.filter.group='g1';assert.deepEqual(Array.from(p.visible(),x=>x.id),['1']);
  assert.equal(p.quickCamera({id:'1',name:'A'}),'');
});
test('integration preserves existing QR profiles, attendance rules and both clipboard suites',()=>{
  const read=p=>fs.readFileSync(path.join(__dirname,'../../',p),'utf8');
  const html=read('members.html');
  assert.match(html,/js\/vendor\/qrcode\.js\?v=/);
  assert.match(html,/js\/attendance-identity\.js\?v=/);
  assert.equal((source.match(/SRAttendanceIdentity\.profile\(/g)||[]).length,2);
  const rules=read('firestore.rules');
  assert.match(rules,/match \/attendanceMeetings\/\{meetingId\}\/days\/\{day\}\/records\/\{personId\}/);
  const ids=JSON.parse(read('testing-engine/suites.json')).suites.map(s=>s.id);
  for(const id of ['sr-member-directory','serve-clipboard-unit','serve-clipboard-browser'])assert.ok(ids.includes(id),id);
});
