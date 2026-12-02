/* Zero-gutter overlay scrollbars: leave native wheel, touch and keyboard scrolling intact. */
(function(){
  const s=document.getElementById('roster-scroll'); if(!s)return;
  const fine=matchMedia('(hover:hover) and (pointer:fine)');
  const installed=matchMedia('(display-mode:standalone)');
  let frame=0,timer=0,visible=false,drag=null;
  const bars=['y','x'].map(axis=>{
    const track=document.createElement('div'),thumb=document.createElement('div');
    track.className='serve-overlay-scrollbar'; track.dataset.axis=axis; track.setAttribute('aria-hidden','true'); thumb.className='serve-overlay-scrollbar-thumb'; track.append(thumb); document.body.append(track);
    const bar={axis,track,thumb,max:0,travel:0};
    thumb.onpointerdown=e=>{if(e.button!==0||!bar.travel||!bar.max)return;e.preventDefault();e.stopPropagation();drag={bar,id:e.pointerId,pos:axis==='y'?e.clientY:e.clientX,offset:axis==='y'?s.scrollTop:s.scrollLeft};thumb.setPointerCapture(e.pointerId);track.classList.add('is-dragging');reveal();};
    thumb.onpointermove=e=>{if(!drag||drag.bar!==bar||drag.id!==e.pointerId)return;e.preventDefault();const value=drag.offset+((axis==='y'?e.clientY:e.clientX)-drag.pos)*bar.max/bar.travel;if(axis==='y')s.scrollTop=value;else s.scrollLeft=value;};
    const end=e=>{if(drag?.bar!==bar)return;drag=null;track.classList.remove('is-dragging');reveal();};
    thumb.onpointerup=end;thumb.onpointercancel=end;thumb.onlostpointercapture=end;
    thumb.onpointerenter=()=>reveal();
    thumb.onpointerleave=()=>reveal();
    return bar;
  });
  function draw(){
    frame=0;const r=s.getBoundingClientRect();const active=fine.matches&&!installed.matches&&r.width>0&&r.height>0&&r.bottom>0&&r.top<innerHeight;
    for(const b of bars){
      const y=b.axis==='y',length=y?s.clientHeight:s.clientWidth,total=y?s.scrollHeight:s.scrollWidth,offset=y?s.scrollTop:s.scrollLeft;
      b.max=Math.max(0,total-length);
      b.track.hidden=!active||!b.max;
      if(b.track.hidden)continue;
      const size=Math.min(length,Math.max(22,length*length/total)),travel=Math.max(0,length-size);b.travel=travel;
      const pos=travel*offset/b.max;
      b.track.style.cssText=y?'left:'+(r.right-9)+'px;top:'+(r.top+s.clientTop)+'px;width:8px;height:'+length+'px':'left:'+(r.left+s.clientLeft)+'px;top:'+(r.bottom-9)+'px;width:'+length+'px;height:8px';
      if(y){b.thumb.style.height=size+'px';b.thumb.style.top=pos+'px';}else{b.thumb.style.width=size+'px';b.thumb.style.left=pos+'px';}
      b.track.classList.toggle('is-visible',visible);
    }
  }
  function schedule(){if(!frame)frame=requestAnimationFrame(draw);}
  function reveal(){visible=true;clearTimeout(timer);schedule();timer=setTimeout(()=>{if(drag||bars.some(b=>b.thumb.matches(':hover'))){reveal();return;}visible=false;schedule();},750);}
  s.addEventListener('scroll',reveal,{passive:true});s.addEventListener('pointermove',e=>{const r=s.getBoundingClientRect();if(r.right-e.clientX<15||r.bottom-e.clientY<15)reveal();},{passive:true});
  window.addEventListener('resize',schedule);window.addEventListener('scroll',schedule,{passive:true});fine.addEventListener('change',schedule);installed.addEventListener('change',schedule);
  if(typeof ResizeObserver!=='undefined'){const ro=new ResizeObserver(schedule);ro.observe(s);const table=s.querySelector('table');if(table)ro.observe(table);}
  if(typeof MutationObserver!=='undefined')new MutationObserver(schedule).observe(s,{childList:true,subtree:true});
  schedule();
})();
