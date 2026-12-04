import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream, promises as fsp } from 'node:fs';
import path from 'node:path';
import type { Readable } from 'node:stream';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { QueryTypes } from 'sequelize';
import {
  DIMENSIONE_MASSIMA_PDF,
  DIMENSIONE_PARTE,
  dimensioneDellaParte,
  DURATA_CARICAMENTO_MS,
  nomeFileValido,
  numeroParti,
  partiMancanti,
  stessoFile,
} from '../../../lib/correzioneVolantino/caricamento';
import type { FaseCaricamentoPdf, NuovoCaricamentoPdf, StatoCaricamentoPdf } from '../../../lib/correzioneVolantino/tipi';
import { HttpStatusCode } from '../../../lib/enums';
import { ApplicationError, BadRequestError, NotFoundError } from '../../../lib/errors';
import { UPLOAD_TMP_DIR } from '../config/percorsi';
import { sequelize } from '../db/SequelizeConnector';
import { log } from '../logger';
import { STATO_LAVORO } from '../models/lavori_in_background';
import { type Lavoro, mantieniVivo, registroLavori, type RegistroLavori } from './RegistroLavori';

/**
 * Il caricamento a parti del PDF che sostituisce quello di un volantino (spec correzione-volantino,
 * "Caricamento a parti del PDF del volantino"). Un PDF a 600 dpi supera i limiti di una richiesta sola:
 * il browser lo manda in parti da 16 MiB, ognuna salvata su disco appena arriva (mai tutta in memoria);
 * quando ci sono tutte il server le ricompone e manda il file a Olimpo leggendolo dal disco.
 *
 * Lo stato sta nel registro dei lavori (tipo TIPO_LAVORO_CARICAMENTO_PDF, chiave = kit): un caricamento
 * per kit alla volta, visibile da ogni worker. Le parti arrivate sono i file su disco (il registro non le
 * conta: richieste di parti diverse non si pestano i piedi), così un caricamento in pausa, o lasciato a
 * metà da una pagina chiusa, riprende dalle parti che mancano scegliendo di nuovo lo stesso file.
 *
 * Fasi: caricamento -> invio (a Olimpo) -> pronto (da confermare) -> confermato; oppure annullato, o
 * errore (l'invio a Olimpo è fallito: il file ricomposto resta e l'invio si può ripetere). Il PDF del
 * volantino cambia solo con la conferma (CorrezioneVolantinoService.sostituisciPdf).
 */

export const TIPO_LAVORO_CARICAMENTO_PDF = 'correzione_volantino_pdf';
export const CARTELLA_CARICAMENTI_PDF = path.join(UPLOAD_TMP_DIR, 'correzione-volantini');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NOME_PARTE = /^parte-(\d{5})$/;
const NOME_PDF = 'volantino.pdf';
/** Ogni quanto si salva (e si notifica) l'avanzamento dell'invio a Olimpo. */
const INTERVALLO_AVANZAMENTO_MS = 1000;
/** Ogni quanto si cercano le parti abbandonate: con la soglia sotto, spariscono entro DURATA_CARICAMENTO_MS. */
const INTERVALLO_PULIZIA_MS = 60 * 60 * 1000;
const ETA_ABBANDONO_MS = DURATA_CARICAMENTO_MS - INTERVALLO_PULIZIA_MS;

interface AvanzamentoCaricamento {
  idKit: string;
  nomeFile: string;
  dimensione: number;
  ultimaModifica: number;
  dimensioneParte: number;
  parti: number;
  fase: FaseCaricamentoPdf;
  inviati: number;
  avviatoIl: string;
  aggiornatoIl: string;
  nuovoPdf: StatoCaricamentoPdf['nuovoPdf'];
  errore: string | null;
}

/** Il file ricomposto da mandare a Olimpo. */
export interface FileDaInviare {
  percorso: string;
  nomeFile: string;
  md5: string;
  dimensione: number;
}

/** Manda il file a Olimpo: chi lo fa sta fuori (passaporto, meta del file del kit), così il gestore si prova da solo. */
export type InvioAOlimpo = (file: FileDaInviare, suByte: (inviati: number) => void, segnale: AbortSignal) => Promise<{ idOlimpo: string; pagine: number }>;

export type NotificaCaricamento = (evento: 'progress' | 'complete', stato: StatoCaricamentoPdf) => void;

/** Cambio di fase atomico nel registro: false se il lavoro non era in una delle fasi `da`. */
export type CambioFase = (id: string, da: readonly FaseCaricamentoPdf[], a: FaseCaricamentoPdf) => Promise<boolean>;

const cambiaFaseNelDb: CambioFase = async (id, da, a) => {
  const righe = await sequelize.query<{ id: string }>(
    `UPDATE lavori_in_background
        SET avanzamento = jsonb_set(jsonb_set(avanzamento, '{fase}', to_jsonb(:a::text)), '{errore}', 'null'::jsonb),
            heartbeat_at = NOW()
      WHERE id = :id AND tipo = :tipo AND stato = :inCorso AND avanzamento->>'fase' IN (:da)
      RETURNING id`,
    { replacements: { id, tipo: TIPO_LAVORO_CARICAMENTO_PDF, inCorso: STATO_LAVORO.IN_CORSO, da: [...da], a }, type: QueryTypes.SELECT },
  );
  return righe.length === 1;
};

const conflitto = (codice: string, message: string, details?: Record<string, unknown>) =>
  new ApplicationError({ name: 'CaricamentoPdfConflitto', code: codice, message, httpStatus: HttpStatusCode.CONFLICT, details });

const messaggio = (errore: unknown): string => (errore instanceof Error ? errore.message : String(errore));

/** Conta i byte che passano e si ferma oltre `massimo`. */
function contatore(massimo: number, conta: (byte: number) => void): Transform {
  let totale = 0;
  return new Transform({
    transform(pezzo: Buffer, _codifica, fatto) {
      totale += pezzo.length;
      conta(totale);
      if (totale > massimo) {
        fatto(new BadRequestError({ message: 'La parte è più lunga del previsto' }));
        return;
      }
      fatto(null, pezzo);
    },
  });
}

export interface OpzioniGestoreCaricamenti {
  cartellaBase?: string;
  cambiaFase?: CambioFase;
  adesso?: () => number;
  intervalloAvanzamentoMs?: number;
  intervalloBattitoMs?: number;
}

export class GestoreCaricamentiPdf {
  private readonly cartellaBase: string;
  private readonly cambiaFase: CambioFase;
  private readonly adesso: () => number;
  private readonly intervalloAvanzamentoMs: number;
  private readonly intervalloBattitoMs?: number;
  /** Gli invii a Olimpo in corso in questo worker: l'annullamento li ferma. */
  private readonly invii = new Map<string, AbortController>();
  private ultimaPulizia = 0;
  private timerPulizia: NodeJS.Timeout | null = null;

  constructor(private readonly registro: RegistroLavori = registroLavori, opzioni: OpzioniGestoreCaricamenti = {}) {
    this.cartellaBase = opzioni.cartellaBase ?? CARTELLA_CARICAMENTI_PDF;
    this.cambiaFase = opzioni.cambiaFase ?? cambiaFaseNelDb;
    this.adesso = opzioni.adesso ?? Date.now;
    this.intervalloAvanzamentoMs = opzioni.intervalloAvanzamentoMs ?? INTERVALLO_AVANZAMENTO_MS;
    this.intervalloBattitoMs = opzioni.intervalloBattitoMs;
  }

  // ─── Percorsi ──────────────────────────────────────────────────────

  private cartella(id: string): string {
    if (!UUID.test(id)) throw new NotFoundError({ message: 'Caricamento non trovato', entityType: 'CaricamentoPdf', entityId: id });
    return path.join(this.cartellaBase, id);
  }

  private percorsoParte(id: string, indice: number): string {
    return path.join(this.cartella(id), `parte-${String(indice).padStart(5, '0')}`);
  }

  private percorsoPdf(id: string): string {
    return path.join(this.cartella(id), NOME_PDF);
  }

  // ─── Lettura dello stato ───────────────────────────────────────────

  /** Le parti arrivate intere: i file su disco della dimensione giusta. */
  private async partiSuDisco(id: string, avanzamento: AvanzamentoCaricamento): Promise<number[]> {
    let nomi: string[];
    try {
      nomi = await fsp.readdir(this.cartella(id));
    } catch {
      return [];
    }
    const ricevute: number[] = [];
    for (const nome of nomi) {
      const trovato = NOME_PARTE.exec(nome);
      if (!trovato) continue;
      const indice = Number(trovato[1]);
      const attesa = dimensioneDellaParte(indice, avanzamento.dimensione, avanzamento.dimensioneParte);
      if (attesa === 0) continue;
      const info = await fsp.stat(path.join(this.cartella(id), nome)).catch(() => null);
      if (info?.size === attesa) ricevute.push(indice);
    }
    return ricevute.sort((a, b) => a - b);
  }

  private async statoDa(lavoro: Lavoro<AvanzamentoCaricamento>): Promise<StatoCaricamentoPdf> {
    const avanzamento = lavoro.avanzamento as AvanzamentoCaricamento;
    // Dopo il caricamento le parti sono gia' ricomposte (e cancellate): sono tutte arrivate
    const tutte = Array.from({ length: avanzamento.parti }, (_valore, indice) => indice);
    const ricevute = avanzamento.fase === 'caricamento' ? await this.partiSuDisco(lavoro.id, avanzamento) : tutte;
    // Un invio fermo (il worker che lo faceva si e' fermato) e' un errore: si puo' ripetere
    const fermo = avanzamento.fase === 'invio' && lavoro.interrotto;
    return {
      id: lavoro.id,
      idKit: avanzamento.idKit,
      nomeFile: avanzamento.nomeFile,
      dimensione: avanzamento.dimensione,
      ultimaModifica: avanzamento.ultimaModifica,
      dimensioneParte: avanzamento.dimensioneParte,
      parti: avanzamento.parti,
      ricevute,
      fase: fermo ? 'errore' : avanzamento.fase,
      inviati: avanzamento.inviati ?? 0,
      avviatoIl: avanzamento.avviatoIl,
      aggiornatoIl: fermo ? lavoro.heartbeatAt.toISOString() : avanzamento.aggiornatoIl,
      nuovoPdf: avanzamento.nuovoPdf ?? null,
      errore: fermo ? 'L\'invio a Olimpo si è interrotto: riprova' : avanzamento.errore ?? null,
    };
  }

  /** Il caricamento dell'utente; 404 se non c'è, è di un altro utente o non è un caricamento del PDF. */
  private async lavoroDellUtente(id: string, idUtente: string): Promise<Lavoro<AvanzamentoCaricamento>> {
    const lavoro = UUID.test(id) ? await this.registro.leggi<AvanzamentoCaricamento>(id) : undefined;
    if (!lavoro || lavoro.tipo !== TIPO_LAVORO_CARICAMENTO_PDF || lavoro.idUtente !== idUtente || !lavoro.avanzamento) {
      throw new NotFoundError({ message: 'Caricamento non trovato', entityType: 'CaricamentoPdf', entityId: id });
    }
    return lavoro;
  }

  async stato(id: string, idUtente: string): Promise<StatoCaricamentoPdf> {
    return this.statoDa(await this.lavoroDellUtente(id, idUtente));
  }

  /** L'ultimo caricamento dell'utente per il kit, se c'è. */
  async ultimo(idKit: string, idUtente: string): Promise<StatoCaricamentoPdf | null> {
    if (!UUID.test(idKit)) return null;
    const lavoro = await this.registro.ultimo<AvanzamentoCaricamento>(TIPO_LAVORO_CARICAMENTO_PDF, { chiave: idKit, idUtente });
    return lavoro?.avanzamento ? this.statoDa(lavoro) : null;
  }

  // ─── Avvio e parti ─────────────────────────────────────────────────

  /**
   * Un caricamento nuovo; o quello lasciato a metà dallo stesso utente con lo stesso file (nome,
   * dimensione e ultima modifica), che riprende dalle parti mancanti.
   */
  async avvia(richiesta: NuovoCaricamentoPdf, idUtente: string, idGdo: string | null): Promise<StatoCaricamentoPdf> {
    const nomeFile = nomeFileValido(richiesta?.nomeFile);
    if (!nomeFile) throw new BadRequestError({ message: 'Serve un file PDF' });
    const { dimensione, ultimaModifica } = richiesta;
    if (!Number.isSafeInteger(dimensione) || dimensione <= 0) throw new BadRequestError({ message: 'Dimensione del file non valida' });
    if (dimensione > DIMENSIONE_MASSIMA_PDF) throw new BadRequestError({ message: 'Il file è troppo grande' });
    if (typeof ultimaModifica !== 'number' || !Number.isFinite(ultimaModifica)) throw new BadRequestError({ message: 'Ultima modifica del file non valida' });
    if (!UUID.test(richiesta.idKit)) throw new BadRequestError({ message: 'Volantino non valido' });
    this.pulisciAbbandonatiOgniTanto();

    const file = { nomeFile, dimensione, ultimaModifica };
    const precedente = await this.registro.ultimo<AvanzamentoCaricamento>(TIPO_LAVORO_CARICAMENTO_PDF, { chiave: richiesta.idKit, idUtente });
    if (precedente && await this.riprendibile(precedente, file)) {
      await this.registro.battito(precedente.id);
      return this.statoDa(precedente);
    }

    const ora = new Date(this.adesso()).toISOString();
    const avanzamento: AvanzamentoCaricamento = {
      idKit: richiesta.idKit,
      nomeFile,
      dimensione,
      ultimaModifica,
      dimensioneParte: DIMENSIONE_PARTE,
      parti: numeroParti(dimensione, DIMENSIONE_PARTE),
      fase: 'caricamento',
      inviati: 0,
      avviatoIl: ora,
      aggiornatoIl: ora,
      nuovoPdf: null,
      errore: null,
    };
    const id = randomUUID();
    const avvio = await this.registro.avvia<AvanzamentoCaricamento>({
      id, tipo: TIPO_LAVORO_CARICAMENTO_PDF, chiave: richiesta.idKit, idUtente, idGdo, avanzamento,
    });
    if (!avvio.avviato) {
      const altro = avvio.lavoro;
      if (altro.idUtente === idUtente && altro.avanzamento && stessoFile(altro.avanzamento, file)) return this.statoDa(altro);
      throw conflitto('CARICAMENTO_PDF_IN_CORSO', 'Un altro caricamento del PDF di questo volantino è in corso');
    }
    await fsp.mkdir(this.cartella(id), { recursive: true });
    return this.statoDa(avvio.lavoro);
  }

  private async riprendibile(lavoro: Lavoro<AvanzamentoCaricamento>, file: { nomeFile: string; dimensione: number; ultimaModifica: number }): Promise<boolean> {
    const avanzamento = lavoro.avanzamento;
    if (!avanzamento || lavoro.stato !== STATO_LAVORO.IN_CORSO) return false;
    if (avanzamento.fase !== 'caricamento' && avanzamento.fase !== 'errore') return false;
    if (!stessoFile(avanzamento, file)) return false;
    if (this.adesso() - new Date(avanzamento.avviatoIl).getTime() > DURATA_CARICAMENTO_MS) return false;
    return fsp.stat(this.cartella(lavoro.id)).then(info => info.isDirectory(), () => false);
  }

  /** Lo stato del lavoro deve permettere ancora parti: in corso, in fase di caricamento. */
  private controllaInCaricamento(lavoro: Lavoro<AvanzamentoCaricamento>): AvanzamentoCaricamento {
    const avanzamento = lavoro.avanzamento as AvanzamentoCaricamento;
    if (lavoro.stato !== STATO_LAVORO.IN_CORSO || lavoro.annullamentoRichiesto) {
      throw conflitto('CARICAMENTO_PDF_CHIUSO', 'Il caricamento non è più attivo: ricomincia');
    }
    if (avanzamento.fase !== 'caricamento') {
      throw conflitto('CARICAMENTO_PDF_NON_IN_CORSO', 'Il caricamento è già completo');
    }
    return avanzamento;
  }

  /**
   * Salva la parte `indice` (da 0) letta dal corpo della richiesta: prima in un file temporaneo, poi
   * con il suo nome solo se la lunghezza è quella attesa (una parte interrotta non vale come arrivata).
   */
  async riceviParte(id: string, indice: number, corpo: Readable, lunghezzaDichiarata: number | null, idUtente: string): Promise<StatoCaricamentoPdf> {
    const lavoro = await this.lavoroDellUtente(id, idUtente);
    const avanzamento = this.controllaInCaricamento(lavoro);
    const attesa = Number.isInteger(indice) ? dimensioneDellaParte(indice, avanzamento.dimensione, avanzamento.dimensioneParte) : 0;
    if (attesa === 0) throw new BadRequestError({ message: `La parte ${indice} non esiste` });
    if (lunghezzaDichiarata !== null && lunghezzaDichiarata !== attesa) {
      throw new BadRequestError({ message: `La parte ${indice} deve essere di ${attesa} byte, non ${lunghezzaDichiarata}` });
    }

    await fsp.mkdir(this.cartella(id), { recursive: true });
    const finale = this.percorsoParte(id, indice);
    const temporaneo = `${finale}.${randomUUID()}.tmp`;
    let ricevuti = 0;
    try {
      await pipeline(corpo, contatore(attesa, byte => { ricevuti = byte; }), createWriteStream(temporaneo, { flags: 'wx' }));
      if (ricevuti !== attesa) throw new BadRequestError({ message: `Parte ${indice} incompleta: ${ricevuti} byte su ${attesa}` });
      await fsp.rename(temporaneo, finale);
    } catch (errore) {
      await fsp.rm(temporaneo, { force: true }).catch(() => undefined);
      throw errore;
    }
    // Solo il battito: lo stato non si riscrive a ogni parte (le parti sono i file)
    await this.registro.battito(id);
    return this.statoDa({ ...lavoro, avanzamento: { ...avanzamento, aggiornatoIl: new Date(this.adesso()).toISOString() } });
  }

  // ─── Invio a Olimpo ────────────────────────────────────────────────

  /**
   * Con tutte le parti arrivate: le ricompone e manda il file a Olimpo in background; risponde subito
   * con la fase "invio". L'avanzamento (byte inviati) e l'esito arrivano con `notifica`. Si può ripetere
   * dopo un errore dell'invio, senza ricaricare il file.
   */
  async completa(id: string, idUtente: string, invia: InvioAOlimpo, notifica: NotificaCaricamento): Promise<{ stato: StatoCaricamentoPdf; fine: Promise<StatoCaricamentoPdf> }> {
    const lavoro = await this.lavoroDellUtente(id, idUtente);
    const avanzamento = lavoro.avanzamento as AvanzamentoCaricamento;
    const ricomposto = await fsp.stat(this.percorsoPdf(id)).then(info => info.size === avanzamento.dimensione, () => false);
    if (avanzamento.fase === 'caricamento') {
      const mancanti = partiMancanti(avanzamento.parti, await this.partiSuDisco(id, avanzamento));
      if (mancanti.length > 0) {
        throw new BadRequestError({ message: `Mancano ${mancanti.length} parti del file`, details: { mancanti: mancanti.slice(0, 50) } });
      }
    } else if (avanzamento.fase === 'errore' && !ricomposto
      && partiMancanti(avanzamento.parti, await this.partiSuDisco(id, avanzamento)).length > 0) {
      throw conflitto('CARICAMENTO_PDF_DA_RIFARE', 'Il file non è più sul server: ricomincia il caricamento');
    } else if (avanzamento.fase !== 'errore') {
      // Già in invio, pronto o chiuso: niente da fare, si risponde con lo stato
      return { stato: await this.statoDa(lavoro), fine: this.statoDa(lavoro) };
    }
    // Una sola richiesta passa, anche fra worker diversi
    if (!await this.cambiaFase(id, ['caricamento', 'errore'], 'invio')) {
      const attuale = await this.lavoroDellUtente(id, idUtente);
      return { stato: await this.statoDa(attuale), fine: this.statoDa(attuale) };
    }
    const inInvio: AvanzamentoCaricamento = { ...avanzamento, fase: 'invio', inviati: 0, errore: null, aggiornatoIl: new Date(this.adesso()).toISOString() };
    const stato = await this.statoDa({ ...lavoro, avanzamento: inInvio, interrotto: false });
    return { stato, fine: this.esegui(lavoro, inInvio, invia, notifica) };
  }

  private async esegui(lavoro: Lavoro<AvanzamentoCaricamento>, avanzamento: AvanzamentoCaricamento, invia: InvioAOlimpo, notifica: NotificaCaricamento): Promise<StatoCaricamentoPdf> {
    const { id } = lavoro;
    const fermaBattito = mantieniVivo(this.registro, id, this.intervalloBattitoMs);
    const controllo = new AbortController();
    this.invii.set(id, controllo);
    let corrente = avanzamento;
    let ultimoSalvataggio = 0;
    const statoDi = (av: AvanzamentoCaricamento) => this.statoDa({ ...lavoro, avanzamento: av, interrotto: false });
    const salva = async (av: AvanzamentoCaricamento, forza = false) => {
      const ora = this.adesso();
      if (!forza && ora - ultimoSalvataggio < this.intervalloAvanzamentoMs) return;
      ultimoSalvataggio = ora;
      const { annullamentoRichiesto } = await this.registro.aggiorna(id, av);
      if (annullamentoRichiesto) controllo.abort();
      notifica('progress', await statoDi(av));
    };
    // I salvataggi dell'avanzamento uno dopo l'altro, e attesi prima di chiudere il lavoro: uno arrivato
    // dopo la fine riscriverebbe la fase "invio" su un lavoro già concluso.
    let salvataggi: Promise<void> = Promise.resolve();
    try {
      await salva(corrente, true);
      const file = await this.ricomponi(id, corrente);
      const nuovo = await invia(file, inviati => {
        corrente = { ...corrente, inviati, aggiornatoIl: new Date(this.adesso()).toISOString() };
        const av = corrente;
        salvataggi = salvataggi
          .then(() => salva(av))
          .catch(errore => log.warn('Avanzamento dell\'invio del PDF non salvato', { id, errore: messaggio(errore) }));
      }, controllo.signal);
      await salvataggi;
      corrente = {
        ...corrente,
        fase: 'pronto',
        inviati: corrente.dimensione,
        nuovoPdf: { idOlimpo: nuovo.idOlimpo, pagine: nuovo.pagine, stessoDelVolantino: false },
        aggiornatoIl: new Date(this.adesso()).toISOString(),
      };
      await this.registro.concludi(id, STATO_LAVORO.COMPLETATO, { avanzamento: corrente, risultato: corrente.nuovoPdf });
      await this.rimuoviCartella(id);
    } catch (errore) {
      await salvataggi;
      const annullato = controllo.signal.aborted;
      corrente = {
        ...corrente,
        fase: annullato ? 'annullato' : 'errore',
        errore: annullato ? null : `Invio a Olimpo non riuscito: ${messaggio(errore)}`,
        aggiornatoIl: new Date(this.adesso()).toISOString(),
      };
      if (annullato) {
        await this.registro.concludi(id, STATO_LAVORO.ANNULLATO, { avanzamento: corrente }).catch(() => undefined);
        await this.rimuoviCartella(id);
      } else {
        // Resta in corso con il file ricomposto: l'invio si può ripetere
        log.warn('Sostituzione del PDF: invio a Olimpo non riuscito', { id, idKit: corrente.idKit, errore: messaggio(errore) });
        await this.registro.aggiorna(id, corrente).catch(() => undefined);
      }
    } finally {
      fermaBattito();
      this.invii.delete(id);
    }
    const finale = await statoDi(corrente);
    notifica('complete', finale);
    return finale;
  }

  /** Unisce le parti nel file del volantino (una volta sola), calcolando l'MD5; poi le parti si cancellano. */
  private async ricomponi(id: string, avanzamento: AvanzamentoCaricamento): Promise<FileDaInviare> {
    const percorso = this.percorsoPdf(id);
    const hash = createHash('md5');
    const esistente = await fsp.stat(percorso).then(info => info.size === avanzamento.dimensione, () => false);
    if (esistente) {
      for await (const pezzo of createReadStream(percorso)) hash.update(pezzo as Buffer);
      return { percorso, nomeFile: avanzamento.nomeFile, md5: hash.digest('hex'), dimensione: avanzamento.dimensione };
    }
    const temporaneo = `${percorso}.${randomUUID()}.tmp`;
    const uscita = createWriteStream(temporaneo, { flags: 'wx' });
    try {
      for (let indice = 0; indice < avanzamento.parti; indice += 1) {
        await pipeline(
          createReadStream(this.percorsoParte(id, indice)),
          new Transform({ transform(pezzo: Buffer, _codifica, fatto) { hash.update(pezzo); fatto(null, pezzo); } }),
          uscita,
          { end: false },
        );
      }
      await new Promise<void>((risolvi, rifiuta) => uscita.end((errore?: Error | null) => (errore ? rifiuta(errore) : risolvi())));
      const info = await fsp.stat(temporaneo);
      if (info.size !== avanzamento.dimensione) throw new Error(`file ricomposto di ${info.size} byte invece di ${avanzamento.dimensione}`);
      await fsp.rename(temporaneo, percorso);
    } catch (errore) {
      uscita.destroy();
      await fsp.rm(temporaneo, { force: true }).catch(() => undefined);
      throw errore;
    }
    for (let indice = 0; indice < avanzamento.parti; indice += 1) {
      await fsp.rm(this.percorsoParte(id, indice), { force: true }).catch(() => undefined);
    }
    return { percorso, nomeFile: avanzamento.nomeFile, md5: hash.digest('hex'), dimensione: avanzamento.dimensione };
  }

  // ─── Annullamento, conferma, pulizia ───────────────────────────────

  /** Annulla il caricamento (anche durante l'invio) o scarta il PDF pronto; un PDF già confermato resta. */
  async annulla(id: string, idUtente: string): Promise<StatoCaricamentoPdf> {
    const lavoro = await this.lavoroDellUtente(id, idUtente);
    const avanzamento = lavoro.avanzamento as AvanzamentoCaricamento;
    if (avanzamento.fase === 'confermato') throw conflitto('CARICAMENTO_PDF_CONFERMATO', 'Il PDF è già stato sostituito: per tornare indietro usa il ripristino');
    if (avanzamento.fase === 'annullato') return this.statoDa(lavoro);
    if (avanzamento.fase === 'invio' && !lavoro.interrotto) {
      // Lo ferma il worker che lo sta mandando: questo se è qui, gli altri al prossimo salvataggio
      await this.registro.richiediAnnullamento(id);
      this.invii.get(id)?.abort();
      return this.statoDa({ ...lavoro, annullamentoRichiesto: true });
    }
    const annullato: AvanzamentoCaricamento = { ...avanzamento, fase: 'annullato', aggiornatoIl: new Date(this.adesso()).toISOString() };
    await this.registro.concludi(id, STATO_LAVORO.ANNULLATO, { avanzamento: annullato });
    await this.rimuoviCartella(id);
    return this.statoDa({ ...lavoro, avanzamento: annullato, stato: STATO_LAVORO.ANNULLATO });
  }

  /** Il PDF pronto da confermare per il kit; 409 se il caricamento non è in quella fase. */
  async pronto(id: string, idUtente: string, idKit: string): Promise<{ nomeFile: string; idOlimpo: string; pagine: number }> {
    const lavoro = await this.lavoroDellUtente(id, idUtente);
    const avanzamento = lavoro.avanzamento as AvanzamentoCaricamento;
    if (avanzamento.idKit.toLowerCase() !== idKit.toLowerCase()) throw new NotFoundError({ message: 'Caricamento non trovato', entityType: 'CaricamentoPdf', entityId: id });
    if (avanzamento.fase !== 'pronto' || !avanzamento.nuovoPdf) {
      throw conflitto('CARICAMENTO_PDF_NON_PRONTO', avanzamento.fase === 'confermato' ? 'Questo PDF è già stato confermato' : 'Il PDF non è ancora pronto');
    }
    return { nomeFile: avanzamento.nomeFile, idOlimpo: avanzamento.nuovoPdf.idOlimpo, pagine: avanzamento.nuovoPdf.pagine };
  }

  async segnaConfermato(id: string): Promise<void> {
    const lavoro = await this.registro.leggi<AvanzamentoCaricamento>(id);
    if (!lavoro?.avanzamento) return;
    const confermato: AvanzamentoCaricamento = { ...lavoro.avanzamento, fase: 'confermato', aggiornatoIl: new Date(this.adesso()).toISOString() };
    await this.registro.concludi(id, STATO_LAVORO.COMPLETATO, { avanzamento: confermato, risultato: lavoro.risultato });
  }

  private async rimuoviCartella(id: string): Promise<void> {
    await fsp.rm(this.cartella(id), { recursive: true, force: true }).catch(errore =>
      log.warn('Cartella del caricamento del PDF non cancellata', { id, errore: messaggio(errore) }));
  }

  /**
   * Cancella le cartelle dei caricamenti fermi da più di DURATA_CARICAMENTO_MS meno un giro di pulizia
   * (così, pulendo ogni ora, nessuna resta oltre DURATA_CARICAMENTO_MS); restituisce quante.
   */
  async pulisciAbbandonati(): Promise<number> {
    let nomi: string[];
    try {
      nomi = await fsp.readdir(this.cartellaBase);
    } catch {
      return 0;
    }
    let cancellate = 0;
    for (const nome of nomi) {
      if (!UUID.test(nome)) continue;
      const cartella = path.join(this.cartellaBase, nome);
      const info = await fsp.stat(cartella).catch(() => null);
      if (!info?.isDirectory() || this.adesso() - info.mtimeMs <= ETA_ABBANDONO_MS) continue;
      // Un invio in corso in questo worker tiene viva la sua cartella
      if (this.invii.has(nome)) continue;
      await fsp.rm(cartella, { recursive: true, force: true }).catch(() => undefined);
      cancellate += 1;
    }
    if (cancellate > 0) log.info('Caricamenti del PDF abbandonati cancellati', { cancellate });
    return cancellate;
  }

  /**
   * La pulizia ogni ora anche senza caricamenti nuovi: le parti abbandonate spariscono entro
   * DURATA_CARICAMENTO_MS. Una volta sola per processo; il timer non tiene vivo il processo.
   */
  avviaPuliziaPeriodica(): void {
    if (this.timerPulizia) return;
    this.timerPulizia = setInterval(() => this.pulisciAbbandonatiOgniTanto(), INTERVALLO_PULIZIA_MS);
    this.timerPulizia.unref();
  }

  // Al più una volta all'ora per processo: dal timer e all'avvio di un caricamento
  private pulisciAbbandonatiOgniTanto(): void {
    if (this.adesso() - this.ultimaPulizia < INTERVALLO_PULIZIA_MS - 1000) return;
    this.ultimaPulizia = this.adesso();
    void this.pulisciAbbandonati().catch(errore => log.warn('Pulizia dei caricamenti del PDF non riuscita', { errore: messaggio(errore) }));
  }
}

export const caricamentiPdfVolantino = new GestoreCaricamentiPdf();
