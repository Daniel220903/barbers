import { useEffect, useState, type SyntheticEvent } from 'react';

type Card = {name:string;cycle:{required:number;description:string;stamps:number}|null;
  rewards:{description:string;expires:number|null;redeemed:number|null}[]};
// Versiones anteriores guardaban el token en localStorage; se migra una vez a la cookie y se borra.
const legacyKey='loyalty-card';

async function cardRequest(action:string,body:object) {
  const response=await fetch('/api/customer/loyalty/'+action,{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),credentials:'same-origin',
  });
  if (!response.ok) throw Object.assign(Error(),{status:response.status});
  return response.json();
}

export default function LoyaltyCard() {
  const [card,setCard]=useState<Card>();
  const [qr,setQr]=useState('');
  const [attendance,setAttendance]=useState(false);
  const [code,setCode]=useState('');
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('Cargando tarjeta…');
  const refresh=async()=>setCard(await cardRequest('access',{}));
  useEffect(()=>{
    const params=new URLSearchParams(location.hash.slice(1));
    const link=params.get('card') || localStorage.getItem(legacyKey) || undefined;
    setAttendance(params.has('attendance'));
    setQr(params.get('attendance') || params.get('claim') || '');
    cardRequest('access',link?{token:link}:{}).then((data:Card)=>{
      localStorage.removeItem(legacyKey);
      // El token ya quedó en la cookie: se retira de la barra de direcciones y del historial.
      if(params.has('card')) {
        params.delete('card');
        history.replaceState(null,'',location.pathname+(params.size?'#'+params:''));
      }
      setCard(data);
      setMessage('');
    }).catch(()=>setMessage(link
      ? 'Abre un enlace de tarjeta vigente. Si perdiste el acceso, solicítalo al negocio.'
      : 'Abre el enlace privado que te entregó el negocio. Después escanea el QR o escribe el código del sello.'));
  },[]);
  async function claim() {
    setBusy(true);
    try {
      const result=await cardRequest(attendance?'attendance':'claim',{qr});
      setQr('');
      history.replaceState(null,'',location.pathname);
      const confirmation=attendance ? (result.stamped?'Visita registrada y sello agregado.':'Visita registrada.') : 'Sello agregado.';
      setMessage(confirmation);
      try {await refresh();} catch {setMessage(confirmation+' Recarga la tarjeta para ver tu progreso.');}
    } catch {
      setMessage('Este QR ya se usó, venció o no corresponde a tu tarjeta o a un servicio participante.');
    } finally {setBusy(false);}
  }
  async function submitCode(event:SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if(!/^\d{6}$/.test(code) || busy)return;
    setBusy(true);
    try {
      const result=await cardRequest('code',{code});
      setCode('');
      const confirmation=result.stamped ? (result.kind==='attendance'?'Visita registrada y sello agregado.':'Sello agregado.') : 'Visita registrada.';
      setMessage(confirmation);
      try {await refresh();} catch {setMessage(confirmation+' Recarga la tarjeta para ver tu progreso.');}
    } catch(error) {
      const status=(error as {status?:number}).status;
      setMessage(status===429 ? 'Demasiados intentos. Espera un minuto.' : 'El código es incorrecto, ya se usó o venció. Pide uno nuevo al negocio.');
    } finally {setBusy(false);}
  }
  return <>
    <p role="status">{message}</p>
    {card && <>
      <h2>{card.name}</h2>
      {card.cycle && <p>{card.cycle.stamps} de {card.cycle.required} sellos · {card.cycle.description}</p>}
      {qr && <button type="button" disabled={busy} onClick={()=>void claim()}>{attendance?'Confirmar atención':'Agregar sello a mi tarjeta'}</button>}
      {!qr && <form className="code-form" onSubmit={event=>void submitCode(event)}>
        <label>¿No puedes escanear el QR? Escribe el código de 6 dígitos
          <input inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required
            value={code} onChange={event=>setCode(event.target.value.replace(/\D/g,'').slice(0,6))}/></label>
        <button disabled={busy || code.length!==6}>Registrar visita</button>
      </form>}
      <h3>Recompensas</h3>
      {card.rewards.length===0 && <p>Todavía no tienes recompensas.</p>}
      <ul>{card.rewards.map((reward,index)=><li key={index}>{reward.description} · {reward.redeemed?'Canjeada':
        reward.expires && reward.expires<=Date.now()?'Vencida':'Disponible'}{reward.expires && !reward.redeemed &&
        ' · Vence '+new Intl.DateTimeFormat('es-MX',{dateStyle:'medium'}).format(reward.expires)}</li>)}</ul>
      <button type="button" onClick={()=>{
        void cardRequest('forget',{}).catch(()=>undefined);
        localStorage.removeItem(legacyKey);
        history.replaceState(null,'',location.pathname);
        setCard(undefined);setQr('');setMessage('Tarjeta olvidada en este navegador.');
      }}>Olvidar tarjeta en este navegador</button>
    </>}
  </>;
}
