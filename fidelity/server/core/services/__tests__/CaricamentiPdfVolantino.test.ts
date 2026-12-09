import { createHash, randomUUID } from 'node:crypto';
import { promises as fsp } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DIMENSIONE_PARTE, DURATA_CARICAMENTO_MS, numeroParti } from '../../../../lib/correzioneVolantino/caricamento';
import type { FaseCaricamentoPdf, StatoCaricamentoPdf } from '../../../../lib/correzioneVolantino/tipi';
import { RegistroLavoriInMemoria } from '../../../__tests__/registroLavoriInMemoria';
import { STATO_LAVORO } from '../../models/lavori_in_background';
import {
  type CambioFase,
  type FileDaInviare,
  GestoreCaricamentiPdf,
  type InvioAOlimpo,
  type NotificaCaricamento,
  type OpzioniGestoreCaricamenti,
  TIPO_LAVORO_CARICAMENTO_PDF,
} from '../CaricamentiPdfVolantino';

vi.mock('../../logger', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

// Il caricamento a parti del PDF che sostituisce quello di un volantino (spec correzione-volantino,
// "Caricamento a parti del PDF del volantino"): lo stato nel registro dei lavori (qui in memoria),
// le parti su disco (qui in una cartella temporanea), l'invio a Olimpo finto.

const UTENTE = 'superadmin-1';
const ALTRO_UTENTE = 'superadmin-2';
const GDO = 'gdo-di-prova';
const ULTIMA_MODIFICA = 1_764_000_000_000;
const CONTENUTO = Buffer.from('%PDF-1.7 volantino di prova');

/** Come lo UPDATE atomico su lavori_in_background: cambia fase solo da una delle fasi `da`, in corso. */
function cambioFaseInMemoria(registro: RegistroLavoriInMemoria): CambioFase {
  return async (id, da, a) => {
    const riga = registro.righe.get(id);
    const fase = riga?.avanzamento?.fase as FaseCaricamentoPdf | undefined;
    if (!riga || riga.tipo !== TIPO_LAVORO_CARICAMENTO_PDF || riga.stato !== STATO_LAVORO.IN_CORSO || !fase || !da.includes(fase)) return false;
    riga.avanzamento = { ...riga.avanzamento, fase: a, errore: null };
    riga.heartbeat_at = new Date();
    return true;
  };
}

const md5 = (dati: Buffer) => createHash('md5').update(dati).digest('hex');

const corpo = (...pezzi: Buffer[]): Readable => Readable.from(pezzi);

/** Le promesse respinte con un errore dell'applicazione: stato HTTP ed eventuale codice. */
const respintaCon = (httpStatus: number, code?: string) => expect.objectContaining({ httpStatus, ...(code ? { code } : {}) });

describe('GestoreCaricamentiPdf', () => {
  let cartellaBase: string;
  let registro: RegistroLavoriInMemoria;
  let ora: number;
  let gestore: GestoreCaricamentiPdf;
  let idKit: string;

  const nuovoGestore = (opzioni: OpzioniGestoreCaricamenti = {}) => new GestoreCaricamentiPdf(registro, {
    cartellaBase,
    cambiaFase: cambioFaseInMemoria(registro),
    adesso: () => ora,
    intervalloAvanzamentoMs: 0,
    intervalloBattitoMs: 5,
    ...opzioni,
  });

  beforeEach(async () => {
    cartellaBase = await fsp.mkdtemp(path.join(os.tmpdir(), 'caricamenti-pdf-'));
    registro = new RegistroLavoriInMemoria();
    ora = Date.now();
    gestore = nuovoGestore();
    idKit = randomUUID();
  });

  afterEach(async () => {
    await fsp.rm(cartellaBase, { recursive: true, force: true });
  });

  const richiesta = (contenuto: Buffer = CONTENUTO, nomeFile = 'volantino corretto.pdf', ultimaModifica = ULTIMA_MODIFICA) => ({
    idKit, nomeFile, dimensione: contenuto.length, ultimaModifica,
  });

  const fileNellaCartella = async (id: string): Promise<string[]> => (await fsp.readdir(path.join(cartellaBase, id))).sort();

  const esiste = (percorso: string) => fsp.stat(percorso).then(() => true, () => false);

  /**
   * Le parti sono di 16 MiB e il gestore non permette di cambiarle: per provare la ricomposizione di
   * più parti senza file da decine di MB, il caricamento salvato nel registro (che è finto) si riscrive
   * con parti di pochi byte. Il gestore legge dimensioneParte e parti sempre dal registro.
   */
  function partiPiccole(id: string, dimensioneParte: number): void {
    const riga = registro.righe.get(id)!;
    riga.avanzamento = { ...riga.avanzamento, dimensioneParte, parti: numeroParti(riga.avanzamento.dimensione, dimensioneParte) };
  }

  /** Un invio a Olimpo finto: legge il file ricomposto dal disco, dice di aver mandato tutto e risponde. */
  function invioRiuscito(risposta = { idOlimpo: 'olimpo-pdf-nuovo', pagine: 24 }) {
    const ricevuti: Array<{ file: FileDaInviare; byte: Buffer }> = [];
    const invia = vi.fn<InvioAOlimpo>(async (file, suByte) => {
      ricevuti.push({ file, byte: await fsp.readFile(file.percorso) });
      suByte(file.dimensione);
      return risposta;
    });
    return { invia, ricevuti };
  }

  function notifiche() {
    const eventi: Array<{ evento: 'progress' | 'complete'; stato: StatoCaricamentoPdf }> = [];
    const notifica = vi.fn<NotificaCaricamento>((evento, stato) => { eventi.push({ evento, stato }); });
    return { notifica, eventi };
  }

  /** Avvia il caricamento di `contenuto` e ne manda l'unica parte. */
  async function caricato(contenuto: Buffer = CONTENUTO): Promise<StatoCaricamentoPdf> {
    const avviato = await gestore.avvia(richiesta(contenuto), UTENTE, GDO);
    return gestore.riceviParte(avviato.id, 0, corpo(contenuto), contenuto.length, UTENTE);
  }

  /** Un caricamento arrivato fino a "pronto", con il PDF nuovo su Olimpo. */
  async function pronto(contenuto: Buffer = CONTENUTO): Promise<StatoCaricamentoPdf> {
    const { id } = await caricato(contenuto);
    const { fine } = await gestore.completa(id, UTENTE, invioRiuscito().invia, notifiche().notifica);
    const finale = await fine;
    expect(finale.fase).toBe('pronto');
    return finale;
  }

  // ─── Avvio ─────────────────────────────────────────────────────────

  it('avvia crea il caricamento nel registro, in fase di caricamento, con la sua cartella', async () => {
    const stato = await gestore.avvia(richiesta(), UTENTE, GDO);

    expect(stato).toMatchObject({
      idKit,
      nomeFile: 'volantino corretto.pdf',
      dimensione: CONTENUTO.length,
      ultimaModifica: ULTIMA_MODIFICA,
      dimensioneParte: DIMENSIONE_PARTE,
      parti: 1,
      ricevute: [],
      fase: 'caricamento',
      inviati: 0,
      nuovoPdf: null,
      errore: null,
    });
    expect(registro.righe.get(stato.id)).toMatchObject({
      tipo: TIPO_LAVORO_CARICAMENTO_PDF, chiave: idKit, id_utente: UTENTE, id_gdo: GDO, stato: STATO_LAVORO.IN_CORSO,
    });
    expect((await fsp.stat(path.join(cartellaBase, stato.id))).isDirectory()).toBe(true);
  });

  it('avvia rifiuta un file che non è un PDF, una dimensione o una data non valide e un volantino che non è un UUID', async () => {
    await expect(gestore.avvia({ ...richiesta(), nomeFile: 'volantino.jpg' }, UTENTE, GDO)).rejects.toEqual(respintaCon(400));
    await expect(gestore.avvia({ ...richiesta(), dimensione: 0 }, UTENTE, GDO)).rejects.toEqual(respintaCon(400));
    await expect(gestore.avvia({ ...richiesta(), dimensione: 1.5 }, UTENTE, GDO)).rejects.toEqual(respintaCon(400));
    await expect(gestore.avvia({ ...richiesta(), ultimaModifica: Number.NaN }, UTENTE, GDO)).rejects.toEqual(respintaCon(400));
    await expect(gestore.avvia({ ...richiesta(), idKit: 'non-un-uuid' }, UTENTE, GDO)).rejects.toEqual(respintaCon(400));
    expect(registro.righe.size).toBe(0);
  });

  it('lo stesso file scelto di nuovo dallo stesso utente riprende il caricamento con le parti già arrivate, anche da un altro worker', async () => {
    const contenuto = Buffer.from('0123456789');
    const avviato = await gestore.avvia(richiesta(contenuto), UTENTE, GDO);
    partiPiccole(avviato.id, 4);
    await gestore.riceviParte(avviato.id, 0, corpo(Buffer.from('0123')), 4, UTENTE);

    const ripreso = await gestore.avvia(richiesta(contenuto), UTENTE, GDO);
    // Un altro worker condivide il registro e la cartella, non la memoria
    const dallAltroWorker = await nuovoGestore().avvia(richiesta(contenuto), UTENTE, GDO);

    expect(ripreso).toMatchObject({ id: avviato.id, fase: 'caricamento', parti: 3, ricevute: [0] });
    expect(dallAltroWorker).toMatchObject({ id: avviato.id, ricevute: [0] });
    expect(registro.righe.size).toBe(1);
  });

  it('mentre un caricamento è attivo, un altro file dello stesso utente o lo stesso file di un altro utente ricevono 409', async () => {
    const primo = await gestore.avvia(richiesta(), UTENTE, GDO);

    await expect(gestore.avvia(richiesta(Buffer.from('%PDF altro file')), UTENTE, GDO))
      .rejects.toEqual(respintaCon(409, 'CARICAMENTO_PDF_IN_CORSO'));
    await expect(gestore.avvia(richiesta(), ALTRO_UTENTE, GDO))
      .rejects.toEqual(respintaCon(409, 'CARICAMENTO_PDF_IN_CORSO'));
    // Lo stesso file con un'altra data di modifica è un altro file
    await expect(gestore.avvia(richiesta(CONTENUTO, 'volantino corretto.pdf', ULTIMA_MODIFICA + 1), UTENTE, GDO))
      .rejects.toEqual(respintaCon(409, 'CARICAMENTO_PDF_IN_CORSO'));

    // Un altro volantino non è bloccato
    const altroKit = randomUUID();
    await expect(gestore.avvia({ ...richiesta(), idKit: altroKit }, UTENTE, GDO)).resolves.toMatchObject({ idKit: altroKit, fase: 'caricamento' });
    expect(await gestore.ultimo(idKit, UTENTE)).toMatchObject({ id: primo.id });
  });

  // ─── Parti ─────────────────────────────────────────────────────────

  it('una parte si salva solo con i byte attesi: più corta o più lunga si rifiuta e non lascia file', async () => {
    const { id } = await gestore.avvia(richiesta(), UTENTE, GDO);
    const corta = CONTENUTO.subarray(0, CONTENUTO.length - 3);
    const lunga = Buffer.concat([CONTENUTO, Buffer.from('xyz')]);

    // Lunghezza dichiarata diversa: rifiutata prima di leggere il corpo
    await expect(gestore.riceviParte(id, 0, corpo(corta), corta.length, UTENTE)).rejects.toEqual(respintaCon(400));
    // Senza lunghezza dichiarata, il corpo più corto o più lungo
    await expect(gestore.riceviParte(id, 0, corpo(corta), null, UTENTE)).rejects.toEqual(respintaCon(400));
    await expect(gestore.riceviParte(id, 0, corpo(lunga.subarray(0, 10), lunga.subarray(10)), null, UTENTE)).rejects.toEqual(respintaCon(400));

    expect(await fileNellaCartella(id)).toEqual([]);
    expect((await gestore.stato(id, UTENTE)).ricevute).toEqual([]);

    const ricevuta = await gestore.riceviParte(id, 0, corpo(CONTENUTO.subarray(0, 5), CONTENUTO.subarray(5)), null, UTENTE);

    expect(ricevuta.ricevute).toEqual([0]);
    expect(await fileNellaCartella(id)).toEqual(['parte-00000']);
    expect(await fsp.readFile(path.join(cartellaBase, id, 'parte-00000'))).toEqual(CONTENUTO);
  });

  it('una parte fuori dal file si rifiuta', async () => {
    const { id } = await gestore.avvia(richiesta(), UTENTE, GDO);

    for (const indice of [1, -1, 0.5]) {
      await expect(gestore.riceviParte(id, indice, corpo(CONTENUTO), null, UTENTE)).rejects.toEqual(respintaCon(400));
    }
    expect(await fileNellaCartella(id)).toEqual([]);
  });

  it('le parti ricevute sono i file interi su disco, in qualunque ordine arrivino; una parte rimandata sostituisce la prima', async () => {
    const contenuto = Buffer.from('0123456789ABCD');
    const { id } = await gestore.avvia(richiesta(contenuto), UTENTE, GDO);
    partiPiccole(id, 4);

    await gestore.riceviParte(id, 2, corpo(Buffer.from('89AB')), 4, UTENTE);
    const stato = await gestore.riceviParte(id, 3, corpo(Buffer.from('CD')), 2, UTENTE);
    // L'ultima parte ha il resto: 2 byte, non 4
    await expect(gestore.riceviParte(id, 3, corpo(Buffer.from('CDEF')), null, UTENTE)).rejects.toEqual(respintaCon(400));
    await gestore.riceviParte(id, 2, corpo(Buffer.from('89AB')), 4, UTENTE);

    expect(stato.ricevute).toEqual([2, 3]);
    expect((await gestore.stato(id, UTENTE)).ricevute).toEqual([2, 3]);
    expect(await fileNellaCartella(id)).toEqual(['parte-00002', 'parte-00003']);
  });

  // ─── Completamento e invio a Olimpo ────────────────────────────────

  it('completa rifiuta se mancano parti, poi ricompone le parti in ordine, manda il file a Olimpo e arriva a "pronto"', async () => {
    const contenuto = Buffer.from('0123456789ABCD');
    const { id } = await gestore.avvia(richiesta(contenuto), UTENTE, GDO);
    partiPiccole(id, 4);
    await gestore.riceviParte(id, 2, corpo(Buffer.from('89AB')), 4, UTENTE);
    await gestore.riceviParte(id, 0, corpo(Buffer.from('0123')), 4, UTENTE);
    const { invia, ricevuti } = invioRiuscito({ idOlimpo: 'olimpo-pdf-nuovo', pagine: 24 });
    const { notifica, eventi } = notifiche();

    await expect(gestore.completa(id, UTENTE, invia, notifica)).rejects.toEqual(expect.objectContaining({
      httpStatus: 400, details: { mancanti: [1, 3] },
    }));
    expect(invia).not.toHaveBeenCalled();

    await gestore.riceviParte(id, 3, corpo(Buffer.from('CD')), 2, UTENTE);
    await gestore.riceviParte(id, 1, corpo(Buffer.from('4567')), 4, UTENTE);
    const { stato, fine } = await gestore.completa(id, UTENTE, invia, notifica);

    expect(stato).toMatchObject({ id, fase: 'invio', ricevute: [0, 1, 2, 3], inviati: 0 });
    const finale = await fine;

    expect(finale).toMatchObject({
      id, fase: 'pronto', inviati: contenuto.length, errore: null,
      nuovoPdf: { idOlimpo: 'olimpo-pdf-nuovo', pagine: 24, stessoDelVolantino: false },
    });
    expect(invia).toHaveBeenCalledTimes(1);
    expect(ricevuti[0].byte).toEqual(contenuto);
    expect(ricevuti[0].file).toMatchObject({ nomeFile: 'volantino corretto.pdf', dimensione: contenuto.length, md5: md5(contenuto) });
    // Parti e file ricomposto non servono più: la cartella sparisce
    expect(await esiste(path.join(cartellaBase, id))).toBe(false);
    expect(registro.righe.get(id)).toMatchObject({
      stato: STATO_LAVORO.COMPLETATO,
      risultato: { idOlimpo: 'olimpo-pdf-nuovo', pagine: 24, stessoDelVolantino: false },
    });
    expect(await gestore.stato(id, UTENTE)).toMatchObject({ fase: 'pronto', nuovoPdf: { idOlimpo: 'olimpo-pdf-nuovo' } });

    // L'avanzamento e la fine arrivano con le notifiche
    expect(eventi[0]).toMatchObject({ evento: 'progress', stato: { fase: 'invio', inviati: 0 } });
    expect(eventi.some(({ evento, stato: s }) => evento === 'progress' && s.inviati === contenuto.length)).toBe(true);
    const fini = eventi.filter(({ evento }) => evento === 'complete');
    expect(fini).toHaveLength(1);
    expect(fini[0].stato).toMatchObject({ fase: 'pronto', nuovoPdf: { idOlimpo: 'olimpo-pdf-nuovo', pagine: 24 } });
  });

  it('se l\'invio a Olimpo fallisce resta in errore con il file ricomposto; un secondo completa riprova senza ricaricare', async () => {
    const { id } = await caricato();
    const fallito = vi.fn<InvioAOlimpo>(async () => { throw new Error('Olimpo non risponde'); });
    const { notifica, eventi } = notifiche();

    const { fine } = await gestore.completa(id, UTENTE, fallito, notifica);
    const inErrore = await fine;

    expect(inErrore).toMatchObject({ fase: 'errore', nuovoPdf: null });
    expect(inErrore.errore).toContain('Olimpo non risponde');
    expect(eventi.at(-1)).toMatchObject({ evento: 'complete', stato: { fase: 'errore' } });
    expect(registro.righe.get(id)?.stato).toBe(STATO_LAVORO.IN_CORSO);
    expect(await gestore.stato(id, UTENTE)).toMatchObject({ fase: 'errore' });
    // Il file ricomposto resta, le parti no
    expect(await fileNellaCartella(id)).toEqual(['volantino.pdf']);
    // Il caricamento è completo: niente più parti
    await expect(gestore.riceviParte(id, 0, corpo(CONTENUTO), null, UTENTE)).rejects.toEqual(respintaCon(409, 'CARICAMENTO_PDF_NON_IN_CORSO'));

    const { invia, ricevuti } = invioRiuscito();
    const { fine: secondaFine } = await gestore.completa(id, UTENTE, invia, notifiche().notifica);
    const finale = await secondaFine;

    expect(finale).toMatchObject({ fase: 'pronto', errore: null, nuovoPdf: { idOlimpo: 'olimpo-pdf-nuovo' } });
    expect(ricevuti[0].byte).toEqual(CONTENUTO);
    expect(ricevuti[0].file.md5).toBe(md5(CONTENUTO));
    expect(await esiste(path.join(cartellaBase, id))).toBe(false);
  });

  it('un salvataggio dell\'avanzamento lento non riscrive la fase "invio" su un caricamento già concluso', async () => {
    const { id } = await caricato();
    const aggiornaVero = registro.aggiorna.bind(registro);
    let lenti = 0;
    // I salvataggi con byte già inviati arrivano al registro in ritardo (un'altra connessione del pool)
    vi.spyOn(registro, 'aggiorna').mockImplementation(async (idLavoro, avanzamento) => {
      if ((avanzamento as { inviati?: number } | undefined)?.inviati) {
        lenti += 1;
        await new Promise(fatto => { setTimeout(fatto, 20); });
      }
      return aggiornaVero(idLavoro, avanzamento);
    });

    const { fine } = await gestore.completa(id, UTENTE, invioRiuscito().invia, notifiche().notifica);
    expect(await fine).toMatchObject({ fase: 'pronto' });
    await new Promise(fatto => { setTimeout(fatto, 40); });

    expect(lenti).toBeGreaterThan(0);
    expect(registro.righe.get(id)).toMatchObject({ stato: STATO_LAVORO.COMPLETATO, avanzamento: { fase: 'pronto' } });
    expect(await gestore.stato(id, UTENTE)).toMatchObject({ fase: 'pronto' });
  });

  it('completa su un caricamento già in invio o pronto risponde con lo stato senza mandare di nuovo il file', async () => {
    const finale = await pronto();
    const { invia } = invioRiuscito();

    const { stato, fine } = await gestore.completa(finale.id, UTENTE, invia, notifiche().notifica);

    expect(stato).toMatchObject({ fase: 'pronto' });
    expect(await fine).toMatchObject({ fase: 'pronto' });
    expect(invia).not.toHaveBeenCalled();
  });

  // ─── Annullamento ──────────────────────────────────────────────────

  it('annullato durante il caricamento: fase annullato, cartella cancellata, niente più parti; lo stesso file riparte da capo', async () => {
    const avviato = await gestore.avvia(richiesta(), UTENTE, GDO);

    const annullato = await gestore.annulla(avviato.id, UTENTE);

    expect(annullato).toMatchObject({ id: avviato.id, fase: 'annullato' });
    expect(registro.righe.get(avviato.id)?.stato).toBe(STATO_LAVORO.ANNULLATO);
    expect(await esiste(path.join(cartellaBase, avviato.id))).toBe(false);
    await expect(gestore.riceviParte(avviato.id, 0, corpo(CONTENUTO), null, UTENTE)).rejects.toEqual(respintaCon(409, 'CARICAMENTO_PDF_CHIUSO'));
    // Annullare di nuovo non cambia niente
    expect(await gestore.annulla(avviato.id, UTENTE)).toMatchObject({ fase: 'annullato' });

    const nuovo = await gestore.avvia(richiesta(), UTENTE, GDO);
    expect(nuovo.id).not.toBe(avviato.id);
    expect(nuovo).toMatchObject({ fase: 'caricamento', ricevute: [] });
  });

  it('annullato durante l\'invio a Olimpo: l\'invio si ferma e il caricamento finisce annullato', async () => {
    const { id } = await caricato();
    let partito!: () => void;
    const inviaPartito = new Promise<void>(risolvi => { partito = risolvi; });
    const invia = vi.fn<InvioAOlimpo>((_file, _suByte, segnale) => new Promise((_risolvi, rifiuta) => {
      segnale.addEventListener('abort', () => rifiuta(new Error('invio fermato')));
      partito();
    }));

    const { fine } = await gestore.completa(id, UTENTE, invia, notifiche().notifica);
    await inviaPartito;
    await gestore.annulla(id, UTENTE);
    const finale = await fine;

    expect(finale).toMatchObject({ fase: 'annullato', errore: null, nuovoPdf: null });
    expect(registro.righe.get(id)?.stato).toBe(STATO_LAVORO.ANNULLATO);
    expect(await esiste(path.join(cartellaBase, id))).toBe(false);
  });

  // ─── Conferma ──────────────────────────────────────────────────────

  it('pronto restituisce il PDF nuovo solo per il suo volantino e solo in fase "pronto"; dopo la conferma non più', async () => {
    const { id } = await caricato();
    await expect(gestore.pronto(id, UTENTE, idKit)).rejects.toEqual(respintaCon(409, 'CARICAMENTO_PDF_NON_PRONTO'));

    const { fine } = await gestore.completa(id, UTENTE, invioRiuscito({ idOlimpo: 'olimpo-pdf-nuovo', pagine: 24 }).invia, notifiche().notifica);
    await fine;

    await expect(gestore.pronto(id, UTENTE, randomUUID())).rejects.toEqual(respintaCon(404));
    expect(await gestore.pronto(id, UTENTE, idKit.toUpperCase())).toEqual({ nomeFile: 'volantino corretto.pdf', idOlimpo: 'olimpo-pdf-nuovo', pagine: 24 });

    await gestore.segnaConfermato(id);

    expect(await gestore.stato(id, UTENTE)).toMatchObject({ fase: 'confermato', nuovoPdf: { idOlimpo: 'olimpo-pdf-nuovo' } });
    await expect(gestore.pronto(id, UTENTE, idKit)).rejects.toEqual(respintaCon(409, 'CARICAMENTO_PDF_NON_PRONTO'));
    // Il PDF è già quello del volantino: per tornare indietro c'è il ripristino
    await expect(gestore.annulla(id, UTENTE)).rejects.toEqual(respintaCon(409, 'CARICAMENTO_PDF_CONFERMATO'));
  });

  // ─── Utente ────────────────────────────────────────────────────────

  it('un altro utente non vede né tocca il caricamento: 404 come per un caricamento che non esiste', async () => {
    const { id } = await caricato();
    const { invia } = invioRiuscito();

    await expect(gestore.stato(id, ALTRO_UTENTE)).rejects.toEqual(respintaCon(404));
    await expect(gestore.riceviParte(id, 0, corpo(CONTENUTO), null, ALTRO_UTENTE)).rejects.toEqual(respintaCon(404));
    await expect(gestore.completa(id, ALTRO_UTENTE, invia, notifiche().notifica)).rejects.toEqual(respintaCon(404));
    await expect(gestore.annulla(id, ALTRO_UTENTE)).rejects.toEqual(respintaCon(404));
    await expect(gestore.pronto(id, ALTRO_UTENTE, idKit)).rejects.toEqual(respintaCon(404));
    expect(invia).not.toHaveBeenCalled();
    expect(await gestore.ultimo(idKit, ALTRO_UTENTE)).toBeNull();
    expect(await gestore.ultimo(idKit, UTENTE)).toMatchObject({ id, ricevute: [0] });

    await expect(gestore.stato(randomUUID(), UTENTE)).rejects.toEqual(respintaCon(404));
    await expect(gestore.stato('non-un-uuid', UTENTE)).rejects.toEqual(respintaCon(404));
    expect(registro.righe.get(id)?.stato).toBe(STATO_LAVORO.IN_CORSO);
  });

  // ─── Pulizia ───────────────────────────────────────────────────────

  it('la pulizia cancella solo le cartelle dei caricamenti fermi da quasi un giorno', async () => {
    const ore = (n: number) => n * 60 * 60 * 1000;
    const crea = async (nome: string, eta: number) => {
      const cartella = path.join(cartellaBase, nome);
      await fsp.mkdir(cartella);
      const quando = new Date(ora - eta);
      await fsp.utimes(cartella, quando, quando);
      return cartella;
    };
    // Fra 23 e 24 ore: alla pulizia successiva (ogni ora) avrebbe superato il giorno
    const abbandonata = await crea(randomUUID(), DURATA_CARICAMENTO_MS - ore(0.5));
    const recente = await crea(randomUUID(), ore(22));
    const nonUnCaricamento = await crea('non-un-caricamento', DURATA_CARICAMENTO_MS * 2);

    expect(await gestore.pulisciAbbandonati()).toBe(1);

    expect(await esiste(abbandonata)).toBe(false);
    expect(await esiste(recente)).toBe(true);
    expect(await esiste(nonUnCaricamento)).toBe(true);
  });

  it('la pulizia periodica parte una volta sola e gira ogni ora', () => {
    const ORA = 60 * 60 * 1000;
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      const pulisci = vi.spyOn(gestore, 'pulisciAbbandonati').mockResolvedValue(0);

      gestore.avviaPuliziaPeriodica();
      gestore.avviaPuliziaPeriodica();

      expect(vi.getTimerCount()).toBe(1);
      expect(pulisci).not.toHaveBeenCalled();
      ora += ORA;
      vi.advanceTimersByTime(ORA);
      expect(pulisci).toHaveBeenCalledTimes(1);
      ora += ORA;
      vi.advanceTimersByTime(ORA);
      expect(pulisci).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
