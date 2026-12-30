import { type ErrorRequestHandler, type Request, type RequestHandler, type Response, Router } from 'express';
import { HttpStatusCode } from '../../../lib/enums';
import { leggiPercorsoSito, type PercorsoSito, RADICE_SITO } from '../../../lib/sitoWeb/percorsi';
import { log } from '../logger';
import { limiteImmaginiSito } from '../middleware/rateLimiter';
import { contenutoEdizione } from '../repositories/SitoPubblicoRepository';
import { idGdoCliente } from '../services/configPerGdo';
import { sitoConfigurato, sitoInLinea } from '../services/sitoWeb/interruttore';
import { memoriaDiLetture } from '../utils/memoriaDiLetture';
import { giornoDiRoma } from '../utils/visibilitaWebpliant';
import { immaginiDeiBlocchiVisibili, immaginiDellInsegna, immaginiVesteVisibili, offerteVisibili, volantinoVisibile } from './datiSito';
import { immagineAssente, rispondiImmagine, rispondiImmagineCaricata, rispondiImmagineVeste } from './immagini';
import { CACHE, conMemoria, inviaMessaggio, limitePagineSito, type OpzioniSitoPubblico, rispondiPagina } from './pagine';
import { testoRobots, testoSitemap } from './robotsSitemap';

export type { OpzioniSitoPubblico } from './pagine';

/**
 * Il sito pubblico delle offerte: /offerte e tutto cio' che sta sotto, /robots.txt e /sitemap.xml, solo
 * GET e HEAD. server.ts lo monta dopo le API e prima della SPA, con tre esiti:
 * - sito non configurato: la richiesta prosegue e risponde chi rispondeva prima, anche a robots e sitemap;
 * - prima della data di avvio: "in arrivo";
 * - in linea: le pagine. Un percorso che non esiste e' un 404 del sito, mai la SPA del gestionale.
 *
 * L'interruttore si legge solo per questi percorsi: le altre richieste non lo pagano. I servizi si
 * chiedono al contenitore dentro la richiesta (getService), perche' l'app si crea anche senza.
 */
const PAGINE_E_IMMAGINI = [RADICE_SITO, new RegExp(`^${RADICE_SITO}/`, 'i')];

type PercorsoImmagine = Extract<PercorsoSito, { tipo: 'immagine' | 'immagine-caricata' }>;

const immagineChiesta = (req: Request): PercorsoImmagine | null => {
  const percorso = leggiPercorsoSito(req.path);
  return percorso?.tipo === 'immagine' || percorso?.tipo === 'immagine-caricata' ? percorso : null;
};

const idGdoDi = (res: Response): string => res.locals.idGdoSito as string;

// ─── Le immagini ────────────────────────────────────────────────────

/** Con il tempo di rispondere, restano dentro i 2 secondi promessi qui sotto. */
const DURATA_DECISIONI_MS = 1000;
/** Per ogni lettura: piu' dei volantini online insieme, ognuno visto da qualche punto vendita. */
const DECISIONI_IN_MEMORIA = 200;

/** Una lettura con memoria: la chiave sono tutti i suoi argomenti, che per questo restano piccoli. */
function perUnSecondo<A extends unknown[], T>(leggi: (...argomenti: A) => Promise<T>): (...argomenti: A) => Promise<T> {
  const memoria = memoriaDiLetture<T>(DECISIONI_IN_MEMORIA, DURATA_DECISIONI_MS);
  return (...argomenti) => memoria(JSON.stringify(argomenti), () => leggi(...argomenti));
}

/**
 * Che cosa si vede, letto dal database al massimo una volta al secondo. Una pagina chiede decine di immagini
 * insieme, e ognuna, anche per un 304, costerebbe sei o sette query sulle stesse connessioni dei kit.
 *
 * Percio' per le immagini un volantino tolto, una regia o un ritocco cambiati e il sito spento valgono entro 2
 * secondi, in ogni processo e senza avvisi. Le pagine leggono sempre dal database: per loro valgono subito.
 */
const creaDecisioni = () => ({
  configurato: perUnSecondo(sitoConfigurato),
  inLinea: perUnSecondo(sitoInLinea),
  insegna: perUnSecondo(immaginiDellInsegna),
  // Il volantino porta nella chiave delle altre l'edizione, le date e la versione della veste
  volantino: perUnSecondo(volantinoVisibile),
  offerte: perUnSecondo(offerteVisibili),
  veste: perUnSecondo(immaginiVesteVisibili),
  blocchi: perUnSecondo(immaginiDeiBlocchiVisibili),
});

/**
 * Un'immagine risponde solo se la pagina di oggi la mostra a questo visitatore: il volantino visibile, l'offerta non
 * nascosta ne' riservata ad altri, la testata di un capitolo che si vede. Chi guarda da un punto vendita lo dice
 * l'indirizzo (baseImmaginiSito). Le pagine intere stampate sono di tutti.
 */
async function rispondiImmagineDelSito(req: Request, res: Response, percorso: PercorsoImmagine, decisioni: ReturnType<typeof creaDecisioni>): Promise<void> {
  const idGdo = idGdoDi(res);
  if (percorso.tipo === 'immagine-caricata' && percorso.idKit === undefined) {
    const dellInsegna = (await decisioni.insegna(idGdo)).find(({ id }) => id === percorso.id);
    return dellInsegna ? rispondiImmagineCaricata(req, res, dellInsegna) : immagineAssente(res);
  }

  const oggi = giornoDiRoma(new Date());
  const { idKit, cifreNegozio } = percorso;
  const volantino = idKit !== undefined && await decisioni.inLinea(idGdo) ? await decisioni.volantino(idGdo, idKit, oggi) : null;
  if (!volantino) return immagineAssente(res);
  if (percorso.tipo === 'immagine-caricata') {
    const delBlocco = (await decisioni.blocchi(idGdo, volantino, oggi, cifreNegozio)).find(({ id }) => id === percorso.id);
    return delBlocco ? rispondiImmagineCaricata(req, res, delBlocco) : immagineAssente(res);
  }

  const { immagine } = percorso;
  const letto = await contenutoEdizione(volantino.idEdizione);
  if (immagine.tipo === 'veste') {
    const siVede = immagine.improntaPdf === letto.contenuto.improntaPdf
      && (await decisioni.veste(idGdo, volantino, oggi, cifreNegozio)).has(immagine.impronta);
    return siVede ? rispondiImmagineVeste(req, res, idGdo, immagine.impronta) : immagineAssente(res);
  }
  if (immagine.tipo === 'ritaglio' && !(await decisioni.offerte(idGdo, volantino, oggi, cifreNegozio)).has(immagine.offerta)) return immagineAssente(res);
  return rispondiImmagine(req, res, letto, immagine);
}

export function creaSitoPubblico({ cartellaClient, render }: OpzioniSitoPubblico): RequestHandler {
  let eraConfigurato = false;
  const rendi = conMemoria(render);
  const decisioni = creaDecisioni();

  const seConfigurato: RequestHandler = async (req, res, next) => {
    try {
      const idGdo = await idGdoCliente();
      eraConfigurato = await (immagineChiesta(req) ? decisioni.configurato : sitoConfigurato)(idGdo);
      res.locals.idGdoSito = idGdo;
    } catch (errore) {
      // Dove il sito non c'e', il database fermo non deve cambiare la risposta di oggi
      if (eraConfigurato) throw errore;
      log.warn('Sito delle offerte: interruttore non letto, la richiesta prosegue', { motivo: (errore as Error).message });
    }
    next(eraConfigurato ? undefined : 'route');
  };

  // Dopo l'interruttore: con il sito spento un limite superato cambierebbe la risposta di oggi
  const limite: RequestHandler = (req, res, next) => void (immagineChiesta(req) ? limiteImmaginiSito : limitePagineSito)(req, res, next);

  const rispondi: RequestHandler = async (req, res) => {
    const immagine = immagineChiesta(req);
    return immagine ? rispondiImmagineDelSito(req, res, immagine, decisioni) : rispondiPagina(req, res, idGdoDi(res), cartellaClient, rendi);
  };

  const testo = (tipo: string, scrivi: (idGdo: string) => Promise<string>): RequestHandler => async (_req, res) => {
    const contenuto = await scrivi(idGdoDi(res));
    res.setHeader('Cache-Control', CACHE);
    res.type(tipo).send(contenuto);
  };

  const errore: ErrorRequestHandler = (causa, req, res, next) => {
    if (res.headersSent) return next(causa);
    log.error('Sito delle offerte: pagina non disponibile', causa, { path: req.path });
    res.status(HttpStatusCode.INTERNAL_SERVER_ERROR);
    inviaMessaggio(res, 'Le offerte non sono disponibili. Riprova più tardi.');
  };

  const router = Router();
  router.get('/robots.txt', seConfigurato, limitePagineSito, testo('text', testoRobots));
  router.get('/sitemap.xml', seConfigurato, limitePagineSito, testo('xml', testoSitemap));
  router.get(PAGINE_E_IMMAGINI, seConfigurato, limite, rispondi);
  router.use(errore);
  return router;
}
