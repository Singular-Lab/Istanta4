import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Request } from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STATO_LOG_FILE, TIPO_ATTIVITA } from '../../../../lib/enums';
import { ExternalApiError } from '../../../../lib/errors';
import config from '../../config';
import { FilesRuntimeLog, type FilesRuntimeLogAttributes } from '../../models/files_runtime_log';
import { ServerUtils } from '../../utils/ServerUtils';
import { FileManagementService } from '../FileManagementService';

vi.mock('../../logger', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }
}));

// TASK-2a519749: l'invio cerca prima un kit maschera con quel guid; di default non ce n'e'
vi.mock('../kitMaschera', () => ({
  kitMascheraPerId: vi.fn().mockResolvedValue(null),
  vociAnagrafica: vi.fn().mockResolvedValue({ canali: new Map(), aree: new Map() }),
}));

/*
 * Contratto Fidelity -> Correggo4: POST {CORREGGO_IP_ADDRESS}/UploadVolFromFP.ashx con un .pack
 *   [4 byte big-endian: lunghezza dell'header] [header JSON UTF-8] [4 byte big-endian: lunghezza del PDF] [PDF]
 * Il consumatore (correggo4 IngestioneController.UploadVolFromFP + LettorePack.Leggi) risponde
 * { result: 'ok' | 'error', errorDetails }. Tutte le chiamate HTTP passano da un fetch finto.
 */

const CORREGGO_FINTO = 'http://127.0.0.1:61991';
const AUTORIZZAZIONE = 'Bearer integrazione-correggo';

// Header con lettere accentate e un trattino lungo: in UTF-8 occupa piu' byte che caratteri
const HEADER = JSON.stringify({ promo: { titolo: 'Volantino città - però più caffè' }, guidKitRuntime: 'kit-1' });
// PDF con byte oltre 0x7F: la copia nel pacchetto deve essere binaria, non testuale
const PDF = Buffer.concat([Buffer.from('%PDF-1.4\n%'), Buffer.from([0xe2, 0xe3, 0xcf, 0xd3, 0x00, 0xff]), Buffer.from('\n%%EOF')]);

const olimpoOk = { esito: true, error: '', content: { id: 'olimpo-1', file_name: 'materiale.pdf', pagine: 4 } };

type Chiamata = { url: string; init: RequestInit };
type RigaLog = Pick<FilesRuntimeLogAttributes, 'id' | 'id_kit_runtime' | 'nome_file' | 'versione' | 'stato'> & {
  logs: Array<{ messaggio: string; data_notifica: string; azione: 'Upload' }>;
};

/** Intero a 32 bit big-endian scritto a mano, indipendente da Buffer.writeUInt32BE. */
const bigEndian32 = (n: number) => Buffer.from([(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff]);

const rispostaJson = (corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status: 200, headers: { 'content-type': 'application/json' } });

describe('FileManagementService.invioMaterialeAdFP: pacchetto .pack verso Correggo', () => {
  let tmpRoot: string;
  let temporaneo: string;
  let chiamate: Chiamata[];
  let correggoPrecedente: string | undefined;

  beforeEach(() => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'fidelity-correggo-'));
    temporaneo = path.join(tmpRoot, '3f2a9c1e.pdf');
    fs.writeFileSync(temporaneo, PDF);
    chiamate = [];
    correggoPrecedente = config.CORREGGO_IP_ADDRESS;
    config.CORREGGO_IP_ADDRESS = CORREGGO_FINTO;
  });

  afterEach(() => {
    config.CORREGGO_IP_ADDRESS = correggoPrecedente;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  /** Olimpo e Correggo finti dietro fetch; i log del file e le attivita' simulati sul modello. */
  /** TASK-7761b5e1: il tipo di export Correggo si riconosce dal nome, non dal codice. */
  const TIPO_CORREGGO = { id: 'tipo-correggo', codice: 'CORREGGO', nome: 'Correggo' };

  function prepara(rispostaCorreggo: unknown, logEsistenti: RigaLog[], tipoExport: Record<string, string> = TIPO_CORREGGO) {
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, init: RequestInit = {}) => {
      const url = String(input);
      chiamate.push({ url, init });
      if (url.endsWith('/materiali/uploadMateriale')) return rispostaJson(olimpoOk);
      if (url.endsWith('/UploadVolFromFP.ashx')) {
        return rispostaCorreggo instanceof Response ? rispostaCorreggo : rispostaJson(rispostaCorreggo);
      }
      throw new Error(`Chiamata non prevista dal test: ${url}`);
    }));

    // savePdfToOlympusAndFP cerca il log ma per CORREGGO non lo crea ne' lo aggiorna
    vi.spyOn(FilesRuntimeLog, 'findOne').mockResolvedValue(null);
    const cercaLog = vi.spyOn(FilesRuntimeLog, 'findAll')
      .mockResolvedValue(logEsistenti as unknown as Awaited<ReturnType<typeof FilesRuntimeLog.findAll>>);
    const aggiornaLog = vi.spyOn(FilesRuntimeLog, 'update')
      .mockResolvedValue([1] as unknown as Awaited<ReturnType<typeof FilesRuntimeLog.update>>);
    const creaLog = vi.spyOn(FilesRuntimeLog, 'create')
      .mockResolvedValue({} as unknown as Awaited<ReturnType<typeof FilesRuntimeLog.create>>);
    const attivita = vi.spyOn(ServerUtils, 'CREA_ATTIVITA')
      .mockResolvedValue({} as unknown as Awaited<ReturnType<typeof ServerUtils.CREA_ATTIVITA>>);

    const kitRuntimeService = {
      getFilesRuntimeByIdKitRuntime: vi.fn().mockResolvedValue([]),
      insertNewFileRuntime: vi.fn().mockResolvedValue({ id: 'file-1' }),
      updateSingleFileRuntime: vi.fn(),
    };
    const tipoExportService = { getTipoExportById: vi.fn().mockResolvedValue(tipoExport) };
    const dipendenze = [kitRuntimeService, tipoExportService, {}, {}, {}, {}, {}];
    const service = new FileManagementService(
      ...(dipendenze as unknown as ConstructorParameters<typeof FileManagementService>)
    );

    const invia = (meta: unknown = HEADER, guid = 'kit-1', opzioni?: Record<string, unknown>) => service.invioMaterialeAdFP(
      guid, 'tipo-correggo', 'materiale.pdf', meta,
      { path: temporaneo, originalname: 'materiale.pdf', mimetype: 'application/pdf' } as Express.Multer.File,
      { headers: { authorization: AUTORIZZAZIONE }, session: {} } as unknown as Request,
      opzioni
    );

    return { invia, cercaLog, aggiornaLog, creaLog, attivita, kitRuntimeService };
  }

  const chiamataCorreggo = () => {
    const trovate = chiamate.filter(c => c.url.endsWith('/UploadVolFromFP.ashx'));
    expect(trovate).toHaveLength(1);
    return trovate[0];
  };

  const logAllaVersione = (id: string, versione: number): RigaLog => ({
    id,
    id_kit_runtime: 'kit-1',
    nome_file: 'materiale.pdf',
    versione,
    stato: STATO_LOG_FILE.IN_ATTESA,
    logs: [{ messaggio: `caricamento v${versione}`, data_notifica: '2026-10-01T08:00:00.000Z', azione: 'Upload' }],
  });

  it('TASK-7761b5e1: il nome Correggo, in qualunque maiuscolo e con spazi ai lati, manda a Correggo anche con un altro codice', async () => {
    for (const nome of ['CORREGGO', ' correggo ']) {
      chiamate.length = 0;
      fs.writeFileSync(temporaneo, PDF);
      const { invia } = prepara({ result: 'ok', errorDetails: '' }, [], { id: 'tipo-correggo', codice: 'Qualita_CorreggoWEB', nome });

      await invia();

      expect(chiamataCorreggo().url).toBe(`${CORREGGO_FINTO}/UploadVolFromFP.ashx`);
    }
  });

  it('TASK-7761b5e1: il codice CORREGGO con un altro nome non va a Correggo: e\' un PDF normale', async () => {
    const { invia } = prepara({ result: 'ok', errorDetails: '' }, [], { id: 'tipo-correggo', codice: 'CORREGGO', nome: 'Stampa web' });

    // Il pacchetto di Correggo non e' un elenco di referenze: il ramo del PDF normale lo rifiuta
    await expect(invia()).rejects.toThrow();
    expect(chiamate.filter(c => c.url.endsWith('/UploadVolFromFP.ashx'))).toHaveLength(0);
  });

  it('il .pack e\' lunghezza header (byte, big-endian) + header UTF-8 + lunghezza PDF + PDF, byte per byte', async () => {
    const { invia } = prepara({ result: 'ok', errorDetails: '' }, []);

    await invia();

    const pack = (chiamataCorreggo().init.body as FormData).get('file') as File;
    expect(pack.name).toBe('materiale.pack');
    const byte = Buffer.from(await pack.arrayBuffer());

    const header = Buffer.from(HEADER, 'utf8');
    // Il caso ha senso solo se i byte superano i caratteri: la lunghezza deve essere quella in byte
    expect(header.length).toBeGreaterThan(HEADER.length);
    expect(byte.subarray(0, 4)).toEqual(bigEndian32(header.length));
    expect(byte.subarray(4, 4 + header.length).toString('utf8')).toBe(HEADER);
    expect(byte.subarray(4 + header.length, 8 + header.length)).toEqual(bigEndian32(PDF.length));
    expect(byte.subarray(8 + header.length)).toEqual(PDF);
    expect(byte).toEqual(Buffer.concat([bigEndian32(header.length), header, bigEndian32(PDF.length), PDF]));
  });

  it('chiama POST {CORREGGO_IP_ADDRESS}/UploadVolFromFP.ashx inoltrando l\'Authorization della richiesta', async () => {
    const { invia } = prepara({ result: 'ok', errorDetails: '' }, []);

    await invia();

    const { url, init } = chiamataCorreggo();
    expect(url).toBe(`${CORREGGO_FINTO}/UploadVolFromFP.ashx`);
    expect(init.method).toBe('POST');
    expect(new Headers(init.headers).get('authorization')).toBe(AUTORIZZAZIONE);
    expect(init.body).toBeInstanceOf(FormData);
  });

  it.each([
    { caso: 'result error con errorDetails', risposta: { result: 'error', errorDetails: 'empty file', error_detail: 'empty file' }, messaggio: 'Correggo: empty file' },
    { caso: 'risposta senza result', risposta: { esito: true }, messaggio: "Correggo non ha confermato l'operazione" },
    // TASK-d0adc1d8: un Correggo esterno che rifiuta con result false
    { caso: 'result false', risposta: { result: false, versione: 3 }, messaggio: "Correggo non ha confermato l'operazione" },
    // TASK-d0adc1d8: un servizio Correggo diverso da Correggo4, con un formato suo
    {
      caso: 'servizio con un formato diverso',
      risposta: { stato: 'accettato', volantino: { id: 7, pagine: 12 } },
      messaggio: "Correggo non ha confermato l'operazione",
    },
  ])('$caso: ExternalApiError 502 e log del file non aggiornato', async ({ risposta, messaggio }) => {
    const { invia, cercaLog, aggiornaLog, creaLog, attivita } = prepara(risposta, [logAllaVersione('log-1', 1)]);

    const errore = await invia().catch((e: unknown) => e);

    expect(errore).toBeInstanceOf(ExternalApiError);
    expect(errore).toMatchObject({ httpStatus: 502, message: messaggio });
    // TASK-d0adc1d8: la risposta del servizio viaggia nell'errore cosi' com'e' arrivata
    expect((errore as ExternalApiError).details?.rispostaServizio).toEqual(risposta);
    expect((errore as ExternalApiError).details).toMatchObject({ service: 'CORREGGO', endpoint: '/UploadVolFromFP.ashx' });
    expect(cercaLog).not.toHaveBeenCalled();
    expect(aggiornaLog).not.toHaveBeenCalled();
    expect(creaLog).not.toHaveBeenCalled();
    expect(attivita).not.toHaveBeenCalled();
    // Il temporaneo non resta su disco nemmeno in caso di errore
    expect(fs.existsSync(temporaneo)).toBe(false);
  });

  it('risposta ok: il log alla versione piu\' alta passa a IN_ATTESA_DI_CORREGGO con la versione successiva', async () => {
    const { invia, aggiornaLog, creaLog, attivita } = prepara(
      { result: 'ok', errorDetails: '' },
      [logAllaVersione('log-v1', 1), logAllaVersione('log-v3', 3), logAllaVersione('log-v2', 2)]
    );

    const esito = await invia();

    expect(esito).toEqual({
      esito: true,
      error: '',
      content: { nome_file: 'materiale.pack', olympus_id: 'olimpo-1', pages: 4 },
      // TASK-d0adc1d8: la risposta di Correggo4, cosi' com'e' arrivata
      rispostaServizio: { result: 'ok', errorDetails: '' },
    });
    expect(aggiornaLog).toHaveBeenCalledOnce();
    const [valori, opzioni] = aggiornaLog.mock.calls[0] as unknown as [
      { stato: STATO_LOG_FILE; versione: number; logs: Array<{ messaggio: string; data_notifica: Date }> },
      { where: { id: string } }
    ];
    expect(opzioni.where).toEqual({ id: 'log-v3' });
    expect(valori.stato).toBe(STATO_LOG_FILE.IN_ATTESA_DI_CORREGGO);
    expect(valori.versione).toBe(4);
    // Lo storico resta, con le date normalizzate, e in coda c'e' l'invio a Correggo
    expect(valori.logs).toHaveLength(2);
    expect(valori.logs[0]).toMatchObject({ messaggio: 'caricamento v3', data_notifica: new Date('2026-10-01T08:00:00.000Z') });
    expect(valori.logs[1]).toMatchObject({ messaggio: 'File inviato a Correggo', azione: 'Upload', utente_notifica: 'system' });
    expect(creaLog).not.toHaveBeenCalled();
    expect(attivita).toHaveBeenCalledWith(
      null,
      TIPO_ATTIVITA.INVIO_FILE_CORREGGO,
      expect.anything(),
      expect.objectContaining({ nome_file: 'materiale.pack', id_kit_runtime: 'kit-1', id_olimpo_cloud: 'olimpo-1' })
    );
    expect(fs.existsSync(temporaneo)).toBe(false);
  });

  it('risposta ok senza log esistente: l\'invio riesce ma nessun log viene creato ne\' aggiornato (comportamento attuale)', async () => {
    const { invia, cercaLog, aggiornaLog, creaLog, kitRuntimeService } = prepara({ result: 'ok', errorDetails: '' }, []);

    const esito = await invia();

    expect(esito).toMatchObject({ esito: true, content: { nome_file: 'materiale.pack' } });
    expect(cercaLog).toHaveBeenCalledWith(expect.objectContaining({
      where: { id_kit_runtime: 'kit-1', nome_file: 'materiale.pdf' }
    }));
    expect(aggiornaLog).not.toHaveBeenCalled();
    expect(creaLog).not.toHaveBeenCalled();
    // Il file del kit invece e' registrato da savePdfToOlympusAndFP
    expect(kitRuntimeService.insertNewFileRuntime).toHaveBeenCalledWith(
      expect.objectContaining({ nome: 'materiale.pdf', id_olimpo_cloud: 'olimpo-1', tipo_export_codice: 'CORREGGO' })
    );
  });

  it('TASK-d0adc1d8: errore HTTP con un corpo di solo testo, che torna nell\'errore com\'e\'', async () => {
    const { invia, aggiornaLog } = prepara(
      new Response('Servizio in manutenzione fino alle 18', { status: 503, headers: { 'content-type': 'text/plain' } }),
      [logAllaVersione('log-1', 1)]
    );

    const errore = await invia().catch((e: unknown) => e);

    expect(errore).toBeInstanceOf(ExternalApiError);
    expect((errore as ExternalApiError).details?.rispostaServizio).toBe('Servizio in manutenzione fino alle 18');
    expect(aggiornaLog).not.toHaveBeenCalled();
  });

  it('TASK-d0adc1d8: con altri campi oltre a result la risposta ok torna intera', async () => {
    const risposta = { result: 'ok', errorDetails: '', volantino: { id: 42, versione: 3 }, avvisi: ['pagina 4 senza box'] };
    const { invia } = prepara(risposta, []);

    const esito = await invia();

    expect(esito.rispostaServizio).toEqual(risposta);
  });

  it('TASK-d0adc1d8: un Correggo esterno che risponde result true, versione e link: invio riuscito, risposta intera', async () => {
    const risposta = { result: true, versione: 3, link: 'https://correggo.esempio.test/volantino/42' };
    const { invia, aggiornaLog } = prepara(risposta, [logAllaVersione('log-1', 1)]);

    const esito = await invia();

    expect(esito).toMatchObject({ esito: true, rispostaServizio: risposta });
    const [valori] = aggiornaLog.mock.calls[0] as unknown as [{ stato: STATO_LOG_FILE }];
    expect(valori.stato).toBe(STATO_LOG_FILE.IN_ATTESA_DI_CORREGGO);
  });

  /** Header JSON dentro il .pack inviato a Correggo. */
  const headerDelPack = async (chiamata: Chiamata) => {
    const byte = Buffer.from(await ((chiamata.init.body as FormData).get('file') as File).arrayBuffer());
    const lunghezza = byte.readUInt32BE(0);
    return JSON.parse(byte.subarray(4, 4 + lunghezza).toString('utf8'));
  };

  it('TASK-2a519749: kit maschera con propagazione "tutti": un .pack per figlio vivo, col guid e le sigle del figlio', async () => {
    const { kitMascheraPerId, vociAnagrafica } = await import('../kitMaschera');
    vi.mocked(kitMascheraPerId).mockResolvedValueOnce({
      id: 'km-1', canaliScelti: ['c1'], areeScelte: ['a1', 'a2'], idPilota: 'r1', tipiDiExportInKit: null,
      figli: [
        { guidCanale: 'c1', guidArea: 'a1', guidIdRuntime: 'r1', stato: 'IN_LAVORAZIONE' },
        { guidCanale: 'c1', guidArea: 'a2', guidIdRuntime: 'r2', stato: 'IN_LAVORAZIONE' },
      ],
    } as never);
    vi.mocked(vociAnagrafica).mockResolvedValueOnce({
      canali: new Map([['c1', { codice: 'CN', nome: 'Canale' }]]),
      aree: new Map([['a1', { codice: 'NO', nome: 'Nord' }], ['a2', { codice: 'SU', nome: 'Sud' }]]),
    } as never);
    const { invia } = prepara({ result: 'ok', errorDetails: '' }, []);
    const meta = JSON.stringify({ promo: { titolo: 'VOL01_CN_NO', guidIdKitRuntime: 'km-1' } });

    const esito = await invia(meta, 'km-1', { propagazione: 'tutti', guidPilotaAtteso: 'r1' });

    const pacchi = chiamate.filter(c => c.url.endsWith('/UploadVolFromFP.ashx'));
    expect(pacchi).toHaveLength(2);
    const header = await Promise.all(pacchi.map(headerDelPack));
    expect(header.map(h => h.promo)).toEqual([
      { titolo: 'VOL01_CN_NO', guidIdKitRuntime: 'r1' },
      { titolo: 'VOL01_CN_SU', guidIdKitRuntime: 'r2' },
    ]);
    // Il kit maschera non riceve nulla; l'esito e' quello del pilota
    expect(esito).toMatchObject({ esito: true });
    expect(fs.readdirSync(tmpRoot)).toEqual([]);
  });

  it('TASK-2a519749: kit maschera con il pilota atteso diverso: 409 e nessun .pack inviato', async () => {
    const { kitMascheraPerId } = await import('../kitMaschera');
    vi.mocked(kitMascheraPerId).mockResolvedValueOnce({
      id: 'km-1', canaliScelti: ['c1'], areeScelte: ['a1'], idPilota: 'r1', tipiDiExportInKit: null,
      figli: [{ guidCanale: 'c1', guidArea: 'a1', guidIdRuntime: 'r1', stato: 'IN_LAVORAZIONE' }],
    } as never);
    const { invia } = prepara({ result: 'ok', errorDetails: '' }, []);

    await expect(invia(HEADER, 'km-1', { guidPilotaAtteso: 'r-vecchio' })).rejects.toMatchObject({ httpStatus: 409 });
    expect(chiamate.filter(c => c.url.endsWith('/UploadVolFromFP.ashx'))).toHaveLength(0);
    expect(fs.existsSync(temporaneo)).toBe(false);
  });
});
