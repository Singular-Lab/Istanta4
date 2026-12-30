import { QueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { HelmetServerState } from 'react-helmet-async';
import { createStaticHandler, createStaticRouter, StaticRouterProvider } from 'react-router-dom';
import type { RenderSito } from '../lib/sitoWeb/tipi';
import { AppProviders } from './app/AppProviders';
import routes from './router';
import { PaginaSito } from './sito/PaginaSito';
import { datiLoaderWebpliant, ID_LAYOUT_WEBPLIANT, ID_VOLANTINO_WEBPLIANT, type DatiWebpliantSsr } from './ssr/webpliant';
import { createAppStore } from './stores/store';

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

export async function renderWebpliant(dati: DatiWebpliantSsr) {
  const rotta = routes.find(route => route.id === ID_LAYOUT_WEBPLIANT);
  if (!rotta || rotta.index) throw new Error('Rotta pubblica WebPliant non disponibile');
  const loaderData = datiLoaderWebpliant(dati);
  const handler = createStaticHandler([{
    ...rotta,
    loader: () => loaderData[ID_LAYOUT_WEBPLIANT],
    children: rotta.children?.filter(route => route.id === ID_VOLANTINO_WEBPLIANT).map(route => ({
      ...route,
      loader: () => loaderData[ID_VOLANTINO_WEBPLIANT],
    })),
  }]);
  const context = await handler.query(new Request(new URL(dati.url, 'http://ssr.local')));
  if (context instanceof Response) throw new Error(`Rendering WebPliant rifiutato (${context.status})`);
  const router = createStaticRouter(handler.dataRoutes, context);
  const store = createAppStore();
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  queryClient.setQueryData(['config'], dati.config);
  const helmetContext: { helmet?: HelmetServerState } = {};
  try {
    const html = await rendiHtml(
      <AppProviders queryClient={queryClient} store={store} datiSsr={dati} helmetContext={helmetContext}>
        <StaticRouterProvider router={router} context={context} hydrate={false} />
      </AppProviders>
    );
    return { html, bootstrap: { dati, reduxState: store.getState() }, helmet: helmetContext.helmet };
  } finally {
    queryClient.clear();
  }
}

/**
 * Le pagine del sito delle offerte. Senza elementi attorno: src/sito/ingresso.tsx aggancia lo stesso
 * albero, e uno in piu' da una parte sola cambierebbe gli id generati da React.
 */
export const renderSito: RenderSito = async dati => ({ html: await rendiHtml(<PaginaSito dati={dati} />) });
