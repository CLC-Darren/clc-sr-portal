const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const sharp = require('sharp');
const JSZip = require('jszip');

// Local copies of the exact CDN versions used by serve-print.js; no live roster data.
const vendor = process.env.SR_EXPORT_VENDOR;
assert.ok(vendor, 'Set SR_EXPORT_VENDOR to the directory of html2canvas.min.js, jszip.min.js and html2pdf.bundle.min.js');
const dir = path.resolve(process.argv[2] || 'sr-serve');
const dates = ['2027-01-07','2027-01-14','2027-01-21','2027-01-28','2027-02-04','2027-02-11','2027-02-18','2027-02-25','2027-03-04','2027-03-11','2027-03-18','2027-03-25'];
const monthIndex = date => Number(date.slice(5,7))-1;
const colors = ['#ff0000','#00aa00','#0000ff'];
const activityColors = ['#00ffff','#ff00ff','#ffff00'];
const fixture = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/serve.css">
<style>*{box-sizing:border-box} #serve-print-button{position:absolute;top:10px;right:12px;z-index:55} .sp-table table{border-collapse:collapse} .sp-table .roster-row{height:31px} .sp-card article{height:350px}</style>
<body class="roster-table-view"><button id="serve-print-button" onclick="toggleServePrintMenu(event)">匯出</button>
<div id="roster-legend">服事安排</div>
<main id="desktop-table-section"><table class="roster-table"><colgroup><col style="width:25%"><col style="width:31%"><col style="width:31%"><col style="width:13%"></colgroup><thead><tr><th rowspan="2" class="sticky-corner">當週活動</th><th colspan="2" class="sticky-header-top">同工</th><th rowspan="2">愛宴</th></tr><tr><th>甲</th><th>乙</th></tr></thead><tbody>
${dates.map((date,i)=>Array.from({length:6},(_,r)=>`<tr class="roster-row" data-month="${monthIndex(date)+1}">
${r===0?`<td rowspan="6" class="sticky-col-left activity-span-cell"><div class="activity-span-inner">
<div><div style="background:${activityColors[monthIndex(date)]};height:20px">${date}</div><div class="speaker-badge" style="background:#f47700"><span contenteditable="true" data-placeholder="輸入講員...">測試講員 ${i+1}</span><button onclick="cycleSpeakerType(${i})">↻</button></div><div>主題 ${i+1}</div></div>
<div class="desktop-event-stack" style="--desktop-event-offset:90px"><div class="desktop-event-row"><span></span><span style="background:${activityColors[monthIndex(date)]};height:20px">活動 ${i+1}</span><button class="desktop-event-action">×</button></div></div>
</div></td>`:''}
<td style="background:${colors[monthIndex(date)]}">${i+1}月</td>
<td class="roster-name-cell">${r===5?`<input data-song-row="${i*6+r}" value="歌曲 ${i+1}">`:`<div class="roster-name-editor">同工 ${i+1}${r===4?'\n第二行':''}</div>`}</td>
<td class="roster-name-cell" data-col-key="meal" data-row-idx="${r}" style="${r===5?'background:#ae56e8':''}">${r===5?(i%3===2?'':'<select style="width:100%"><option value="">愛宴自煮</option><option value="訂便當">訂便當</option></select>'):'測試同工'}</td></tr>`).join('')).join('')}
</tbody></table></main>
<div id="mobile-cards-list">${dates.map((date,i)=>`<article data-print-week="${date}" style="background:${colors[monthIndex(date)]}">服事卡片 ${date}</article>`).join('')}</div>
<script>
let currentQuarterKey='2027-Q1';
const rosterSchedule=()=>${JSON.stringify(dates.map((date,i)=>({date,month:monthIndex(date)+1,week:{speaker:'測試同工'}})))};
const quarter=()=>({year:2027}); const displayDate=d=>d;
const showToast=t=>window.lastToast=t;
// A changed selection is not represented by the HTML selected attribute.
document.querySelectorAll('td[data-col-key="meal"][data-row-idx="5"] select').forEach((el,i)=>{if(i%2===1)el.value='訂便當'});
window.exportSnapshots=[];
new MutationObserver(()=>{
  const root=document.querySelector('.html2pdf__container .sp-jpg-content');
  if(!root || root.dataset.checked)return;
  root.dataset.checked='1';
  const cells=[...root.querySelectorAll('.activity-span-cell')], meals=[...root.querySelectorAll('.sp-meal-text')];
  const bounds = el => {const r=el.getBoundingClientRect();return [r.top,r.bottom,r.height]};
  window.exportSnapshots.push({speakers:cells.map(el=>el.querySelector('.sp-speaker-text').textContent),meals:meals.map(el=>el.textContent),
    geometry:cells.map(el=>[bounds(el),bounds(el.querySelector('.sp-speaker-text')),bounds(el.querySelector('.desktop-event-stack'))]),
    mealGeometry:meals.map(el=>[bounds(el.closest('td')),bounds(el)]),
    selects:root.querySelectorAll('select').length});
}).observe(document.body,{childList:true,subtree:true});
window.print=()=>{window.printed=document.querySelectorAll('#serve-print-root .sp-page').length;window.dispatchEvent(new Event('afterprint'))};
</script><script src="/export.v1.js"></script><script src="/serve-print.js"></script></body>`;
async function checkJpg(bytes, expected, markers, activity = false) {
  const img=sharp(bytes), meta=await img.metadata();
  assert.equal(meta.format,'jpeg');
  assert.ok(Math.abs(meta.width-expected[0])<=2 && Math.abs(meta.height-expected[1])<=2,JSON.stringify(meta));
  const {data}=await img.resize(360,360,{fit:'fill'}).removeAlpha().raw().toBuffer({resolveWithObject:true});
  const found=[0,0,0], datesFound=[[],[],[]], speakers=[], meals=[];
  for(let i=0;i<data.length;i+=3) {
    const [r,g,b]=data.subarray(i,i+3);
    if(r>160 && g<80 && b<80) found[0]++;
    if(g>140 && r<50 && b<50) found[1]++;
    if(b>160 && r<80 && g<80) found[2]++;
    if(activity) {
      const x=(i/3)%360,y=Math.floor(i/3/360);
      if(r>200&&g>75&&g<155&&b<60&&x<105)speakers.push(y);
      if(r>130&&r<200&&g>40&&g<130&&b>180&&x>260)meals.push(y);
      if(x<105){
        if(r<80 && g>160 && b>160) datesFound[0].push(y);
        if(r>160 && g<80 && b>160) datesFound[1].push(y);
        if(r>160 && g>160 && b<80) datesFound[2].push(y);
      }
    }
  }
  markers.forEach((present,i)=>assert.equal(found[i]>30,present,'image content marker '+i+': '+found));
  if(activity) {
    const bands=ys=>[...new Set(ys)].sort((a,b)=>a-b).filter((y,i,rows)=>i===0||y>rows[i-1]+1).length;
    const count=markers.filter(Boolean).length*4;
    assert.ok(bands(speakers)>=count,'missing rendered speaker badges: '+bands(speakers));
    assert.ok(bands(meals)>=count,'missing rendered meal labels: '+bands(meals));
    const midpoints=[];
    markers.forEach((present,i)=>{
      const ys=datesFound[i];assert.equal(ys.length>10,present,'activity marker '+i+' missing or misplaced');
      if(present){
        assert.ok(Math.max(...ys)-Math.min(...ys)>4,'date and bottom event must both render for month '+i);
        const rows=[...new Set(ys)].sort((a,b)=>a-b);
        const bands=rows.filter((y,i)=>i===0||y>rows[i-1]+1).length;
        assert.ok(bands>=4,'expected each of four weeks to retain its activity block: '+bands);
        midpoints.push((Math.max(...ys)+Math.min(...ys))/2);
      }
    });
    assert.deepEqual(midpoints,[...midpoints].sort((a,b)=>a-b),'activity markers must appear in chronological rows');
  }
  return `${meta.width} × ${meta.height}`;
}
(async()=>{
  for(const viewport of [{width:390,height:844},{width:1280,height:900}]){
  const browser=await chromium.launch({...(process.env.CHROMIUM_PATH ? {executablePath:process.env.CHROMIUM_PATH} : {}),headless:true,args:['--no-sandbox',...(process.env.SR_SINGLE_PROCESS ? ['--no-zygote','--single-process','--in-process-gpu','--use-gl=angle','--use-angle=swiftshader'] : [])]});
  try {
    const origin='http://sr-export.test';
      const context=await browser.newContext({viewport,acceptDownloads:true});
      await context.route('https://cdnjs.cloudflare.com/**',route=>route.fulfill({path:path.join(vendor,new URL(route.request().url()).pathname.split('/').pop()),contentType:'text/javascript'}));
      await context.route(origin+'/**',route=>{
        const name=new URL(route.request().url()).pathname.slice(1);
        if(name==='export.v1.js') return route.fulfill({path:path.resolve(dir,'../shared/engines/export/export.v1.js'),contentType:'text/javascript'});
        if(name==='serve.css'||name==='serve-print.js') return route.fulfill({path:path.join(dir,name),contentType:name.endsWith('.css')?'text/css':'text/javascript'});
        return route.fulfill({body:fixture,contentType:'text/html; charset=utf-8'});
      });
      const page=await context.newPage();
      page.on('pageerror',e=>console.error(e));
      page.on('console',m=>{if(m.type()==='error')console.error(m.text());});
      await page.goto(origin);
      console.log('fixture loaded',viewport.width);
      const open=()=>page.locator('#serve-print-button').click();
      const click=sel=>page.locator(sel).click();
      const download=async kind=>{
        const [result]=await Promise.all([page.waitForEvent('download',{timeout:60000}),click('[data-act="'+kind+'"]')]);
        const bytes=fs.readFileSync(await result.path());
        await page.waitForFunction(()=>!document.getElementById('serve-print-root'));
        return {bytes,name:result.suggestedFilename()};
      };
      await open();
      assert.ok(await page.locator('[data-act=jpg]').isVisible());
      assert.ok(await page.locator('[data-act=pdf]').isVisible());
      assert.ok(await page.locator('[data-act=print]').isVisible());
      const jpg=await download('jpg');
      assert.ok(jpg.name.endsWith('_高清.jpg'));
      const snapshot=(await page.evaluate(()=>window.exportSnapshots))[0];
      assert.ok(snapshot,'JPG must capture the PDF worker container');
      assert.deepEqual(snapshot.speakers,dates.map((_,i)=>'測試講員 '+(i+1)));
      assert.deepEqual(snapshot.meals,dates.map((_,i)=>i%3===1?'訂便當':'愛宴自煮'));
      assert.equal(snapshot.selects,0);
      // Both the speaker and bottom event are within their own weekly rowspan.
      for(const [cell,speaker,event] of snapshot.geometry){
        assert.ok(speaker[2]>0&&speaker[0]>=cell[0]&&speaker[1]<=cell[1]+1);
        assert.ok(event[2]>0&&event[0]>=speaker[1]&&event[1]<=cell[1]+1);
      }
      for(const [cell,label] of snapshot.mealGeometry)assert.ok(label[2]>0&&label[0]>=cell[0]-1&&label[1]<=cell[1]+1);
      console.log(viewport.width,'quarter JPG',await checkJpg(jpg.bytes,[4516,6454],[true,true,true],true));
      await click('#serve-print-menu [data-month="3"]');
      const multiple=await download('jpg');
      assert.ok(multiple.name.endsWith('.zip'));
      const zip=await JSZip.loadAsync(multiple.bytes);
      const files=Object.keys(zip.files);
      assert.equal(files.length,2);
      for(let i=0;i<2;i++)console.log(viewport.width,'monthly JPG',await checkJpg(await zip.files[files[i]].async('nodebuffer'),[4516,3145],[i===0,i===1,false],true));
      await click('#serve-print-menu [data-month="2"]');
      const pdf=await download('pdf');
      assert.ok(pdf.name.endsWith('.pdf') && pdf.bytes.subarray(0,4).toString()==='%PDF');
      if (!(await page.locator('#serve-print-menu').count())) await open();
      await click('[data-act=print]');
      await page.waitForFunction(()=>window.printed===1&&!document.getElementById('serve-print-root'));
      await open(); await click('[data-mode=cards]');
      await click('[data-act=jpg]');
      assert.equal(await page.evaluate(()=>lastToast),'請先選週次');
      await click('[data-week="2027-03-04"]');
      const card=await download('jpg');
      console.log(viewport.width,'card JPG',await checkJpg(card.bytes,[3145,4516],[false,false,true]));
      await context.close();
  } finally {await browser.close();}
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
