'use strict';
(()=>{
 const E=id=>document.getElementById(id),tr=(a,b)=>document.documentElement.lang==='en'?b:a;
 const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const label=(input,t)=>{const n=node('label');n.className='check';n.append(input,t);return n;};
 const btn=(x,fn,l)=>{const b=node('button',x,l?'secondary':undefined);b.type='button';b.onclick=fn;return b;};
 const check=()=>{const n=node('input');n.type='checkbox';return n;};
 const photo={};let view,gps=null,mapPoint=null,mapLayer=null,locationConsent,locMessage,guess,mapCanvas,fileStatus,locationAttempt=0,gpsBusy=false;
 const places={liwa:[23.14,53.79],mezairaa:[23.14,53.79],'madinat zayed':[23.64,53.74],mirfa:[24.10,53.49],ghayathi:[23.87,52.81],ruwais:[24.10,52.74],sila:[24.07,51.76],dalma:[24.51,52.30],'abu dhabi':[24.47,54.37],dubai:[25.21,55.29],deira:[25.27,55.31]};
 const messages={
  none:()=>tr('لم تُضف صورة.','No image added.'),
  chosen:()=>tr('راجع الصورة ويمكنك تعتيم جزء منها أو إزالتها.','Review, mask parts of the image, or remove it.'),
  large:()=>tr('اختَر صورة JPEG أو PNG أو WebP بحجم مناسب.','Choose a supported JPEG, PNG or WebP image.'),
  loading:()=>tr('جارٍ تجهيز الصورة…','Preparing image…'),
  noGPS:()=>tr('الموقع الدقيق اختياري. تقدر تكتب معلمًا عامًا يدويًا.','Exact GPS is optional. You can type a public landmark.'),
  denied:()=>tr('تعذّر تحديد الموقع. اختر المنطقة أو اكتب معلمًا عامًا.','Location unavailable. Select an area or type a public landmark.'),
  working:()=>tr('جارٍ تحديد موقعك…','Finding your location…'),
  fixed:()=>tr('تم تحديد موقعك. النقطة محفوظة بصورة خاصة بعد الإرسال وموافقتك.','GPS found. The point will be stored privately only when you submit with consent.'),
  approx:()=>tr('النقطة تقريبية وتمثل المنطقة فقط.','The pin is approximate and represents the area only.')
 };
 const live=(text)=>{const p=node('p',text,'guest-status');p.setAttribute('role','status');return p;};
 function setPhotoState(o,status){
  o.messageKey=status;o.message.textContent=messages[status]();
  const visible=Boolean(o.ready);
  o.canvas.hidden=!visible;o.remove.hidden=!visible;o.mask.hidden=!visible;o.consentBox.hidden=!visible;
  o.mask.textContent=o.masking?tr('إنهاء التعتيم','Done masking'):tr('تعتيم جزء','Mask an area');
 }
 function forgetPhoto(o){
  o.serial++;o.ready=false;o.busy=false;o.masking=false;o.consent.checked=false;
  o.file.value='';o.camera.value='';o.canvas.width=1;o.canvas.height=1;setPhotoState(o,'none');
 }
 async function choosePhoto(o,file){
  if(!file)return;
  const serial=++o.serial;o.ready=false;o.masking=false;o.consent.checked=false;
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||!file.size||file.size>15000000){o.busy=false;setPhotoState(o,'large');return;}
  o.busy=true;setPhotoState(o,'loading');
  const href=URL.createObjectURL(file);
  try{
   const img=new Image();img.src=href;await img.decode();if(serial!==o.serial)return;
   const ratio=Math.min(1,760/Math.max(img.naturalWidth,img.naturalHeight));
   o.canvas.width=Math.max(1,Math.round(img.naturalWidth*ratio));o.canvas.height=Math.max(1,Math.round(img.naturalHeight*ratio));
   const ctx=o.canvas.getContext('2d',{alpha:false});ctx.fillStyle='#fff';ctx.fillRect(0,0,o.canvas.width,o.canvas.height);ctx.drawImage(img,0,0,o.canvas.width,o.canvas.height);
   if(o.canvas.toDataURL('image/jpeg',.65).length>600000)throw Error();
   o.ready=true;setPhotoState(o,'chosen');
  }catch{if(serial===o.serial){o.ready=false;setPhotoState(o,'large');}}
  finally{URL.revokeObjectURL(href);if(serial===o.serial)o.busy=false;}
 }
 function photoBox(kind){
  const box=node('fieldset',undefined,'guest-box'),title=node('legend');
  const o={kind,title,serial:0,busy:false,ready:false,masking:false,messageKey:'none'};
  const makeFile=()=>{const f=node('input');f.type='file';f.hidden=true;f.accept='image/jpeg,image/png,image/webp';f.onchange=()=>void choosePhoto(o,f.files?.[0]);return f;};
  o.file=makeFile();o.camera=makeFile();o.camera.setAttribute('capture','environment');
  const buttons=node('div',undefined,'guest-actions');o.open=btn('',()=>o.file.click(),true);
  o.openCamera=btn('',()=>{if(window.confirm(tr('صوّر المشكلة فقط من مكان آمن. لا تصوّر وجوهًا أو لوحات سيارات أو أماكن حساسة.','Photograph only the issue from a safe place. Do not photograph faces, vehicle plates or sensitive places.')))o.camera.click();},true);
  o.remove=btn('',()=>forgetPhoto(o),true);o.mask=btn('',()=>{o.masking=!o.masking;setPhotoState(o,o.messageKey);if(o.masking){o.message.textContent=tr('اضغط على الجزء اللي تبي تغطيه.','Tap the area you want to cover.');o.canvas.focus();}},true);
  buttons.append(o.open,o.openCamera,o.mask,o.remove);
  o.canvas=node('canvas');o.canvas.tabIndex=0;o.canvas.hidden=true;o.canvas.style.cursor='crosshair';
  o.canvas.onclick=e=>{
   if(!o.ready||!o.masking)return;
   const b=o.canvas.getBoundingClientRect();if(!b.width||!b.height)return;
   const x=(e.clientX-b.left)*o.canvas.width/b.width,y=(e.clientY-b.top)*o.canvas.height/b.height;
   const w=o.canvas.width/6,h=o.canvas.height/6;
   const c=o.canvas.getContext('2d');c.fillStyle='#20251f';c.fillRect(Math.floor(x/w)*w,Math.floor(y/h)*h,w+1,h+1);
   o.consent.checked=false;
  };
  o.canvas.onkeydown=e=>{if(!o.ready||!o.masking||!['Enter',' '].includes(e.key))return;e.preventDefault();const c=o.canvas.getContext('2d');c.fillStyle='#20251f';c.fillRect(o.canvas.width/3,o.canvas.height/3,o.canvas.width/3,o.canvas.height/3);o.consent.checked=false;};
  o.message=live();o.consent=check();o.consentWord=node('span');o.consentBox=label(o.consent,o.consentWord);
  box.append(title,buttons,o.file,o.camera,o.canvas,o.message,o.consentBox);photo[kind]=o;return box;
 }
 function positionText(key){fileStatus=key;locMessage.textContent=messages[key]();}
 function gpsCall(options){
  return new Promise((resolve,reject)=>{if(!navigator.geolocation){reject(Error());return;}navigator.geolocation.getCurrentPosition(resolve,reject,options);});
 }
 async function locate(){
  if(!locationConsent.checked||gpsBusy)return;
  const serial=++locationAttempt;gpsBusy=true;mapPoint=null;gps=null;positionText('working');view.positions.disabled=true;
  try{
   let g;
   try{g=await gpsCall({maximumAge:0,timeout:9000,enableHighAccuracy:true});}
   catch(e){if(e?.code===1)throw e;g=await gpsCall({maximumAge:0,timeout:9000,enableHighAccuracy:false});}
   if(serial!==locationAttempt||!locationConsent.checked)return;
   gps={lat:g.coords.latitude,lon:g.coords.longitude};
   if(!Number.isFinite(gps.lat)||!Number.isFinite(gps.lon))throw Error();
   positionText('fixed');setMap(gps);
  }catch{if(serial===locationAttempt){gps=null;positionText('denied');manualMap(false);}}
  finally{if(serial===locationAttempt){gpsBusy=false;view.positions.disabled=!locationConsent.checked;}}
 }
 function manualMap(show=true){
  if(gps)return;
  const p=places[E('area')?.value];
  if(p){if(show)positionText('approx');setMap({lat:p[0],lon:p[1],approx:true});}
  else{mapPoint=null;mapCanvas.hidden=true;view.credit.hidden=true;}
 }
 const toX=(lo)=>(lo-50.65)/6.9*620,toY=(la)=>(26.2-la)/3.7*360;
 function draw(){
  if(!mapPoint)return;
  const {lat,lon,approx}=mapPoint;if(lat<22.5||lat>26.2||lon<50.65||lon>57.55){mapCanvas.hidden=true;view.credit.hidden=true;return;}
  mapCanvas.hidden=false;view.credit.hidden=false;const ctx=mapCanvas.getContext('2d');
  const cx=toX(lon),cy=toY(lat),width=approx?188:96,height=width*360/620,ox=cx-width/2,oy=cy-height/2;
  const x=n=>(n-ox)/width*620,y=n=>(n-oy)/height*360;
  ctx.clearRect(0,0,620,360);ctx.fillStyle='#e2ecdc';ctx.fillRect(0,0,620,360);
  ctx.strokeStyle='#c9d8c4';ctx.lineWidth=1;
  for(let ix=0;ix<620;ix+=40){ctx.beginPath();ctx.moveTo(ix,0);ctx.lineTo(ix,360);ctx.stroke();}
  for(let iy=0;iy<360;iy+=40){ctx.beginPath();ctx.moveTo(0,iy);ctx.lineTo(620,iy);ctx.stroke();}
  if(mapLayer){
   let n=0;
   for(const road of mapLayer){
    if(road[2]<ox||road[0]>ox+width||road[3]<oy||road[1]>oy+height)continue;
    if(n++>3700)break;const a=road[5];ctx.beginPath();
    for(let i=0;i<a.length;i+=2)i?ctx.lineTo(x(a[i]),y(a[i+1])):ctx.moveTo(x(a[i]),y(a[i+1]));
    ctx.strokeStyle=road[4]<4?'#d99743':'#fffaf0';ctx.lineWidth=road[4]<4?2.4:1.1;ctx.stroke();
   }
  }
  ctx.fillStyle=approx?'#bd7e25':'#276246';ctx.beginPath();ctx.arc(310,180,11,0,2*Math.PI);ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=3;ctx.stroke();
 }
 let pending=null;
 function setMap(q){
  mapPoint=q;draw();if(mapLayer||pending)return;
  pending=(async()=>{
   try{
    const rsp=await fetch('/balgh-roads-v1.json.gz');if(!rsp.ok||!rsp.body||typeof DecompressionStream!=='function')return;
    const obj=await new Response(rsp.body.pipeThrough(new DecompressionStream('gzip'))).json();
    if(obj.encoding!=='roads-v1'||!Array.isArray(obj.roads)||obj.roads.length>65000)return;
    mapLayer=obj.roads.flatMap(r=>{
     const arr=r?.[3];if(!Number.isInteger(r?.[0])||!Array.isArray(arr)||arr.length<4||arr.length>12000||arr.length%2)return [];
     let a=620,b=360,c=0,d=0;const vals=[];
     for(let i=0;i<arr.length;i+=2){if(!Number.isFinite(arr[i])||!Number.isFinite(arr[i+1]))return [];const x=toX(arr[i]/1e4),y=toY(arr[i+1]/1e4);a=Math.min(a,x);b=Math.min(b,y);c=Math.max(c,x);d=Math.max(d,y);vals.push(x,y);}
     return [[a,b,c,d,r[0],vals]];
    });draw();
   }catch{}
  })();
 }
 function mount(){
  const root=E('guest-evidence');if(!root)return;
  view={photosHeading:node('h3'),lead:node('p',undefined,'guest-status')};
  const pair=node('div',undefined,'guest-photo-pair');pair.append(photoBox('before'),photoBox('after'));
  const area=node('fieldset',undefined,'guest-box');view.locTitle=node('legend');locationConsent=check();
  view.consentWord=node('span');view.positions=btn('',()=>void locate());view.positions.id='guest-locate';view.positions.disabled=true;
  locationConsent.onchange=()=>{view.positions.disabled=!locationConsent.checked;if(!locationConsent.checked){locationAttempt++;gpsBusy=false;gps=null;positionText('noGPS');manualMap(false);}};
  guess=node('input');guess.id='guest-landmark';guess.maxLength=100;guess.autocomplete='off';view.landmarkLabel=node('span');
  const l=node('label');l.append(view.landmarkLabel,guess);
  locMessage=live();view.credit=node('p',undefined,'guest-status');const a=node('a','© OpenStreetMap contributors · ODbL');a.href='https://www.openstreetmap.org/copyright';a.target='_blank';a.rel='noopener noreferrer';view.credit.append(a);view.credit.hidden=true;
  mapCanvas=node('canvas');mapCanvas.width=620;mapCanvas.height=360;mapCanvas.className='guest-map';mapCanvas.hidden=true;
  area.append(view.locTitle,label(locationConsent,view.consentWord),view.positions,l,locMessage,mapCanvas,view.credit);
  root.append(view.photosHeading,view.lead,pair,area);E('area')?.addEventListener('change',()=>manualMap());
  positionText('noGPS');language();
 }
 function language(){
  if(!view)return;
  view.photosHeading.textContent=tr('صور البلاغ (اختيارية)','Report photos (optional)');
  view.lead.textContent=tr('راجع الصور قبل الحفظ. غطِّ الوجوه ولوحات السيارات أو احذف الصورة.','Review images before saving. Mask faces and vehicle plates or remove the image.');
  for(const o of Object.values(photo)){
   o.title.textContent=o.kind==='before'?tr('قبل (اختياري)','Before (optional)'):tr('بعد (اختياري)','After (optional)');
   o.open.textContent=tr('اختر صورة','Choose photo');o.openCamera.textContent=tr('افتح الكاميرا','Open camera');o.remove.textContent=tr('أزل الصورة','Remove');o.consentWord.textContent=tr('راجعت الصورة وأوافق على حفظها بشكل خاص.','I reviewed this image and agree to save it privately.');
   o.canvas.setAttribute('aria-label',tr('معاينة الصورة، اضغط لتغطية جزء عند تشغيل التعتيم','Photo preview. Tap to cover an area in masking mode.'));
   setPhotoState(o,o.messageKey);
  }
  view.locTitle.textContent=tr('الموقع (اختياري)','Location (optional)');
  view.consentWord.textContent=tr('أوافق على حفظ الموقع الدقيق بشكل خاص مع هذا البلاغ.','I agree to store exact location privately with this report.');
  view.positions.textContent=tr('استخدم موقعي الآن','Use my location');
  view.landmarkLabel.textContent=tr('أو اكتب المنطقة أو أقرب معلم عام (اختياري)','Or type an area or nearest public landmark (optional)');
  mapCanvas.setAttribute('aria-label',tr('معاينة موقعك على الخريطة','Location map preview'));
  if(fileStatus)positionText(fileStatus);
 }
 function collect(){
  const b={landmark:guess.value.trim()};
  for(const [key,consent,o] of [['image','photoConsent',photo.before],['afterImage','afterPhotoConsent',photo.after]]){
   if(o.busy)throw Error();
   if(o.ready){
    if(!o.consent.checked){o.message.textContent=tr('أكد مراجعة الصورة أو احذفها قبل الحفظ.','Confirm your photo review or remove it before saving.');o.consent.focus();throw Error();}
    const data=o.canvas.toDataURL('image/jpeg',.65);if(data.length>600000)throw Error();b[key]=data;b[consent]=true;
   }
  }
  if(gps&&locationConsent.checked){b.gps=gps;b.locationConsent=true;}return b;
 }
 function reset(){Object.values(photo).forEach(forgetPhoto);gps=null;guess.value='';locationConsent.checked=false;view.positions.disabled=true;positionText('noGPS');manualMap(false);}
 window.BalghEvidence={mount,language,collect,reset};
})();