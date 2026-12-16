import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const html=read('attendance.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<link\b[^>]*>/gi,'');
const source=read('js/attendance-shell.js');
const browser=await chromium.launch({headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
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

 const context = await browser.newContext({viewport:{width:1280,height:800},permissions:['camera']});
 const page = await context.newPage();
 const directory = read('members.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<link\b[^>]*>/gi,'');
 await page.route('https://sr.test/members.html*', route => route.fulfill({contentType:'text/html',body:directory}));
 for (const cameraDenied of [false,true]) {
  const errors=[];
  const onError=error=>errors.push(error.message);
  page.on('pageerror',onError);
  await page.goto('https://sr.test/members.html');
  await page.evaluate(denied=>{
   if (denied) navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('Denied','NotAllowedError'); };
   const unsubscribe=()=>{};
   window.SR={
    DEFAULT_OPTIONS:{statuses:[],marital:[],living:[]},
    onAccess(fn){window.mockAccess=fn;},
    watchOptions:()=>unsubscribe,watchGroups:()=>unsubscribe,groupsFor:()=>[],
    esc:value=>String(value??''),phoneDigits:()=>'',formatRoc:()=>'',statusOf:()=>'',avatarHtml:()=>'<span>avatar</span>',
    makePhoto:async blob=>{window.photoSize=blob.size;return {thumb:'fixture',full:'fixture'};},
    toast:message=>{window.photoToast=message;}
   };
   window.db={collection:()=>({onSnapshot:()=>unsubscribe})};
  },cameraDenied);
  await page.addScriptTag({content:read('shared/camera/camera.v1.js')});
  await page.addScriptTag({content:read('js/sr-roster.js')});
  await page.evaluate(()=>window.mockAccess({canView:true,isAdmin:true,isStaff:true,scopeGroups:[],leadDistricts:[]}));
  await page.locator('[data-new]').first().click();
  assert.deepEqual(errors,[]);
  page.off('pageerror',onError);
  const launch=page.locator('.m-gallery-edit [data-photo]');
  await launch.click();
  const dialog=page.locator('#photoFallback');
  assert.equal(await dialog.locator('[data-upload-photo]').isVisible(),true);
  if (cameraDenied) {
   await dialog.locator('[data-retry-camera]').waitFor({state:'visible'});
   await dialog.locator('#photoInput').setInputFiles({name:'fixture.png',mimeType:'image/png',buffer:Buffer.from('fixture')});
   await page.waitForFunction(()=>window.photoSize>0&&window.photoToast.includes('儲存'));
   assert.equal(await dialog.evaluate(d=>d.open),false);
   continue;
  }
  await page.waitForFunction(()=>document.querySelector('#photoFallback video').readyState>=2);
  assert.equal(await dialog.locator('[data-retry-camera]').isVisible(),false);
  await dialog.locator('[data-camera-shoot]').click();
  await page.waitForFunction(()=>window.photoSize>0&&window.photoToast.includes('儲存'));
  assert.equal(await dialog.evaluate(d=>d.open),false);
  assert.equal(await dialog.locator('video').evaluate(v=>v.srcObject===null),true);
  await launch.click();
  await dialog.locator('[data-close-camera]').click();
  assert.equal(await dialog.locator('video').evaluate(v=>v.srcObject===null),true);
 }
 await context.close();
 console.log('PASS SR camera-first preview, cleanup and upload fallback');
}finally{await browser.close()}
