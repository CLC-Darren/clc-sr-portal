const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {test} = require('node:test');
const read = name => fs.readFileSync('sr-serve/'+name,'utf8');
function adminFixture(year=2027) {
  const week = {date:'2月4日', month:2, speaker:'原講員'};
  let writes=0, renders=0, allowed=true;
  const toasts=[];
  const ctx=vm.createContext({document:{getElementById:()=>null,addEventListener(){}},quarter:()=>({year,weeks:[week]}),
    canManageRoster:()=>allowed,saveRosterDraft:()=>writes++,renderDesktopTable:()=>renders++,renderMobileCards(){},
    showToast: t=>toasts.push(t)});
  vm.runInContext(read('serve-admin.js'),ctx);
  return {ctx,week,toasts,writes:()=>writes,renders:()=>renders,deny:()=>allowed=false};
}
test('strict date formats, ROC/Gregorian, full-width, leap date and year mismatch',()=>{
  const {ctx}=adminFixture();
  for (const val of ['2/5','02/05','2-5','2.5','2月5日','2月5號','2027/02/05','2027-02-05','2027年2月5日','116/2/5','民國116年2月5日','２／５',' 2 月 5 日 ']) {
    assert.equal(ctx.parseServeDate(val).display,'2月5日',val);
    assert.equal(ctx.parseServeDate(val).iso,'2027-02-05',val);
  }
  for (const val of ['2/29','2/30','4/31','0/1','13/1','2/0','2026/2/5','115/2/5','abc2/5','2/5abc','2/5/6','輸入日期','']) assert.equal(ctx.parseServeDate(val),null,val);
  assert.equal(ctx.parseServeDate('2028/2/29',2028).iso,'2028-02-29');
  assert.equal(ctx.parseServeDate('1900/2/29',1900),null);
});
test('invalid input preserves old date and month without saving; valid input normalizes and saves once',()=>{
  const {ctx,week,writes,toasts,renders}=adminFixture();
  const editor={textContent:'2/30'};
  ctx.updateActivityField(0,'date','2/30',editor);
  assert.equal(editor.textContent,'2月4日');assert.equal(week.date,'2月4日');assert.equal(week.month,2);assert.equal(writes(),0);assert.match(toasts[0],/日期無效/);
  ctx.updateActivityField(0,'date','116/3/5',editor);
  assert.equal(editor.textContent,'3月5日');assert.equal(week.date,'3月5日');assert.equal(week.month,3);assert.equal(writes(),1);assert.equal(renders(),1);
  ctx.updateActivityField(0,'date','03/05',editor);assert.equal(writes(),1);
  week.month=2;ctx.updateActivityField(0,'date','3/5',editor);assert.equal(week.month,3);assert.equal(writes(),2);
});
test('blank and legacy placeholders never become persisted text; no permission no save',()=>{
  const {ctx,week,writes,deny}=adminFixture();
  ctx.updateActivityField(0,'speaker','輸入講員');
  ctx.updateActivityField(0,'date','日期未定');
  assert.equal(week.speaker,'');assert.equal(week.date,'');assert.equal(writes(),2);
  ctx.updateActivityField(0,'speaker','輸入講員');ctx.updateActivityField(0,'date','');assert.equal(writes(),2);
  deny();ctx.updateActivityField(0,'date','5/1');ctx.updateActivityField(0,'speaker','不允許');assert.equal(writes(),2);
});
test('menu order preserves handler direction and blank editable placeholders are not text nodes',()=>{
  const html=read('index.html'), menu=html.match(/<div id="activity-action-menu"[\s\S]*?<!-- Toast Notification -->/)[0];
  assert.deepEqual([...menu.matchAll(/handleActivityMenuAction\('(\w+)'\)/g)].map(m=>m[1]),['pause','special','insertAbove','insertBelow','deleteWeek']);
  assert.match(read('serve-admin.js'),/isBelow \? idx \+ 1 : idx/);
  assert.match(read('serve-table.js'),/hasSpeaker \? escapeHtml\(week.speaker\) : ''/);
  assert.match(read('serve-table.js'),/canManageRoster\(\) \? '' : '日期未定'/);
});

test('both generated date fields bind real DOM listeners, not malformed inline attributes',()=>{
  for(const file of ['serve-table.js','serve-mobile.js']) {
    const source=read(file);
    assert.match(source,/data-serve-week-date/);
    assert.match(source,/bindWeekDateEditor\([^;]+querySelector\('\[data-serve-week-date\]'\)/);
    assert.doesNotMatch(source,/onblur="updateActivityField\([^"\n]+, 'date'/);
  }
});
