import { makeActivationHandler } from './browser-activate-http.mjs';
import { productionHandler } from './locked-server.mjs';

// A closed-intake owner-only composition. Never enables enrollment by default.
export function makeOwnerReleaseHandler({origin,auth,checkReady,activate,activationEnabled=false,now=Date.now}) {
  const ordinary=productionHandler({origin,auth,checkReady});
  if(activationEnabled!==true) return ordinary;
  let active=0, attempts=[];
  const activation=makeActivationHandler({origin,activate:async(input)=>{
    const at=now();
    attempts=attempts.filter(t=>at-t<60_000);
    if(active>=2||attempts.length>=8) return false;
    attempts.push(at);active++;
    try{return await activate(input);}finally{active--;}
  },admit:async()=>true});
  return (req,res)=>{
    if(req.url==='/owner/activate'||req.url==='/owner/activate.mjs'){
      res.setHeader('Strict-Transport-Security','max-age=31536000');
      return activation(req,res);
    }
    return ordinary(req,res);
  };
}
