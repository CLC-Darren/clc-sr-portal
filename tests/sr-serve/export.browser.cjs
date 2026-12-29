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
const dates = ['2027-01-07','2027-02-04','2027-03-04'];
const colors = ['#ff0000','#00aa00','#0000ff'];
const fixture = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/serve.css">
<style>*{box-sizing:border-box} #serve-print-button{position:absolute;top:10px;right:12px;z-index:55} .sp-table table{border-collapse:collapse} .sp-table tr{height:120px} .sp-card article{height:350px}</style>
<body class="roster-table-view"><button id="serve-print-button" onclick="toggleServePrintMenu(event)">匯出</button>
<div id="roster-legend">服事安排</div>
<main id="desktop-table-section"><table class="roster-table"><thead><tr><th>月份</th><th>同工</th></tr></thead><tbody>
${dates.map((date,i)=>`<tr data-month="${i+1}"><td style="background:${colors[i]}">${i+1}月</td><td>服事 ${date}</td></tr>`).join('')}
</tbody></table></main>
<div id="mobile-cards-list">${dates.map((date,i)=>`<article data-print-week="${date}" style="background:${colors[i]}">服事卡片 ${date}</article>`).join('')}</div>
<script>
let currentQuarterKey='2027-Q1';
const rosterSchedule=()=>${JSON.stringify(dates.map((date,i)=>({date,month:i+1,week:{speaker:'測試同工'}})))};
const quarter=()=>({year:2027}); const displayDate=d=>d;
const showToast=t=>window.lastToast=t;
window.print=()=>{window.printed=document.querySelectorAll('#serve-print-root .sp-page').length;window.dispatchEvent(new Event('afterprint'))};
</script><script src="/serve-print.js"></script></body>`;
async function checkJpg(bytes, expected, markers) {
  const img=sharp(bytes), meta=await img.metadata();
  assert.equal(meta.format,'jpeg');
  assert.ok(Math.abs(meta.width-expected[0])<=2 && Math.abs(meta.height-expected[1])<=2,JSON.stringify(meta));
  const {data}=await img.resize(180,180,{fit:'fill'}).removeAlpha().raw().toBuffer({resolveWithObject:true});
  const found=[0,0,0];
  for(let i=0;i<data.length;i+=3) {
    const [r,g,b]=data.subarray(i,i+3);
    if(r>160 && g<80 && b<80) found[0]++;
    if(g>110 && r<80 && b<80) found[1]++;
    if(b>160 && r<80 && g<80) found[2]++;
  }
  markers.forEach((present,i)=>assert.equal(found[i]>30,present,'image content marker '+i+': '+found));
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
      assert.ok(jpg.name.endsWith('.jpg'));
      console.log(viewport.width,'quarter JPG',await checkJpg(jpg.bytes,[4516,6454],[true,true,true]));
      await click('#serve-print-menu [data-month="3"]');
      const multiple=await download('jpg');
      assert.ok(multiple.name.endsWith('.zip'));
      const zip=await JSZip.loadAsync(multiple.bytes);
      const files=Object.keys(zip.files);
      assert.equal(files.length,2);
      for(let i=0;i<2;i++)console.log(viewport.width,'monthly JPG',await checkJpg(await zip.files[files[i]].async('nodebuffer'),[4516,3145],[i===0,i===1,false]));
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
