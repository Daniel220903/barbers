import { useEffect, useState } from 'react';
import { healthPath, healthSchema } from '@micrositios/shared';

export default function HealthStatus() {
  const [message, setMessage] = useState('Comprobando la conexión…');
  useEffect(() => {
    const controller = new AbortController();
    async function check() {
      try {
        const response = await fetch(healthPath, { signal: controller.signal });
        const health = healthSchema.parse(await response.json());
        setMessage(response.ok && health.ok ? 'API y base de datos disponibles.' : 'Servicio no disponible.');
      } catch {
        if (!controller.signal.aborted) setMessage('No se pudo comprobar la conexión.');
      }
    }
    void check();
    return () => controller.abort();
  }, []);
  return <p role="status">{message}</p>;
}
