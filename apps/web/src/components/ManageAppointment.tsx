import { useEffect, useState } from 'react';
import { localHour } from './BookingForm';

type Receipt={name:string;price:number;currency:string;duration:number;start:number;timezone:string;status:string;canChange:boolean};
const states:Record<string,string>={confirmed:'Confirmada',cancelled:'Cancelada',completed:'Completada',no_show:'Inasistencia'};
export default function ManageAppointment(){
  const [item,setItem]=useState<Receipt>();
  const [date,setDate]=useState('');
  const [slots,setSlots]=useState<number[]>([]);
  const [start,setStart]=useState(0);
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  async function action(kind:string,extra:object={}){
    setBusy(true);setMessage('');
    try{
      const r=await fetch('/api/customer/appointment/'+kind,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({token:location.hash.slice(1),...extra})});
      if(!r.ok)throw Error(r.status===409?'Ya no se puede hacer ese cambio. Revisa el turno y el plazo.':'No se pudo consultar la cita con este enlace.');
      const data=await r.json();
      if(kind==='availability'){setSlots(data.slots);setStart(0);if(!data.slots.length)setMessage('No hay turnos para esa fecha.');}
      else {setItem(data);setSlots([]);setDate('');}
    }catch(e){setMessage(e instanceof Error?e.message:'Error de conexión.');}
    finally{setBusy(false);}
  }
  useEffect(()=>{void action('access');},[]);
  return <><p role="status">{busy?'Consultando…':message}</p>{item && <><h2>{item.name}</h2>
    <p>{states[item.status]} · {new Intl.DateTimeFormat('es-MX',{timeZone:item.timezone,dateStyle:'full',timeStyle:'short'}).format(item.start)}</p>
    <p>{item.duration} min · {new Intl.NumberFormat('es-MX',{style:'currency',currency:item.currency}).format(item.price/100)}</p>
    {item.canChange && <fieldset disabled={busy}><label>Nueva fecha<input type="date" value={date} onChange={e=>{setDate(e.target.value);setSlots([]);setStart(0);}}/></label>
    <button disabled={!date} onClick={()=>action('availability',{date})}>Consultar horarios</button>
    {slots.length>0 && <><label>Nuevo horario<select value={start} onChange={e=>setStart(Number(e.target.value))}><option value={0}>Elegir hora</option>{slots.map(s=><option key={s} value={s}>{localHour(s,item.timezone)}</option>)}</select></label>
    <button disabled={!start} onClick={()=>action('reschedule',{start,date})}>Confirmar cambio</button></>}
    <button onClick={()=>{if(window.confirm('¿Cancelar esta cita?'))void action('cancel');}}>Cancelar cita</button></fieldset>}
    {!item.canChange && item.status==='confirmed' && <p>El plazo para cambios en línea terminó. Contacta con el negocio.</p>}</>}</>;
}
