const form=document.querySelector('#report');
const msg=document.querySelector('#result');
const gpsState=document.querySelector('#gps-state');
const send=document.querySelector('#send');
const elements=form.elements;
let location=null, busy=false;
elements.consentToLocation.addEventListener('change',()=>{if(!elements.consentToLocation.checked){location=null;gpsState.textContent='';}});
document.querySelector('#locate').addEventListener('click',()=>{
  if (!elements.consentToLocation.checked){gpsState.textContent='وافق على مشاركة الموقع أولاً.';return;}
  if (!navigator.geolocation){gpsState.textContent='الموقع غير متاح على هذا الجهاز.';return;}
  navigator.geolocation.getCurrentPosition(({coords})=>{
    if(elements.consentToLocation.checked){location={lat:coords.latitude,lon:coords.longitude};gpsState.textContent='أضيف الموقع.';}
  },()=>{gpsState.textContent='تعذّر الحصول على الموقع.';},{enableHighAccuracy:false,timeout:6000,maximumAge:0});
});
function dataUrl(file){
  return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file);});
}
form.addEventListener('submit',async e=>{
  e.preventDefault();
  if (busy) return;
  busy=true;send.disabled=true;msg.textContent='';
  try {
    const file=elements.photo.files[0];
    if(file&&(!elements.consentToPhoto.checked||file.size>1_050_000||!['image/jpeg','image/png','image/webp'].includes(file.type))){
      msg.textContent='وافق على الصورة واختر صورة بحجم أقل من ١ ميغابايت.';return;
    }
    const body={title:elements.title.value,description:elements.description.value,area:elements.area.value,category:elements.category.value,
      consentToProcess:elements.consentToProcess.checked,consentToLocation:elements.consentToLocation.checked,consentToPhoto:elements.consentToPhoto.checked,
      location:elements.consentToLocation.checked?location:null,photo:file?await dataUrl(file):null};
    const r=await fetch('/api/report-intake',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const data=await r.json();
    if (!r.ok){msg.textContent=data.error||'تعذّر تأكيد الاستلام.';return;}
    msg.textContent='رقم البلاغ: '+data.reference;
    form.reset();location=null;gpsState.textContent='';
  } catch {msg.textContent='تعذّر تأكيد الاستلام. لا تُعد الإرسال الآن.';}
  finally {busy=false;send.disabled=false;}
});
