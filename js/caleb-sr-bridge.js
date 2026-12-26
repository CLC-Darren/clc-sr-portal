// SR-only adapter for the independently hosted Caleb App. Never send the Firebase token to an iframe.
(() => {
  'use strict';
  const worker='https://clc-caleb-google-staff.piggingg.workers.dev';
  const known=url=>{
    try{
      const u=new URL(url,location.href);
      return (u.origin==='https://edisonliu-code.github.io'&&/^\/clc-caleb-website\/?$/.test(u.pathname))||
        (u.origin==='https://clc-caleb-website.pages.dev'&&u.pathname==='/');
    }catch{return false;}
  };
  // The Firestore-managed cabinet entry keeps its name/icon; only this known App opens in SR's existing frame.
  const entries=window.clcAppEntries;
  if(entries?.resolveLink){
    const original=entries.resolveLink;
    entries.resolveLink=function(entry,href,fallback,inside){
      return known(href)?{href:new URL(href,location.href).href,newTab:false,embed:true}:original.call(this,entry,href,fallback,inside);
    };
  }
  const frame=()=>Array.from(document.querySelectorAll('iframe')).find(f=>known(f.src));
  let target=null, readyUser=false, current=null, generation=0, serial=Promise.resolve();
  const storageKey='clc_caleb_sr_bridge_revocation_v1';
  let revoke='';
  try{revoke=sessionStorage.getItem(storageKey)||'';}catch{}
  const save=value=>{revoke=value;try{value?sessionStorage.setItem(storageKey,value):sessionStorage.removeItem(storageKey);}catch{}};
  async function api(path,body){
    const response=await fetch(worker+path,{method:'POST',mode:'cors',credentials:'omit',
      headers:{'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store',redirect:'error',keepalive:true});
    if(!response.ok)throw Error('Caleb bridge unavailable');
    return response.status===204?null:response.json();
  }
  async function clear(){
    if(!revoke)return;
    const value=revoke;
    await api('/auth/sr-revoke',{revoke:value});
    if(revoke===value)save('');
  }
  function reply(t,message){
    if(t&&t.frame.isConnected&&t.frame.contentWindow===t.window&&known(t.frame.src))t.window.postMessage(message,t.origin);
  }
  function schedule({siteLogout=false}={}){
    const seq=++generation, t=target, user=current;
    serial=serial.catch(()=>{}).then(async()=>{
      if(seq!==generation)return;
      try{
        await clear();
        if(seq!==generation)return;
        if(!t||!user||window.clcGuestView||user.emailVerified!==true){
          reply(t,{type:'clc-caleb-sr-result',status:siteLogout?'logout':'guest'});return;
        }
        const credential=await user.getIdToken(true);
        if(seq!==generation||window.auth?.currentUser?.uid!==user.uid)return;
        const result=await api('/auth/sr-issue',{credential,targetOrigin:t.origin});
        if(!/^[a-f0-9]{64}$/.test(result?.code)||!/^[a-f0-9]{64}$/.test(result?.revoke))throw Error('Invalid bridge result');
        save(result.revoke);
        if(seq!==generation){await clear();return;}
        reply(t,{type:'clc-caleb-sr-result',status:'ready',code:result.code});
      }catch{
        reply(t,{type:'clc-caleb-sr-result',status:siteLogout?'logout':'guest'});
      }
    });
  }
  window.addEventListener('message',event=>{
    const f=frame();
    if(!f||event.source!==f.contentWindow||event.origin!==new URL(f.src).origin)return;
    if(event.data?.type==='clc-caleb-sr-ready'){
      target={frame:f,window:event.source,origin:event.origin};
      if(readyUser)schedule();
    }
    if(event.data?.type==='clc-caleb-sr-logout'){
      target=null;
      ++generation;
      serial=serial.catch(()=>{}).then(clear).catch(()=>{});
    }
  });
  window.auth?.onAuthStateChanged(user=>{
    const before=current;
    current=user;readyUser=true;
    if(!user||before?.uid!==user.uid){
      // A real site sign-out or account switch invalidates the server session, even after closing the App.
      if(target||revoke)schedule({siteLogout:Boolean(before&&!user)});
    }
  });
  // Avoid leaving a live bridge session when the App is closed or SR is left.
  const observer=new MutationObserver(()=>{
    if(target&&!target.frame.isConnected){
      target=null;++generation;
      serial=serial.catch(()=>{}).then(clear).catch(()=>{});
    }
  });
  observer.observe(document.body,{childList:true,subtree:true});
  window.addEventListener('pagehide',()=>{
    target=null;++generation;
    void clear().catch(()=>{});
  });
  window.addEventListener('storage',event=>{
    if(event.key==='clc_logout'&&window.auth?.currentUser===null&&revoke)schedule({siteLogout:true});
  });
})();
