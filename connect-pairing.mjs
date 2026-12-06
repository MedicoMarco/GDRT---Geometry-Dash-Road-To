export const validPairingCode = code => typeof code==='string'&&/^[a-f0-9]{64}$/.test(code);

// Keep the local connection credential out of the profile database and exports.
function withPairing(mode, operation){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('gdrt-connect-pairing',1);
    request.onerror=()=>reject(request.error);
    request.onupgradeneeded=()=>request.result.createObjectStore('connection');
    request.onsuccess=()=>{
      const db=request.result;
      try{
        const tx=db.transaction('connection',mode);
        const store=tx.objectStore('connection');
        let value;
        tx.oncomplete=()=>{db.close();resolve(value);};
        tx.onabort=()=>{db.close();reject(tx.error);};
        operation(store,result=>{value=result;});
      }catch(error){db.close();reject(error);}
    };
  });
}

export function loadPairing(){
  return withPairing('readonly',(store,result)=>{
    const request=store.get('loopback');
    request.onsuccess=()=>result(validPairingCode(request.result)?request.result:null);
  });
}

export function savePairing(code){
  if(!validPairingCode(code))return Promise.reject(Error('Ungültiger Kopplungscode'));
  return withPairing('readwrite',store=>store.put(code,'loopback'));
}

export function forgetPairing(rejectedCode){
  return withPairing('readwrite',store=>{
    if(rejectedCode===undefined){store.delete('loopback');return;}
    const request=store.get('loopback');
    request.onsuccess=()=>{if(request.result===rejectedCode)store.delete('loopback');};
  });
}
