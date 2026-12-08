import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import type { OwnerAgenda } from '@micrositios/shared';
import { newToken } from './BookingForm';

type Entry = { id:string; start:number; end:number; resource:string|null };
type Calendar = { date:string; timezone:string; blocks:Entry[]; appointments:(Entry & {
  customer:string; phone:string; service:string; status:string;
})[] };
type Props = { agenda:OwnerAgenda; submit:(path:string,method:string,body:unknown)=>Promise<boolean> };
const states: Record<string,string> = {confirmed:'Confirmada',completed:'Completada',cancelled:'Cancelada',no_show:'Inasistencia'};

const actions = [
  { id:'view', label:'Consultar citas' },
  { id:'book', label:'Agregar cita manualmente' },
] as const;

function agendaHour(instant:number, timezone:string) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: timezone, hour: 'numeric', minute: '2-digit', hour12: true,
  }).format(instant);
}

export default function DailyAgenda({agenda,submit}:Props) {
  const [action,setAction] = useState<(typeof actions)[number]['id']>('view');
  const [date,setDate] = useState('');
  const [calendar,setCalendar] = useState<Calendar>();
  const [error,setError] = useState('');
  const [service,setService] = useState('');
  const [resource,setResource] = useState('');
  const [options,setOptions] = useState<{slots:number[];version:number}>();
  const [revision,setRevision] = useState(0);
  const operation = useRef<{payload:string;token:string} | undefined>(undefined);
  useEffect(()=>{
    const controller = new AbortController();
    setOptions(undefined);
    setCalendar(undefined);
    setError('');
    fetch('/api/owner/appointments'+(date?'?date='+date:''),{signal:controller.signal}).then(async response=>{
      if (!response.ok) throw Error();
      const day:Calendar = await response.json();
      if (!controller.signal.aborted) setCalendar(day);
    }).catch(()=>{if(!controller.signal.aborted)setError('No se pudo cargar la agenda.');});
    return ()=>controller.abort();
  },[date,revision,agenda]);

  async function save(path:string,method:string,body:unknown) {
    const ok = await submit('owner/'+path,method,body);
    if (ok) setRevision(value=>value+1);
    return ok;
  }
  async function getSlots() {
    if (!calendar || !service) return;
    const query = new URLSearchParams({date:calendar.date,service});
    if (resource) query.set('resource',resource);
    setOptions(undefined);
    const response = await fetch('/api/owner/availability?'+query).catch(()=>null);
    if (response?.ok) setOptions(await response.json());
    else setError('No se pudo consultar la disponibilidad.');
  }
  async function book(event:SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!options) return;
    const fields = new FormData(event.currentTarget);
    const body = {service, resource:resource||undefined, start:Number(fields.get('start')), version:options.version,
      name:fields.get('name'), phone:fields.get('phone')};
    const payload = JSON.stringify(body);
    if (operation.current?.payload!==payload) operation.current={payload,token:newToken()};
    if (await save('appointments','POST',{...body,token:operation.current.token})) operation.current=undefined;
  }
  const resourceOptions = agenda.resources.map(item=><option key={item.id} value={item.id}>{item.name}</option>);
  return <section aria-labelledby="daily-title">
    <h2 id="daily-title">Agenda diaria</h2>
    <nav className="agenda-actions" aria-label="Acciones de la agenda">
      {actions.map(item=><button key={item.id} className="secondary" type="button"
        aria-pressed={action===item.id} onClick={()=>{setAction(item.id);setError('');}}>{item.label}</button>)}
    </nav>
    <label className="agenda-date">Fecha<input type="date" value={date || calendar?.date || ''} onChange={event=>setDate(event.target.value)}/></label>
    <p role="status">{error || (!calendar?'Cargando agenda…':'')}</p>
    {calendar && <>
      {action==='view' && <>
      {calendar.appointments.length===0 && <p>No hay citas para este día.</p>}
      {calendar.appointments.map(item=><article key={item.id}>
        <h3>{agendaHour(item.start,calendar.timezone)}–{agendaHour(item.end,calendar.timezone)} · {item.service}</h3>
        <p>{item.customer} · <a href={'tel:'+item.phone}>{item.phone}</a> · {item.resource} · {item.status==='confirmed' && new Intl.DateTimeFormat('en-CA',{timeZone:calendar.timezone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())>calendar.date ? 'Sin confirmar atención' : states[item.status]}</p>
        {item.status==='confirmed' && <details className="appointment-actions"><summary>Gestionar cita</summary><form onSubmit={event=>{
          event.preventDefault();
          const values=new FormData(event.currentTarget);
          void save('appointments/'+item.id,'PATCH',{status:values.get('status'),reason:String(values.get('reason')||'').trim()||undefined});
        }}>
          <label>Nuevo estado<select name="status" required><option value="">Elegir estado</option>
            {Date.now()>=item.start && <><option value="completed">Completada</option><option value="no_show">Inasistencia</option></>}
            <option value="cancelled">Cancelada</option>
          </select></label>
          <label>Motivo de cancelación<input name="reason" maxLength={240}/></label>
          <button>Actualizar cita</button>
        </form></details>}
      </article>)}
      </>}
      {action==='book' && <form onSubmit={book}>
        <h3>Agregar cita manualmente</h3>
        <label>Servicio<select value={service} onChange={event=>{setService(event.target.value);setOptions(undefined);}}>
          <option value="">Elegir servicio</option>{agenda.services.filter(item=>item.active).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        {agenda.mode==='resource' && <label>Barbero<select value={resource} onChange={event=>{setResource(event.target.value);setOptions(undefined);}}>
          <option value="">Cualquiera disponible</option>{resourceOptions}</select></label>}
        <button type="button" disabled={!service} onClick={()=>void getSlots()}>Consultar turnos</button>
        {options && (options.slots.length ? <>
          <label>Hora<select name="start" required>{options.slots.map(slot=><option key={slot} value={slot}>{agendaHour(slot,calendar.timezone)}</option>)}</select></label>
          <label>Nombre<input name="name" required maxLength={120}/></label>
          <label>Teléfono<input name="phone" type="tel" required maxLength={32}/></label>
          <button>Guardar cita</button>
        </> : <p>No hay turnos para esta selección.</p>)}
      </form>}
      {action==='view' && calendar.blocks.length>0 && <><h3>Bloqueos anteriores</h3>
      {calendar.blocks.map(block=><p key={block.id}>
        {agendaHour(block.start,calendar.timezone)}–{agendaHour(block.end,calendar.timezone)} · {block.resource||'Todo el negocio'}{' '}
        <button type="button" onClick={()=>void save('blocks/'+block.id,'DELETE',undefined)}>Quitar bloqueo</button>
      </p>)}</>}
    </>}
  </section>;
}




