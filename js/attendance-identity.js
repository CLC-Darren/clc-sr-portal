/* Stable, private SR person identity; legacy memberNo is not rewritten. */
(function(root){
 'use strict';
 const prefix='CLC-SR:1:';
 const validId=id=>typeof id==='string' && /^[A-Za-z0-9_-]{1,128}$/.test(id);
 function memberCode(p){
   const raw=String(p.memberNo??'').trim();
   const m=/^(\*)?(\d{1,4})$/.exec(raw);
   const formatted=/^([MF])\.(\d{4})$/i.exec(raw);
   if(formatted){
     const code=formatted[1].toUpperCase();
     return (p.gender==='男'&&code==='F'||p.gender==='女'&&code==='M'||Number(formatted[2])===0)?'':code+'.'+formatted[2];
   }
   if(!m || Number(m[2])===0 || (m[1] && p.gender==='女') || (!m[1] && p.gender==='男')) return '';
   return (m[1]?'M':'F')+'.'+m[2].padStart(4,'0');
 }
 function payload(id){return validId(id)?prefix+id:'';}
 function parse(s){return typeof s==='string'&&s.startsWith(prefix)&&validId(s.slice(prefix.length))?s.slice(prefix.length):null;}
 function qrData(id,qrcode){
   const value=payload(id);
   if(!value||typeof qrcode!=='function')return '';
   try{const qr=qrcode(0,'M');qr.addData(value);qr.make();return qr.createDataURL(6,24);}catch(_){return '';}
 }
 function profile(p,qr){
   const code=memberCode(p), image=qrData(p.id,qr);
   if(!image)return '';
   return '<details class="m-group" style="padding:12px;text-align:center"><summary style="cursor:pointer;min-height:44px;line-height:44px;font-weight:700">個人 QR Code'+(code?' · '+code:'')+'</summary><img alt="組員專屬點名 QR Code" src="'+image+'" style="width:220px;max-width:100%;height:auto;margin:8px auto;background:white;display:block;image-rendering:pixelated">'+(!code?'<p style="font-size:13px">會員編號待核對，仍可使用此 QR Code 點名。</p>':'')+'</details>';
 }
 root.SRAttendanceIdentity={memberCode,payload,parse,qrData,profile};
})(typeof window!=='undefined'?window:globalThis);
