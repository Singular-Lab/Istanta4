import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Transaction } from 'sequelize';
import { CATEGORIA_ATTIVITA, TIPO_ATTIVITA } from '../../../../../lib/enums';
import { NotFoundError } from '../../../../../lib/errors';
import type { IndirizzoWeb, Ritocco } from '../../../../../lib/sitoWeb/tipi';
import type { IAgenziaLib } from '../../../agenzia_lib/types';
import type { IConfigService } from '../../../interfaces/IConfigService';
import type { EdizioneLetta } from '../../../interfaces/IEdizioneWebService';
import { log } from '../../../logger';
import type { IEdizioniWebRepository, KitPerIlSito, NuovaEdizione } from '../../../repositories/EdizioniWebRepository';
import type { IImpostazioniGdoRepository } from '../../../repositories/ImpostazioniGdoRepository';
import type { RigaReferenza } from '../../../utils/referenzaStampata';
import { EdizioneWebService } from '../EdizioneWebService';
import { boxPasta, campo, riga } from './righeFinte';

// Come nasce un'edizione e cosa dicono stato e confronto, con un database finto: le query e i blocchi li
// provano i test di integrazione.

const finti = vi.hoisted(() => ({
  configurato: true,
  lettureFallite: 0,
  ritocchi: new Map<string, unknown[]>(),
  sulSito: [] as unknown[],
  indirizzo: null as unknown,
  passi: [] as string[],
  avvisi: [] as unknown[],
  attivita: [] as unknown[],
}));

vi.mock('../../configPerGdo', async importOriginal => ({ ...(await importOriginal<Record<string, unknown>>()), idGdoCliente: async () => 'gdo-1' }));
vi.mock('../interruttore', () => ({
  sitoConfigurato: async () => {
    if (finti.lettureFallite > 0) {
      finti.lettureFallite -= 1;
      throw new Error('database occupato');
    }
    return finti.configurato;
  },
  aperturaDelSito: async () => '2027-02-01',
}));
vi.mock('../../../../ws-server', () => ({
  emitToClients: (evento: string, dati: unknown) => finti.avvisi.push([evento, dati]),
}));
vi.mock('../../../utils/ServerUtils', () => ({
  ServerUtils: { CREA_ATTIVITA: async (...voci: unknown[]) => { finti.attivita.push(voci); } },
}));
vi.mock('../indirizziWeb', () => ({
  assicuraIndirizzi: async (idGdo: string) => {
    finti.passi.push(`indirizzi ${idGdo}`);
  },
}));
vi.mock('../../../repositories/SitoPubblicoRepository', () => ({
  ritocchiDeiVolantini: async () => finti.ritocchi,
  volantiniDelSito: async () => finti.sulSito,
  trovaIndirizzo: async () => finti.indirizzo,
}));

const KIT = '11111111-1111-4111-8111-111111111111';
const FRATELLO = '22222222-2222-4222-8222-222222222222';
const ADESSO = {} as Transaction;

const kitFinto = (dati: Partial<KitPerIlSito> = {}): KitPerIlSito => ({
  idKit: KIT, titolo: 'SS TO VOL', formato: 'Volantino', insegna: 'Superstore', area: 'Toscana',
  idPromo: 'promo-1', idCanale: 'canale-1', idArea: 'area-1', idFormato: 'formato-1', gdoArea: 'gdo-1', gdoCanale: 'gdo-1', dal: '2027-01-07', al: '2027-01-20',
  storico: false, pubblicato: true, attivo: true, promoEliminata: false, proxy: false, conVolantino: true, ...dati,
});

/** Un database con i suoi kit; i passi dicono in che ordine e' stato letto e scritto. */
class DatabaseFinto implements IEdizioniWebRepository {
  impronta = 'impronta-1';
  righeDeiKit = new Map<string, RigaReferenza[]>([[KIT, [boxPasta('A')]]]);
  salvate: NuovaEdizione[] = [];
  edizione: EdizioneLetta | null = null;
  ritirato: Date | null = null;
  altri: string[] = [];

  constructor(public kitPresenti: KitPerIlSito[] = [kitFinto()]) { }

  async kit(ids: readonly string[]) {
    return this.kitPresenti.filter(({ idKit }) => ids.includes(idKit));
  }

  async altriDelKitMaschera() {
    return this.altri;
  }

  async conBlocco<T>(idKit: string, lavoro: (transaction: Transaction) => Promise<T>) {
    finti.passi.push(`blocco ${idKit}`);
    return lavoro(ADESSO);
  }

  async improntaDeiKit(ids: readonly string[], transaction?: Transaction) {
    finti.passi.push(transaction ? 'impronta nel blocco' : 'impronta');
    return new Map(ids.map(id => [id, this.impronta]));
  }

  async righe(idKit: string, transaction?: Transaction) {
    finti.passi.push(transaction ? 'righe nel blocco' : 'righe');
    const righe = this.righeDeiKit.get(idKit);
    if (!righe) throw new Error('lettura non riuscita');
    return righe;
  }

  async pdf(idKit: string) {
    return { idOlimpoCloud: `pdf-${idKit}`, pagine: 4 };
  }

  async salva(edizione: NuovaEdizione) {
    finti.passi.push('salva');
    this.salvate.push(edizione);
  }

  async ultime(ids: readonly string[]) {
    return new Map(this.edizione ? ids.map(id => [id, { versione: 3, impronta: 'impronta-1', creataIl: '2027-01-08T08:00:00.000Z' }]) : []);
  }

  async ultima() {
    return this.edizione;
  }

  async scelte() {
    return this.ritirato ? { ritirato_il: this.ritirato, nome_sito: 'Speciale inverno' } : null;
  }
}

const config = { getFlyerInsightsConfig: vi.fn() };
const impostazioni = { repartiSalvati: async () => [] };

const servizio = (database: DatabaseFinto) => new EdizioneWebService(
  config as unknown as IConfigService, impostazioni as unknown as IImpostazioniGdoRepository, {} as IAgenziaLib, database,
);

const PUBBLICAZIONE = { idKit: KIT, origine: 'pubblicazione', idUtente: 'utente-1' } as const;
const NASCONDI_SPARITO: Ritocco = { chiave: 'c-SPARITO', tipo: 'nascondi', valore: null };

/** L'edizione che si avrebbe leggendo il kit adesso, come se fosse gia' sul sito. */
const giaSulSito = async (database: DatabaseFinto) => {
  const { contenuto, privato } = await servizio(database).leggiKit(KIT, 'gdo-1');
  database.edizione = { idKit: KIT, versione: 3, contenuto, privato };
};

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2027-01-11T09:00:00Z'), toFake: ['Date'] });
  vi.stubEnv('SESSION_SECRET', 'valore-di-prova');
  Object.assign(finti, { configurato: true, lettureFallite: 0, ritocchi: new Map(), sulSito: [{}], indirizzo: null, passi: [], avvisi: [], attivita: [] });
  config.getFlyerInsightsConfig.mockReset().mockResolvedValue({ config: {} });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('creaEdizione', () => {
  it('salva il volantino letto adesso, con l\'impronta presa prima delle righe e dentro il blocco', async () => {
    const database = new DatabaseFinto();
    expect(await servizio(database).creaEdizione(PUBBLICAZIONE)).toEqual({ idKit: KIT, nome: 'Volantino, Superstore Toscana', esito: 'aggiornato', messaggio: null });

    // Gli indirizzi prima del blocco: usano un'altra connessione
    expect(finti.passi).toEqual(['indirizzi gdo-1', `blocco ${KIT}`, 'impronta nel blocco', 'righe nel blocco', 'salva']);
    expect(database.salvate).toEqual([expect.objectContaining({
      id_runtime_kit: KIT, id_gdo: 'gdo-1', id_promo: 'promo-1', id_canale: 'canale-1', id_area: 'area-1',
      origine: 'pubblicazione', impronta: 'impronta-1', creata_da: 'utente-1',
      contenuto: expect.objectContaining({ insegna: 'Superstore', area: 'Toscana', offerte: [expect.objectContaining({ nome: 'Pasta di prova', prezzo: 1.5 })] }),
      privato: expect.objectContaining({ idPdf: `pdf-${KIT}` }),
    })]);
    // Il guid del PDF resta sul server
    expect(JSON.stringify(database.salvate[0].contenuto)).not.toContain(`pdf-${KIT}`);
  });

  it('senza il sito configurato non legge e non scrive niente', async () => {
    finti.configurato = false;
    const database = new DatabaseFinto();
    const kit = vi.spyOn(database, 'kit');
    expect(await servizio(database).creaEdizione(PUBBLICAZIONE)).toBeNull();
    expect(kit).not.toHaveBeenCalled();
    expect(finti.passi).toEqual([]);
  });

  it('non riguarda i kit di un\'altra GDO', async () => {
    const database = new DatabaseFinto([kitFinto({ gdoArea: 'gdo-2', gdoCanale: 'gdo-2' })]);
    expect(await servizio(database).creaEdizione(PUBBLICAZIONE)).toBeNull();
    expect(finti.passi).toEqual([]);
  });

  it('se la GDO non ha la configurazione degli insight vale come vuota', async () => {
    config.getFlyerInsightsConfig.mockRejectedValue(new NotFoundError({ message: 'Configurazione non trovata', entityType: 'config', entityId: 'gdo-1' }));
    const database = new DatabaseFinto();
    expect(await servizio(database).creaEdizione(PUBBLICAZIONE)).toMatchObject({ esito: 'aggiornato' });
    expect(database.salvate).toHaveLength(1);
  });

  it('se i dati non sono piu\' quelli visti nel confronto non crea niente', async () => {
    const database = new DatabaseFinto();
    expect(await servizio(database).creaEdizione({ ...PUBBLICAZIONE, improntaVista: 'impronta-0' }))
      .toMatchObject({ esito: 'dati-cambiati', messaggio: 'I dati sono cambiati, ricarica il confronto' });
    expect(database.salvate).toEqual([]);
    expect(await servizio(database).creaEdizione({ ...PUBBLICAZIONE, improntaVista: 'impronta-1' })).toMatchObject({ esito: 'aggiornato' });
  });

  it('con il semaforo rosso resta sul sito l\'edizione di prima', async () => {
    const database = new DatabaseFinto();
    database.righeDeiKit.set(KIT, []);
    expect(await servizio(database).creaEdizione(PUBBLICAZIONE)).toMatchObject({ esito: 'impedito', messaggio: expect.stringMatching(/\S/) });
    expect(database.salvate).toEqual([]);
  });

  it('alla pubblicazione un prodotto nascosto che non si ritrova ferma l\'edizione: resta quella di prima', async () => {
    finti.ritocchi = new Map([[KIT, [NASCONDI_SPARITO]]]);
    const database = new DatabaseFinto();
    expect(await servizio(database).creaEdizione(PUBBLICAZIONE)).toMatchObject({ esito: 'nascosti-orfani' });
    expect(database.salvate).toEqual([]);
  });

  it('un kit con area e canale di GDO diverse e\' impedito, non ignorato', async () => {
    const database = new DatabaseFinto([kitFinto({ gdoCanale: 'gdo-2' })]);
    expect(await servizio(database).creaEdizione(PUBBLICAZIONE)).toMatchObject({ esito: 'impedito' });
    expect(database.salvate).toEqual([]);
  });

  it.each([
    [{ conVolantino: false }, 'Il kit non è un volantino'],
    [{ proxy: true }, 'L\'insegna o l\'area ne raccoglie altre: sul sito vanno i kit delle singole insegne e aree'],
    [{ promoEliminata: true }, 'La promozione è stata eliminata'],
    [{ attivo: false }, 'Il kit non è attivo'],
    [{ pubblicato: false }, 'Il kit non è pubblicato'],
    [{ al: '2027-01-10' }, 'La promozione è finita'],
  ])('un kit che non puo\' andare sul sito non si legge nemmeno: %j', async (dati, messaggio) => {
    const database = new DatabaseFinto([kitFinto(dati)]);
    expect(await servizio(database).creaEdizione(PUBBLICAZIONE)).toMatchObject({ esito: 'non-ammesso', messaggio });
    expect(finti.passi).toEqual([]);
  });

  it('l\'ultimo giorno della promozione vale ancora', async () => {
    expect(await servizio(new DatabaseFinto([kitFinto({ al: '2027-01-11' })])).creaEdizione(PUBBLICAZIONE)).toMatchObject({ esito: 'aggiornato' });
  });
});

describe('dopoPubblicazione', () => {
  const dopo = (database: DatabaseFinto, idKit = KIT) => servizio(database).dopoPubblicazione(idKit, 'utente-1');

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2027-01-11T09:00:00Z'), toFake: ['Date', 'setTimeout'] });
    vi.spyOn(log, 'warn').mockImplementation(() => log);
    vi.spyOn(log, 'error').mockImplementation(() => log);
  });

  it('crea l\'edizione a nome di chi pubblica e fa rileggere le pagine aperte', async () => {
    const database = new DatabaseFinto();
    await dopo(database);
    expect(database.salvate).toMatchObject([{ id_runtime_kit: KIT, origine: 'pubblicazione', creata_da: 'utente-1' }]);
    expect(finti.avvisi).toEqual([['dati:cambiato', { risorsa: 'edizioni-web', azione: 'modificato', id: KIT, origine: null }]]);
    expect(finti.attivita).toEqual([]);
  });

  it('riprova da sola, e un volantino fermato da un controllo non e\' un errore', async () => {
    const database = new DatabaseFinto();
    const salva = vi.spyOn(database, 'salva').mockRejectedValueOnce(new Error('database occupato'));
    const fine = dopo(database);
    await vi.runAllTimersAsync();
    await fine;
    expect(salva).toHaveBeenCalledTimes(2);
    expect(database.salvate).toHaveLength(1);
    expect(log.error).not.toHaveBeenCalled();

    const rosso = new DatabaseFinto();
    rosso.righeDeiKit.set(KIT, []);
    await dopo(rosso);
    expect(rosso.salvate).toEqual([]);
    expect(finti.attivita).toEqual([]);
  });

  it('dopo tre tentativi falliti lascia un errore nel log e una notifica, senza lanciare', async () => {
    const database = new DatabaseFinto();
    const salva = vi.spyOn(database, 'salva').mockRejectedValue(new Error('database spento'));
    const fine = dopo(database);
    await vi.runAllTimersAsync();
    await expect(fine).resolves.toBeUndefined();
    expect(salva).toHaveBeenCalledTimes(3);
    expect(log.error).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(KIT), expect.objectContaining({ message: 'database spento' }));
    expect(finti.attivita).toEqual([[null, TIPO_ATTIVITA.RICHIESTA_WEBPLIANT, CATEGORIA_ATTIVITA.PUBBLICAZIONE, { idKit: KIT, nome: 'Volantino, Superstore Toscana' }]]);
    expect(finti.avvisi).toEqual([]);
  });

  it('piu\' kit pubblicati insieme si leggono uno alla volta, e quello che aspetta di riprovare non ferma gli altri', async () => {
    const database = new DatabaseFinto([kitFinto(), kitFinto({ idKit: FRATELLO })]);
    database.righeDeiKit.set(FRATELLO, [boxPasta('B')]);
    vi.spyOn(database, 'salva').mockRejectedValueOnce(new Error('database occupato'));
    const fine = Promise.all([dopo(database), dopo(database, FRATELLO)]);
    await vi.runAllTimersAsync();
    await fine;
    expect(finti.passi.filter(passo => passo.startsWith('blocco'))).toEqual([`blocco ${KIT}`, `blocco ${FRATELLO}`, `blocco ${KIT}`]);
    expect(database.salvate.map(({ id_runtime_kit }) => id_runtime_kit)).toEqual([FRATELLO, KIT]);
  });

  it('con il sito spento non scrive e non avvisa nessuno', async () => {
    finti.configurato = false;
    const database = new DatabaseFinto();
    await dopo(database);
    expect([database.salvate, finti.avvisi, finti.attivita]).toEqual([[], [], []]);
  });

  it('con il sito spento non segnala niente nemmeno se la lettura dell\'interruttore fallisce tre volte', async () => {
    Object.assign(finti, { configurato: false, lettureFallite: 3 });
    const database = new DatabaseFinto();
    const fine = dopo(database);
    await vi.runAllTimersAsync();
    await fine;
    expect(finti.lettureFallite).toBe(0);
    expect([database.salvate, finti.avvisi, finti.attivita]).toEqual([[], [], []]);
  });
});

describe('aggiornaKit', () => {
  const daAggiornare = (...ids: string[]) => ids.map(idKit => ({ idKit, impronta: 'impronta-1' }));

  it('da\' a ogni kit il suo esito: un errore o un kit di altri non ferma i successivi', async () => {
    const database = new DatabaseFinto([kitFinto({ idKit: 'rotto', area: 'Umbria' }), kitFinto({ idKit: 'altrui', gdoArea: 'gdo-2', gdoCanale: 'gdo-2' }), kitFinto()]);
    expect(await servizio(database).aggiornaKit(daAggiornare('rotto', 'altrui', KIT), 'gdo-1', 'utente-1')).toEqual([
      { idKit: 'rotto', nome: 'Volantino, Superstore Umbria', esito: 'errore', messaggio: 'Aggiornamento non riuscito: riprova da questo volantino' },
      { idKit: 'altrui', nome: 'Kit', esito: 'errore', messaggio: 'Aggiornamento non riuscito: riprova da questo volantino' },
      { idKit: KIT, nome: 'Volantino, Superstore Toscana', esito: 'aggiornato', messaggio: null },
    ]);
    expect(database.salvate).toEqual([expect.objectContaining({ id_runtime_kit: KIT, origine: 'aggiornamento' })]);
  });

  it('salta i kit con un nascosto che non si ritrova; da soli si aggiornano', async () => {
    finti.ritocchi = new Map([[KIT, [NASCONDI_SPARITO]]]);
    const database = new DatabaseFinto();
    expect(await servizio(database).aggiornaKit(daAggiornare(KIT), 'gdo-1', 'utente-1')).toMatchObject([{ esito: 'nascosti-orfani' }]);
    expect(database.salvate).toEqual([]);
    expect(await servizio(database).creaEdizione({ idKit: KIT, origine: 'aggiornamento', idUtente: 'utente-1', improntaVista: 'impronta-1' }))
      .toMatchObject({ esito: 'aggiornato' });
  });

  it('con il sito spento non crea niente', async () => {
    finti.configurato = false;
    await expect(servizio(new DatabaseFinto()).aggiornaKit(daAggiornare(KIT), 'gdo-1', 'utente-1')).rejects.toBeInstanceOf(NotFoundError);
    expect(finti.passi).toEqual([]);
  });

  it('un altro ritocco senza prodotto non ferma l\'aggiornamento', async () => {
    finti.ritocchi = new Map([[KIT, [{ ...NASCONDI_SPARITO, tipo: 'nota', valore: 'Fino a esaurimento' }]]]);
    expect(await servizio(new DatabaseFinto()).aggiornaKit(daAggiornare(KIT), 'gdo-1', 'utente-1')).toMatchObject([{ esito: 'aggiornato' }]);
  });
});

describe('stato', () => {
  it('senza il sito configurato non guarda il kit', async () => {
    finti.configurato = false;
    expect(await servizio(new DatabaseFinto([])).stato(KIT, 'gdo-1')).toEqual({ stato: 'non-configurato' });
  });

  it('dice se il volantino e\' sul sito, se ha dati nuovi e dove si vede', async () => {
    const database = new DatabaseFinto();
    const stato = () => servizio(database).stato(KIT, 'gdo-1');
    finti.sulSito = [];
    finti.indirizzo = { percorso: 'superstore/toscana' } satisfies Partial<IndirizzoWeb>;
    expect(await stato()).toMatchObject({ stato: 'non-sul-sito', nonAmmesso: null, semaforo: { colore: 'verde' }, edizione: null, href: null, apreIl: '2027-02-01' });

    await giaSulSito(database);
    // Ha un'edizione ma il sito non lo mostra: per esempio e' tornato in revisione
    expect(await stato()).toMatchObject({ stato: 'non-sul-sito', edizione: { versione: 3 } });
    finti.sulSito = [{}];
    expect(await stato()).toMatchObject({
      stato: 'online', edizione: { versione: 3, creataIl: '2027-01-08T08:00:00.000Z' }, href: expect.stringContaining('superstore/toscana'),
    });
    database.impronta = 'impronta-2';
    expect(await stato()).toMatchObject({ stato: 'dati-nuovi' });
    database.ritirato = new Date('2027-01-09T08:00:00Z');
    expect(await stato()).toMatchObject({ stato: 'ritirato', href: expect.stringContaining('speciale-inverno') });
  });

  it('per un kit di un\'altra GDO e\' un kit che non esiste', async () => {
    await expect(servizio(new DatabaseFinto()).stato(KIT, 'gdo-2')).rejects.toBeInstanceOf(NotFoundError);
    await expect(servizio(new DatabaseFinto([])).stato(KIT, 'gdo-1')).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('confronto', () => {
  it('mostra cosa cambia rispetto all\'edizione sul sito e i ritocchi rimasti senza prodotto', async () => {
    const database = new DatabaseFinto();
    await giaSulSito(database);
    finti.ritocchi = new Map([[KIT, [NASCONDI_SPARITO]]]);
    expect(await servizio(database).confronto(KIT, 'gdo-1')).toMatchObject({
      idKit: KIT, nome: 'Volantino, Superstore Toscana', impronta: 'impronta-1', nonAmmesso: null,
      confronto: { pdfCambiato: false, aggiunte: [], tolte: [], cambiate: [] }, orfani: [NASCONDI_SPARITO], gruppo: [],
    });
    database.righeDeiKit.set(KIT, [boxPasta('A', { compiled_fields: [campo('descrizione', '<DES_descr_nome>Pasta di prova</DES_descr_nome>'), campo('prezzo', '1,20')] })]);
    const { confronto } = await servizio(database).confronto(KIT, 'gdo-1');
    expect(confronto?.cambiate).toMatchObject([{ prima: { prezzo: 1.5 }, dopo: { prezzo: 1.2 } }]);
  });

  it('con il semaforo rosso non confronta niente', async () => {
    const database = new DatabaseFinto();
    database.righeDeiKit.set(KIT, []);
    finti.ritocchi = new Map([[KIT, [NASCONDI_SPARITO]]]);
    expect(await servizio(database).confronto(KIT, 'gdo-1')).toMatchObject({ semaforo: { colore: 'rosso' }, confronto: null, orfani: [] });
  });

  it('elenca i fratelli del kit maschera che possono andare sul sito e dice quali sono uguali', async () => {
    const diverso = '33333333-3333-4333-8333-333333333333';
    const database = new DatabaseFinto([
      kitFinto(), kitFinto({ idKit: FRATELLO, area: 'Umbria' }), kitFinto({ idKit: diverso, area: 'Lazio' }),
      kitFinto({ idKit: 'in-revisione', pubblicato: false }), kitFinto({ idKit: 'altrui', gdoArea: 'gdo-2' }),
    ]);
    database.altri = [FRATELLO, diverso, 'in-revisione', 'altrui'];
    // Gli id delle righe cambiano da un kit all'altro: contano i dati
    database.righeDeiKit.set(FRATELLO, [boxPasta('B', { codice_box: 'BOX-A' })]);
    database.righeDeiKit.set(diverso, [boxPasta('C'), riga('D', { compiled_fields: [campo('descrizione', '<DES_descr_nome>Riso di prova</DES_descr_nome>'), campo('prezzo', '2,10')] })]);
    expect((await servizio(database).confronto(KIT, 'gdo-1')).gruppo).toEqual([
      { idKit: FRATELLO, impronta: 'impronta-1', nome: 'Volantino, Superstore Umbria', uguale: true },
      { idKit: diverso, impronta: 'impronta-1', nome: 'Volantino, Superstore Lazio', uguale: false },
    ]);
  });
});

describe('letture per le altre parti', () => {
  it('leggiKit da\' anche un kit non pubblicato, ma non con il semaforo rosso', async () => {
    const database = new DatabaseFinto([kitFinto({ pubblicato: false })]);
    expect(await servizio(database).leggiKit(KIT, 'gdo-1')).toMatchObject({ idKit: KIT, idCanale: 'canale-1', idArea: 'area-1', dal: '2027-01-07', al: '2027-01-20' });
    database.righeDeiKit.set(KIT, []);
    await expect(servizio(database).leggiKit(KIT, 'gdo-1')).rejects.toMatchObject({ httpStatus: 422 });
  });

  it('ultimaEdizione e\' null finche\' non ce n\'e\' una', async () => {
    const database = new DatabaseFinto();
    expect(await servizio(database).ultimaEdizione(KIT, 'gdo-1')).toBeNull();
    await giaSulSito(database);
    expect(await servizio(database).ultimaEdizione(KIT, 'gdo-1')).toMatchObject({ versione: 3 });
    await expect(servizio(database).ultimaEdizione(KIT, 'gdo-2')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('edizioniDeiKit legge tutti i kit insieme, senza le loro offerte', async () => {
    const database = new DatabaseFinto([kitFinto(), kitFinto({ idKit: FRATELLO, pubblicato: false }), kitFinto({ idKit: 'incerto', gdoArea: 'gdo-2' })]);
    const letture = [vi.spyOn(database, 'kit'), vi.spyOn(database, 'improntaDeiKit'), vi.spyOn(database, 'ultime')];
    const edizioni = await servizio(database).edizioniDeiKit([KIT, FRATELLO, 'incerto', 'inesistente']);
    expect(edizioni).toEqual(new Map([
      [KIT, { idGdo: 'gdo-1', impronta: 'impronta-1', nonAmmesso: null, edizione: null }],
      [FRATELLO, { idGdo: 'gdo-1', impronta: 'impronta-1', nonAmmesso: 'Il kit non è pubblicato', edizione: null }],
    ]));
    for (const lettura of letture) expect(lettura).toHaveBeenCalledTimes(1);
    expect(finti.passi).toEqual(['impronta']);
  });
});
