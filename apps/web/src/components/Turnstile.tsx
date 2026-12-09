import { useEffect, useRef } from 'react';

type TurnstileApi = {
  render: (element: HTMLElement, options: Record<string, unknown>) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
};
declare global { interface Window { turnstile?: TurnstileApi } }

const source = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let loading: Promise<TurnstileApi> | undefined;
function loadTurnstile() {
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = source;
    script.async = true;
    script.onload = () => window.turnstile ? resolve(window.turnstile) : reject(Error('turnstile'));
    script.onerror = () => { loading = undefined; reject(Error('turnstile')); };
    document.head.append(script);
  });
  return loading;
}

// Verificación anti-bots de Cloudflare. Solo pide interacción cuando sospecha de la visita.
// `generation` cambia para pedir un token nuevo: cada token sirve para una sola reserva.
export default function Turnstile({ siteKey, generation, onToken }: { siteKey: string; generation: number; onToken: (token: string) => void }) {
  const container = useRef<HTMLDivElement>(null);
  const callback = useRef(onToken);
  callback.current = onToken;
  useEffect(() => {
    let widget: string | undefined;
    let api: TurnstileApi | undefined;
    let cancelled = false;
    callback.current('');
    loadTurnstile().then(loaded => {
      if (cancelled || !container.current) return;
      api = loaded;
      widget = loaded.render(container.current, {
        sitekey: siteKey, language: 'es', appearance: 'interaction-only',
        callback: (token: string) => callback.current(token),
        'expired-callback': () => callback.current(''),
        'error-callback': () => callback.current(''),
      });
    }).catch(() => callback.current(''));
    return () => { cancelled = true; if (api && widget) api.remove(widget); };
  }, [siteKey, generation]);
  return <div ref={container} className="turnstile" />;
}
