import { useEffect, useState } from 'react';

type Card = {name:string;cycle:{required:number;description:string;stamps:number}|null;
  rewards:{description:string;expires:number|null;redeemed:number|null}[]};
const storageKey='loyalty-card';

async function cardRequest(action:string,body:object) {
  const response=await fetch('/api/customer/loyalty/'+action,{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
  });
  if (!response.ok) throw Error();
  return response.json();
}

export default function LoyaltyCard() {
  const [card,setCard]=useState<Card>();
  const [token,setToken]=useState('');
  const [qr,setQr]=useState('');
  const [attendance,setAttendance]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('Cargando tarjeta…');
  useEffect(()=>{
    const params=new URLSearchParams(location.hash.slice(1));
    const saved=params.get('card') || localStorage.getItem(storageKey) || '';
    setAttendance(params.has('attendance'));
    setQr(params.get('attendance') || params.get('claim') || '');
    if(!saved){setMessage('Abre el enlace privado que te entregó el negocio. Después vuelve a escanear el QR del sello.');return;}
    cardRequest('access',{token:saved}).then((data:Card)=>{
      localStorage.setItem(storageKey,saved);
      setCard(data);
      setToken(saved);
      setMessage('');
    }).catch(()=>setMessage('Abre un enlace de tarjeta vigente. Si perdiste el acceso, solicítalo al negocio.'));
  },[]);
  async function claim() {
    setBusy(true);
    try {
      const result=await cardRequest(attendance?'attendance':'claim',{token,qr});
      const confirmation=attendance ? (result.stamped?'Visita registrada y sello agregado.':'Visita registrada.') : 'Sello agregado.';
      setQr('');
      history.replaceState(null,'',location.pathname);
      setMessage(confirmation);
      try {setCard(await cardRequest('access',{token}));}
      catch {setMessage(confirmation+' Recarga la tarjeta para ver tu progreso.');}
    } catch {
      setMessage('Este QR ya se usó, venció o no corresponde a tu tarjeta o a un servicio participante.');
    } finally {setBusy(false);}
  }
  return <>
    <p role="status">{message}</p>
    {card && <>
      <h2>{card.name}</h2>
      {card.cycle && <p>{card.cycle.stamps} de {card.cycle.required} sellos · {card.cycle.description}</p>}
      {qr && <button type="button" disabled={busy} onClick={()=>void claim()}>{attendance?'Confirmar atención':'Agregar sello a mi tarjeta'}</button>}
      <h3>Recompensas</h3>
      {card.rewards.length===0 && <p>Todavía no tienes recompensas.</p>}
      <ul>{card.rewards.map((reward,index)=><li key={index}>{reward.description} · {reward.redeemed?'Canjeada':
        reward.expires && reward.expires<=Date.now()?'Vencida':'Disponible'}{reward.expires && !reward.redeemed &&
        ' · Vence '+new Intl.DateTimeFormat('es-MX',{dateStyle:'medium'}).format(reward.expires)}</li>)}</ul>
      <button type="button" onClick={()=>{
        localStorage.removeItem(storageKey);
        history.replaceState(null,'',location.pathname);
        setCard(undefined);setToken('');setQr('');setMessage('Tarjeta olvidada en este navegador.');
      }}>Olvidar tarjeta en este navegador</button>
    </>}
  </>;
}

