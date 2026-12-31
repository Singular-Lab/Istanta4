import type { ReactNode } from 'react';
import type { RenderSito } from '../lib/sitoWeb/tipi';
import { PaginaSito } from './sito/PaginaSito';

/** L'HTML completo di un elemento, entro 10 secondi. Un errore di rendering arriva a chi chiama. */
async function rendiHtml(elemento: ReactNode): Promise<string> {
  const moduloBrowser: string = 'react-dom/server.browser';
  const { renderToReadableStream } = await import(moduloBrowser) as typeof import('react-dom/server');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(new Error('Tempo di rendering del volantino superato')), 10_000);
  try {
    let erroreRendering: unknown;
    const stream = await renderToReadableStream(elemento, {
      signal: controller.signal,
      onError(error) { erroreRendering = error; },
    });
    await stream.allReady;
    if (erroreRendering) throw erroreRendering;
    controller.signal.throwIfAborted();
    return await new Response(stream).text();
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Le pagine del sito delle offerte. Senza elementi attorno: src/sito/ingresso.tsx aggancia lo stesso
 * albero, e uno in piu' da una parte sola cambierebbe gli id generati da React.
 */
export const renderSito: RenderSito = async dati => ({ html: await rendiHtml(<PaginaSito dati={dati} />) });
