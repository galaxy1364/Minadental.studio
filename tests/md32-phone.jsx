import {triggerHaptic,isHapticsEnabled,setHapticsEnabled} from '../src/utils/haptics';
import {LiveBarcodeScannerModal} from '../src/components/LiveBarcodeScannerModal';
import React from 'react';
import { useClinic, ClinicProvider } from '../src/context/ClinicContext';
import { setDeviceCacheActor, setOutboxActiveOwnerUid, idbReadSnapshot } from '../src/utils/clinicIndexedDb';

document.documentElement.dataset.phoneTrial='yes';
const actor = 'md32-phone-sample';
const name = 'بیمار تمرینی مینادنتال';
function Trial({Shell}) {
  const {patients, upsertPatient} = useClinic();
  const [touch,setTouch]=React.useState(isHapticsEnabled);
  const [scanner,setScanner] = React.useState(false);
  const [ready,setReady] = React.useState(false);
  const [open,setOpen] = React.useState(true);
  const [message,setMessage] = React.useState('');
  const [busy,setBusy] = React.useState(false);
  const found = patients.some(p=>p.fullName===name);
  React.useLayoutEffect(()=>{
    const signal=()=>setReady(true);
    window.addEventListener('md32-hydrated', signal);
    return ()=>window.removeEventListener('md32-hydrated',signal);
  },[]);
  async function sample(){
    if (busy || !ready || found) return;
    setBusy(true);
    try {
      setOutboxActiveOwnerUid(actor);
      await upsertPatient({fullName:name,phone:'09000000000',fileNumber:'QA-32',medicalHistoryStatus:'needs_doctor_review'},{skipConfirmation:true});
      for(let i=0;i<30;i++){
        await new Promise(r=>setTimeout(r,200));
        if ((await idbReadSnapshot(actor))?.patients?.some(p=>p.fullName===name)){
          setMessage('ذخیره روی گوشی تأیید شد');
          return;
        }
      }
      throw Error();
    } catch {setMessage('ذخیره تأیید نشد. برنامه را دوباره باز کنید.');}
    finally {setBusy(false);}
  }
  return <>
    {ready && <div style={{display:'contents'}} ref={node=>{ if(node) node.inert=open; }}><Shell/></div>}
    {scanner && <LiveBarcodeScannerModal open title="آزمایش اسکن بارکد" subtitle="فقط خواندن بارکد • بدون تغییر موجودی"
      onClose={()=>setScanner(false)} onDetected={()=>setMessage('بارکد خوانده شد. انبار تغییری نکرد.')} />}
    <div role="dialog" aria-label="نسخه تمرینی" aria-modal={open&&!scanner} className="md-trial-panel" dir="rtl" style={{maxHeight:"86dvh",overflowY:"auto",display:open&&!scanner?'block':'none',position:'fixed',zIndex:2147483647,top:'50%',left:'50%',transform:'translate(-50%,-50%)',width:open?'min(92vw,360px)':'auto',background:'linear-gradient(130deg,#0f2445,#164572 58%,#076a70)',color:'#fff',padding:open?16:'3px 10px',borderRadius:26,fontSize:14,textAlign:'center',boxShadow:'0 5px 20px #0003'}}>
      {!open?null:<>
        <b>مینادنتال  •  نسخهٔ تمرینی ۳۵</b>
        <p style={{margin:'10px 0'}}>فقط اطلاعات ساختگی وارد کنید. این نسخه به مطب وصل نیست. پرداخت و برداشت انبار تأیید نمی‌شود.</p>
        <p role="status" data-testid="trial-status">{message || (ready ? found?'پروندهٔ تمرینی موجود است':'برای شروع، یک بیمار تمرینی بسازید.':'در حال خواندن حافظهٔ گوشی…')}</p>
        <div style={{display:'flex',justifyContent:'center',flexWrap:"wrap",gap:12,marginBottom:12,marginTop:10}}>
          {!found && <button data-testid="sample" disabled={!ready||busy} onClick={sample} style={{background:'#cbf6dc',padding:'10px',color:'#123e44',borderRadius:10}}>ساخت بیمار تمرینی</button>}
          <button disabled={!ready||busy} onClick={()=>setOpen(false)} style={{padding:'10px 16px',background:'white',color:'#07395a',borderRadius:14,fontWeight:850}}>ورود به برنامه</button>
        </div>
        <div style={{display:'flex',alignItems:'center',justifyContent:'space-evenly',borderBlock:'1px solid #ffffff35',padding:'8px 0'}}>
          <button style={{minHeight:40}} aria-pressed={touch} onClick={()=>{setHapticsEnabled(!touch);setTouch(!touch);if(!touch) triggerHaptic('selection')}}>لرزش لمس {touch?'روشن':'خاموش'}</button>
          <button disabled={!touch} style={{minHeight:40,opacity:touch?1:.5}} onClick={()=>triggerHaptic('success')}>آزمایش هپتیک</button>
        </div>
        <button data-testid="trial-camera" disabled={!ready||busy} onClick={()=>setScanner(true)} style={{padding:10,color:"#bcf7db"}}>آزمایش دوربین و بارکد</button>
      </>}
    </div>
  </>;
}
export function PhoneTrial({Shell}){
  React.useLayoutEffect(()=>{
    setDeviceCacheActor(actor);
    setOutboxActiveOwnerUid(actor);
    return ()=>{setDeviceCacheActor(null);setOutboxActiveOwnerUid(null)};
  },[]);
  return <ClinicProvider actorUid={actor}><Trial Shell={Shell}/></ClinicProvider>;
}
