/* WIRTIX Twibbon - shared helpers */
(function(){
const TW=window.TW={};
TW.$=(s,r=document)=>r.querySelector(s);
TW.$$=(s,r=document)=>[...r.querySelectorAll(s)];
TW.RATIOS=[{id:'1:1',w:1080,h:1080},{id:'4:5',w:1080,h:1350},{id:'9:16',w:1080,h:1920}];
TW.LIMITS={frameBytes:2*1024*1024,stickerBytes:500*1024,stickerSize:512,maxStickers:20,minTransparent:0.40};
TW.ICONS={upload:'<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M17 8l-5-5-5 5"/><path d="M12 3v12"/>',move:'<path d="M5 9l-3 3 3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20"/>',smile:'<circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><path d="M9 9h.01M15 9h.01"/>',type:'<path d="M4 7V4h16v3M9 20h6M12 4v16"/>',frame:'<rect x="3" y="3" width="18" height="18" rx="2"/><rect x="8" y="8" width="8" height="8" rx="1"/>'};
TW.icon=n=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+TW.ICONS[n]+'</svg>';
TW.api=async(path,opts={})=>{
  const r=await fetch('/api'+path,opts);let d=null;try{d=await r.json()}catch(e){}
  if(!r.ok)throw new Error((d&&d.error)||('Error '+r.status));return d;
};
TW.fmt=b=>b>=1048576?(b/1048576).toFixed(1)+' MB':Math.max(1,Math.round(b/1024))+' KB';
TW.loadImage=src=>new Promise((res,rej)=>{const i=new Image();i.crossOrigin='anonymous';i.onload=()=>res(i);i.onerror=()=>rej(new Error('Cannot read image'));i.src=src});
TW.fileImage=async f=>{const u=URL.createObjectURL(f);try{return await TW.loadImage(u)}finally{URL.revokeObjectURL(u)}};
TW.toast=msg=>{const t=document.createElement('div');t.className='toast';t.setAttribute('role','status');t.textContent=msg;document.body.appendChild(t);setTimeout(()=>t.remove(),2200)};
TW.copy=async(text,msg)=>{try{await navigator.clipboard.writeText(text)}catch(e){const a=document.createElement('textarea');a.value=text;document.body.appendChild(a);a.select();try{document.execCommand('copy')}catch(_){}a.remove()}TW.toast(msg||'Copied')};
TW.qrBlob=(text,size=1000)=>new Promise((res,rej)=>{if(!window.qrcode)return rej(new Error('QR belum siap'));const q=qrcode(0,'M');q.addData(text);q.make();const n=q.getModuleCount(),m=4,cell=Math.floor(size/(n+2*m)),px=cell*(n+2*m),cv=document.createElement('canvas');cv.width=cv.height=px;const x=cv.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,px,px);x.fillStyle='#000';for(let r=0;r<n;r++)for(let k=0;k<n;k++)if(q.isDark(r,k))x.fillRect((k+m)*cell,(r+m)*cell,cell,cell);cv.toBlob(b=>b?res(b):rej(new Error('QR gagal dibuat')),'image/png')});
TW.saveBlob=async(blob,name)=>{const f=new File([blob],name,{type:blob.type});const ios=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);if(ios&&navigator.canShare&&navigator.canShare({files:[f]})){try{await navigator.share({files:[f]});return}catch(e){if(e&&e.name==='AbortError')return}}const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;a.style.display='none';document.body.appendChild(a);a.click();setTimeout(()=>{a.remove();URL.revokeObjectURL(u)},4000)};
TW.qr=(el,text)=>{el.innerHTML='';if(!window.qrcode){el.textContent='QR unavailable';return}const q=qrcode(0,'M');q.addData(text);q.make();el.innerHTML=q.createSvgTag({cellSize:4,margin:2,scalable:true})};
TW.saved=()=>{try{return JSON.parse(localStorage.getItem('tw_campaigns')||'[]')}catch(e){return[]}};
TW.save=(c)=>{const l=TW.saved().filter(x=>x.slug!==c.slug);l.unshift(c);localStorage.setItem('tw_campaigns',JSON.stringify(l.slice(0,30)))};
TW.samplePhoto=()=>TW._sp||(TW._sp=TW.loadImage('/assets/img/sample.jpg').catch(()=>null));
TW.unsave=slug=>localStorage.setItem('tw_campaigns',JSON.stringify(TW.saved().filter(x=>x.slug!==slug)));

/* transparency ratio of an image (share of pixels with alpha < 16) */
function alphaStats(img){
  const w=Math.min(160,img.naturalWidth),h=Math.round(img.naturalHeight*w/img.naturalWidth);
  const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0,w,h);
  const d=x.getImageData(0,0,w,h).data;let t=0,any=0;for(let i=3;i<d.length;i+=4){if(d[i]<16)t++;if(d[i]<250)any++}
  return{transparent:t/(w*h),hasAlpha:any>0};
}
TW.validateFrame=async file=>{
  const checks=[];let img=null,ratio=null,pct=0;
  const png=file.type==='image/png';
  checks.push({ok:png,label:'PNG with transparency',note:png?'':'Ekspor frame Anda sebagai PNG dengan latar transparan.'});
  const sizeOk=file.size<=TW.LIMITS.frameBytes;
  checks.push({ok:sizeOk,label:'File size '+TW.fmt(file.size),note:sizeOk?'':'Maksimal 2 MB. Kompres dahulu, lalu unggah lagi.'});
  if(png){try{img=await TW.fileImage(file)}catch(e){}}
  if(!img){checks.push({ok:false,label:'Image can be read',note:'File rusak atau bukan PNG yang valid.'});return{ok:false,checks,img:null}}
  const r=TW.RATIOS.find(r=>r.w===img.naturalWidth&&r.h===img.naturalHeight);ratio=r?r.id:null;
  checks.push({ok:!!r,label:'Size '+(r?'matches '+r.w+' \u00D7 '+r.h+' ('+r.id+')':img.naturalWidth+' \u00D7 '+img.naturalHeight),note:r?'':'Gunakan 1080x1080 (1:1), 1080x1350 (4:5) atau 1080x1920 (9:16).'});
  const a=alphaStats(img);pct=a.transparent;
  const tOk=a.hasAlpha&&pct>=TW.LIMITS.minTransparent;
  checks.push({ok:tOk,label:'Centre area is transparent (about '+Math.round(pct*100)+'%)',note:tOk?'':'Minimal 40% area frame harus transparan agar foto supporter terlihat.'});
  return{ok:checks.every(c=>c.ok),checks,img,ratio,pct};
};
TW.validateSticker=async file=>{
  const errs=[];
  if(file.type!=='image/png')errs.push('bukan PNG');
  if(file.size>TW.LIMITS.stickerBytes)errs.push('lebih dari 500 KB ('+TW.fmt(file.size)+')');
  let img=null;if(!errs.length){try{img=await TW.fileImage(file)}catch(e){errs.push('tidak dapat dibaca')}}
  if(img){if(img.naturalWidth!==TW.LIMITS.stickerSize||img.naturalHeight!==TW.LIMITS.stickerSize)errs.push('harus 512 x 512 (sekarang '+img.naturalWidth+' x '+img.naturalHeight+')');else if(!alphaStats(img).hasAlpha)errs.push('tidak transparan')}
  return{ok:!errs.length,errs,img};
};

/* default sticker pack (inline SVG, original artwork) */
const DEFS="<defs><linearGradient id=\"gd\" x1=\"0\" y1=\"0\" x2=\"1\" y2=\"1\"><stop offset=\"0\" stop-color=\"#F7E08F\"/><stop offset=\"0.5\" stop-color=\"#D4AF37\"/><stop offset=\"1\" stop-color=\"#A8821F\"/></linearGradient><linearGradient id=\"gr\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\"><stop offset=\"0\" stop-color=\"#FF8A8F\"/><stop offset=\"1\" stop-color=\"#D9444D\"/></linearGradient></defs>";
const BODY={"badge": "<circle cx=\"32\" cy=\"32\" r=\"28\" fill=\"url(#gd)\"/><circle cx=\"32\" cy=\"32\" r=\"22.5\" fill=\"none\" stroke=\"#0A0F18\" stroke-opacity=\"0.45\" stroke-width=\"1.5\"/><polygon points=\"32,15 36.5,26.5 49,27.5 39.5,35.5 42.5,48 32,41.5 21.5,48 24.5,35.5 15,27.5 27.5,26.5\" fill=\"#0A0F18\"/>", "ribbon": "<path d=\"M3 16h58l-8 16 8 16H3l8-16z\" fill=\"url(#gd)\"/><path d=\"M3 16l9 6v20l-9 6\" fill=\"none\"/><text x=\"32\" y=\"36\" text-anchor=\"middle\" font-family=\"Montserrat,sans-serif\" font-size=\"10\" font-weight=\"800\" letter-spacing=\"0.6\" fill=\"#0A0F18\">I SUPPORT</text>", "laurel": "<ellipse cx=\"23.8\" cy=\"54.4\" rx=\"6\" ry=\"2.8\" transform=\"rotate(202 23.8 54.4)\" fill=\"url(#gd)\"/><ellipse cx=\"15.4\" cy=\"48.4\" rx=\"6\" ry=\"2.8\" transform=\"rotate(229 15.4 48.4)\" fill=\"url(#gd)\"/><ellipse cx=\"10.7\" cy=\"39.3\" rx=\"6\" ry=\"2.8\" transform=\"rotate(256 10.7 39.3)\" fill=\"url(#gd)\"/><ellipse cx=\"10.6\" cy=\"29.1\" rx=\"6\" ry=\"2.8\" transform=\"rotate(283 10.6 29.1)\" fill=\"url(#gd)\"/><ellipse cx=\"15.1\" cy=\"19.9\" rx=\"6\" ry=\"2.8\" transform=\"rotate(310 15.1 19.9)\" fill=\"url(#gd)\"/><ellipse cx=\"23.4\" cy=\"13.7\" rx=\"6\" ry=\"2.8\" transform=\"rotate(337 23.4 13.7)\" fill=\"url(#gd)\"/><ellipse cx=\"40.2\" cy=\"54.4\" rx=\"6\" ry=\"2.8\" transform=\"rotate(-202 40.2 54.4)\" fill=\"url(#gd)\"/><ellipse cx=\"48.6\" cy=\"48.4\" rx=\"6\" ry=\"2.8\" transform=\"rotate(-229 48.6 48.4)\" fill=\"url(#gd)\"/><ellipse cx=\"53.3\" cy=\"39.3\" rx=\"6\" ry=\"2.8\" transform=\"rotate(-256 53.3 39.3)\" fill=\"url(#gd)\"/><ellipse cx=\"53.4\" cy=\"29.1\" rx=\"6\" ry=\"2.8\" transform=\"rotate(-283 53.4 29.1)\" fill=\"url(#gd)\"/><ellipse cx=\"48.9\" cy=\"19.9\" rx=\"6\" ry=\"2.8\" transform=\"rotate(-310 48.9 19.9)\" fill=\"url(#gd)\"/><ellipse cx=\"40.6\" cy=\"13.7\" rx=\"6\" ry=\"2.8\" transform=\"rotate(-337 40.6 13.7)\" fill=\"url(#gd)\"/><polygon points=\"32,22 35,29 42,30 37,35 38.5,42 32,38.5 25.5,42 27,35 22,30 29,29\" fill=\"url(#gd)\"/>", "crown": "<path d=\"M8 46L11 20l14 13 7-18 7 18 14-13 3 26z\" fill=\"url(#gd)\"/><rect x=\"8\" y=\"49\" width=\"48\" height=\"6\" rx=\"2\" fill=\"#F2D27A\"/><circle cx=\"11\" cy=\"20\" r=\"3\" fill=\"#F2D27A\"/><circle cx=\"32\" cy=\"15\" r=\"3\" fill=\"#F2D27A\"/><circle cx=\"53\" cy=\"20\" r=\"3\" fill=\"#F2D27A\"/>", "ticket": "<path d=\"M4 18a4 4 0 0 1 4-4h48a4 4 0 0 1 4 4v7a5 5 0 0 0 0 10v7a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4v-7a5 5 0 0 0 0-10z\" fill=\"url(#gd)\"/><path d=\"M42 16v32\" stroke=\"#0A0F18\" stroke-opacity=\"0.5\" stroke-dasharray=\"3 3\"/><text x=\"23\" y=\"36\" text-anchor=\"middle\" font-family=\"Montserrat,sans-serif\" font-size=\"10\" font-weight=\"800\" fill=\"#0A0F18\">ADMIT</text><text x=\"51\" y=\"35\" text-anchor=\"middle\" font-family=\"Montserrat,sans-serif\" font-size=\"8\" font-weight=\"800\" fill=\"#0A0F18\">ONE</text>", "spark": "<path d=\"M32 4l5 22 23 6-23 6-5 22-5-22-23-6 23-6z\" fill=\"url(#gd)\"/><path d=\"M52 6l1.5 5 5 1.5-5 1.5L52 19l-1.5-5-5-1.5 5-1.5z\" fill=\"#F7E08F\"/><path d=\"M11 46l1.2 4 4 1.2-4 1.2L11 57l-1.2-4.6-4-1.2 4-1.2z\" fill=\"#F7E08F\"/>", "heart": "<path d=\"M32 56C8 40 6 20 18 14c7-3 12 1 14 6 2-5 7-9 14-6 12 6 10 26-14 42z\" fill=\"url(#gr)\"/><path d=\"M20 20c-3 1-5 4-4 8\" fill=\"none\" stroke=\"#fff\" stroke-opacity=\"0.6\" stroke-width=\"2.5\" stroke-linecap=\"round\"/>", "bubble": "<rect x=\"3\" y=\"9\" width=\"58\" height=\"36\" rx=\"12\" fill=\"#fff\"/><path d=\"M18 44l-4 14 18-14z\" fill=\"#fff\"/><text x=\"32\" y=\"33\" text-anchor=\"middle\" font-family=\"Montserrat,sans-serif\" font-size=\"17\" font-weight=\"900\" fill=\"#0A0F18\">#YES</text>", "flame": "<path d=\"M32 4c5 14 20 20 17 38-2 10-9 18-17 18s-15-8-17-18c-1-8 4-12 6-20 4 3 6 6 6 10 6-8 5-16 5-28z\" fill=\"#F2994A\"/><path d=\"M32 60c-7 0-11-5-10-11 1-5 7-8 10-15 4 8 10 10 10 16 0 6-4 10-10 10z\" fill=\"#F7E08F\"/>"};
TW.DEFAULT_STICKERS=Object.keys(BODY).map(id=>({id,svg:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="512" height="512">'+DEFS+BODY[id]+'</svg>'}));
TW.svgUrl=svg=>'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
TW.defaultStickerImages=()=>Promise.all(TW.DEFAULT_STICKERS.map(s=>TW.loadImage(TW.svgUrl(s.svg)).then(img=>({id:s.id,img,url:TW.svgUrl(s.svg)}))));

/* downloadable guideline templates, drawn in the browser */
function dl(canvas,name){canvas.toBlob(b=>{const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),2000)})}
TW.template=(kind,ratioId)=>{
  const c=document.createElement('canvas'),x=c.getContext('2d');
  if(kind==='frame'){
    const r=TW.RATIOS.find(r=>r.id===(ratioId||'1:1'));c.width=r.w;c.height=r.h;const W=r.w,H=r.h;
    x.fillStyle='#0E1522';x.fillRect(0,0,W,H);
    const g=x.createLinearGradient(0,0,W,H);g.addColorStop(0,'rgba(212,175,55,.25)');g.addColorStop(1,'rgba(212,175,55,.08)');x.fillStyle=g;x.fillRect(0,0,W,H);
    const cx=Math.round(W*0.07),cy=Math.round(W*0.07),cw=W-cx*2,ch=Math.round(H*0.62);
    x.clearRect(0,0,0,0);x.fillStyle='#0E1522';x.fillRect(cx,cy,cw,ch);
    x.setLineDash([14,10]);x.lineWidth=4;x.strokeStyle='#D4AF37';x.strokeRect(cx,cy,cw,ch);
    x.strokeStyle='#fff';x.strokeRect(60,60,W-120,H-120);x.setLineDash([]);
    x.fillStyle='#fff';x.font='700 30px sans-serif';x.textAlign='center';
    x.fillText('TRANSPARENT AREA (delete this box in your design)',W/2,cy+ch/2);
    x.fillStyle='#D4AF37';x.fillText('Frame '+W+' x '+H+' px - keep text and logos inside the white dashed safe area (60 px)',W/2,H-24);
    dl(c,'wirtix-frame-template-'+W+'x'+H+'.png');
  }else{
    c.width=512;c.height=512;x.fillStyle='#0E1522';x.fillRect(0,0,512,512);
    x.setLineDash([8,6]);x.lineWidth=2;x.strokeStyle='#fff';x.strokeRect(24,24,464,464);x.setLineDash([]);
    x.strokeStyle='rgba(212,175,55,.5)';x.beginPath();x.moveTo(256,24);x.lineTo(256,488);x.moveTo(24,256);x.lineTo(488,256);x.stroke();
    x.fillStyle='#D4AF37';x.font='700 18px sans-serif';x.textAlign='center';x.fillText('512 x 512 px - artwork inside the dashed line (24 px padding)',256,508);
    dl(c,'wirtix-sticker-template-512.png');
  }
};
document.addEventListener('click',e=>{const b=e.target.closest('[data-template]');if(b){e.preventDefault();TW.template(b.dataset.template,b.dataset.ratio)}});
})();
