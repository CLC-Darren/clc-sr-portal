/* SR adapter for LF Cell Editor v1. Touch phone table only; desktop stays native.
 * The existing grid owns selection and long press; the existing store owns data.
 */
(function () {
  const host=document.getElementById('serve-cell-editor-host');
  const mobile=matchMedia('(pointer:coarse) and (max-width:899px)');
  if (!host || !window.CLCCellEditor) return; // Existing inline editing is the fallback.
  let active=null, inline=null;
  const ui=CLCCellEditor.mount(host,{maxRows:3,onResize:()=>resizeRosterViewport()});
  function finish(commit=true){ui.close(commit);}
  function open(td,target){
    if (!mobile.matches || !target?._serveMobileEdit || !target._serveMobileEdit.valid()) return false;
    if(active===target){ui.focus();return true;}
    finish();
    const binding=target._serveMobileEdit;
    if(!binding.valid())return false;
    setRosterSearchOpen(false);
    const initial=binding.read();
    active=target;
    td.classList.add('gs-mobile-editing');
    function cleanup(){td.classList.remove('gs-mobile-editing');active=null;}
    const preview=value=>{if(binding.preview)binding.preview(value);else target.textContent=value;};
    ui.open({label:binding.label,value:initial,
      onPreview:value=>{if(binding.valid())preview(value);},
      onCommit:value=>{cleanup();binding.commit(value,initial);},
      onCancel:()=>{cleanup();preview(binding.read());},
      onBoundary:name=>{if(canEditRoster())window.ServeUndo?.[name]();}
    });
    // The shared editor retains its native caret for other consumers; SR
    // explicitly requests replacement on a newly opened cell only.
    ui.field.select();
    return true;
  }
  // Preserve the old native editing behavior for date pickers, activity and
  // tag controls; give them top-row actions without redirecting their input.
  document.addEventListener('focusin', e=>{
    const el=e.target;
    if(ui.contains(el))return;
    if(active){finish();}
    if(el.matches?.('#roster-tbody input[data-song-row]:not([readonly]):not([disabled])')) {
      setRosterSearchOpen(false);
      return;
    }
    if(!el.isContentEditable || !el.closest('#roster-tbody,#mobile-cards-list'))return;
    setRosterSearchOpen(false);
    if(!mobile.matches)return;
    if(inline===el)return;
    finish();inline=el;
    const initial=el.innerText;
    ui.open({inline:true,label:'編輯',
      onAction:name=>{
        if(!el.isConnected || !el.isContentEditable){finish(false);return;}
        if(el.innerText!==initial || name==='redo'){document.execCommand(name);return;}
        finish();if(canEditRoster())window.ServeUndo?.[name]();
      },
      onClose:commit=>{inline=null;if(commit && document.activeElement===el)el.blur();}
    });
  });
  document.addEventListener('focusout',e=>{
    if(inline===e.target && !ui.contains(e.relatedTarget))finish(false);
    if(active && e.target===ui.field && e.relatedTarget && !ui.contains(e.relatedTarget))finish();
  });
  document.addEventListener('pointerdown',e=>{
    if(!ui.active() || ui.contains(e.target))return;
    // Table taps are completed by the existing grid handlers. Scrolling a
    // table is not an outside tap and must not dismiss the native input.
    if(active && e.target.closest('#roster-scroll'))return;
    if(inline) {
      if(inline.contains(e.target)||e.target.closest('#serve-date-pop,#roster-scroll'))return;
      finish(false); // let the original field's native blur handler own the save
      return;
    }
    finish();
  },true);
  document.addEventListener('click',e=>{
    if(active && !ui.contains(e.target) && !active.closest('td')?.contains(e.target))finish();
  },true);
  mobile.addEventListener?.('change',()=>{if(!mobile.matches)finish();});
  window.ServeCellEditor={open,finish,isActive:()=>!!active,beforeRender:()=>{if(active)finish(active._serveMobileEdit.valid());else if(inline)finish(false);}};
})();
