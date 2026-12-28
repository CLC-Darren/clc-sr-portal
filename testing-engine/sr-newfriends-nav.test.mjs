import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const read = path => readFileSync(new URL('../'+path, import.meta.url), 'utf8');

test('new friends pages share one menu and one independent switch per page', () => {
  const front = read('join.html'), back = read('intakes.html');
  for (const [html, href, label] of [[front, 'intakes.html', '後台'], [back, 'join.html', '前台']]) {
    assert.equal((html.match(/id="pageMenuGear"/g) || []).length, 1);
    assert.match(html, /data-nf-nav hidden/);
    assert.match(html, /data-menu="newfriends-unified"/);
    const nav = html.match(/<div class="nf-nav relative" data-nf-nav hidden>[\s\S]*?<\/div>/)?.[0];
    assert.ok(nav);
    assert.ok(nav.includes('href="'+href+'"'));
    assert.ok(nav.includes('>'+label+'</span>'));
    assert.ok(nav.indexOf('class="nf-nav-btn nf-switch"') < nav.indexOf('id="pageMenuGear"'));
    assert.match(html, /css\/sr-newfriends-nav\.css\?v=2/);
    assert.match(html, /js\/sr-newfriends-nav\.js\?v=1/);
  }
  assert.match(front, /images\/join-banner\.jpg/);
  assert.match(front, /id="formView" class="nf-form-width">\s*<div class="nf-nav relative"/);
  assert.match(back, /<main class="nf-roster-page /);
  const css = read('css/sr-newfriends-nav.css');
  assert.match(css, /\.nf-join-page, \.nf-roster-page \{ --nf-toolbar-top: 16px; \}/);
  assert.match(css, /\.nf-roster-page \{ padding-top: var\(--nf-toolbar-top\); \}/);
  assert.match(css, /#formView > \.nf-nav \{\s*position: absolute;\s*top: var\(--nf-toolbar-top\);\s*right: var\(--clc-pad, 16px\);/);
  assert.match(front, /class="nf-form-width"/);
  assert.match(front, /<h1 class="[^"]*text-center">新朋友留名單<\/h1>/);
  assert.match(back, /id="gearDesktopSlot"/);
  assert.match(back, /data-new/);
  assert.match(back, /data-q/);
  assert.match(back, /data-export/);
});

test('unified menu keeps existing routes and established staff-only permission flags', () => {
  const window = {};
  runInNewContext(read('header.js'), {window});
  const items = JSON.parse(JSON.stringify(window.CLC_PAGE_MENUS['newfriends-unified']));
  assert.deepEqual(items.map(i=>[i.href,i.label.replace(/^\S+ /,''),!!i.staff]), [
    ['members.html','組員通訊錄',false],
    ['groups.html','牧區與小組',false],
    ['admin-members.html','名單後台',true],
    ['admin-join.html','表單設定',true]
  ]);
  assert.ok(window.CLC_PAGE_MENUS.members.some(i=>i.href==='intakes.html'));
  assert.ok(window.CLC_PAGE_MENUS.newfriends.some(i=>i.href==='join.html'));
});

test('switch and gear fail closed until SR confirms authorization and hide on logout', () => {
  const nav = {hidden: true};
  let onAccess;
  const document = {querySelector: selector => selector === '[data-nf-nav]' ? nav : null};
  const source = read('js/sr-newfriends-nav.js');
  runInNewContext(source, {document,window:{}});
  assert.equal(nav.hidden,true);
  runInNewContext(source,{document,window:{SR:{onAccess(fn){onAccess=fn;}}}});
  assert.equal(nav.hidden,true);
  onAccess({canView:false}); assert.equal(nav.hidden,true);
  onAccess({canView:true,isStaff:false}); assert.equal(nav.hidden,false);
  onAccess({canView:true,isStaff:true}); assert.equal(nav.hidden,false);
  onAccess({canView:false}); assert.equal(nav.hidden,true);
});
