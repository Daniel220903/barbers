import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import type { OwnerAgenda } from '@micrositios/shared';

type Data = {
  program: {required:number;description:string;days:number|null}|null;
  services:{id:string}[];
  visits:{id:string;customerId:string;name:string;service:string;occurred:number;timezone:string;booked:number;stamped:number}[];
  hasNext:boolean;
  rewards:{id:string;customerId:string;description:string;expires:number|null}[];
};
type Props = { agenda:OwnerAgenda; submit:(path:string,method:string,body:unknown)=>Promise<boolean> };

export default function OwnerLoyalty({agenda,submit}:Props) {
  const [data,setData]=useState<Data>();
  const [page,setPage]=useState(1);
  const delivery = useRef<HTMLDialogElement>(null);
  const [message,setMessage]=useState('');
  const [share,setShare]=useState<{url:string;image:string;label:string;code?:string}>();
  const [attendance,setAttendance]=useState<{url:string;image:string;code:string;cardUrl:string|null;customerId:string;hasAppointment:boolean}>();
  const [issuing,setIssuing]=useState(false);
  useEffect(()=>{ if (share && !delivery.current?.open) delivery.current?.showModal(); },[share]);
  useEffect(()=>{
    const controller=new AbortController();
    fetch('/api/owner/loyalty?page='+page,{signal:controller.signal}).then(async response=>{
      if(!response.ok) throw Error();
      setData(await response.json());
    }).catch(()=>{if(!controller.signal.aborted)setMessage('No se pudo cargar lealtad.');});
    return ()=>controller.abort();
  },[agenda,page]);
  async function issue(path:string,kind:'card'|'claim') {
    setShare(undefined);
    setMessage('');
    try {
      const response=await fetch('/api/owner/loyalty/'+path,{method:'POST'});
      if(!response.ok)throw Error();
      const {token,code}=await response.json();
      const url=location.origin+'/loyalty/#'+kind+'='+token;
      setShare({url,code,image:await QRCode.toDataURL(url),label:kind==='card'?'Nuevo acceso a la tarjeta':'QR de sello para visita registrada'});
    }catch{setMessage('No se pudo generar el enlace.');}
  }
  return <section>
    <h2>Lealtad</h2><p role="status">{message}</p>
    {data && <>
      <form onSubmit={event=>{
        event.preventDefault();
        const fields=new FormData(event.currentTarget);
        void submit('owner/loyalty/program','PUT',{required:Number(fields.get('required')),description:fields.get('description'),
          days:fields.get('days')?Number(fields.get('days')):null,services:fields.getAll('services')});
      }}>
        <h3>Programa</h3>
        <label>Sellos necesarios<input type="number" name="required" required min="1" max="100" defaultValue={data.program?.required??5}/></label>
        <label>Recompensa<input name="description" required maxLength={240} defaultValue={data.program?.description}/></label>
        <label>Días de vigencia (opcional)<input type="number" name="days" min="1" max="3650" defaultValue={data.program?.days??undefined}/></label>
        <fieldset><legend>Servicios que dan sello</legend>{agenda.services.filter(s=>s.active).map(s=>
          <label key={s.id}><span><input type="checkbox" name="services" value={s.id} defaultChecked={data.services.some(row=>row.id===s.id)}/> {s.name}</span></label>)}</fieldset>
        <button>Guardar programa</button>
      </form>
      <form onSubmit={async event=>{
        event.preventDefault();
        const fields = Object.fromEntries(new FormData(event.currentTarget));
        setIssuing(true);
        setMessage('');
        setAttendance(undefined);
        try {
          const response = await fetch('/api/owner/loyalty/attendance',{
            method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(fields),
          });
          const result = await response.json();
          if(!response.ok) {
            const errors:Record<string,string> = {
              ambiguous_appointment:'Hay varias citas posibles. Resuelve la cita correcta desde Agenda.',
              attendance_recent:'Esta atención ya se registró. Revisa la agenda o el historial de visitas.',
              invalid_phone:'Revisa el número de teléfono.',
            };
            throw Error(errors[result.error] || 'No se pudo generar el QR de atención.');
          }
          const url=location.origin+'/loyalty/#attendance='+result.token;
          setAttendance({url,code:result.code,image:await QRCode.toDataURL(url),
            cardUrl:result.card?location.origin+'/loyalty/#card='+result.card:null,
            customerId:result.customerId,hasAppointment:result.hasAppointment});
        } catch(error) {setMessage(error instanceof Error?error.message:'No se pudo generar el QR.');}
        finally {setIssuing(false);}
      }}>
        <h3>Generar QR de atención</h3>
        <label>Nombre<input name="name" required maxLength={120}/></label>
        <label>Teléfono verificado en persona<input name="phone" type="tel" required maxLength={32}/></label>
        <label>Servicio<select name="service" required>{agenda.services.filter(s=>s.active).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <button disabled={issuing}>{issuing?'Generando…':'Generar QR de atención'}</button>
      </form>
      {attendance && <section className="attendance-result" aria-labelledby="attendance-code-title">
        <div>
          <h3 id="attendance-code-title">QR de atención</h3>
          <p>Muéstrale el QR al cliente o díctale el código. Es de un solo uso y vence en 15 minutos.</p>
          <p>{attendance.hasAppointment?'La confirmación completa la cita.':'La confirmación registra la visita.'}</p>
        </div>
        <img src={attendance.image} alt="QR de atención de un solo uso" width="192" height="192"/>
        <p className="claim-code" aria-label={'Código '+attendance.code.split('').join(' ')}>{attendance.code}</p>
        <div className="attendance-links">
          <a href={attendance.url} target="_blank" rel="noreferrer">Abrir como cliente</a>
          <button className="secondary" type="button" onClick={()=>setAttendance(undefined)}>Ocultar QR</button>
        </div>
        {attendance.cardUrl && <aside className="card-delivery">
          <h4>Primera tarjeta del cliente</h4>
          <p>Entrega este enlace privado al cliente. Debe abrirlo en su celular antes de escanear el QR de atención.</p>
          <a href={attendance.cardUrl} target="_blank" rel="noreferrer">Abrir enlace privado de la tarjeta</a>
        </aside>}
      </section>}
      <section aria-labelledby="visit-history-title">
        <h3 id="visit-history-title">Historial de visitas</h3>
        {data.visits.length ? <div className="service-table-scroll visit-history" role="region" aria-labelledby="visit-history-title" tabIndex={0}>
          <table className="owner-service-table" aria-labelledby="visit-history-title">
            <thead><tr><th scope="col">Fecha</th><th scope="col">Cliente</th><th scope="col">Servicio</th>
              <th scope="col">Origen</th><th scope="col">Sello</th><th scope="col">Acciones</th></tr></thead>
            <tbody>{data.visits.map((visit,index)=>{
              const date=new Intl.DateTimeFormat('es-MX',{timeZone:visit.timezone,dateStyle:'medium',timeStyle:'short'});
              const firstVisit=data.visits.findIndex(row=>row.customerId===visit.customerId)===index;
              return <tr key={visit.id}>
                <td><time dateTime={new Date(visit.occurred).toISOString()}>{date.format(visit.occurred)}</time></td>
                <th scope="row">{visit.name}</th><td>{visit.service}</td>
                <td>{visit.booked?'Con cita':'Sin cita'}</td><td>{visit.stamped?'Otorgado':'Sin sello'}</td>
                <td><div className="visit-actions">
                  {!visit.stamped && <button className="secondary" type="button"
                    onClick={()=>void issue('visits/'+visit.id+'/qr','claim')}>Generar QR de sello</button>}
                  <button className="secondary" type="button" onClick={()=>{
                    if(window.confirm('¿Verificaste la identidad del cliente? Emitir una tarjeta invalida su enlace anterior.'))
                      void issue('customers/'+visit.customerId+'/card','card');
                  }}>Recuperar acceso</button>
                  {firstVisit && data.rewards.filter(reward=>reward.customerId===visit.customerId).map(reward=>
                    <button className="secondary" type="button" key={reward.id} onClick={()=>{
                      if(window.confirm('¿Confirmar el canje de «'+reward.description+'» para '+visit.name+'?'))
                        void submit('owner/loyalty/rewards/'+reward.id+'/redeem','POST',{});
                    }}>Canjear {reward.description}</button>)}
                </div></td>
              </tr>;
            })}</tbody>
          </table>
        </div> : <p>No hay visitas en esta página.</p>}
        {(page>1 || data.hasNext) && <nav className="visit-pagination" aria-label="Páginas del historial">
          <button className="secondary" type="button" disabled={page===1} onClick={()=>setPage(value=>value-1)}>Anterior</button>
          <span>Página {page}</span>
          <button className="secondary" type="button" disabled={!data.hasNext} onClick={()=>setPage(value=>value+1)}>Siguiente</button>
        </nav>}
      </section>
      {attendance && !attendance.cardUrl && !data.visits.some(visit=>visit.customerId===attendance.customerId) &&
        <details className="card-delivery">
          <summary>Ayuda con la tarjeta del cliente actual</summary>
          <p>Usa esta opción si el cliente perdió su enlace privado.</p>
          <button className="secondary" type="button" onClick={()=>{
            if(window.confirm('¿Verificaste la identidad del cliente? El enlace anterior dejará de funcionar.'))
              void issue('customers/'+attendance.customerId+'/card','card');
          }}>Recuperar acceso</button>
        </details>}
      <dialog ref={delivery} className="loyalty-delivery" aria-labelledby="loyalty-delivery-title" onClose={()=>setShare(undefined)}>
        {share && <>
          <h3 id="loyalty-delivery-title">{share.label}</h3>
          <img src={share.image} alt={share.label} width="192" height="192"/>
          {share.code && <p className="claim-code" aria-label={'Código '+share.code.split('').join(' ')}>{share.code}</p>}
          <p><a href={share.url} target="_blank" rel="noreferrer">Abrir enlace en otra pestaña</a></p>
          <button className="secondary" type="button" onClick={()=>delivery.current?.close()}>Cerrar</button>
        </>}
      </dialog>
    </>}
  </section>;
}






