import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import BookingCalendar from './BookingCalendar';
import Turnstile from './Turnstile';
import type { Catalog } from '@micrositios/shared';

export function localHour(start:number,zone:string) {
  return new Intl.DateTimeFormat('es-MX',{timeZone:zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(start);
}
export function newToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');
}
function bookingDays(timezone: string) {
  const local = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
  const first = Date.parse(local + 'T00:00:00Z');
  const label = new Intl.DateTimeFormat('es-MX', { timeZone: 'UTC', dateStyle: 'full' });
  const weekday = new Intl.DateTimeFormat('es-MX', { timeZone: 'UTC', weekday: 'short' });
  return Array.from({length:7}, (_, i) => {
    const day = new Date(first + i * 86400000);
    return { value:day.toISOString().slice(0,10), label:label.format(day), weekday:i===0?'Hoy':weekday.format(day), number:day.getUTCDate() };
  });
}
type Options = {slots:number[];resources:{id:string;name:string}[];timezone:string;version:number};
export default function BookingForm({slug,catalog}:{slug:string;catalog:Catalog}) {
  const [service,setService]=useState(catalog.services[0].id);
  const [date,setDate]=useState('');
  const [calendarOpen,setCalendarOpen]=useState(false);
  const days=bookingDays(catalog.timezone);
  function chooseDate(value:string) { setStart(0);setDate(value);setMessage(''); }
  const [resource,setResource]=useState('');
  const [start,setStart]=useState(0);
  const [options,setOptions]=useState<Options>();
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [refresh,setRefresh]=useState(0);
  const [link,setLink]=useState('');
  const [captcha,setCaptcha]=useState('');
  const [captchaRound,setCaptchaRound]=useState(0);
  const siteKey=catalog.turnstileSiteKey;
  const token=useRef<{payload:string;value:string} | null>(null);
  const endpoint='/api/public/'+encodeURIComponent(slug);
  const selected=catalog.services.find(s=>s.id===service)!;
  useEffect(()=>{
    const abort=new AbortController();
    setStart(0);setOptions(undefined);
    if(!date) return;
    const params=new URLSearchParams({service,date});
    if(resource) params.set('resource',resource);
    fetch(endpoint+'/availability?'+params,{signal:abort.signal}).then(async r=>{
      if(!r.ok) throw Error();
      const data:Options=await r.json();
      if(!abort.signal.aborted) setOptions(data);
    }).catch(()=>{if(!abort.signal.aborted)setMessage('No se pudo consultar la disponibilidad.');});
    return ()=>abort.abort();
  },[endpoint,date,service,resource,refresh]);
  async function confirm(e:SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if(!options || !options.slots.includes(start) || busy || (siteKey && !captcha))return;
    const fields=new FormData(e.currentTarget);
    const payload={service,resource:resource || undefined,start,version:selected.version,name:fields.get('name'),phone:fields.get('phone')};
    const signature=JSON.stringify(payload);
    if(token.current?.payload!==signature)token.current={payload:signature,value:newToken()};
    const secret=token.current.value;
    setBusy(true);setMessage('');
    try {
      const r=await fetch(endpoint+'/appointments',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,token:secret,turnstile:captcha || undefined})});
      if(r.status===409){setRefresh(n=>n+1);setMessage('El turno o el servicio cambió. Revisa los horarios y, si cambió el precio, recarga el catálogo.');return;}
      if(r.status===403){setMessage('No pudimos verificar que la reserva la haces tú. Intenta de nuevo.');return;}
      if(r.status===429){setMessage('Demasiados intentos. Espera un minuto y vuelve a intentarlo.');return;}
      if(r.status===400){setMessage('Revisa tu nombre y teléfono. Para números fuera de México incluye el prefijo internacional.');return;}
      if(!r.ok || !(await r.json()).confirmed)throw Error();
      setLink('/appointment/#'+secret);
    }catch{setMessage('No pudimos verificar la confirmación. Vuelve a enviar los mismos datos para recuperar el resultado.');}
    finally{setBusy(false);setCaptchaRound(n=>n+1);}
  }
  if(link)return <section><h3>Cita confirmada</h3><p>{selected.name} · {date} · {localHour(start,options!.timezone)}</p>
    <a href={link}>Abrir mi enlace privado de cita</a><p>Guarda este enlace para consultar, cancelar o cambiar tu cita.</p></section>;
  return <form onSubmit={confirm}>
    <fieldset disabled={busy}>
      <div className="date-picker" role="group" aria-labelledby="booking-date-label">
        <div className="date-heading"><strong id="booking-date-label">Fecha</strong>
          <button type="button" className="date-more" aria-expanded={calendarOpen}
            onClick={()=>setCalendarOpen(open=>!open)}>{calendarOpen ? 'Volver a próximos días' : 'Elegir otra fecha'}</button></div>
        {calendarOpen ? <BookingCalendar today={days[0].value} selected={date} choose={chooseDate}/> : <div className="date-options">
          {days.map(day=><button type="button" key={day.value} className="date-option"
            aria-label={day.label} aria-pressed={date===day.value}
            onClick={()=>{chooseDate(day.value);setCalendarOpen(false);}}>
            <span>{day.weekday}</span><strong>{day.number}</strong>
          </button>)}
        </div>}
        {date && <p className="chosen-date">{new Intl.DateTimeFormat('es-MX', {timeZone:'UTC',dateStyle:'full'}).format(new Date(date+'T00:00:00Z'))}</p>}
      </div>
      <div className="booking-row">
        <label>Servicio<select value={service} onChange={e=>{setStart(0);setResource('');setService(e.target.value);}}>
          {catalog.services.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
        </select></label>
        <label>Hora<select required disabled={!options?.slots.length} value={start || ''} onChange={e=>setStart(Number(e.target.value))}>
          <option value="">{date ? 'Selecciona una hora' : 'Elige una fecha primero'}</option>
          {options?.slots.map(t=><option key={t} value={t}>{localHour(t,options.timezone)}</option>)}
        </select></label>
      </div>
      {!!options?.resources.length && <label>Barbero<select value={resource} onChange={e=>{setStart(0);setResource(e.target.value);}}>
        <option value="">Cualquiera disponible</option>{options.resources.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}
      </select></label>}
      <div className="booking-row booking-contact">
        <label>Nombre<input required name="name" placeholder="Tu nombre" autoComplete="name" maxLength={120}/></label>
        <label>Teléfono<input type="tel" name="phone" placeholder="Tu teléfono" autoComplete="tel" required maxLength={32}/></label>
      </div>
      <p className="booking-status" role="status">{message || (date && !options ? 'Consultando horarios…' : options && !options.slots.length ? 'No hay turnos disponibles para esta selección.' : '')}</p>
      {siteKey && <Turnstile siteKey={siteKey} generation={captchaRound} onToken={setCaptcha}/>}
      <button className="booking-submit" disabled={!start || busy || (!!siteKey && !captcha)}>{busy ? 'Confirmando…' : siteKey && !captcha ? 'Verificando…' : 'Reservar cita'}</button>
    </fieldset>
  </form>;
}



