import { useEffect, useState, type SyntheticEvent } from 'react';
import { ownerAgendaSchema, type OwnerAgenda } from '@micrositios/shared';

import OwnerLoyalty from './OwnerLoyalty';
import DailyAgenda from './DailyAgenda';
import ServiceCatalog from './ServiceCatalog';

const days = ['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'];
const messages: Record<string,string> = {
  invalid_transition: 'Esta cita ya no admite ese cambio.',
  reason_required: 'Indica el motivo de cancelación.',
  slot_changed: 'El turno cambió. Consulta la disponibilidad de nuevo.',
  invalid_phone: 'Revisa el teléfono del cliente.',
  invalid_loyalty: 'Revisa la configuración o el estado de la visita o recompensa.',
  invalid_service: 'Revisa el nombre, el precio y la duración.',
  service_changed: 'El catálogo cambió. Revisa la versión actual antes de guardar.',
  invalid: 'Revisa los intervalos. Deben estar ordenados y sin traslapes.',
  schedule_changed: 'La agenda cambió. Revisa los datos actuales y vuelve a guardar.',
  conflicting_appointments: 'El cambio afecta citas confirmadas. Resuélvelas antes de guardar.',
};
function CapacityEditor({ agenda, save }: { agenda: OwnerAgenda; save: (body: unknown) => void }) {
  const [mode,setMode] = useState(agenda.mode);
  return <form onSubmit={e => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    save({ version: agenda.version, mode, ...(mode === 'pooled' ? { count: Number(data.get('count')) } : {}) });
  }}>
    <label>Capacidad de la agenda<select value={mode} onChange={e => setMode(e.target.value as OwnerAgenda['mode'])}>
      <option value="single">Una cita a la vez en todo el negocio</option>
      <option value="resource">Una cita a la vez por barbero</option>
      <option value="pooled">Por cantidad de barberos en turno</option>
    </select></label>
    {mode === 'pooled' && <label>Barberos que trabajan simultáneamente
      <input type="number" name="count" min="1" step="1" required defaultValue={agenda.count ?? 2}/>
      <small>Esta cantidad se aplica durante todo el horario general.</small>
    </label>}
    <button>Guardar capacidad</button>
  </form>;
}
type TimeRange = { start: number; end: number };

function WeeklyTime({ label, value, change, canEndAtMidnight=false }: {
  label:string; value:number; change:(value:number)=>void; canEndAtMidnight?:boolean;
}) {
  const hour = Math.floor(value / 60);
  const minute = value % 60;
  return <fieldset className="agenda-time">
    <legend>{label}</legend>
    <label>Hora<select value={hour} onChange={event=>{
      const next = Number(event.target.value);
      change(next * 60 + (next===24 ? 0 : minute));
    }}>
      {Array.from({length:24},(_, i)=><option key={i} value={i}>{i % 12 || 12} {i < 12 ? 'AM' : 'PM'}</option>)}
      {canEndAtMidnight && <option value={24}>12 AM del día siguiente</option>}
    </select></label>
    <label>Minutos<select value={minute} disabled={hour===24}
      onChange={event=>change(hour * 60 + Number(event.target.value))}>
      {Array.from({length:60},(_, i)=><option key={i} value={i}>{String(i).padStart(2,'0')}</option>)}
    </select></label>
  </fieldset>;
}

function DayEditor({ agenda, save }: { agenda: OwnerAgenda; save: (path:string, method:string, body:unknown) => void }) {
  const [resource,setResource] = useState('');
  const [day,setDay] = useState(1);
  const [kind,setKind] = useState('closed');
  const [opening,setOpening] = useState<TimeRange>({start:540,end:1080});
  const [breaks,setBreaks] = useState<TimeRange[]>([]);
  const [error,setError] = useState('');
  useEffect(() => {
    const hours = agenda.hours.filter(row => row.day === day && row.resource === (resource || null));
    const inherits = resource && !agenda.overrides.some(row => row.resource === resource && row.day === day);
    setKind(inherits ? 'inherit' : hours.length ? 'custom' : 'closed');
    setOpening(hours.length ? {start:hours[0].start,end:hours[hours.length-1].end} : {start:540,end:1080});
    setBreaks(hours.slice(1).flatMap((slot,index)=>hours[index].end<slot.start ? [{start:hours[index].end,end:slot.start}] : []));
    setError('');
  },[resource,day,agenda]);

  function addBreak() {
    const last = breaks[breaks.length-1]?.end ?? opening.start;
    const start = Math.floor((last+opening.end)/2);
    if (opening.end-last<3) { setError('Amplía el horario para agregar otro descanso.');return; }
    setBreaks([...breaks,{start,end:Math.min(start+60,opening.end-1)}]);
    setError('');
  }

  return <form onSubmit={event => {
    event.preventDefault();
    const intervals:TimeRange[] = [];
    if(kind==='custom') {
      let cursor=opening.start;
      for(const pause of breaks){
        if(pause.start<=cursor || pause.end<=pause.start || pause.end>=opening.end){
          setError('Los descansos deben quedar dentro del horario y en orden, con tiempo de atención entre ellos.');
          return;
        }
        intervals.push({start:cursor,end:pause.start});
        cursor=pause.end;
      }
      if(cursor>=opening.end){setError('El cierre debe ser posterior a la apertura.');return;}
      intervals.push({start:cursor,end:opening.end});
    }
    setError('');
    save('day','PUT',{version:agenda.version,resource:resource||null,day,inherit:kind==='inherit',intervals});
  }}>
    <h3>Horarios semanales</h3>
    {agenda.mode!=='pooled' && <label>Agenda<select value={resource} onChange={e=>setResource(e.target.value)}>
      <option value="">Horario general del negocio</option>{agenda.resources.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}
    </select></label>}
    <label>Día<select value={day} onChange={e=>setDay(Number(e.target.value))}>{days.map((d,i)=><option key={d} value={i+1}>{d}</option>)}</select></label>
    <label>Disponibilidad<select value={kind} onChange={e=>{setKind(e.target.value);setError('');}}>
      {resource && <option value="inherit">Usar horario general</option>}
      <option value="closed">Cerrado</option><option value="custom">Abierto</option>
    </select></label>
    {kind==='custom' && <>
      <div className="agenda-time-range">
        <WeeklyTime label="Apertura" value={opening.start} change={start=>setOpening({...opening,start})}/>
        <WeeklyTime label="Cierre" value={opening.end} canEndAtMidnight change={end=>setOpening({...opening,end})}/>
      </div>
      {breaks.map((pause,index)=><div className="weekly-break" key={index}>
        <div className="agenda-time-range">
          <WeeklyTime label="Inicio del descanso" value={pause.start} change={start=>setBreaks(breaks.map((item,i)=>i===index?{...item,start}:item))}/>
          <WeeklyTime label="Fin del descanso" value={pause.end} change={end=>setBreaks(breaks.map((item,i)=>i===index?{...item,end}:item))}/>
        </div>
        <button className="secondary" type="button" onClick={()=>{setBreaks(breaks.filter((_,i)=>i!==index));setError('');}}>Quitar descanso</button>
      </div>)}
      <button className="secondary" type="button" disabled={breaks.length>=23} onClick={addBreak}>Agregar descanso</button>
    </>}
    {error && <p role="alert">{error}</p>}
    <button>Guardar horario</button>
  </form>;
}
const sections = [
  { id: 'agenda', label: 'Agenda' },
  { id: 'services', label: 'Servicios' },
  { id: 'loyalty', label: 'Lealtad' },
  { id: 'settings', label: 'Configuración' },
] as const;

export default function OwnerPanel() {
  const [section, setSection] = useState<(typeof sections)[number]['id']>('agenda');
  const [agenda,setAgenda]=useState<OwnerAgenda | null>();
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  async function refresh() {
    const r=await fetch('/api/owner/agenda',{cache:'no-store'});
    if(r.status===401){setAgenda(null);setSection('agenda');return;}
    if(!r.ok) throw Error('No se pudo abrir la agenda.');
    setAgenda(ownerAgendaSchema.parse(await r.json()));
  }
  useEffect(()=>{refresh().catch(()=>setMessage('No se pudo abrir el panel. Recarga la página.'));},[]);
  async function submit(path:string,method:string,body:unknown) {
    setBusy(true);setMessage('');
    try {
      const r=await fetch('/api/'+path,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
      if(!r.ok){
        if(r.status===401 && path.startsWith('owner/')) setAgenda(null);
        if(r.status===409) await refresh();
        const data=await r.json().catch(()=>({}));
        throw Error(messages[data.error] || (path.includes('sign-in')?'No se pudo iniciar sesión. Comprueba tus credenciales.':'No se pudo guardar el cambio.'));
      }
      await refresh();if(path.startsWith('owner/')) setMessage('Cambio guardado.');
      return true;
    }catch(error){setMessage(error instanceof Error?error.message:'No se pudo conectar.');return false;}
    finally{setBusy(false);}
  }
  function fields(e:SyntheticEvent<HTMLFormElement>){e.preventDefault();return Object.fromEntries(new FormData(e.currentTarget));}
  if (!agenda) return <div className="login-shell">
    <section className="login-card" aria-labelledby="login-title">
      <h1 id="login-title">Acceso del propietario</h1>
      {agenda===null && <form onSubmit={e=>submit('auth/sign-in/email','POST',fields(e))}>
        <fieldset disabled={busy}>
          <label>Correo<input autoComplete="username" required name="email" type="email"/></label>
          <label>Contraseña<input autoComplete="current-password" required name="password" type="password"/></label>
          <button>{busy ? 'Entrando…' : 'Entrar'}</button>
        </fieldset>
      </form>}
      <p className="panel-status" role="status">{message || (agenda===undefined?'Cargando…':'')}</p>
    </section>
  </div>;

  return <div className="dashboard">
    <header className="dashboard-header">
      <div><p>Panel del propietario</p><h1>{agenda.name}</h1></div>
      <button className="secondary" type="button" disabled={busy} onClick={()=>submit('auth/sign-out','POST',{})}>Cerrar sesión</button>
    </header>
    <div className="dashboard-layout">
      <nav className="dashboard-nav" aria-label="Secciones del panel">
        {sections.map(item=><button key={item.id} type="button" aria-pressed={section===item.id}
          aria-controls={'panel-'+item.id} onClick={()=>setSection(item.id)}>{item.label}</button>)}
      </nav>
      <div className="dashboard-content">
        <p className="panel-status" role="status">{message}</p>
        <fieldset className="dashboard-workspace" disabled={busy} aria-label="Administración del negocio">
          <div id="panel-agenda" hidden={section!=='agenda'}><DailyAgenda agenda={agenda} submit={submit}/></div>
          <div id="panel-services" hidden={section!=='services'}>
            <ServiceCatalog services={agenda.services} currency={agenda.currency} submit={submit}/>
          </div>
          <div id="panel-loyalty" hidden={section!=='loyalty'}><OwnerLoyalty agenda={agenda} submit={submit}/></div>
          <section id="panel-settings" hidden={section!=='settings'}>
            <h2>Configuración</h2>
            <CapacityEditor key={agenda.version} agenda={agenda} save={body=>submit('owner/mode','PUT',body)}/>
            {agenda.mode!=='pooled' && <form onSubmit={e=>submit('owner/barbers','POST',fields(e))}>
              <h3>Barberos</h3>
              <label>Nombre del barbero<input name="name" required maxLength={100}/></label>
              <button>Agregar barbero</button>
            </form>}
            <DayEditor key={agenda.mode} agenda={agenda} save={(path,method,body)=>submit('owner/'+path,method,body)}/>
          </section>
        </fieldset>
      </div>
    </div>
  </div>;
}

