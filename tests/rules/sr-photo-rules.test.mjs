import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,getDoc,setDoc,writeBatch} from 'firebase/firestore';

test('photo gallery: legacy / max three, scoped leader, viewer, other group, anonymous and atomic creation', async () => {
  const env = await initializeTestEnvironment({
    projectId:'demo-clc-sr',
    firestore:{rules:readFileSync('firestore.rules','utf8')}
  });
  const img='data:image/jpeg;base64,YQ==';
  const extra={data:img,thumb:img};
  const gallery={data:img,extra:[extra,extra]};
  const scoped=(email,group)=>({role:'leader',active:true,notifyReview:false,leadGroups:[group],scopeGroups:[group]});
  const person=(name,groupId)=>({name,groupId,photoThumb:img});
  const ref=(db,id)=>doc(db,'personPhotos',id);
  const member=(db,id)=>doc(db,'persons',id);
  const as=email=>env.authenticatedContext(email,{email,email_verified:true}).firestore();
  try {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async context=>{
      const db=context.firestore(), batch=writeBatch(db);
      for(const [id,data] of Object.entries({
        'admin_users/admin@example.test':{role:'admin',active:true,notifyReview:false},
        'admin_users/leader@example.test':scoped('leader@example.test','g1'),
        'admin_users/district@example.test':{role:'leader',active:true,notifyReview:false,leadDistricts:['d1'],scopeGroups:['g1','g3']},
        'admin_users/viewer@example.test':{role:'viewer',active:true,notifyReview:false,scopeGroups:[]},
        'persons/p1':person('Test A','g1'),
        'persons/p2':person('Test B','g2'),
        'persons/p3':person('Test C','g3'),
        'personPhotos/p1':{data:img},
        'personPhotos/p2':{data:img},
        'personPhotos/p3':{data:img}
      })) batch.set(doc(db,id),data);
      await batch.commit();
    });
    const admin=as('admin@example.test'), leader=as('leader@example.test'), district=as('district@example.test'), viewer=as('viewer@example.test'), stranger=as('stranger@example.test'), anon=env.unauthenticatedContext().firestore();
    const legacy=await assertSucceeds(getDoc(ref(leader,'p1')));
    assert.equal(legacy.data().data,img);
    await assertSucceeds(setDoc(ref(leader,'p1'),gallery));
    assert.equal((await getDoc(ref(leader,'p1'))).data().extra.length,2);
    await assertFails(setDoc(ref(leader,'p1'),{data:img,extra:[extra,extra,extra]}));
    await assertFails(setDoc(ref(leader,'p1'),{data:img,extra:[{data:img,thumb:'invalid'}]}));
    await assertFails(getDoc(ref(leader,'p2')));
    await assertFails(setDoc(ref(leader,'p2'),gallery));
    await assertSucceeds(setDoc(ref(district,'p3'),gallery));
    await assertFails(setDoc(ref(district,'p2'),gallery));
    await assertSucceeds(getDoc(ref(viewer,'p2')));
    await assertFails(setDoc(ref(viewer,'p2'),gallery));
    await assertFails(getDoc(ref(stranger,'p1')));
    await assertFails(getDoc(ref(anon,'p1')));
    await assertFails(setDoc(ref(anon,'p1'),gallery));
    await assertSucceeds(setDoc(ref(admin,'p2'),gallery));

    const create=(db,id,gid)=>{const batch=writeBatch(db);batch.set(member(db,id),person('Test new',gid));batch.set(ref(db,id),gallery);return batch.commit()};
    await assertSucceeds(create(leader,'new1','g1'));
    await assertFails(create(leader,'new2','g2'));
    await assertFails(setDoc(ref(leader,'orphan'),gallery));
    assert.equal((await assertSucceeds(getDoc(ref(leader,'new1')))).data().extra.length,2);
  } finally { await env.cleanup(); }
});
