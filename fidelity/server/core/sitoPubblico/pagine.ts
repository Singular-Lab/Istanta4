import type { Request, Response } from 'express';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { HttpStatusCode } from '../../../lib/enums';
import {
  indirizzoAssoluto, leggiPercorsoSito, percorsoImmaginePagina, type PercorsoSito, percorsoUnico, testoGiorno, testoPeriodo,
} from '../../../lib/sitoWeb/percorsi';
import {
  type DatiPagina, ID_DATI_SITO, ID_RADICE_SITO, type OffertaInPagina, type PaginaVolantino, type RenderSito,
} from '../../../lib/sitoWeb/tipi';
import { validitaOfferta } from '../../../lib/sitoWeb/offerte';
import { serializzaDatiSsr } from '../../../src/ssr/serializza';
import { log } from '../logger';
import { creaLimitePagineSito } from '../middleware/rateLimiter';
import { sitoInLinea } from '../services/sitoWeb/interruttore';
import { paginaEssenziale } from './allestimento';
import {
  leggiSito, paginaDelNegozio, paginaInArrivo, paginaNonTrovata, paginaPrivacy, paginaPubblica, paginaScelta, type SitoLetto,
} from './datiSito';

/**
 * Le pagine HTML del sito delle offerte. L'ETag lo mette Express sul corpo: con le stesse offerte il
 * browser riceve un 304. Gli indirizzi per chi sta fuori (canonical, og, JSON-LD) nascono solo da quello
 * confermato nelle impostazioni, mai dalla richiesta: senza conferma non ci sono.
 */
export interface OpzioniSitoPubblico {
  /** dist/client: il manifest dice lo script e i css del sito. */
  cartellaClient: string;
  /** renderSito di dist/ssr. */
  render: RenderSito;
}

/** Il browser richiede ogni volta, e con l'ETag riceve un 304. Privata: a chi ha una sessione aperta la risposta porta il suo cookie. */
export const CACHE = 'private, no-cache';

const testoHtml = (testo: string): string => testo.replace(/[&<>"']/g, carattere => `&#${carattere.charCodeAt(0)};`);

/** Una pagina che non passa dal rendering: per il limite superato e per gli errori. */
export function inviaMessaggio(res: Response, messaggio: string): void {
  res.setHeader('Cache-Control', 'no-store');
  res.type('html').send(`<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><link rel="icon" href="data:,"><title>${messaggio}</title></head><body><main><h1>${messaggio}</h1></main></body></html>`);
}

/** Il limite per IP delle pagine: anche per il vecchio indirizzo, che qui rimanda. */
export const limitePagineSito = creaLimitePagineSito((_req, res) => inviaMessaggio(res, 'Troppe richieste. Riprova fra un minuto.'));

// ─── HTML gia' reso ─────────────────────────────────────────────────

/** Le ultime pagine rese, per contenuto: un volantino grande costa decine di millisecondi di calcolo, e i kit aspetterebbero. */
const PAGINE_IN_MEMORIA = 20;

/**
 * Il rendering con memoria: gli stessi dati danno lo stesso HTML. `contenuto` sono i dati gia' scritti per la
 * pagina. I punti vendita sono centinaia, ognuno con una pagina sua: stanno a parte e non fanno uscire quelle di tutti.
 */
export function conMemoria(render: RenderSito): (dati: DatiPagina, contenuto: string) => Promise<string> {
  const diTutti = new Map<string, string>();
  const deiNegozi = new Map<string, string>();
  return async (dati, contenuto) => {
    const rese = dati.tipo === 'volantino' && dati.negozio ? deiNegozi : diTutti;
    const chiave = createHash('sha1').update(contenuto).digest('base64');
    const html = rese.get(chiave) ?? (await render(dati)).html;
    // Rimessa in fondo: esce per prima quella che nessuno chiede da piu' tempo
    rese.delete(chiave);
    rese.set(chiave, html);
    if (rese.size > PAGINE_IN_MEMORIA) rese.delete(rese.keys().next().value!);
    return html;
  };
}

// ─── File della build ───────────────────────────────────────────────

/** La chiave dell'ingresso del sito nel manifest di Vite. */
const INGRESSO = 'src/sito/ingresso.tsx';

/** Il carattere dei prezzi, Barlow Condensed 700: nel manifest ha una voce sua, con il nome del sorgente. */
const CARATTERE_PREZZI = 'src/assets/fonts/barlow-condensed-700-';

interface VoceManifest {
  file: string;
  css?: string[];
  imports?: string[];
  /** I file che i css citano. */
  assets?: string[];
}

interface FileDelSito {
  script: string;
  css: string[];
  /** Null se i css di questa build non lo usano. */
  caratterePrezzi: string | null;
}

/** I file del sito. Si legge a ogni pagina: una build nuova vale senza riavvio. */
async function fileDelSito(cartellaClient: string): Promise<FileDelSito> {
  const manifest = JSON.parse(await readFile(path.join(cartellaClient, '.vite/manifest.json'), 'utf8')) as Record<string, VoceManifest | undefined>;
  const ingresso = manifest[INGRESSO];
  if (!ingresso) throw new Error('Sito delle offerte assente dalla build: ricostruire il client');
  const base = process.env.BASE_URL || '/';
  const voci = [ingresso, ...(ingresso.imports ?? []).map(chiave => manifest[chiave])];
  const carattere = Object.entries(manifest).find(([chiave]) => chiave.startsWith(CARATTERE_PREZZI))?.[1]?.file;
  return {
    script: base + ingresso.file,
    css: [...new Set(voci.flatMap(voce => voce?.css ?? []))].map(file => base + file),
    caratterePrezzi: carattere !== undefined && voci.some(voce => voce?.assets?.includes(carattere)) ? base + carattere : null,
  };
}

// ─── Testata ────────────────────────────────────────────────────────

function presentazione(dati: DatiPagina): { titolo: string; descrizione: string } {
  const { nomeGdo } = dati.cornice;
  switch (dati.tipo) {
    case 'volantino': {
      const { indirizzo: { insegna, area }, negozio, volantino: { dal, al }, veste: { titolo }, offerte } = dati;
      const periodo = testoPeriodo(dal, al);
      const quante = offerte.length > 0 ? `: ${offerte.length} ${offerte.length === 1 ? 'offerta' : 'offerte'} con prezzi e condizioni` : '';
      return {
        titolo: `Offerte ${insegna} ${negozio?.nelVolantino ? negozio.nome : area} ${periodo} - ${nomeGdo}`,
        // Cio' che c'e' scritto nel titolo disegnato, che chi cerca non vede
        descrizione: `${titolo?.testo ? `${titolo.testo}. ` : ''}Il volantino ${insegna} ${area} valido ${periodo}${quante}.`,
      };
    }
    case 'scelta':
      return { titolo: `Offerte ${nomeGdo}`, descrizione: `I volantini ${nomeGdo} in corso, per insegna e area.` };
    case 'nessuna-offerta': {
      const dove = dati.indirizzo ? `${dati.indirizzo.insegna} ${dati.indirizzo.area}` : nomeGdo;
      const prossimo = dati.prossimoDal ? ` Le prossime arrivano ${testoGiorno('il', dati.prossimoDal)}.` : '';
      return {
        titolo: dati.indirizzo ? `Offerte ${dove} - ${nomeGdo}` : `Offerte ${dove}`,
        descrizione: `Oggi non ci sono offerte ${dove}.${prossimo}`,
      };
    }
    case 'privacy':
      return { titolo: `Privacy - ${nomeGdo}`, descrizione: `L'informativa sulla privacy del sito delle offerte ${nomeGdo}.` };
    case 'in-arrivo':
      return { titolo: `Offerte ${nomeGdo}`, descrizione: `Le offerte online arrivano ${testoGiorno('dal', dati.dal)}.` };
    case 'non-trovata':
      return { titolo: `Pagina non trovata - ${nomeGdo}`, descrizione: 'Questa pagina non esiste.' };
  }
}

/** Un prezzo che si puo' dire da solo: di tutti, senza condizioni e valido oggi. */
const conPrezzoPerTutti = ({ oggi, giorno }: PaginaVolantino, offerta: OffertaInPagina): offerta is OffertaInPagina & { prezzo: number } =>
  oggi === giorno && offerta.prezzo !== null && !offerta.conCarta && offerta.punti === null && offerta.etichettaMeccanica === null
  && offerta.condizioni.length === 0 && validitaOfferta(offerta, giorno) === 'valida';

/**
 * Le offerte per i motori di ricerca (schema.org), null se non ce n'e' una con un prezzo da dire. Mai piu' larghe
 * di come si vedono: la nota dell'operatore e il testo di una cedola possono essere una condizione, e vanno nella
 * descrizione; la fine e' la piu' vicina fra il volantino, l'offerta e la regia.
 */
function datiStrutturati(dati: PaginaVolantino, url: string): object | null {
  const offerte = dati.offerte.filter(offerta => conPrezzoPerTutti(dati, offerta));
  if (offerte.length === 0) return null;
  const { indirizzo: { insegna, area }, volantino, sezioni } = dati;
  const cedole = sezioni.flatMap(sezione => (sezione.tipo === 'capitolo' && sezione.forma === 'cedola' && sezione.testo ? [{ testo: sezione.testo, offerte: new Set(sezione.offerte) }] : []));
  return {
    '@context': 'https://schema.org',
    '@type': 'OfferCatalog',
    name: `Offerte ${insegna} ${area}`,
    url,
    numberOfItems: offerte.length,
    itemListElement: offerte.map(({ id, nome, marca, prezzo, unita, nota, dal, al, ultimoGiorno }) => {
      const cifra = { price: prezzo.toFixed(2), priceCurrency: 'EUR' };
      const condizioni = [nota, ...cedole.filter(cedola => cedola.offerte.has(id)).map(({ testo }) => testo)].flatMap(testo => testo?.trim() || []);
      const [fine] = [volantino.al, al ?? volantino.al, ultimoGiorno ?? volantino.al].sort();
      return {
        '@type': 'Offer',
        itemOffered: { '@type': 'Product', name: nome, ...(marca && { brand: { '@type': 'Brand', name: marca } }) },
        // Il prezzo di un etto o di un chilo non e' il prezzo della confezione
        ...(unita === 'pezzo' ? cifra : {
          priceSpecification: {
            '@type': 'UnitPriceSpecification', ...cifra,
            referenceQuantity: { '@type': 'QuantitativeValue', value: unita === 'etto' ? 0.1 : 1, unitCode: 'KGM' },
          },
        }),
        ...(condizioni.length > 0 && { description: condizioni.join(' - ') }),
        validFrom: dal ?? volantino.dal,
        validThrough: fine,
        priceValidUntil: fine,
      };
    }),
  };
}

/** `percorso`: quello proprio della pagina; null se non deve stare nei motori di ricerca. */
function testata(dati: DatiPagina, percorso: string | null, urlPubblico: string | null, { script, css, caratterePrezzi }: FileDelSito): string {
  const { titolo, descrizione } = presentazione(dati);
  const url = percorso && indirizzoAssoluto(urlPubblico, percorso);
  const og = (proprieta: string, valore: string): string => `<meta property="og:${proprieta}" content="${testoHtml(valore)}">`;
  const perChiStaFuori = (): string[] => {
    if (!url) return [];
    const copertina = dati.tipo === 'volantino' && indirizzoAssoluto(urlPubblico, percorsoImmaginePagina(dati.volantino.baseImmagini, 1, 'miniatura'));
    // Le offerte viste da un punto vendita possono essere solo sue: il canonical porta a quelle dell'area
    const strutturati = dati.tipo === 'volantino' && !dati.negozio && datiStrutturati(dati, url);
    return [
      `<link rel="canonical" href="${testoHtml(url)}">`,
      og('type', 'website'), og('locale', 'it_IT'), og('site_name', dati.cornice.nomeGdo), og('title', titolo), og('description', descrizione), og('url', url),
      copertina ? og('image', copertina) : '',
      strutturati ? `<script type="application/ld+json">${serializzaDatiSsr(strutturati)}</script>` : '',
    ];
  };
  return [
    '<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${testoHtml(titolo)}</title><meta name="description" content="${testoHtml(descrizione)}">`,
    percorso === null ? '<meta name="robots" content="noindex">' : '',
    ...perChiStaFuori(),
    // Senza, il browser chiederebbe /favicon.ico e riceverebbe la pagina del gestionale
    `<link rel="icon" href="${testoHtml(dati.cornice.logo ?? 'data:,')}">`,
    // I prezzi si vedono per primi: senza, il loro carattere si scopre solo dopo i css. Dove non ci sono sarebbe peso inutile
    caratterePrezzi && dati.tipo === 'volantino' && dati.offerte.length > 0
      ? `<link rel="preload" as="font" type="font/woff2" href="${testoHtml(caratterePrezzi)}" crossorigin>` : '',
    ...css.map(file => `<link rel="stylesheet" href="${testoHtml(file)}">`),
    `<script type="module" src="${testoHtml(script)}"></script>`,
  ].join('');
}

// ─── Risposta ───────────────────────────────────────────────────────

/** La pagina di un percorso del sito in linea, o dove rimanda; null se non esiste. */
async function paginaPer(sito: SitoLetto, chiesto: PercorsoSito | null, unico: string): Promise<DatiPagina | { rimando: string } | null> {
  switch (chiesto?.tipo) {
    case 'scelta': return paginaScelta(sito);
    case 'privacy': return paginaPrivacy(sito);
    case 'indirizzo': return paginaPubblica(sito, chiesto.percorso);
    case 'volantino': return paginaPubblica(sito, chiesto.percorso, chiesto.cifreKit);
    case 'negozio': return paginaDelNegozio(sito, unico, chiesto);
    default: return null;
  }
}

/**
 * L'indirizzo proprio di una pagina: quello di un volantino ha il nome di adesso, e quello stabile resta il suo
 * qualunque volantino mostri. Un punto vendita ha le offerte della sua area: per i motori di ricerca e' quella.
 */
function percorsoProprio(dati: DatiPagina, chiesto: PercorsoSito | null, unico: string): string {
  if (dati.tipo === 'nessuna-offerta') return dati.indirizzo?.href ?? unico;
  if (dati.tipo !== 'volantino') return unico;
  const { indirizzo, negozio, volantino } = dati;
  const diUnVolantino = chiesto?.tipo === 'volantino' || (chiesto?.tipo === 'negozio' && chiesto.cifreKit !== null);
  if (!diUnVolantino) return indirizzo.href;
  return negozio ? indirizzo.href + volantino.href.slice(negozio.href.length) : volantino.href;
}

/** Una pagina e il suo HTML. Quella di un volantino che non si riesce a disegnare torna all'essenziale, invece di un errore. */
async function resa(dati: DatiPagina, rendi: ReturnType<typeof conMemoria>): Promise<{ dati: DatiPagina; contenuto: string; html: string }> {
  const contenuto = serializzaDatiSsr(dati);
  try {
    return { dati, contenuto, html: await rendi(dati, contenuto) };
  } catch (errore) {
    if (dati.tipo !== 'volantino') throw errore;
    log.error('Sito delle offerte: volantino non disegnato, restano la copertina e il volantino da sfogliare', errore, { href: dati.volantino.href });
    const essenziale = paginaEssenziale(dati);
    const contenutoEssenziale = serializzaDatiSsr(essenziale);
    return { dati: essenziale, contenuto: contenutoEssenziale, html: await rendi(essenziale, contenutoEssenziale) };
  }
}

export async function rispondiPagina(req: Request, res: Response, idGdo: string, cartellaClient: string, rendi: ReturnType<typeof conMemoria>): Promise<void> {
  const chiesto = leggiPercorsoSito(req.path);
  // Una pagina ha un indirizzo solo: maiuscole e barra finale rimandano per sempre, perche' non cambia mai
  const unico = percorsoUnico(req.path);
  if (chiesto && unico !== req.path) return res.redirect(HttpStatusCode.MOVED_PERMANENTLY, unico);

  const [sito, inLinea] = await Promise.all([leggiSito(idGdo), sitoInLinea(idGdo)]);
  const dataAvvio = sito.riga?.data_avvio;
  const pagina = inLinea ? await paginaPer(sito, chiesto, unico) : chiesto && dataAvvio ? paginaInArrivo(sito, dataAvvio) : null;
  if (pagina && 'rimando' in pagina) {
    // 302 e non 301: un percorso vecchio puo' tornare principale, e un volantino ritirato puo' essere rimesso
    res.setHeader('Cache-Control', CACHE);
    return res.redirect(HttpStatusCode.FOUND, pagina.rimando);
  }

  const [{ dati, contenuto, html }, file] = await Promise.all([
    resa(pagina && !('rimando' in pagina) ? pagina : paginaNonTrovata(sito), rendi), fileDelSito(cartellaClient),
  ]);
  const percorso = dati.tipo === 'non-trovata' || dati.tipo === 'in-arrivo' ? null : percorsoProprio(dati, chiesto, unico);
  res.setHeader('Cache-Control', CACHE);
  res.status(dati.tipo === 'non-trovata' ? HttpStatusCode.NOT_FOUND : HttpStatusCode.OK).type('html').send(
    `<!doctype html><html lang="it"><head>${testata(dati, percorso, sito.riga?.url_pubblico ?? null, file)}</head><body><div id="${ID_RADICE_SITO}">${html}</div><script type="application/json" id="${ID_DATI_SITO}">${contenuto}</script></body></html>`
  );
}
