/* CLC Export Engine v1 — browser print / PDF / JPG / editable DOCX.
   Consumer supplies the clean, already laid out paper DOM, not live editing UI. */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CLCExport = api;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';
  const PAPER = { A3: [297, 420], A4: [210, 297], A5: [148, 210], Letter: [215.9, 279.4] };
  const LIBS = {
    html2canvas: 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js',
    JSZip: 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js',
    jspdf: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.2/jspdf.umd.min.js',
    docx: 'https://cdn.jsdelivr.net/npm/docx@8.5.0/build/index.umd.js'
  };
  const loading = new Map();
  const load = (name) => {
    if (!LIBS[name]) return Promise.reject(Error('Unknown export library: ' + name));
    if (root[name]) return Promise.resolve(root[name]);
    if (!loading.has(name)) loading.set(name, new Promise((resolve, reject) => {
      const script = root.document.createElement('script');
      script.src = LIBS[name];
      script.onload = () => root[name] ? resolve(root[name]) : reject(Error(name + ' unavailable'));
      script.onerror = () => reject(Error(name + ' load failed'));
      root.document.head.append(script);
    }).catch(err => { loading.delete(name); throw err; }));
    return loading.get(name);
  };
  function paperSize(paper = 'A4', landscape = false) {
    const size = Array.isArray(paper) ? paper : PAPER[paper];
    if (!size || size.length !== 2 || size.some(n => !Number.isFinite(n) || n <= 0)) throw Error('Invalid paper size');
    const [w,h] = size;
    return landscape ? [Math.max(w,h), Math.min(w,h)] : [Math.min(w,h), Math.max(w,h)];
  }
  function filename(name, extension) {
    const safe = String(name || 'export').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').trim() || 'export';
    return safe.toLowerCase().endsWith('.' + extension) ? safe : safe + '.' + extension;
  }
  function fitSize(width, height, contentWidth, contentHeight) {
    if ([width,height,contentWidth,contentHeight].some(n => !Number.isFinite(n) || n <= 0)) throw Error('Empty export page');
    const fit = Math.min(width / contentWidth, height / contentHeight);
    return { fit, x: Math.max(0, (width / fit - contentWidth) / 2), y: 0 };
  }
  function isIOS() {
    const n = root.navigator || {};
    return /iPhone|iPad|iPod/.test(n.userAgent || '') || (n.platform === 'MacIntel' && n.maxTouchPoints > 1);
  }
  function assertInk(canvas) {
    if (!canvas || !canvas.width || !canvas.height) throw Error('Empty export canvas');
    // Downsample before reading pixels: never allocate a second full-size A3 RGBA buffer.
    const thumb = root.document.createElement('canvas');
    thumb.width = thumb.height = 128;
    const ctx = thumb.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(canvas, 0, 0, thumb.width, thumb.height);
    const pixels = ctx.getImageData(0, 0, thumb.width, thumb.height).data;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i+3] > 32 && Math.min(pixels[i],pixels[i+1],pixels[i+2]) < 230) return;
    }
    throw Error('Blank export page');
  }
  function jpegBlob(canvas, quality = 0.98) {
    assertInk(canvas);
    return new Promise((resolve, reject) => {
      canvas.toBlob(blob => blob && blob.size && blob.type === 'image/jpeg'
        ? resolve(blob) : reject(Error('JPEG encoding failed')), 'image/jpeg', quality);
    });
  }
  // Capture the same print content BEFORE CSS transform; center it on the exact
  // printable page dimensions. Supply the output canvas so html2canvas never
  // needs an oversized intermediate bitmap. Only the detached print DOM is changed.
  async function capturePage(item, { dpi = 400, quality = 0.98, render, rootId, allowBlank = false } = {}) {
    const page = item.page || item, content = item.content || page;
    const width = page.clientWidth, height = page.clientHeight;
    const style = content.style;
    const before = { transform: style.transform, left: style.left };
    const renderer = render || await load('html2canvas');
    const attempts = [...new Set([Math.min(dpi, isIOS() ? 300 : dpi), Math.min(dpi,300), Math.min(dpi,240)])];
    let error;
    try {
      if (content !== page) { style.transform = 'none'; style.left = '0px'; }
      const cw = Math.max(content.offsetWidth, content.scrollWidth), ch = Math.max(content.offsetHeight, content.scrollHeight);
      const { fit, x, y } = fitSize(width,height,cw,ch);
      for (const res of attempts) {
        const canvas = root.document.createElement('canvas');
        try {
          const px = res / 96;
          canvas.width = Math.floor(width * px);
          canvas.height = Math.floor(height * px);
          const result = await renderer(content, {
            canvas, scale: px * fit, width: width / fit, height: height / fit,
            x: -x, y: -y, useCORS: true, backgroundColor: '#ffffff',
            scrollX: 0, scrollY: 0, logging: false,
            onclone: doc => {
              if (rootId) {
                const cloned = doc.getElementById(rootId);
                if (cloned) { cloned.style.left = '0px'; cloned.style.top = '0px'; }
              }
              if (typeof item.onclone === 'function') return item.onclone(doc);
            }
          });
          if (result !== canvas || result.width !== Math.floor(width * px) || result.height !== Math.floor(height * px)) throw Error('Incorrect export canvas size');
          const blob = allowBlank
            ? await new Promise((ok,fail) => canvas.toBlob(b => b?.size ? ok(b) : fail(Error('JPEG encoding failed')), 'image/jpeg', quality))
            : await jpegBlob(canvas, quality);
          return { blob, dpi: res, width: canvas.width, height: canvas.height };
        } catch (err) { error = err; }
        finally { canvas.width = canvas.height = 0; }
      }
      throw error || Error('Capture failed');
    } finally { style.transform = before.transform; style.left = before.left; }
  }
  function save(blob, name) {
    const url = root.URL.createObjectURL(blob), a = root.document.createElement('a');
    a.href = url; a.download = name; a.addEventListener('click', e => e.stopPropagation(), { once:true });
    root.document.body.append(a); a.click(); a.remove();
    root.setTimeout(() => root.URL.revokeObjectURL(url), 60000);
  }
  async function jpg(pages, options = {}) {
    if (!pages.length) throw Error('No pages');
    const render = options.render || await load('html2canvas');
    const zip = pages.length > 1 ? new (options.JSZip || await load('JSZip'))() : null;
    const out = options.save || save;
    const basename = options.name || 'export';
    const sizes = []; const used = new Set();
    for (let i = 0; i < pages.length; i++) {
      options.onProgress?.(i+1, pages.length);
      const r = await capturePage(pages[i], { ...options, render });
      let name = filename(pages[i].name || (pages.length > 1 ? basename + '_' + String(i+1).padStart(2,'0') : basename), 'jpg');
      if (used.has(name)) name = name.slice(0,-4) + '_' + (i+1) + '.jpg';
      used.add(name);
      sizes.push({ name, dpi:r.dpi, width:r.width, height:r.height });
      if (zip) zip.file(name, r.blob); else out(r.blob, name);
    }
    if (zip) out(await zip.generateAsync({ type:'blob',compression:'STORE' }), filename(basename,'zip'));
    return sizes;
  }
  async function pdf(pages, options = {}) {
    if (!pages.length) throw Error('No pages');
    const [w,h] = paperSize(options.paper,options.landscape);
    const margin = options.marginMm ?? 0;
    if (!Number.isFinite(margin) || margin < 0 || 2*margin >= Math.min(w,h)) throw Error('Invalid PDF margin');
    const orientation = w > h ? 'landscape' : 'portrait';
    const JsPDF = options.JsPDF || (await load('jspdf')).jsPDF;
    const render = options.render || await load('html2canvas');
    const file = new JsPDF({unit:'mm', format:[w,h], orientation, compress:true});
    for (let i=0;i<pages.length;i++) {
      options.onProgress?.(i+1,pages.length);
      const r = await capturePage(pages[i],{...options,render,dpi:options.dpi ?? 300});
      const k = Math.min((w-2*margin)/r.width,(h-2*margin)/r.height);
      if (i) file.addPage([w,h],orientation);
      file.addImage(new Uint8Array(await r.blob.arrayBuffer()),'JPEG',(w-r.width*k)/2,margin,r.width*k,r.height*k);
    }
    const blob = file.output('blob');
    (options.save || save)(blob,filename(options.name,'pdf'));
    return blob;
  }
  async function print(paperRoot, {paper='A4',landscape=false,marginMm=0,pageSelector='.clc-export-page'}={}) {
    if (!paperRoot || paperRoot.parentElement !== root.document.body) throw Error('Print root must be a direct body child');
    const [w,h] = paperSize(paper,landscape);
    if (!Number.isFinite(marginMm)||marginMm<0||2*marginMm>=Math.min(w,h)) throw Error('Invalid print margin');
    if (!/^\.[a-zA-Z0-9_-]+$/.test(pageSelector)) throw Error('Invalid print page selector');
    await root.document.fonts?.ready;
    const attr='data-clc-export-print', style=root.document.createElement('style');
    paperRoot.setAttribute(attr,'');
    style.textContent = '@page{size:'+w+'mm '+h+'mm;margin:'+marginMm+'mm;} @media print { html,body{height:auto!important;overflow:visible!important;background:#fff!important} body:has(>['+attr+'])>*:not(['+attr+']){display:none!important} body>['+attr+']{position:static!important;display:block!important;left:auto!important;top:auto!important;overflow:visible!important} ['+attr+'] '+pageSelector+'{break-after:page;page-break-after:always;print-color-adjust:exact;-webkit-print-color-adjust:exact} ['+attr+'] '+pageSelector+':last-child{break-after:auto;page-break-after:auto} }';
    root.document.head.append(style);
    let resolve;
    const done = new Promise(r=>{resolve=r;});
    const cleanup=()=>{ root.removeEventListener('afterprint',cleanup); style.remove();paperRoot.removeAttribute(attr);resolve(); };
    root.addEventListener('afterprint',cleanup,{once:true});
    try { root.print(); root.setTimeout(cleanup,1500); } catch(err) { cleanup(); throw err; }
    return done;
  }
  // Word is an editable semantic document, not a rasterized paper screenshot.
  // Input blocks: {type:'paragraph',text,heading?} or {type:'table',rows:[[string|{text,rowSpan,columnSpan}]]}.
  async function word(blocks, options={}) {
    if (!Array.isArray(blocks) || !blocks.length) throw Error('No Word content');
    const d = options.docx || await load('docx'), [w,h] = paperSize(options.paper,options.landscape);
    const twips = mm => Math.round(mm/25.4*1440), marginMm = options.marginMm ?? 12.7;
    if (!Number.isFinite(marginMm)||marginMm<0||2*marginMm>=Math.min(w,h)) throw Error('Invalid Word margin');
    const margin = twips(marginMm);
    const para = (text, heading) => new d.Paragraph({
      ...(heading ? {heading:d.HeadingLevel['HEADING_'+Math.min(6,Math.max(1,heading))]} : {}),
      children:String(text ?? '').split(/\r?\n/).map((s,i)=>new d.TextRun({text:s, ...(i?{break:1}:{})}))
    });
    const children = blocks.map(block => {
      if (block.type === 'paragraph') return para(block.text,block.heading);
      if (block.type === 'table' && Array.isArray(block.rows) && block.rows.length) return new d.Table({
        width:{size:100,type:d.WidthType.PERCENTAGE},
        rows:block.rows.map(row=>new d.TableRow({children:row.map(value=>{
          const cell = typeof value==='object' && value!==null ? value : {text:value};
          return new d.TableCell({children:[para(cell.text)], ...(cell.rowSpan>1?{rowSpan:cell.rowSpan}:{}), ...(cell.columnSpan>1?{columnSpan:cell.columnSpan}:{})});
        })}))
      });
      throw Error('Unknown Word block');
    });
    const doc = new d.Document({
      styles:{default:{document:{run:{font:options.font || 'Arial',size:24}}}},
      sections:[{properties:{page:{size:{width:twips(w),height:twips(h),orientation:w>h?d.PageOrientation.LANDSCAPE:d.PageOrientation.PORTRAIT},margin:{top:margin,right:margin,bottom:margin,left:margin}}},children}]
    });
    const blob = await d.Packer.toBlob(doc);
    (options.save || save)(blob,filename(options.name,'docx'));
    return blob;
  }
  return Object.freeze({version:'1.0.0', paperSize, filename, fitSize, load, capturePage, jpg, pdf, print, word, save});
});
