import { useState, type SyntheticEvent } from 'react';
import { serviceInputSchema, type OwnerService } from '@micrositios/shared';

type Props = {
  services: OwnerService[];
  currency: string;
  submit: (path: string, method: string, body: unknown) => Promise<boolean>;
};

function ServiceForm({ service, currency, submit, close }: Omit<Props,'services'> & {
  service?: OwnerService;
  close: () => void;
}) {
  const [id] = useState(() => service?.id ?? crypto.randomUUID());
  const [error, setError] = useState('');
  async function save(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const price = String(fields.get('price')).trim().replace(',', '.');
    const [whole, fraction = ''] = price.split('.');
    const parsed = serviceInputSchema.safeParse({
      name: fields.get('name'), durationMinutes: Number(fields.get('duration')),
      priceMinor: Number(whole + fraction.padEnd(2, '0')), active: fields.has('active'),
    });
    if (!/^\d+(\.\d{1,2})?$/.test(price) || !parsed.success) {
      setError('Introduce un nombre, un precio con hasta dos decimales y una duración en minutos enteros.');
      return;
    }
    setError('');
    const saved = service
      ? await submit('owner/services/' + encodeURIComponent(id), 'PATCH', { ...parsed.data, version: service.version })
      : await submit('owner/services', 'POST', { ...parsed.data, id });
    if (saved) close();
  }
  return <form onSubmit={save}>
    <h3>{service ? 'Editar servicio' : 'Nuevo servicio'}</h3>
    <label>Nombre<input name="name" required maxLength={160} defaultValue={service?.name}/></label>
    <label>Precio ({currency})<input name="price" required inputMode="decimal" placeholder="150.00"
      defaultValue={service && (service.priceMinor / 100).toFixed(2)}/></label>
    <label>Duración en minutos<input name="duration" type="number" required min="1" step="1" defaultValue={service?.durationMinutes}/></label>
    <label><span><input name="active" type="checkbox" defaultChecked={service?.active ?? true}/> Visible en el micrositio</span></label>
    {error && <p role="alert">{error}</p>}
    <button>Guardar servicio</button><button type="button" onClick={close}>Cancelar</button>
  </form>;
}

export default function ServiceCatalog({ services, currency, submit }: Props) {
  const [editing, setEditing] = useState<string | null>(null);
  const selected = services.find(service => service.id === editing);
  const price = new Intl.NumberFormat('es-MX', { style: 'currency', currency, currencyDisplay: 'code' });
  return <section aria-labelledby="service-title">
    <h2 id="service-title">Catálogo de servicios</h2>
    {services.length > 0 ? <div className="service-table-scroll" role="region" aria-labelledby="service-title" tabIndex={0}>
      <table className="owner-service-table" aria-labelledby="service-title">
        <thead><tr>
          <th scope="col">Servicio</th><th scope="col">Precio</th><th scope="col">Duración</th>
          <th scope="col">Estado</th><th scope="col">Acciones</th>
        </tr></thead>
        <tbody>{services.map(service => <tr key={service.id}>
          <th scope="row">{service.name}</th>
          <td>{price.format(service.priceMinor / 100)}</td>
          <td>{service.durationMinutes} min</td>
          <td><span className={service.active ? 'service-state published' : 'service-state'}>{service.active ? 'Publicado' : 'Inactivo'}</span></td>
          <td><button className="secondary" type="button" aria-label={'Editar ' + service.name} onClick={() => setEditing(service.id)}>Editar</button></td>
        </tr>)}</tbody>
      </table>
    </div> : <p>Todavía no hay servicios.</p>}
    {editing === null ? <button type="button" onClick={() => setEditing('new')}>Agregar servicio</button> :
      <ServiceForm key={editing + ':' + (selected?.version ?? 0)} service={selected} currency={currency} submit={submit} close={() => setEditing(null)}/>}
  </section>;
}

