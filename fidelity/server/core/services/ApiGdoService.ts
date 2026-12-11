import crypto from 'node:crypto';
import dayjs from 'dayjs';
import { QueryTypes } from 'sequelize';
import { BadRequestError, NotFoundError } from '../../../lib/errors';
import config from '../config';
import { sequelize } from '../db/SequelizeConnector';
import { log } from '../logger';
import { ApiGdoChiave } from '../models/api_gdo';
import { impaginaDaPosizione, impaginaRighe, ordinaRighe, proiettaRiga, type Pagina } from '../utils/apiQuery';
import { calcola } from '../utils/campiCalcolatiApi';
import { campiUrlDi, datoDi, descrivi, urlCompleto, type DatoApi, type OpzioniLettura, type SorgentiDati } from '../utils/catalogoDatiApi';
import { campoChiesto, type FormaRichiesta } from '../utils/formaRichiestaApi';
import { MAX_RIGHE_INCORPORATE, inParallelo, riempiModello, type IncorporaValidata } from '../utils/incorporaDatiApi';
import { creaCursore, improntaRichiesta, leggiCursore } from '../utils/cursoreApi';
import { SORGENTI_PROVA } from '../utils/datiProvaApi';
import { ErroreApi } from '../utils/erroriApi';
import { BUDGET_LETTURE_COLLEGATE, BUDGET_TEMPO_MS, GIORNI_AVVISO_SCADENZA } from '../utils/limitiApi';
import { validaOpzioniChiave } from '../utils/opzioniChiaveApi';
import type { RispostaInterfaccia } from '../utils/paginaInterfacciaApi';
import { intervalloDaParametri, PARAMETRI_DATE_VALIDITA, richiedeIntervallo, type IntervalloValidita } from '../utils/dateDinamicheApi';
import { risolviParametri } from '../utils/parametriApi';
import { leggiRichiesta, validaRichiesta } from '../utils/richiestaDatiApi';

/**
 * La riga con il valore del percorso reso completo (anche un elenco di indirizzi, o un campo di ogni voce di un
 * elenco di oggetti come copertine.anteprima); le altre parti restano le stesse.
 */
const conIndirizziCompleti = (riga: unknown, percorso: string[], origine: string): unknown => {
  if (percorso.length === 0) return Array.isArray(riga) ? riga.map(v => urlCompleto(v, origine)) : urlCompleto(riga, origine);
  if (Array.isArray(riga)) return riga.map(voce => conIndirizziCompleti(voce, percorso, origine));
  if (!riga || typeof riga !== 'object') return riga;
  const [primo, ...resto] = percorso;
  if (!Object.prototype.hasOwnProperty.call(riga, primo)) return riga;
  const oggetto = riga as Record<string, unknown>;
  return { ...oggetto, [primo]: conIndirizziCompleti(oggetto[primo], resto, origine) };
};

export const impronta = (chiave: string): string => crypto.createHash('sha256').update(chiave, 'utf8').digest('hex');

export const generaChiaveGdo = (): string => `fid_${crypto.randomBytes(24).toString('hex')}`;

const nonTrovato = (cosa: string, id?: string): never => {
  throw new NotFoundError({ message: `${cosa} non trovato`, entityType: cosa, entityId: id });
};

export interface EsitoDato extends Pagina<Record<string, unknown>> {
  aggiornato_il: string;
  /** L'intervallo di validità applicato, con le date già calcolate; assente se la chiamata non lo chiede. */
  validita?: IntervalloValidita;
  /** Il cursore della pagina dopo; null se è l'ultima. */
  prossimo_cursore: string | null;
}

/** La chiave riconosciuta, con i suoi limiti. */
export interface ChiaveRiconosciuta {
  idChiave: string;
  idGdo: string;
  prefisso: string;
  datiAmmessi: string[];
  ipAmmessi: string[];
  limiteMinuto: number | null;
  prova: boolean;
}

export interface ContestoChiamata {
  /** Chiave di prova: dati d'esempio. */
  prova?: boolean;
  /** Quando è iniziata la chiamata, per il budget di tempo. */
  inizio?: number;
}

/**
 * Chiavi e dati delle API di una GDO (spec fidelity/api-per-gdo). Ogni metodo lavora su una GDO sola:
 * quella dell'utente, o quella scelta da chi opera per più GDO. Una chiave di un'altra GDO non esiste.
 * Di una chiamata non si salva niente: la richiesta decide parametri, campi, calcolati e ordine.
 */
export class ApiGdoService {
  constructor(
    private readonly sorgenti: SorgentiDati,
    /** I dati dell'installazione, dichiarati dalla sua libreria agenzia (catalogoDi): vuoto se non ne dichiara. */
    private readonly dati: () => readonly DatoApi[],
    private readonly adesso: () => Date = () => new Date()
  ) { }

  // ─── Chiavi ──────────────────────────────────────────────────────────────

  async elencaChiavi(idGdo: string) {
    const chiavi = await ApiGdoChiave.findAll({
      where: { id_gdo: idGdo },
      attributes: { exclude: ['impronta'] },
      order: [['creata_il', 'DESC']],
      raw: true,
    });
    const ora = dayjs();
    return chiavi.map(c => ({
      ...c,
      scaduta: dayjs(c.scade_il).isBefore(ora),
      in_scadenza: !c.revocata_il && dayjs(c.scade_il).isAfter(ora) && dayjs(c.scade_il).isBefore(ora.add(GIORNI_AVVISO_SCADENZA, 'day')),
    }));
  }

  /** La chiave in chiaro esce solo da qui: a riposo resta l'impronta. */
  async generaChiave(idGdo: string, opzioniGrezze: unknown) {
    const o = validaOpzioniChiave(typeof opzioniGrezze === 'string' ? { etichetta: opzioniGrezze } : opzioniGrezze, this.dati());
    const chiave = generaChiaveGdo();
    const riga = await ApiGdoChiave.create({
      id_gdo: idGdo,
      etichetta: o.etichetta,
      impronta: impronta(chiave),
      prefisso: chiave.slice(0, 12),
      scade_il: dayjs().add(o.scadenzaGiorni, 'day').toDate(),
      dati_ammessi: o.datiAmmessi,
      ip_ammessi: o.ipAmmessi,
      limite_minuto: o.limiteMinuto,
      prova: o.prova,
    });
    return { id_chiave: riga.id_chiave, etichetta: o.etichetta, prefisso: riga.prefisso, creata_il: riga.creata_il, scade_il: riga.scade_il, prova: o.prova, chiave };
  }

  async revocaChiave(idGdo: string, idChiave: string) {
    const [aggiornate] = await ApiGdoChiave.update(
      { revocata_il: new Date() },
      { where: { id_chiave: idChiave, id_gdo: idGdo, revocata_il: null } }
    );
    if (!aggiornate) nonTrovato('Chiave', idChiave);
  }

    // ─── Catalogo ────────────────────────────────────────────────────────────

  /** I dati che la GDO può chiamare, con i loro parametri e campi. */
  catalogo() {
    return this.dati().map(descrivi);
  }

  /** I dati dell'installazione con le loro letture: servono allo schema OpenAPI. */
  datiDelCatalogo(): readonly DatoApi[] {
    return this.dati();
  }

  /**
   * La pagina HTML dimostrativa di una risposta del dato, solo per la prova con la sessione (spec api-per-gdo,
   * "Interfaccia dimostrativa solo nella prova"): la scrive il dato con le righe del JSON della prova. Un dato
   * senza interfaccia è un errore su interfaccia, come gli altri errori della prova.
   */
  paginaDimostrativa(codice: string, risposta: RispostaInterfaccia): string {
    const dato = datoDi(this.dati(), codice) ?? nonTrovato('Dato', codice);
    if (!dato.interfaccia) {
      throw new BadRequestError({ message: `Il dato ${codice} non ha un'interfaccia dimostrativa: provalo senza`, details: { codice: 'PARAMETRO_NON_VALIDO', parametro: 'interfaccia' } });
    }
    return dato.interfaccia(risposta);
  }

  // ─── Chiamate ────────────────────────────────────────────────────────────

  /** Riconosce la chiave presentata. Sconosciuta, revocata o scaduta: non autenticata, con il suo codice. */
  async autenticaChiave(chiave: string): Promise<ChiaveRiconosciuta> {
    const riga = await ApiGdoChiave.findOne({ where: { impronta: impronta(chiave) } });
    if (!riga || riga.revocata_il) throw new ErroreApi(401, 'CHIAVE_NON_VALIDA', 'API Key non valida o revocata');
    if (dayjs(riga.scade_il).isBefore(dayjs())) throw new ErroreApi(401, 'CHIAVE_SCADUTA', 'API Key scaduta: generane una nuova');
    // Senza attendere: l'ultimo uso non deve rallentare la risposta
    riga.update({ ultimo_uso: new Date() }).catch(errore => log.warn('Ultimo uso della chiave API non aggiornato', { errore: String(errore) }));
    return {
      idChiave: riga.id_chiave, idGdo: riga.id_gdo, prefisso: riga.prefisso, datiAmmessi: riga.dati_ammessi ?? [],
      ipAmmessi: riga.ip_ammessi ?? [], limiteMinuto: riga.limite_minuto, prova: riga.prova,
    };
  }

  /** Quanto e come è stata usata una chiave nelle ultime 24 ore e nei 7 giorni (dalle statistiche delle chiamate). */
  async usoChiave(idGdo: string, idChiave: string) {
    const chiave = await ApiGdoChiave.findOne({ where: { id_chiave: idChiave, id_gdo: idGdo }, raw: true });
    if (!chiave) return nonTrovato('Chiave', idChiave);
    const parametri = { prefisso: `${chiave.prefisso}...`, ruolo: `gdo:${idGdo}`, dal: dayjs().subtract(7, 'day').toDate() };
    const [riepilogo] = await sequelize.query<{
      ultime_24h: string; ultimi_7g: string; errori: string; limitate: string; mediana_ms: number | null; p95_ms: number | null;
    }>(
      `SELECT
         COUNT(*) FILTER (WHERE timestamp_richiesta >= NOW() - INTERVAL '24 hours') AS ultime_24h,
         COUNT(*) AS ultimi_7g,
         COUNT(*) FILTER (WHERE codice_risposta >= 400 AND codice_risposta <> 429) AS errori,
         COUNT(*) FILTER (WHERE codice_risposta = 429) AS limitate,
         percentile_cont(0.5) WITHIN GROUP (ORDER BY tempo_risposta_ms) AS mediana_ms,
         percentile_cont(0.95) WITHIN GROUP (ORDER BY tempo_risposta_ms) AS p95_ms
       FROM statistiche_api
       WHERE api_key_utilizzata = :prefisso AND ruolo_utente = :ruolo AND timestamp_richiesta >= :dal`,
      { replacements: parametri, type: QueryTypes.SELECT }
    );
    const perDato = await sequelize.query<{ endpoint: string; richieste: string }>(
      `SELECT endpoint, COUNT(*) AS richieste FROM statistiche_api
       WHERE api_key_utilizzata = :prefisso AND ruolo_utente = :ruolo AND timestamp_richiesta >= :dal
       GROUP BY endpoint ORDER BY COUNT(*) DESC LIMIT 5`,
      { replacements: parametri, type: QueryTypes.SELECT }
    );
    const totale = Number(riepilogo?.ultimi_7g ?? 0);
    const arrotonda = (v: number | null | undefined) => (v === null || v === undefined ? null : Math.round(v));
    return {
      ultime_24h: Number(riepilogo?.ultime_24h ?? 0),
      ultimi_7g: totale,
      errori: Number(riepilogo?.errori ?? 0),
      percentuale_errori: totale > 0 ? Math.round((Number(riepilogo?.errori ?? 0) / totale) * 1000) / 10 : 0,
      limitate: Number(riepilogo?.limitate ?? 0),
      mediana_ms: arrotonda(riepilogo?.mediana_ms),
      p95_ms: arrotonda(riepilogo?.p95_ms),
      ultimo_uso: chiave.ultimo_uso,
      dati_piu_chiamati: perDato.map(d => ({ dato: d.endpoint.replace(/^\/api\/v1\/q\//, ''), richieste: Number(d.richieste) })),
    };
  }

  /**
   * Legge un dato del catalogo con la richiesta di chi chiama: la stessa per la chiave e per la prova con la
   * sessione. Il dato è quello di adesso, letto dai servizi delle pagine di visualizzazione (o i dati d'esempio
   * per una chiave di prova). Con `incorpora` ogni riga della pagina porta anche i dati collegati richiesti.
   */
  async eseguiDato(idGdo: string, codice: string, corpo: unknown, indirizzo: unknown, origine: string, contesto: ContestoChiamata = {}): Promise<EsitoDato> {
    const inizio = contesto.inizio ?? Date.now();
    const sorgenti = contesto.prova ? SORGENTI_PROVA : this.sorgenti;
    const catalogo = this.dati();
    const dato = datoDi(catalogo, codice) ?? nonTrovato('Dato', codice);
    const richiesta = validaRichiesta(leggiRichiesta(corpo, indirizzo), dato, catalogo);
    const scadenza = inizio + BUDGET_TEMPO_MS;

    // Il cursore vale solo per la stessa richiesta, della stessa GDO
    const improntaDellaRichiesta = improntaRichiesta({
      g: idGdo, d: codice, p: richiesta.parametri, c: richiesta.campi, l: richiesta.liberi, k: richiesta.calcolati, o: richiesta.ordina_per, v: richiesta.ordine, r: richiesta.righe_per_pagina,
      i: richiesta.incorpora.map(c => ({ d: c.dato.codice, c: c.come, m: c.modello, f: c.campi, l: c.liberi, k: c.calcolati, o: c.ordina_per, v: c.ordine, u: c.uno })),
    });
    const posizione = richiesta.cursore ? leggiCursore(richiesta.cursore, improntaDellaRichiesta, config.FICO_SECRET) : null;

    const opzioni = { chiesto: campoChiesto(richiesta), scadenza };
    const righe = await dato.leggi(sorgenti, richiesta.parametri, idGdo, opzioni);
    const lettoIl = this.adesso().toISOString();

    // Ogni riga di uscita ricorda la sua riga grezza: i dati collegati si riempiono da quella
    const grezze = new Map<object, unknown>();
    const uscita = this.proietta(dato, richiesta, righe, origine, grezze);
    const ordinata = ordinaRighe(uscita, richiesta.ordina_per, richiesta.ordine);
    const pagina = posizione !== null
      ? impaginaDaPosizione(ordinata, richiesta.righe_per_pagina, posizione)
      : (() => {
        const p = impaginaRighe(ordinata, richiesta.righe_per_pagina, richiesta.pagina, undefined);
        const prossimo = p.pagina * p.righe_per_pagina;
        return { ...p, prossimo: prossimo < p.totale ? prossimo : null };
      })();

    // I campi che costano (un'immagine da ritagliare) solo per le righe della pagina restituita
    if (dato.completaPagina && pagina.dati.length > 0) {
      pagina.dati = await this.completa(dato, richiesta, sorgenti, pagina.dati, grezze, idGdo, origine, opzioni);
    }
    if (richiesta.incorpora.length > 0) {
      await this.incorpora(idGdo, sorgenti, richiesta.incorpora, pagina.dati, grezze, origine, inizio);
    }
    const { prossimo, ...resto } = pagina;
    const validita = intervalloDaParametri(richiesta.parametri);
    return { ...resto, ...(validita ? { validita } : {}), prossimo_cursore: prossimo === null ? null : creaCursore(prossimo, improntaDellaRichiesta, config.FICO_SECRET), aggiornato_il: lettoIl };
  }

  /**
   * Le righe della pagina completate dal dato (DatoApi.completaPagina) e proiettate di nuovo, nello stesso
   * ordine: i campi calcolati vedono anche i valori aggiunti.
   */
  private async completa(
    dato: DatoApi,
    forma: FormaRichiesta,
    sorgenti: SorgentiDati,
    pagina: Record<string, unknown>[],
    grezze: Map<object, unknown>,
    idGdo: string,
    origine: string,
    opzioni: OpzioniLettura
  ): Promise<Record<string, unknown>[]> {
    const lette = pagina.map(riga => grezze.get(riga));
    const complete = await dato.completaPagina!(sorgenti, lette, idGdo, opzioni);
    return this.proietta(dato, forma, complete, origine, grezze);
  }

  /** Dalle righe lette alle righe di uscita: indirizzi completi, campi scelti (annidati o rinominati), campi dell'installazione, calcolati. */
  private proietta(
    dato: DatoApi,
    forma: FormaRichiesta,
    righe: unknown[],
    origine: string,
    grezze?: Map<object, unknown>
  ): Record<string, unknown>[] {
    const contesto = { origine };
    // Gli indirizzi che Fidelity restituisce (miniature, copertine, foto) escono completi, non relativi:
    // si completano nella riga letta, così valgono anche per un oggetto chiesto intero e per i calcolati
    const campiUrl = [...campiUrlDi(dato)];
    return righe.map(letta => {
      const riga = campiUrl.reduce((r, percorso) => conIndirizziCompleti(r, percorso.split('.'), origine), letta);
      const proiettata = proiettaRiga(riga, forma.campi, forma.liberi);
      // Un calcolato con il nome di un campo dell'installazione prende il suo posto: vince il nome scelto da chi chiama
      for (const calcolato of forma.calcolati) proiettata[calcolato.come] = calcola(riga, calcolato, contesto);
      grezze?.set(proiettata, riga);
      return proiettata;
    });
  }

  /**
   * Legge i dati collegati per le righe della pagina, al più LETTURE_IN_PARALLELO alla volta, dentro il budget
   * della chiamata (letture e tempo). Un parametro che resta vuoto per una riga lascia quel dato collegato
   * vuoto; una richiesta sbagliata nel dato collegato è un errore di tutta la chiamata, con il dato indicato.
   */
  private async incorpora(
    idGdo: string,
    sorgenti: SorgentiDati,
    collegati: IncorporaValidata[],
    pagina: Record<string, unknown>[],
    grezze: Map<object, unknown>,
    origine: string,
    inizio: number
  ): Promise<void> {
    const letture = collegati.length * pagina.length;
    if (letture > BUDGET_LETTURE_COLLEGATE) {
      throw new ErroreApi(422, 'BUDGET_SUPERATO', `La chiamata richiederebbe ${letture} letture di dati collegati (massimo ${BUDGET_LETTURE_COLLEGATE}): riduci righe_per_pagina o i dati collegati`, 'righe_per_pagina');
    }
    const scadenza = inizio + BUDGET_TEMPO_MS;
    const compiti: (() => Promise<void>)[] = [];
    collegati.forEach((c, i) => {
      for (const riga of pagina) {
        compiti.push(async () => {
          if (Date.now() > scadenza) throw new ErroreApi(422, 'BUDGET_SUPERATO', `La chiamata supera i ${BUDGET_TEMPO_MS / 1000} secondi: riduci righe_per_pagina o i dati collegati`);
          const parametri = riempiModello(c.modello, grezze.get(riga));
          const mancano = c.dato.parametri.some(p => p.obbligatorio && (parametri[p.nome] === undefined || (Array.isArray(parametri[p.nome]) && (parametri[p.nome] as unknown[]).length === 0)))
            // Le date prese dalla riga che restano vuote: come un parametro obbligatorio vuoto, il dato collegato è vuoto
            || (richiedeIntervallo(c.dato.parametri.map(p => p.nome)) && PARAMETRI_DATE_VALIDITA.every(nome => parametri[nome] === undefined));
          if (mancano) {
            riga[c.come] = c.uno ? null : [];
            return;
          }
          let risolti: Record<string, unknown>;
          try {
            risolti = risolviParametri(c.dato.parametri, parametri);
          } catch (errore) {
            const e = errore as { message?: string; details?: { codice?: string; parametro?: string } };
            throw new ErroreApi(400, (e.details?.codice as ErroreApi['codice']) ?? 'RICHIESTA_NON_VALIDA', `incorpora[${i}] (${c.dato.codice}): ${e.message ?? 'richiesta non valida'}`, e.details?.parametro);
          }
          const opzioni = { chiesto: campoChiesto(c), scadenza };
          const lette = (await c.dato.leggi(sorgenti, risolti, idGdo, opzioni)).slice(0, MAX_RIGHE_INCORPORATE);
          const complete = c.dato.completaPagina ? await c.dato.completaPagina(sorgenti, lette, idGdo, opzioni) : lette;
          const figlie = ordinaRighe(this.proietta(c.dato, c, complete, origine), c.ordina_per, c.ordine);
          riga[c.come] = c.uno ? (figlie[0] ?? null) : figlie;
        });
      }
    });
    await inParallelo(compiti);
  }
}
