const assert = require('node:assert/strict');
const fs = require('node:fs');
const {chromium} = require('playwright');
const read = name => fs.readFileSync('sr-serve/'+name,'utf8');
const fixture = `<!doctype html><meta charset="utf-8"><style>
td {width:170px;height:48px;border:1px solid #aaa}.roster-name-editor,.editable-cell {min-width:80px;min-height:24px}
.gs-selected-cell {outline:2px solid green} #outside {height:60px;margin-top:20px}
</style><button id="outside">外面</button><main id="desktop-table-section"><div id="roster-scroll"><table><tbody id="roster-tbody"><tr>
<td><span id="date" class="editable-cell" contenteditable="true" onblur="updateActivityField(0,'date',this.innerText,this)">2月4日</span>
<span id="speaker" class="editable-cell" contenteditable="true" onblur="updateActivityField(0,'speaker',this.innerText,this)">原講員</span></td>
<td id="nameCell" data-global-row="0" data-grid-col="0" data-editable-cell="true"><div id="name" class="roster-name-editor" contenteditable="true" oninput="data.weeks[0].a[0]=this.innerText">原同工</div></td>
<td id="songCell" data-global-row="3" data-grid-col-start="0" data-grid-col-end="0"><input id="song" data-song-row="3" value="原詩歌"></td>
<td id="tagCell" data-global-row="0" data-grid-col="1"><span id="tag" class="editable-cell" contenteditable="true">原標籤</span></td>
<td><span id="readonly" contenteditable="false">唯讀</span></td></tr></tbody></table></div></main>
<div id="mobile-cards-list"></div>
<div id="cell-context-menu" hidden>${['copy','manual-copy','text','paste','undo','redo','clear'].map(id=>'<button id="cell-ctx-'+id+'">'+id+'</button>').join('')}</div>
<dialog id="serve-copy-dialog"><textarea id="serve-copy-text" readonly></textarea><button id="serve-copy-select">Select text</button></dialog>
<script>
let currentQuarterKey='2027-Q1',selectionRange=null,extraRanges=[],internalClipboardTsv='',isDraggingSelection=false,autoScrollRafId=null;
let lastDragClientX=0,lastDragClientY=0,isTouchExtendingRange=false,touchStartX=0,touchStartY=0,touchMovedSignificantly=false,longPressTimer=null,longPressTriggered=false;
let GRID_COLS=[{type:'editable',key:'a',maxRow:6},{type:'fixed'}];
let data={year:2027,weeks:[{date:'2月4日',month:2,speaker:'原講員',a:['原同工'],songs:{fast:'原詩歌'}}]};
const quarter=()=>data,rosterSchedule=()=>[{realIdx:0}],canEditRoster=()=>true,canManageRoster=()=>true,canEditCol=()=>true;
const showToast=t=>window.lastToast=t, saveRosterDraft=()=>{},renderDesktopTable=()=>{},renderMobileCards=()=>{};
const requestServeCellEdit=()=>{},closeFolderTabContextMenu=()=>{};
</script>`;
(async()=>{
  const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
  try {
    for (const touch of [false,true]) {
      const page=await browser.newPage({hasTouch:touch,isMobile:touch,viewport:{width:touch?800:1100,height:700}});
      const errors=[];page.on('pageerror',e=>errors.push(e.message));
      await page.setContent(fixture);
      await page.addScriptTag({content:read('serve-grid.js')});
      await page.addScriptTag({content:read('serve-admin.js')});
      await page.evaluate(()=>{
        attachGridCellEvents(document.getElementById('nameCell'),0,0,true);
        attachGridCellEvents(document.getElementById('songCell'),3,0,true);
        attachGridCellEvents(document.getElementById('tagCell'),0,1,true);
      });
      const select=async id=>{const el=page.locator(id);if(touch)await el.tap();else await el.click();};
      const gridEdit=async id=>{const el=page.locator(id);if(touch)await el.tap();else await el.dblclick();};
      const selected=()=>page.evaluate(()=>getSelection().toString());
      await select('#speaker');assert.equal(await selected(),'原講員');
      await page.keyboard.insertText('新講員');await select('#outside');
      assert.equal(await page.evaluate(()=>data.weeks[0].speaker),'新講員');
      await select('#date');assert.equal(await selected(),'2月4日');
      await page.keyboard.insertText('116/2/5');await select('#outside');
      assert.equal(await page.evaluate(()=>data.weeks[0].date),'2月5日');
      await select('#date');await page.keyboard.insertText('2/30');await select('#outside');
      assert.equal(await page.locator('#date').innerText(),'2月5日');
      await gridEdit('#name');assert.equal(await selected(),'原同工');
      await page.keyboard.insertText('新同工');assert.equal(await page.locator('#name').innerText(),'新同工');
      await select('#outside');
      assert.equal(await page.evaluate(()=>selectionRange),null);
      assert.equal(await page.locator('.gs-selected-cell,.gs-in-range').count(),0);
      await page.keyboard.press('Delete');await page.keyboard.press('Backspace');
      assert.equal(await page.evaluate(()=>data.weeks[0].a[0]),'新同工');
      await gridEdit('#song');
      assert.equal(await page.locator('#song').evaluate(el=>el.value.slice(el.selectionStart,el.selectionEnd)),'原詩歌');
      await page.keyboard.insertText('新詩歌');assert.equal(await page.locator('#song').inputValue(),'新詩歌');
      await select('#outside');await gridEdit('#tag');assert.equal(await selected(),'原標籤');
      await page.keyboard.insertText('新標籤');assert.equal(await page.locator('#tag').innerText(),'新標籤');
      await select('#outside');await select('#readonly');assert.notEqual(await page.evaluate(()=>document.activeElement.id),'readonly');
      assert.deepEqual(errors,[]);
      console.log('PASS '+(touch?'touch fallback':'desktop')+': first entry replaces, date validation, deselection, read-only');
      await page.close();
    }
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
