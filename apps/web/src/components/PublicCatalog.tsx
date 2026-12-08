import { useEffect, useState } from 'react';
import { catalogSchema, type Catalog } from '@micrositios/shared';

import BookingForm from './BookingForm';

const days = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
function clock(minutes: number) {
  return [Math.floor(minutes / 60), minutes % 60].map(value => String(value).padStart(2, '0')).join(':');
}

type Props = {
  slug: string;
  street: string;
  neighborhood: string;

  directions: string;
  gallery?: { src: string; alt: string }[];
};

export default function PublicCatalog({ slug, street, neighborhood, directions, gallery }: Props) {
  const [catalog, setCatalog] = useState<Catalog>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setFailed(false);
      setCatalog(undefined);
      const response = await fetch('/api/public/' + encodeURIComponent(slug) + '/catalog', { signal: controller.signal });
      if (!response.ok) throw new Error('Catalog unavailable');
      const data = catalogSchema.parse(await response.json());
      if (!controller.signal.aborted) setCatalog(data);
    }
    load().catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [slug, attempt]);

  const price = catalog && new Intl.NumberFormat('es-MX', {
    style: 'currency', currency: catalog.currency, currencyDisplay: 'code',
  });

  return <>
    <section id="servicios" className="service-menu" aria-labelledby="services-title">
      <h2 id="services-title">Servicios</h2>
      {failed && <p role="status">No pudimos cargar el catálogo. <button type="button" onClick={() => setAttempt(value => value + 1)}>Reintentar</button></p>}
      {!failed && !catalog && <p role="status">Cargando catálogo…</p>}
      {catalog && (catalog.services.length ? <ul role="list">
        {catalog.services.map(service => <li key={service.id}>
          <strong>{service.name}</strong>
          <span>{service.durationMinutes} min</span>
          <span>{price?.format(service.priceMinor / 100)}</span>
        </li>)}
      </ul> : <p>Catálogo pendiente de confirmación.</p>)}
    </section>

    {!!gallery?.length && <section className="gallery" aria-label="Galería">
      {gallery.map(photo => <img key={photo.src} src={photo.src} alt={photo.alt} loading="lazy" decoding="async"/>)}
    </section>}

    <section id="reservar" className="reservation" aria-labelledby="reservation-title">
      <h2 id="reservation-title">Reservar cita</h2>
      {catalog?.bookingsEnabled && catalog.services.length > 0
        ? <BookingForm slug={slug} catalog={catalog}/>
        : <p>{failed ? 'La disponibilidad no se pudo cargar.' : catalog ? 'La reserva en línea aún no está disponible.' : 'Cargando información de reservas…'}</p>}
    </section>

    <div className="visit-grid">
      <section aria-labelledby="hours-title">
        <h2 id="hours-title"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg> Horario</h2>
        {catalog?.hours.length ? <dl>{days.map((day, i) => {
          const intervals = catalog.hours.filter(slot => slot.weekday === i + 1);
          return <div key={day}><dt>{day}</dt><dd>{intervals.map(slot => clock(slot.startMinute) + '–' + clock(slot.endMinute)).join(', ') || 'Cerrado'}</dd></div>;
        })}</dl> : <p>{failed ? 'Consulta el horario en la ficha de Google Maps.' : catalog ? 'Horario pendiente de confirmación.' : 'Cargando horario…'}</p>}
      </section>
      <section id="visita" aria-labelledby="location-title">
        <h2 id="location-title">Ubicación</h2>
        <address><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg><span>{street}<br/>{neighborhood}</span></address>
        <div className="location-links"><a className="action" href={directions}>Cómo llegar ↗</a></div>
      </section>
    </div>

    {catalog?.loyaltyEnabled && <section className="loyalty-note" aria-labelledby="loyalty-title">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h5"/></svg><div><h2 id="loyalty-title">Programa de lealtad</h2>
        <p>Pregunta por el programa en tu visita. La barbería te entrega el enlace privado de tu tarjeta.</p></div>
      <a href="/loyalty/">Consultar mi tarjeta</a>
    </section>}
  </>;
}

