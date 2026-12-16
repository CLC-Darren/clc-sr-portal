const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const osClipboard = process.platform === 'win32' && process.env.SR_WINDOWS_CLIPBOARD === '1';
const channel = process.env.SR_BROWSER_CHANNEL;
function readWindowsClipboard() {
  const r = spawnSync('powershell.exe', ['-NoProfile','-NonInteractive','-STA','-Command','[Console]::OutputEncoding=[Text.Encoding]::UTF8; [Console]::Write((Get-Clipboard -Raw))'], {encoding:'utf8', timeout:5000});
  if (r.error || r.status !== 0) throw new Error('Windows clipboard read failed');
  return r.stdout.replace(/\r\n/g,'\n');
}
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const dir = process.argv[2] || 'sr-serve';
const source = fs.readFileSync(path.resolve(dir, 'serve-grid.js'), 'utf8');
const fixture = `<!doctype html><meta charset="utf-8"><div id="desktop-table-section" style="padding:20px" tabindex="0">選取表格</div>
<input id="native" value="原生文字"><div contenteditable="true" id="editor">編輯文字</div>
<div id="cell-context-menu">${['copy','manual-copy','text','paste','undo','redo','clear'].map(id=>'<button id="cell-ctx-'+id+'">'+id+'</button>').join('')}</div>
<dialog id="serve-copy-dialog"><textarea id="serve-copy-text" readonly></textarea><button id="serve-copy-select">Select text</button></dialog>
<script>
let selectionRange={startR:0,startC:0,endR:1,endC:1}, extraRanges=[], internalClipboardTsv='';
let GRID_COLS=[{type:'editable',key:'a',maxRow:6},{type:'editable',key:'b',maxRow:6}];
let data={weeks:[{a:['甲','丙'],b:['乙','丁'],songs:{fast:'快歌甲',slow1:'慢歌乙',slow2:'慢歌丙'}}]};
const quarter=()=>data, rosterSchedule=()=>[{realIdx:0}], canEditRoster=()=>false, canEditCol=()=>false;
const showToast=t=>window.lastToast=t;
const saveRosterDraft=()=>{}, renderDesktopTable=()=>{}, renderMobileCards=()=>{};
let isDraggingSelection=false;
window.nativeCopies=0;
document.addEventListener('copy',e=>{if(e.isTrusted)window.nativeCopies++},true);
</script><script src="/serve-grid.js"></script>`;
const server = http.createServer((req,res)=>{
  const url=new URL(req.url,'http://localhost');
  res.setHeader('Content-Type',url.pathname.endsWith('.js')?'text/javascript':'text/html; charset=utf-8');
  if(url.pathname==='/serve-grid.js')res.end(source);
  else if(url.pathname==='/host')res.end('<iframe style="width:95vw;height:80vh" src="http://localhost:'+server.address().port+'/fixture"></iframe><textarea id="outside"></textarea>');
  else if(url.pathname==='/paste')res.end('<textarea id="outside"></textarea>');
  else res.end(fixture);
});
(async()=>{
  await new Promise(r=>server.listen(0,'0.0.0.0',r));
  const port=server.address().port, origin='http://127.0.0.1:'+port;
  const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),...(channel?{channel}:{}),headless:!osClipboard,args:['--no-sandbox']});
  try{
    const context=await browser.newContext();
    const page=await context.newPage(), paste=await context.newPage();
    await paste.goto(origin+'/paste');
    async function pasted(expected){
      if(osClipboard){
        for(let i=0;i<8;i++){
          if(readWindowsClipboard()===expected)break;
          await new Promise(r=>setTimeout(r,100));
        }
        assert.equal(readWindowsClipboard(),expected,'Windows OS clipboard (Get-Clipboard)');
      }
      await paste.bringToFront();
      const el=paste.locator('#outside'); await el.fill(''); await el.focus();
      await paste.keyboard.press('Control+v');
      assert.equal(await el.inputValue(),expected);
      await page.bringToFront();
    }
    for (const embedded of [false,true]){
      await page.goto(origin+(embedded?'/host':'/fixture'));
      const frame=embedded?page.frames().find(f=>f!==page.mainFrame()):page.mainFrame();
      await frame.locator('#desktop-table-section').focus();
      // Exercise the normal, unmodified Clipboard API before forcing its denial.
      await page.keyboard.press('Control+c');
      await pasted('甲\t乙\n丙\t丁');
      // Deliberately deny the Async Clipboard API to force actual native copy.
      await frame.evaluate(()=>{Object.defineProperty(navigator.clipboard,'writeText',{configurable:true,value:async()=>{throw new DOMException('Denied','NotAllowedError')}})});
      await page.keyboard.press('Control+c');
      assert.ok(await frame.evaluate(()=>nativeCopies)>0,'keyboard must invoke native copy');
      await pasted('甲\t乙\n丙\t丁');
      await frame.evaluate(()=>{selectionRange={startR:1,startC:1,endR:1,endC:1};extraRanges=[{startR:0,startC:0,endR:0,endC:0}]});
      await frame.locator('#desktop-table-section').focus(); await page.keyboard.press('Control+c');
      await pasted('甲\t\n\t丁');
      await frame.evaluate(()=>{selectionRange={startR:0,startC:1,endR:0,endC:1};extraRanges=[];document.getElementById('cell-context-menu').hidden=false;});
      await frame.locator('#cell-ctx-copy').click(); await pasted('乙');
      await frame.evaluate(()=>{selectionRange={startR:3,startC:0,endR:5,endC:0};extraRanges=[];});
      await frame.locator('#desktop-table-section').focus(); await page.keyboard.press('Control+c');
      await pasted('快歌甲\n慢歌乙\n慢歌丙');
      await frame.evaluate(()=>{document.getElementById('cell-context-menu').hidden=false;});
      await frame.locator('#cell-ctx-copy').click(); await pasted('快歌甲\n慢歌乙\n慢歌丙');
      await frame.evaluate(()=>{selectionRange={startR:2,startC:0,endR:2,endC:1};});
      await frame.locator('#desktop-table-section').focus(); await page.keyboard.press('Control+c');
      await frame.waitForFunction(()=>lastToast.includes('沒有可複製的文字'));
      await pasted('快歌甲\n慢歌乙\n慢歌丙');
      await frame.evaluate(()=>{selectionRange={startR:0,startC:1,endR:0,endC:1};});
      await frame.locator('#native').selectText(); await page.keyboard.press('Control+c'); await pasted('原生文字');
      await frame.locator('#editor').focus(); await page.keyboard.press('Control+a'); await page.keyboard.press('Control+c'); await pasted('編輯文字');
      console.log('PASS '+(osClipboard?'Windows OS clipboard '+(channel||'brave')+'; ':'')+(embedded?'cross-origin iframe':'direct')+': rectangle, non-contiguous, context copy, native input and contenteditable, all pasted into separate page');
      // Clipboard failure must be explicit, but still retain the SR clipboard.
      await frame.evaluate(()=>{document.execCommand=()=>false;document.getElementById('cell-context-menu').hidden=false;});
      await frame.locator('#cell-ctx-copy').click();
      await frame.waitForFunction(()=>lastToast.includes('無法自動寫入剪貼簿'));
      assert.equal(await frame.evaluate(()=>internalClipboardTsv),'乙');
      assert.equal(await frame.locator('#serve-copy-text').inputValue(),'乙');
      await frame.locator('#serve-copy-text').selectText(); await page.keyboard.press('Control+c'); await pasted('乙');
      console.log('PASS '+(embedded?'iframe':'direct')+': failure is explicit and internal TSV retained');
    }
  }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
