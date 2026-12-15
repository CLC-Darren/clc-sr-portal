/* Candidate v1: attendance indexed by meeting type + local date + person. Existing SR access + persons only. */
(function(){
 'use strict';
 const $=id=>document.getElementById(id), I=window.SRAttendanceIdentity;
 // Add future meeting types here and to the Firestore rules allowlist; existing IDs are immutable.
 const MEETING_TYPES=Object.freeze([{id:'thursday-am',label:'週四早上聚會'}]);
 const defaultMeeting=MEETING_TYPES[0].id;
 const knownMeeting=id=>MEETING_TYPES.some(m=>m.id===id);
 const meetingLabel=id=>MEETING_TYPES.find(m=>m.id===id)?.label||'';
 const meeting=()=>$('at-meeting').value;
 function initMeetings(){for(const id of ['at-meeting','at-history-meeting']){const select=$(id);select.replaceChildren(...MEETING_TYPES.map(m=>{const o=document.createElement('option');o.value=m.id;o.textContent=m.label;return o;}));select.value=defaultMeeting;}}
 let access={scopeGroups:[]}, people=[], groups={}, records=[], epoch=0, dayEpoch=0, unsub=[], ready=false, pending=new Set();
 const date=()=>$('meeting-date').value;
 const dateOk=d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&!Number.isNaN(Date.parse(d+'T00:00:00Z'));
 const status=(s,err=false)=>{ $('at-status').textContent=s; $('at-status').style.color=err?'#fca5a5':''; };
 const canWrite=p=>access.canView&&(access.isAdmin||(p&&access.scopeGroups.includes(p.groupId)));
 const anyWrite=()=>!!(access.canView&&(access.isAdmin||access.scopeGroups.length));
 const canReadAll=()=>access.isAdmin||access.isViewer;
 const queries=c=>canReadAll()?[c]:access.scopeGroups.map(id=>c.where('groupId','==',id));
 const dayRef=(m,d)=>window.db.collection('attendanceMeetings').doc(m).collection('days').doc(d).collection('records');
 function clearSubs(){unsub.forEach(fn=>fn());unsub=[];}
 const camera=new window.SRCamera($('at-video'),value=>{
   const id=I.parse(value);
   if(!id){status('不是 SR 組員 QR Code，請確認名牌。',true);return;}
   const p=people.find(x=>x.id===id);
   return p?checkIn(p,'qr'):status('找不到組員，或不在你的管理範圍。',true);
 },e=>{status('相機無法開啟：'+(e.name==='NotAllowedError'?'請允許相機權限':e.message)+'。可手動點名。',true);stopCamera();});
 function stopCamera(){camera.stop();$('at-start').hidden=false;$('at-stop').hidden=true;}
 function controls(){
   $('at-start').disabled=!ready||!anyWrite()||!dateOk(date())||!knownMeeting(meeting());
   $('manual-name').disabled=!ready||!anyWrite();
   $('at-query').disabled=!ready;
 }
 function clearDay(){
   dayEpoch++;clearSubs();records=[];ready=false;pending.clear();
   $('at-present').textContent='—';$('at-missing').textContent='—';$('at-recent').replaceChildren();
   $('manual-results').replaceChildren();controls();stopCamera();
 }
 function entry(doc){return {id:doc.id,...doc.data()};}
 const serverOptions={source:'server'};
 async function readAll(collection){return (await Promise.all(queries(collection).map(q=>q.get(serverOptions)))).flatMap(s=>s.docs.map(entry));}
 function safeName(id){return people.find(p=>p.id===id)?.name||'未在目前通訊錄範圍';}
 function groupName(id){return groups[id]?.name||'未分組／已變更';}
 function line(name,detail){
   const el=document.createElement('div');el.className='sr-card p-3';
   const title=document.createElement('strong');title.textContent=name;
   const sub=document.createElement('div');sub.className='at-note';sub.textContent=detail;
   el.append(title,sub);return el;
 }
 function renderDay(){
   const seen=new Set(records.map(r=>r.id));
   $('at-present').textContent=String(seen.size);
   $('at-missing').textContent=String(people.filter(p=>!seen.has(p.id)).length);
   $('at-recent').replaceChildren(...records.slice().sort((a,b)=>(b.recordedAt?.toMillis?.()||0)-(a.recordedAt?.toMillis?.()||0)).slice(0,15).map(r=>line(safeName(r.id),groupName(r.groupId)+' · '+(r.method==='qr'?'掃碼':'手動'))));
   renderManual();
 }
 function renderManual(){
   const q=$('manual-name').value.trim().toUpperCase();
   if(!ready||!q){$('manual-results').replaceChildren();return;}
   const seen=new Set(records.map(r=>r.id));
   const matches=people.filter(p=>canWrite(p)&&[p.name,p.memberNo,I.memberCode(p)].some(s=>String(s||'').toUpperCase().includes(q))).slice(0,30);
   $('manual-results').replaceChildren(...matches.map(p=>{
     const b=document.createElement('button');b.type='button';b.className='sr-btn w-full text-left';
     b.textContent=p.name+' · '+groupName(p.groupId)+(I.memberCode(p)?' · '+I.memberCode(p):'')+(seen.has(p.id)?' ✓ 已點名':'');
     b.disabled=seen.has(p.id)||pending.has(p.id);b.addEventListener('click',()=>checkIn(p,'manual'));return b;
   }));
   if(!matches.length)$('manual-results').textContent='找不到符合的組員。';
 }
 function watchDay(){
   clearDay();const t=dayEpoch, d=date(), m=meeting();
   if(!access.canView||!dateOk(d)||!knownMeeting(m))return;
   const qs=queries(dayRef(m,d)), parts=new Map();
   if(!qs.length){ready=true;controls();renderDay();return;}
   qs.forEach((q,i)=>unsub.push(q.onSnapshot({includeMetadataChanges:true},snap=>{
     if(t!==dayEpoch||snap.metadata.fromCache||snap.metadata.hasPendingWrites)return;
     parts.set(i,snap.docs.map(entry));
     if(parts.size===qs.length){records=[...parts.values()].flat();ready=true;controls();renderDay();}
   },e=>{if(t===dayEpoch){ready=false;controls();status('出席資料讀取失敗：'+(e.code||e.message),true);stopCamera();}})));
 }
 async function checkIn(p,method){
   if(!ready||!canWrite(p)||!dateOk(date())||!knownMeeting(meeting()))return;
   if(records.some(r=>r.id===p.id)||pending.has(p.id)){status(p.name+' 已點名，不重複登記。');return;}
   const d=date(), m=meeting(), t=dayEpoch;pending.add(p.id);renderManual();
   try{
     const ref=dayRef(m,d).doc(p.id);
     await ref.set({groupId:p.groupId||'',method,recordedAt:window.SR.serverTime(),recordedBy:window.auth.currentUser.uid});
     if(t===dayEpoch){status(p.name+' ✓ 點名成功');}
   }catch(e){
     if(t!==dayEpoch)return;
     try{
       const existing=await refetch(m,d,p.id);
       if(t===dayEpoch&&existing){status(p.name+' 已點名，不重複登記。');return;}
     }catch(_){}
     if(t===dayEpoch)status('沒有確認寫入，請檢查網路或權限再試。',true);
   }finally{if(t===dayEpoch){pending.delete(p.id);renderManual();}}
 }
 async function refetch(m,d,id){return (await readAll(dayRef(m,d))).some(r=>r.id===id);}
 async function refreshAccess(a){
   const t=++epoch;access={...a,scopeGroups:a.scopeGroups||[]};
   clearDay();people=[];groups={};$('at-history-results').replaceChildren();$('at-history-filter').replaceChildren();
   $('at-history-mode').value='date';renderFilter();
   if(!a.canView)return;
   if(!window.db){status('無法連接資料庫。',true);return;}
   try{
     const [rows,gs]=await Promise.all([readAll(window.db.collection('persons')),window.db.collection('groups').get(serverOptions)]);
     if(t!==epoch)return;
     people=rows;groups=Object.fromEntries(gs.docs.map(d=>[d.id,d.data()]));
     status(anyWrite()?'可掃描或手動點名。':'唯讀：可查閱出席紀錄。');
     watchDay();renderFilter();
   }catch(e){
     if(t===epoch)status('通訊錄讀取失敗：'+(e.code||e.message),true);
   }
 }
 function renderFilter(){
   const mode=$('at-history-mode').value, select=$('at-history-filter');
   select.hidden=mode==='date';select.replaceChildren();
   if(mode==='date')return;
   const all=document.createElement('option');all.value='';all.textContent='全部';select.append(all);
   const choices=mode==='person'?people.map(p=>[p.id,p.name]):Object.entries(groups).filter(([id])=>canReadAll()||access.scopeGroups.includes(id)).map(([id,g])=>[id,g.name]);
   choices.sort((a,b)=>String(a[1]).localeCompare(String(b[1]),'zh-Hant')).forEach(([id,name])=>{const o=document.createElement('option');o.value=id;o.textContent=name;select.append(o);});
 }
 async function history(){
   const t=epoch, from=$('history-from').value,to=$('history-to').value, out=$('at-history-results');
   const mode=$('at-history-mode').value,filter=$('at-history-filter').value,m=$('at-history-meeting').value;
   if(!knownMeeting(m)){out.textContent='請選擇聚會場次。';return;}
   if(!dateOk(from)||!dateOk(to)||from>to){out.textContent='請選擇有效的日期區間。';return;}
   const ds=[], end=Date.parse(to+'T00:00:00Z');
   for(let n=Date.parse(from+'T00:00:00Z');n<=end&&ds.length<32;n+=86400000)ds.push(new Date(n).toISOString().slice(0,10));
   if(ds.length>31){out.textContent='一次最多查詢 31 天，請縮小日期範圍。';return;}
   $('at-query').disabled=true;out.textContent='查詢中…';
   try{
     const rows=(await Promise.all(ds.map(async d=>(await readAll(dayRef(m,d))).map(r=>({...r,date:d}))))).flat().filter(r=>!filter||(mode==='person'?r.id===filter:r.groupId===filter));
     if(t!==epoch)return;
     const totals=new Map();
     rows.forEach(r=>{const key=mode==='person'?r.id:mode==='group'?r.groupId:r.date;totals.set(key,(totals.get(key)||0)+1);});
     const summary=line(meetingLabel(m)+' · 出席人次 '+rows.length,'此區間有紀錄的日期 '+new Set(rows.map(r=>r.date)).size+' 天；不是出席率。');
     out.replaceChildren(summary,...[...totals].sort().map(([k,n])=>line(mode==='person'?safeName(k):mode==='group'?groupName(k):k,n+' 人次')), ...rows.map(r=>line(safeName(r.id),r.date+' · '+groupName(r.groupId))));
   }catch(e){if(t===epoch)out.textContent='查詢失敗：'+(e.code||e.message);}
   finally{if(t===epoch)controls();}
 }
 $('at-start').addEventListener('click',async()=>{
   if(!ready||!anyWrite())return;
   $('at-start').hidden=true;$('at-stop').hidden=false;
   const ok=await camera.start();if(!ok&&!camera.running&&!camera.stream)stopCamera();
 });
 $('at-stop').addEventListener('click',stopCamera);
 initMeetings();
 $('at-meeting').addEventListener('change',watchDay);
 $('meeting-date').addEventListener('change',watchDay);
 $('manual-name').addEventListener('input',renderManual);
 $('at-history-mode').addEventListener('change',renderFilter);
 $('at-history-meeting').addEventListener('change',()=>{$('at-history-results').replaceChildren();});
 $('at-query').addEventListener('click',history);
 new MutationObserver(()=>{if($('panel-scan').hidden)stopCamera();}).observe($('panel-scan'),{attributes:true,attributeFilter:['hidden']});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stopCamera();});
 window.addEventListener('pagehide',()=>{stopCamera();clearSubs();});
 window.SR.onAccess(refreshAccess);
})();
