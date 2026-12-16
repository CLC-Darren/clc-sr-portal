/* Browser camera adapter. jsQR processes frames locally; no upload. */
(function(root){
 'use strict';
 class SRCamera {
   constructor(video,onCode,onError){
     this.video=video;this.onCode=onCode;this.onError=onError;
     this.canvas=document.createElement('canvas');this.g=this.canvas.getContext('2d',{willReadFrequently:true});
     this.epoch=0;this.stream=null;this.timer=null;this.running=false;this.last='';this.pending=false;
   }
   async start(){
     this.stop();const token=this.epoch;
     try{
       if(!navigator.mediaDevices?.getUserMedia||typeof root.jsQR!=='function')throw Error('此瀏覽器無法使用掃碼相機，請改用手動點名。');
       const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
       if(token!==this.epoch){stream.getTracks().forEach(t=>t.stop());return false;}
       this.stream=stream;this.video.srcObject=stream;this.video.hidden=false;await this.video.play();
       if(token!==this.epoch)return false;
       this.running=true;this.tick(token);return true;
     }catch(e){if(token===this.epoch){this.stop();this.onError(e);}return false;}
   }
   tick(token){
     if(token!==this.epoch||!this.running)return;
     try{
       const v=this.video;
       if(v.readyState>=2&&v.videoWidth&&!this.pending){
         const ratio=Math.min(1,720/Math.max(v.videoWidth,v.videoHeight));
         this.canvas.width=Math.round(v.videoWidth*ratio);this.canvas.height=Math.round(v.videoHeight*ratio);
         this.g.drawImage(v,0,0,this.canvas.width,this.canvas.height);
         const image=this.g.getImageData(0,0,this.canvas.width,this.canvas.height);
         const found=root.jsQR(image.data,image.width,image.height,{inversionAttempts:'dontInvert'});
         if(!found)this.last='';
         else if(found.data!==this.last){
           this.last=found.data;this.pending=true;
           Promise.resolve().then(()=>this.onCode(found.data)).catch(this.onError).finally(()=>{if(token===this.epoch)this.pending=false;});
         }
       }
     }catch(e){this.stop();this.onError(e);return;}
     this.timer=setTimeout(()=>this.tick(token),200);
   }
   stop(){
     this.epoch++;this.running=false;this.pending=false;this.last='';
     clearTimeout(this.timer);
     if(this.stream)this.stream.getTracks().forEach(t=>t.stop());
     this.stream=null;this.video.pause();this.video.srcObject=null;this.video.hidden=true;
   }
 }
 root.SRCamera=SRCamera;
})(window);
