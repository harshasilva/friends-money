'use client';

import { useEffect, useRef } from 'react';

export default function LegacyApp({ markup }) {
  const booted = useRef(false);

  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    const script = document.createElement('script');
    script.src = '/app.js?v=30';
    script.async = true;
    script.onload = () => {
      if (typeof window.init === 'function') window.init();
    };
    document.body.appendChild(script);
    return () => script.remove();
  }, []);

  return <div id="friendspay-legacy-root" dangerouslySetInnerHTML={{ __html: markup }} />;
}
