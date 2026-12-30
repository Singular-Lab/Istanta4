import type { Request, Response } from 'express';
import { createHash } from 'node:crypto';
import { HttpStatusCode } from '../../../lib/enums';
import type { ImmagineVolantino } from '../../../lib/sitoWeb/percorsi';
import config from '../config';
import { chiamaHttp, ErroreHttp } from '../http/clienteHttp';
import type { VolantinoLetto } from '../interfaces/IEdizioneWebService';
import type { RispondiImmagine } from '../interfaces/ISitoWebService';
import { log } from '../logger';
import { contenutoImmagineVeste } from '../repositories/VesteWebRepository';
import { CACHE_CONSULTAZIONE_REDIS } from '../services/cacheConsultazione';
import {
  chiaveCacheRitaglio, LATO_RITAGLIO_GRANDE, LATO_RITAGLIO_PICCOLO, type LatoRitaglio, type RichiestaRitaglio, ritaglioDallaCache,
} from '../utils/ritaglioBox';

/**
 * Le immagini del volantino, per il sito delle offerte e per le anteprime interne. Le disegna Olimpo: qui si
 * chiedono con il guid preso dall'edizione, mai dalla richiesta, e il guid non esce in risposte,
 * intestazioni o log. Quelle della veste (titolo, testate, scena) stanno invece nel database.
 *
 * Il browser richiede ogni volta (no-cache) e con l'ETag riceve un 304: un volantino ritirato smette entro 2
 * secondi di dare le sue immagini (index.ts). Una pagina a 150 dpi al posto di quella a 300 non si conserva: arrivera' migliore.
 */

const INTESTAZIONE_DPI = 'X-Olimpo-Dpi';

/** La larghezza della miniatura di una pagina, una sola: Olimpo conserva su disco ogni misura chiesta. */
const LARGHEZZA_MINIATURA = 480;

/** Il lato massimo del logo e delle immagini caricate dalla GDO. */
const LATO_IMMAGINE_CARICATA = 1280;

interface Immagine {
  tipo: string;
  contenuto: Buffer;
  /** La risoluzione dichiarata da Olimpo, per le pagine. */
  dpi?: string;
}

const indirizzoOlimpo = (percorso: string, parametri: Record<string, string | number>): string =>
  `${config.OLYMPUS_IP_ADDRESS.replace(/\/+$/, '')}${percorso}?${new URLSearchParams(Object.entries(parametri).map(([nome, valore]) => [nome, String(valore)]))}`;

/** Un'etichetta che cambia solo se cambia l'immagine. */
const etichetta = (...parti: readonly unknown[]): string => `"${createHash('sha256').update(JSON.stringify(parti)).digest('hex').slice(0, 32)}"`;

/** Lo stesso lavoro chiesto da piu' richieste insieme si fa una volta sola. */
const inCorso = new Map<string, Promise<unknown>>();
function unaVoltaSola<T>(chiave: string, lavoro: () => Promise<T>): Promise<T> {
  const gia = inCorso.get(chiave) as Promise<T> | undefined;
  if (gia !== undefined) return gia;
  const nuovo = lavoro().finally(() => inCorso.delete(chiave));
  inCorso.set(chiave, nuovo);
  return nuovo;
}

// ─── Risposte ───────────────────────────────────────────────────────

/** Un'immagine che manca: anche questa non si conserva, puo' arrivare. */
export function immagineAssente(res: Response, stato: HttpStatusCode = HttpStatusCode.NOT_FOUND): void {
  res.removeHeader('ETag');
  res.setHeader('Cache-Control', 'no-store');
  res.status(stato).type('text').send('Immagine non disponibile');
}

/** Il browser ha gia' questa versione: 304, senza chiedere niente a Olimpo. */
function giaRicevuta(req: Request, res: Response, etag: string): boolean {
  res.setHeader('Cache-Control', 'private, no-cache');
  res.setHeader('ETag', etag);
  if (!req.fresh) return false;
  res.status(HttpStatusCode.NOT_MODIFIED).end();
  return true;
}

/** `definitiva` falsa: l'immagine verra' migliore, il browser non la conserva. */
function invia(res: Response, { tipo, contenuto, dpi }: Immagine, definitiva: boolean): void {
  if (!definitiva) {
    res.removeHeader('ETag');
    res.setHeader('Cache-Control', 'no-store');
  }
  if (dpi !== undefined) res.setHeader(INTESTAZIONE_DPI, dpi);
  res.setHeader('Content-Type', tipo);
  // Non send, che darebbe un ETag anche alla risposta da non conservare
  if (contenuto.length > 0) res.setHeader('Content-Length', contenuto.length);
  res.end(contenuto);
}

/** Chiede un'immagine a Olimpo; null se non c'e'. Un errore di Olimpo o della rete si lancia. */
async function daOlimpo(indirizzo: string, metodo: 'GET' | 'HEAD', tipoAtteso: RegExp): Promise<Immagine | null> {
  const risposta = await chiamaHttp(indirizzo, { categoria: 'lettura', idempotente: true, method: metodo });
  const tipo = risposta.headers.get('content-type') ?? '';
  if (!risposta.ok || !tipoAtteso.test(tipo)) {
    await risposta.body?.cancel();
    if (risposta.status >= 500) throw new Error(`Olimpo ha risposto ${risposta.status}`);
    return null;
  }
  return { tipo, contenuto: Buffer.from(await risposta.arrayBuffer()), dpi: risposta.headers.get(INTESTAZIONE_DPI) ?? undefined };
}

/** Come daOlimpo, ma se Olimpo non risponde lo scrive nel log e risponde 502: undefined, non c'e' altro da fare. */
async function chiediOlimpo(res: Response, chiave: string, indirizzo: string, metodo: 'GET' | 'HEAD', tipoAtteso: RegExp): Promise<Immagine | null | undefined> {
  try {
    return await unaVoltaSola(`${metodo}:${chiave}`, () => daOlimpo(indirizzo, metodo, tipoAtteso));
  } catch (errore) {
    // Solo il motivo: l'indirizzo di Olimpo porta il guid
    log.warn('Sito delle offerte: immagine non disponibile da Olimpo', { immagine: chiave, motivo: errore instanceof ErroreHttp ? errore.motivo : (errore as Error).message });
    immagineAssente(res, HttpStatusCode.BAD_GATEWAY);
    return undefined;
  }
}

const metodoDi = (req: Request): 'GET' | 'HEAD' => (req.method === 'HEAD' ? 'HEAD' : 'GET');

// ─── Pagina ─────────────────────────────────────────────────────────

async function rispondiPagina(
  req: Request, res: Response, { idKit, contenuto, privato }: VolantinoLetto, { pagina, resa }: Extract<ImmagineVolantino, { tipo: 'pagina' }>
): Promise<void> {
  const proporzione = contenuto.proporzioni[pagina - 1];
  if (proporzione === undefined) return immagineAssente(res);
  const dpi = resa === 'alta' ? 300 : 150;
  if (giaRicevuta(req, res, etichetta(contenuto.improntaPdf, pagina, resa, dpi))) return;

  const indirizzo = indirizzoOlimpo('/materiali/getThumbnailMaterialePdfs', {
    id: privato.idPdf, page: pagina, dpi,
    ...(resa === 'miniatura' && { width: LARGHEZZA_MINIATURA, height: Math.round(LARGHEZZA_MINIATURA / proporzione) }),
  });
  const immagine = await chiediOlimpo(res, `${idKit}/${contenuto.improntaPdf}/${pagina}/${resa}`, indirizzo, metodoDi(req), /^image\/webp\b/);
  if (immagine === undefined) return;
  // Senza la risoluzione non e' una pagina: per un PDF che non c'e' Olimpo risponde con "nessuna foto"
  if (immagine?.dpi === undefined) return immagineAssente(res);
  invia(res, immagine, immagine.dpi === String(dpi));
}

// ─── Immagini in memoria ────────────────────────────────────────────

/** I ritagli e le immagini della veste in memoria, fino a questo peso: Redis puo' mancare, e i piu' visti sono pochi. */
const PESO_MASSIMO_IN_MEMORIA = 32 * 1024 * 1024;
/** Quanto si tiene un ritaglio preso dalla pagina a 150 dpi, prima di richiederlo. */
const DURATA_PROVVISORIO_MS = 3 * 60_000;

interface ImmagineInMemoria {
  contenuto: Buffer;
  definitiva: boolean;
  scade: number;
}
const immaginiInMemoria = new Map<string, ImmagineInMemoria>();
let pesoInMemoria = 0;

function dimentica(chiave: string): void {
  pesoInMemoria -= immaginiInMemoria.get(chiave)?.contenuto.length ?? 0;
  immaginiInMemoria.delete(chiave);
}

function ricorda(chiave: string, immagine: ImmagineInMemoria): void {
  dimentica(chiave);
  immaginiInMemoria.set(chiave, immagine);
  pesoInMemoria += immagine.contenuto.length;
  // I primi sono quelli usati meno di recente
  for (const vecchia of immaginiInMemoria.keys()) {
    if (pesoInMemoria <= PESO_MASSIMO_IN_MEMORIA) break;
    dimentica(vecchia);
  }
}

async function dallaMemoria(chiave: string, leggi: () => Promise<ImmagineInMemoria | null>): Promise<ImmagineInMemoria | null> {
  const inMemoria = immaginiInMemoria.get(chiave);
  if (inMemoria && inMemoria.scade > Date.now()) {
    ricorda(chiave, inMemoria);
    return inMemoria;
  }
  return unaVoltaSola(chiave, async () => {
    const letta = await leggi();
    if (letta) ricorda(chiave, letta);
    return letta;
  });
}

// ─── Ritaglio di un box ─────────────────────────────────────────────

const leggiRitaglio = (richiesta: RichiestaRitaglio, lato: LatoRitaglio): Promise<ImmagineInMemoria | null> =>
  dallaMemoria(chiaveCacheRitaglio(richiesta, lato), async () => {
    const letto = await ritaglioDallaCache(richiesta, config.OLYMPUS_IP_ADDRESS, CACHE_CONSULTAZIONE_REDIS, lato);
    return letto && {
      contenuto: Buffer.from(letto.immagine.slice(letto.immagine.indexOf(',') + 1), 'base64'),
      definitiva: letto.conservabile,
      scade: letto.conservabile ? Infinity : Date.now() + DURATA_PROVVISORIO_MS,
    };
  });

async function rispondiRitaglio(
  req: Request, res: Response, { contenuto, privato }: VolantinoLetto, { offerta, misura }: Extract<ImmagineVolantino, { tipo: 'ritaglio' }>
): Promise<void> {
  const posizione = contenuto.offerte.find(({ id }) => id === offerta)?.posizioni.find(({ riquadro }) => riquadro !== null);
  if (!posizione?.riquadro) return immagineAssente(res);
  const { pagina, riquadro } = posizione;
  const proporzione = contenuto.proporzioni[pagina - 1] ?? null;
  const lato = misura === 'grande' ? LATO_RITAGLIO_GRANDE : LATO_RITAGLIO_PICCOLO;
  if (giaRicevuta(req, res, etichetta(contenuto.improntaPdf, pagina, riquadro, proporzione, lato))) return;

  const ritaglio = await leggiRitaglio({ idPdf: privato.idPdf, pagina, riquadro, proporzione }, lato);
  if (!ritaglio) return immagineAssente(res);
  invia(res, { tipo: 'image/jpeg', contenuto: ritaglio.contenuto }, ritaglio.definitiva);
}

/** Senza controllo sui ritocchi: dove un'offerta nascosta non si deve vedere lo guarda chi chiama. */
export const rispondiImmagine: RispondiImmagine = async (req, res, volantino, immagine) => {
  // Un'altra impronta e' di un'altra versione del PDF
  if (immagine.improntaPdf !== volantino.contenuto.improntaPdf) return immagineAssente(res);
  return immagine.tipo === 'pagina' ? rispondiPagina(req, res, volantino, immagine) : rispondiRitaglio(req, res, volantino, immagine);
};

// ─── Immagini della veste ───────────────────────────────────────────

/** Il titolo, una testata o la scena. Chi chiama ha gia' deciso che si puo' vedere; l'impronta e' del contenuto, che non cambia. */
export async function rispondiImmagineVeste(req: Request, res: Response, idGdo: string, impronta: string): Promise<void> {
  if (giaRicevuta(req, res, etichetta('veste', impronta))) return;
  const immagine = await dallaMemoria(`veste/${idGdo}/${impronta}`, async () => {
    const contenuto = await contenutoImmagineVeste(idGdo, impronta);
    return contenuto && { contenuto, definitiva: true, scade: Infinity };
  });
  if (!immagine) return immagineAssente(res);
  invia(res, { tipo: 'image/webp', contenuto: immagine.contenuto }, true);
}

// ─── Logo e immagini della GDO ──────────────────────────────────────

/** Un'immagine caricata dalla GDO, con l'id pubblico al posto del guid. */
export async function rispondiImmagineCaricata(req: Request, res: Response, { id, guid }: { id: string; guid: string }): Promise<void> {
  if (giaRicevuta(req, res, etichetta(id))) return;
  const indirizzo = indirizzoOlimpo('/foto/getThumbNailOnDemand', {
    guidId: guid, width: LATO_IMMAGINE_CARICATA, height: LATO_IMMAGINE_CARICATA, performante: 'true',
  });
  // Niente SVG: aperto da solo eseguirebbe i suoi script sull'origine del gestionale
  const immagine = await chiediOlimpo(res, id, indirizzo, metodoDi(req), /^image\/(?!svg)/);
  if (immagine === undefined) return;
  if (!immagine) return immagineAssente(res);
  invia(res, { tipo: immagine.tipo, contenuto: immagine.contenuto }, true);
}
