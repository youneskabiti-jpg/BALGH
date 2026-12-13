const status=document.querySelector('#status');
const form=document.querySelector('#activation');
let ticket=new URLSearchParams(location.hash.slice(1)).get('key');
history.replaceState(null,'',location.pathname);
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function seed(){
  let acc=0,bits=0,result='';
  for(const b of crypto.getRandomValues(new Uint8Array(20))){
    acc=(acc<<8)|b;bits+=8;
    while(bits>=5){bits-=5;result+=alphabet[(acc>>>bits)&31];}
  }
  return result;
}
if (!/^[A-Za-z0-9_-]{43}$/.test(ticket||'')||!isSecureContext){
  status.textContent='رابط التفعيل غير صالح.';
}else{
  let secret=seed();
  document.querySelector('#seed').textContent=secret;
  status.textContent='';
  form.hidden=false;
  const button=document.querySelector('#activate');
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    if(button.disabled)return;
    button.disabled=true;
    try{
      const fields=form.elements;
      const r=await fetch('/owner/activate',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({ticket,secret,username:fields.username.value,password:fields.password.value,code:fields.code.value}),
      });
      if(!r.ok){status.textContent='تعذّر التفعيل. تحقّق من الرمز أو اطلب رابطًا جديدًا.';return;}
      ticket=null;secret=null;
      document.querySelector('#seed').textContent='';
      form.reset();form.hidden=true;
      status.textContent='تم تفعيل حسابك. استقبال البلاغات ما زال مغلقًا.';
    }catch{
      status.textContent='تعذّر التحقق من نتيجة التفعيل. لا تشارك بياناتك.';
    }finally{button.disabled=false;}
  });
}
