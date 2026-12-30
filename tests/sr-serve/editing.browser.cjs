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
// Render the production DOM, not a hand-written copy of the date attribute.
const calendarMenu = read('index.html').match(/<div id="activity-action-menu"[\s\S]*?<!-- Toast Notification -->/)[0];
const renderedFixture = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<style>td{height:22px;border:1px solid #ccc;min-width:48px}.activity-span-cell{min-width:150px}
.editable-cell{display:inline-block;min-width:65px;min-height:20px}
.editable-cell[data-empty-label]:empty:not(:focus)::before{content:attr(data-empty-label)}
#serve-date-pop,#activity-action-menu{position:fixed;z-index:100;background:white;border:1px solid #aaa;padding:8px}
#serve-date-pop .grid{display:grid;grid-template-columns:repeat(7,1fr)}#serve-date-pop button{min-height:28px}
[hidden]{display:none!important}#activity-action-menu button{display:block} #outside{height:40px}
</style><button id="outside">頁面空白</button><main id="desktop-table-section"><div id="roster-scroll"><table><tbody id="roster-tbody"></tbody></table></div></main>
<div id="mobile-cards-list" hidden></div>${calendarMenu}
<div id="cell-context-menu" hidden>${['copy','manual-copy','text','paste','undo','redo','clear'].map(id=>'<button id="cell-ctx-'+id+'">'+id+'</button>').join('')}</div>
<dialog id="serve-copy-dialog"><textarea id="serve-copy-text" readonly></textarea><button id="serve-copy-select">Select text</button></dialog>`;
async function renderedDateTest(browser,touch) {
  const page=await browser.newPage({hasTouch:touch,isMobile:touch,viewport:{width:touch?800:1280,height:1200}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  try {
    await page.setContent(renderedFixture);
    await page.addScriptTag({content:read('serve-data.js')});
    await page.addScriptTag({content:'const INITIAL_QUARTER_STORE={};'});
    await page.addScriptTag({content:read('serve-state.js')});
    await page.addScriptTag({content:`
      currentQuarterKey='2027-Q1';
      quarter().weeks=[createBlankWeek('test-first',2,'2月4日'),createBlankWeek('test-second',2,'2月11日')];
      let allowed=true, writes=0;
      const SERVE_COLS=Object.fromEntries(Object.entries(SEARCH_ROLES).filter(([key])=>key!=='speaker'));
      const canEditRoster=()=>allowed, canManageRoster=()=>allowed, canEditCol=()=>allowed;
      const saveRosterDraft=()=>writes++, showToast=t=>window.lastToast=t, updateQuarterHeaderAndTabs=()=>{};
      const requestServeCellEdit=()=>{},closeFolderTabContextMenu=()=>{};
      const getActiveWeeks=()=>quarter().weeks.map((week,realIdx)=>({week,realIdx}));
      const calendar=()=>quarter().calendar||[];
      const escapeHtml=value=>String(value??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    `});
    for(const file of ['serve-calendar.js','serve-table.js','serve-grid.js','serve-admin.js','serve-mobile.js']) {
      await page.addScriptTag({content:read(file)});
    }
    await page.evaluate(()=>{renderDesktopTable();renderMobileCards();});
    const hit=async locator=>{if(touch)await locator.tap();else await locator.click();};
    const dates=()=>page.locator('#roster-tbody [data-serve-week-date]');
    const pop=page.locator('#serve-date-pop');
    await hit(dates().first());
    assert.equal(await pop.count(),1,'normal date opens calendar');
    assert.equal(await page.evaluate(()=>getSelection().toString()),'2月4日');
    await page.keyboard.insertText('2/5');await page.keyboard.press('Enter');
    assert.equal(await dates().first().innerText(),'2月5日');
    assert.equal(await page.evaluate(()=>quarter().weeks[0].date),'2月5日');
    assert.equal(await pop.count(),0);
    await hit(dates().first());await hit(pop.locator('[data-d="6"]'));
    assert.equal(await page.evaluate(()=>quarter().weeks[0].date),'2月6日','Saturday allowed');
    const act=()=>page.locator('#roster-tbody button[onclick^="openActivityActionMenu"]');
    await hit(act().first());await hit(page.getByRole('menuitem',{name:/向上新增/}));
    assert.equal(await dates().count(),3);assert.equal(await dates().first().innerText(),'');
    await hit(dates().first());assert.match(await pop.innerText(),/2027 年 2 月/,'blank row inherits month');
    await page.keyboard.insertText('2/7');await hit(page.locator('#outside'));
    assert.equal(await page.evaluate(()=>quarter().weeks[0].date),'2月7日','Sunday typed on new row');
    await hit(act().first());await hit(page.getByRole('menuitem',{name:/向下新增/}));
    await hit(dates().nth(1));assert.match(await pop.innerText(),/2027 年 2 月/);
    await hit(pop.locator('[data-d="8"]'));
    assert.equal(await page.evaluate(()=>quarter().weeks[1].date),'2月8日','Monday picked on new row');
    await hit(dates().nth(1));await page.keyboard.insertText('2/30');await page.keyboard.press('Enter');
    assert.equal(await dates().nth(1).innerText(),'2月8日','invalid text restored');
    // The actual mobile card renderer uses the same date binding.
    await page.evaluate(()=>{document.getElementById('desktop-table-section').hidden=true;document.getElementById('mobile-cards-list').hidden=false;});
    const mobileDate=page.locator('#mobile-cards-list [data-serve-week-date]').first();
    await hit(mobileDate);assert.equal(await pop.count(),1);
    await page.keyboard.insertText('116/2/9');await page.keyboard.press('Enter');
    assert.equal(await mobileDate.innerText(),'2月9日');
    await hit(mobileDate);await hit(pop.locator('[data-d="10"]'));
    assert.equal(await mobileDate.innerText(),'2月10日');
    await page.evaluate(()=>{allowed=false;renderMobileCards();});
    await hit(mobileDate);assert.equal(await pop.count(),0,'read-only does not open picker');
    assert.deepEqual(errors,[]);
    console.log('PASS '+(touch?'touch':'desktop')+': production render, date popup, typed/different weekdays, insert above/below, invalid, mobile, read-only');
  } finally { await page.close(); }
}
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
      await renderedDateTest(browser,touch);
    }
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
