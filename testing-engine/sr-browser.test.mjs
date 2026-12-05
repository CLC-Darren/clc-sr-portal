import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const html=read('attendance.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<link\b[^>]*>/gi,'');
const source=read('js/attendance-shell.js');
const browser=await chromium.launch({headless:true});
try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const context=await browser.newContext({viewport});const page=await context.newPage();let errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>r.request().url()==='https://sr.test/attendance.html?tab=labels'?r.fulfill({contentType:'text/html',body:html}):r.abort());
  await page.goto('https://sr.test/attendance.html?tab=labels');
  await page.evaluate(()=>window.SR={onAccess(fn){window.mockAccess=fn;}});
  await page.addScriptTag({content:source});
  assert.equal(await page.locator('#app').isVisible(),false);
  await page.evaluate(()=>window.mockAccess({canView:false}));assert.equal(await page.locator('#gateLogin').isVisible(),true);
  await page.evaluate(()=>window.mockAccess({canView:true}));assert.equal(await page.locator('#app').isVisible(),true);
  assert.equal(await page.locator('#panel-labels').isVisible(),true);
  await page.locator('#tab-labels').press('ArrowRight');assert.equal(await page.locator('#tab-scan').getAttribute('aria-selected'),'true');
  assert.equal(await page.getByRole('button',{name:'開始掃碼'}).isDisabled(),true);
  assert.match(await page.locator('#meeting-date').inputValue(),/^\d{4}-\d{2}-\d{2}$/);
  await page.locator('#tab-history').click();assert.equal(await page.locator('#panel-history').isVisible(),true);
  assert.equal(await page.getByRole('button',{name:'查詢出席紀錄'}).isDisabled(),true);
  await page.locator('#tab-labels').click();await page.locator('input[name="scope"][value="group"]').check();assert.equal(await page.locator('input[name="scope"][value="group"]').isChecked(),true);
  assert.equal(await page.getByRole('button',{name:'批次產生'}).isDisabled(),true);
  await page.evaluate(()=>window.mockAccess({canView:false}));assert.equal(await page.locator('#app').isVisible(),false);
  assert.equal(errors.length,0);await context.close();console.log('PASS attendance shell '+viewport.width+'x'+viewport.height);
 }
}finally{await browser.close()}
