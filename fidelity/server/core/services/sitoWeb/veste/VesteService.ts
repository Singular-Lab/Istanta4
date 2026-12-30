import { randomUUID } from 'node:crypto';
import type { Transaction } from 'sequelize';
import { BadRequestError, BusinessError, ExternalApiError, NotFoundError, ServiceUnavailableError } from '../../../../../lib/errors';
import type { GeometriaPagina } from '../../../../../lib/insightVolantino/tipi';
import type { GraficaDaCreare } from '../../../../../lib/sitoWeb/regia/tipi';
import type { OffertaPubblica } from '../../../../../lib/sitoWeb/tipi';
import { graficaDiElementi, graficaNelRiquadro } from '../../../../../lib/sitoWeb/veste/titolo';
import type { GraficaConosciuta } from '../../../../../lib/sitoWeb/veste/tipi';
import { emitToClients } from '../../../../ws-server';
import { ErroreHttp } from '../../../http/clienteHttp';
import { ErroreRispostaOlimpo } from '../../../http/olimpo';
import {
  ATTESA_DA_AGGIORNARE_MS,
  attesaDiOlimpo,
  estrattoPagina,
  isOlimpoDaAggiornare,
  isPaginaNonLeggibile,
  OlimpoOccupato,
  type EstrattoVeste,
} from '../../../http/olimpoVeste';
import type { IEdizioneWebService } from '../../../interfaces/IEdizioneWebService';
import type { IVesteService, VolantinoConPdf } from '../../../interfaces/IVesteService';
import { log } from '../../../logger';
import { EVENTO_DATI_CAMBIATI, type AvvisoDati } from '../../../middleware/cambioDatiRealtime';
import { pdfDeiKit } from '../../../repositories/InsightVolantinoRepository';
import {
  chiediLettura,
  graficheDellaGdo,
  isCerta,
  lasciaPresa,
  prendiProssimo,
  pulisciVesti,
  rendiCerta,
  rimettiDaLeggere,
  rinnovaPresa,
  salvaGraficaScelta,
  salvaLettura,
  segnaConfermate,
  vesteLetta,
  vestiDaConfermare,
  type EsitoSenzaLettura,
  type Presa,
} from '../../../repositories/VesteWebRepository';
import { roomGdo } from '../../../utils/socketRooms';
import { giornoDiRoma } from '../../../utils/visibilitaWebpliant';
import { idGdoCliente } from '../../configPerGdo';
import { sitoConfigurato } from '../interruttore';
import { improntaDelPdf } from '../offerteWeb';
import { LetturaFermata, leggiVolantino, puoAvereUnTitolo, titoloConosciuto } from './leggiVolantino';

/**
 * La veste del sito letta dai PDF. Il lavoro periodico (lavoroVeste.ts) chiama leggiProssimo e pulisci, la
 * regia il resto. I kit si leggono e basta: si scrive solo nelle tabelle della veste.
 */

const TENTATIVI_MASSIMI = 3;
/** Dopo il primo e dopo il secondo tentativo non riuscito. */
const ATTESE_DOPO_ERRORE_MS = [5 * 60_000, 60 * 60_000];
/** Un kit che non puo' andare sul sito (senza offerte) o il cui PDF sta cambiando: intanto si leggono gli altri. */
const ATTESA_KIT_NON_PRONTO_MS = 30 * 60_000;

/** Perche' il volantino non si legge, per l'operatore. */
function motivoPerOperatore(errore: unknown): string {
  if (errore instanceof ErroreHttp) return 'Olimpo non ha risposto.';
  if (isPaginaNonLeggibile(errore)) return 'La prima pagina del PDF non si riesce a leggere.';
  if (errore instanceof ErroreRispostaOlimpo && errore.status === 404) return 'Il PDF del volantino non si trova in Olimpo.';
  return 'La lettura del PDF non è riuscita.';
}

/** Perche' Olimpo adesso non puo' lavorare, per chi sta scegliendo una grafica. */
function motivoDellAttesa(errore: unknown): string {
  if (errore instanceof OlimpoOccupato) return 'Olimpo sta leggendo altri volantini: riprova fra poco.';
  if (isOlimpoDaAggiornare(errore)) return 'Olimpo va aggiornato per poter scegliere una grafica.';
  return 'Olimpo non risponde: riprova fra qualche minuto.';
}

/** Perche' un volantino aspetta; null se passa da solo, con la prossima lettura. */
function motivoInCoda(errore: unknown): string | null {
  if (errore instanceof OlimpoOccupato) return null;
  return isOlimpoDaAggiornare(errore) ? 'Olimpo va aggiornato per poter leggere i volantini.' : 'Olimpo non risponde.';
}

const fra = (ms: number): Date => new Date(Date.now() + ms);

/** Che cosa ne e' di un volantino la cui lettura si e' fermata per questo errore. */
function esitoDi(errore: unknown, tentativi: number, fermato: boolean): EsitoSenzaLettura {
  const daLeggere = (riprovaDal: Date | null, falliti = tentativi, motivo: string | null = null): EsitoSenzaLettura =>
    ({ stato: 'da-leggere', tentativi: falliti, riprovaDal, motivo });
  if (fermato) return daLeggere(null);
  const attesaMs = attesaDiOlimpo(errore);
  if (attesaMs !== null) return daLeggere(fra(attesaMs), tentativi, motivoInCoda(errore));
  if (errore instanceof LetturaFermata || errore instanceof BusinessError || errore instanceof NotFoundError) return daLeggere(fra(ATTESA_KIT_NON_PRONTO_MS));

  const falliti = tentativi + 1;
  return isPaginaNonLeggibile(errore) || falliti >= TENTATIVI_MASSIMI
    ? { stato: 'non-letta', tentativi: falliti, riprovaDal: null, motivo: motivoPerOperatore(errore) }
    : daLeggere(fra(ATTESE_DOPO_ERRORE_MS[falliti - 1]), falliti, motivoPerOperatore(errore));
}

let prossimaSegnalazione = 0;

/** Vale per tutti i volantini in attesa: si dice una volta per attesa, non a ogni volantino. */
function segnalaOlimpoDaAggiornare(errore: unknown): void {
  if (Date.now() < prossimaSegnalazione) return;
  prossimaSegnalazione = Date.now() + ATTESA_DA_AGGIORNARE_MS;
  log.warn('Veste del sito: Olimpo va aggiornato, non ha ancora le rotte per leggere i volantini. Intanto restano da leggere', { motivo: String(errore) });
}

function riquadriPerPagina(offerte: readonly OffertaPubblica[]): Map<number, GeometriaPagina[]> {
  const perPagina = new Map<number, GeometriaPagina[]>();
  for (const { pagina, riquadro } of offerte.flatMap(({ posizioni }) => posizioni)) {
    if (riquadro) perPagina.set(pagina, [...(perPagina.get(pagina) ?? []), riquadro]);
  }
  return perPagina;
}

/** Le pagine aperte della regia si aggiornano. Solo le pagine: da qui non parte nessun webhook. */
function avvisa(idGdo: string, idKit: string): void {
  const avviso: AvvisoDati = { risorsa: 'regia-web', azione: 'modificato', id: idKit, origine: null };
  emitToClients(EVENTO_DATI_CAMBIATI, avviso, roomGdo(idGdo));
}

const oggi = (): string => giornoDiRoma(new Date());

export class VesteService implements IVesteService {
  constructor(private readonly edizioni: Pick<IEdizioneWebService, 'leggiKit'>) { }

  async leggiProssimo(ferma?: AbortSignal): Promise<boolean> {
    const idGdo = await idGdoCliente();
    if (!idGdo) return false;
    // A sito spento niente parte da solo: si leggono i volantini aperti nella regia
    const presa = await prendiProssimo(idGdo, oggi(), !await sitoConfigurato(idGdo));
    if (!presa) return false;
    const { idKit } = presa;
    // La presa si rinnova andando avanti: l'esito si scrive con l'ultima
    const corrente = { presa };
    try {
      const inizio = Date.now();
      const stato = await this.leggi(idGdo, corrente, ferma);
      if (stato === null) return true;
      log.info('Veste del sito: volantino letto', { idKit, stato, durataMs: Date.now() - inizio });
    } catch (errore) {
      const esito = esitoDi(errore, presa.tentativi, ferma?.aborted === true);
      if (esito.tentativi > presa.tentativi) log.error('Veste del sito: volantino non letto', errore, { idKit, stato: esito.stato, tentativi: esito.tentativi });
      else if (isOlimpoDaAggiornare(errore)) segnalaOlimpoDaAggiornare(errore);
      else log.info('Veste del sito: lettura rimandata', { idKit, motivo: String(errore) });
      await lasciaPresa(corrente.presa, esito);
      if (esito.stato !== 'non-letta') {
        // Un'attesa che si ripete uguale si dice una volta sola
        if (esito.motivo !== null && esito.motivo !== presa.motivo) avvisa(idGdo, idKit);
        return true;
      }
    }
    // Un titolo confermato mentre si leggeva
    await this.rivalutaVolantini(idGdo, presa);
    avvisa(idGdo, idKit);
    return true;
  }

  /** Null se l'esito non si e' salvato, perche' il volantino e' tornato da leggere. */
  private async leggi(idGdo: string, corrente: { presa: Presa }, ferma?: AbortSignal): Promise<'certa' | 'da-confermare' | null> {
    const { idKit, improntaPdf, tentativi } = corrente.presa;
    // Un processo caduto tante volte su questo volantino cadrebbe ancora
    if (tentativi >= TENTATIVI_MASSIMI) throw new Error('La lettura si e\' interrotta piu\' volte');
    const { contenuto, privato } = await this.edizioni.leggiKit(idKit, idGdo);
    // Il kit ha gia' un altro PDF: si leggera' quello
    if (contenuto.improntaPdf !== improntaPdf) throw new LetturaFermata('Il PDF e\' cambiato');

    const letto = await leggiVolantino(
      { idKit, idPdf: privato.idPdf, proporzioni: contenuto.proporzioni, box: riquadriPerPagina(contenuto.offerte) },
      {
        grafiche: await graficheDellaGdo(idGdo),
        ultimoTentativo: tentativi + 1 >= TENTATIVI_MASSIMI,
        ferma,
        avanti: async () => {
          const rinnovata = ferma?.aborted ? null : await rinnovaPresa(corrente.presa);
          if (!rinnovata) throw new LetturaFermata('Il volantino non e\' piu\' di questa lettura');
          corrente.presa = rinnovata;
        },
      }
    );
    if (!await salvaLettura(idGdo, corrente.presa, letto)) return null;
    return isCerta(letto.lettura) ? 'certa' : 'da-confermare';
  }

  async pulisci(): Promise<void> {
    const idGdo = await idGdoCliente();
    // A sito spento le poche letture richieste restano: possono essere di promozioni finite da tempo
    if (!idGdo || !await sitoConfigurato(idGdo)) return;
    const tolte = await pulisciVesti(idGdo, oggi());
    if (tolte.letture + tolte.grafiche + tolte.immagini > 0) log.info('Veste del sito: pulizia', { ...tolte });
  }

  async chiediLettura(idGdo: string, volantino: VolantinoConPdf): Promise<void> {
    if (idGdo === await idGdoCliente() && !await sitoConfigurato(idGdo)) await chiediLettura(idGdo, volantino);
  }

  rileggi(idGdo: string, idKit: string, improntaPdf: string): Promise<void> {
    return rimettiDaLeggere(idGdo, { idKit, improntaPdf });
  }

  async creaGrafica(idGdo: string, volantino: VolantinoConPdf, { ruolo, scelta, testo }: GraficaDaCreare, idUtente: string): Promise<GraficaConosciuta> {
    const [letta, pdf] = await Promise.all([vesteLetta(idGdo, volantino), pdfDeiKit([volantino.idKit])]);
    const idPdf = pdf.get(volantino.idKit.toLowerCase())?.idOlimpoCloud;
    if (!letta || !idPdf || improntaDelPdf(idPdf) !== volantino.improntaPdf) {
      throw new BusinessError({ message: 'Il volantino non è ancora stato letto: riprova fra poco.', rule: 'Una grafica si sceglie sulla copertina già letta' });
    }
    const { copertina } = letta;
    const grafica = scelta.tipo === 'riquadro' ? graficaNelRiquadro(copertina, scelta.riquadro) : graficaDiElementi(copertina, scelta.elementi);
    if (!grafica) throw new BadRequestError({ message: 'Qui non c\'è nessun disegno: scegli un\'altra parte della copertina.' });
    if (ruolo === 'servizio' && grafica.segni.length === 0) {
      throw new BadRequestError({ message: 'Questo riquadro non ha disegni da riconoscere negli altri volantini: prendine una parte più grande.' });
    }

    const immagine = await this.estrai({ idPdf, pagina: 1, proporzione: copertina.proporzione }, grafica.elementi);
    const nuova = { id: randomUUID(), ruolo, segni: grafica.segni, testo: testo.trim() || null };
    const confermata = ruolo === 'servizio';
    await salvaGraficaScelta(idGdo, { ...nuova, improntaImmagine: immagine.impronta, confermataDa: confermata ? idUtente : null }, immagine, oggi());
    const { impronta, larghezza, altezza } = immagine;
    return { ...nuova, immagine: { impronta, larghezza, altezza }, confermata };
  }

  /** L'estratto per chi sta aspettando nella pagina: un errore si dice, non si rimanda. */
  private async estrai(pagina: Parameters<typeof estrattoPagina>[0], elementi: readonly number[]): Promise<EstrattoVeste> {
    try {
      return await estrattoPagina(pagina, elementi, 1200);
    } catch (errore) {
      log.error('Veste del sito: estratto non riuscito', errore);
      const attesaMs = attesaDiOlimpo(errore);
      if (attesaMs !== null) throw new ServiceUnavailableError({ message: motivoDellAttesa(errore), service: 'Olimpo', retryAfter: Math.round(attesaMs / 1000) });
      throw new ExternalApiError({ message: 'Il disegno scelto non si riesce a estrarre dal PDF: riprova, o scegli una parte più piccola.', service: 'Olimpo' });
    }
  }

  confermaGrafiche(idGdo: string, grafiche: ReadonlyArray<{ id: string; testo: string | null }>, idUtente: string, transaction: Transaction): Promise<void> {
    return segnaConfermate(idGdo, grafiche, idUtente, transaction);
  }

  rivaluta(idGdo: string): Promise<void> {
    return this.rivalutaVolantini(idGdo);
  }

  /** Uno alla volta, e intero solo quello che ha in copertina un titolo confermato. */
  private async rivalutaVolantini(idGdo: string, solo?: VolantinoConPdf): Promise<void> {
    const grafiche = await graficheDellaGdo(idGdo);
    if (!grafiche.some(({ ruolo, confermata }) => ruolo === 'titolo' && confermata)) return;
    for (const volantino of await vestiDaConfermare(idGdo, oggi(), solo)) {
      if (!puoAvereUnTitolo(volantino.segni, grafiche)) continue;
      const letta = await vesteLetta(idGdo, volantino);
      const titolo = letta && titoloConosciuto(letta.copertina, letta.lettura.titolo, grafiche);
      if (titolo) await rendiCerta(volantino, letta.lettaIl, { ...letta.lettura, titolo });
    }
  }
}
