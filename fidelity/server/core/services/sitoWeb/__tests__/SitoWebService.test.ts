import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { percorsoNegozio } from '../../../../../lib/sitoWeb/percorsi';
import { STILE_PREDEFINITO, type ImpostazioniDaSalvare, type OffertaPubblica, type Ritocco, type StileConLogo } from '../../../../../lib/sitoWeb/tipi';
import type { IAgenziaLib } from '../../../agenzia_lib/types';
import type { EdizioneDelKit, IEdizioneWebService, VolantinoLetto } from '../../../interfaces/IEdizioneWebService';
import type { SitoWebGdoAttributes } from '../../../models/sito_web_gdo';
import type { VolantinoDelSito } from '../../../repositories/SitoPubblicoRepository';
import type { ISitoWebRepository, ScelteVolantino, VolantinoDellaGdo } from '../../../repositories/SitoWebRepository';

// La gestione del sito delle offerte: cosa serve per la data di avvio, stile e immagini, versioni, stati dei
// volantini, ritocchi e punti vendita. Repository in memoria: il database sta nel test d'integrazione.

const finti = vi.hoisted(() => ({
  cliente: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' as string | null,
  configurato: false,
  inLinea: false,
  assicuraIndirizzi: vi.fn(),
  cambiaPercorso: vi.fn(),
  invia: vi.fn(),
  // Quello che legge il sito pubblico: i volantini che puo' mostrare e i ritocchi
  sulSito: [] as unknown[],
  ritocchi: new Map<string, unknown[]>(),
  negozi: vi.fn(),
}));

vi.mock('../../configPerGdo', () => ({ idGdoCliente: async () => finti.cliente }));
vi.mock('../interruttore', () => ({ sitoConfigurato: async () => finti.configurato, sitoInLinea: async () => finti.inLinea }));
vi.mock('../indirizziWeb', () => ({
  assicuraIndirizzi: (...argomenti: unknown[]) => finti.assicuraIndirizzi(...argomenti),
  cambiaPercorso: (...argomenti: unknown[]) => finti.cambiaPercorso(...argomenti),
}));
vi.mock('../../../repositories/SitoPubblicoRepository', () => ({
  indirizziDelSito: async () => [
    { id: 'i-1', idCanale: 'cccccccc-0000-4000-8000-000000000001', insegna: 'Superstore', idArea: 'dddddddd-0000-4000-8000-000000000001', area: 'Lazio', percorso: 'superstore/lazio' },
    { id: 'i-2', idCanale: 'cccccccc-0000-4000-8000-000000000001', insegna: 'Superstore', idArea: 'dddddddd-0000-4000-8000-000000000002', area: 'Umbria', percorso: 'superstore/umbria' },
  ],
  volantiniDelSito: async () => finti.sulSito,
  ritocchiDeiVolantini: async (idKit: readonly string[]) => new Map([...finti.ritocchi].filter(([id]) => idKit.includes(id))),
}));
vi.mock('../../../http/olimpo', () => ({ inviaFormDataAOlimpo: (...argomenti: unknown[]) => finti.invia(...argomenti) }));
vi.mock('../../../logger', () => ({ log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

vi.mock('../../../repositories/NegoziWebRepository', () => ({ negoziDelSito: (...argomenti: unknown[]) => finti.negozi(...argomenti) }));

import config from '../../../config';
import { SitoWebService } from '../SitoWebService';

const GDO = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const MARIO = '11111111-1111-4111-8111-111111111111';
const CANALE = 'cccccccc-0000-4000-8000-000000000001';
const LAZIO = 'dddddddd-0000-4000-8000-000000000001';
const UMBRIA = 'dddddddd-0000-4000-8000-000000000002';
const FORMATO = 'ffffffff-0000-4000-8000-000000000009';
const kitN = (numero: number): string => `eeeeeeee-0000-4000-8000-00000000000${numero}`;

const CONFLITTO = { httpStatus: 409, code: 'SITO_WEB_VERSIONE_SUPERATA' };
const NON_VALIDA = { httpStatus: 400 };
const NON_TROVATO = { httpStatus: 404 };

const ritocchiSalvati = finti.ritocchi as Map<string, Ritocco[]>;

/** Una riga di sito_web_gdo, kit e ritocchi in memoria, con le stesse regole del repository vero. */
class RepositoryInMemoria implements ISitoWebRepository {
  riga: SitoWebGdoAttributes | null = null;
  kit: VolantinoDellaGdo[] = [];
  chiavi = new Map<string, Record<string, string[]>>();
  offerte = new Map<string, number>();
  scelte: Array<[string, ScelteVolantino]> = [];

  sito = async () => this.riga;
  nomeGdo = async () => 'Mercati Uniti';
  salvaSito: ISitoWebRepository['salvaSito'] = async (idGdo, versione, valori, idUtente) => {
    if ((this.riga?.versione ?? 0) !== versione) return false;
    const vuota = {
      id_gdo: idGdo, referente: null, data_avvio: null, url_pubblico: null, stile: null, legale: null, composizione_bozza: null, composizione: null,
    };
    this.riga = { ...(this.riga ?? vuota), ...valori, versione: versione + 1, aggiornato_il: new Date(), aggiornato_da: idUtente };
    return true;
  };
  volantini: ISitoWebRepository['volantini'] = async (_idGdo, _oggi, idKit) => this.kit.filter(kit => idKit === undefined || kit.idKit === idKit);
  salvaVolantino = async (idKit: string, scelte: ScelteVolantino) => { this.scelte.push([idKit, scelte]); };
  offerteDelleEdizioni: ISitoWebRepository['offerteDelleEdizioni'] = async () => this.offerte;
  chiaviSulSito: ISitoWebRepository['chiaviSulSito'] = async idKit => new Map([...this.chiavi].filter(([id]) => idKit.includes(id)));
  salvaRitocchi: ISitoWebRepository['salvaRitocchi'] = async (idKit, { salva, togli }) => {
    const restano = (ritocchiSalvati.get(idKit) ?? [])
      .filter(({ chiave, tipo }) => ![...togli, ...salva].some(voce => voce.chiave === chiave && voce.tipo === tipo));
    ritocchiSalvati.set(idKit, [...restano, ...salva]);
  };
}

const kitDi = (idKit: string, altro: Partial<VolantinoDellaGdo> = {}): VolantinoDellaGdo => ({
  idKit, titolo: 'VOLANTINO_SS_LA', formato: 'Volantino', idCanale: CANALE, insegna: 'Superstore', idArea: LAZIO, area: 'Lazio', promo: 'Sapori di casa',
  dal: '2027-01-05', al: '2027-01-18', ritiratoIl: null, motivoRitiro: null, nomeSito: null, inEvidenza: false, ...altro,
});

const edizione = (altro: Partial<EdizioneDelKit> = {}): EdizioneDelKit => ({
  idGdo: GDO, impronta: 'oggi', nonAmmesso: null, edizione: { versione: 1, impronta: 'oggi', creataIl: '2027-01-04T10:00:00.000Z' }, ...altro,
});

const offerta = (id: string): OffertaPubblica => ({
  id, nome: `Prodotto ${id}`, marca: null, tipo: null, formato: null, condizioni: [], prezzo: 1.5, prezzoIncerto: false, barrato: null, unita: 'pezzo',
  prezzoAlKg: null, sconto: null, punti: null, sottocosto: false, conCarta: false, etichettaMeccanica: null, reparto: null, dal: null, al: null,
  posizioni: [{ pagina: 1, riquadro: null }], foto: [], haRitaglio: false,
});

const volantinoLetto = (chiavi: Record<string, string[]>): VolantinoLetto => ({
  idKit: kitN(1),
  contenuto: {
    formato: 1, insegna: 'Superstore', area: 'Lazio', improntaPdf: '0123456789abcdef', proporzioni: [0.7], offerte: Object.keys(chiavi).map(offerta),
  },
  privato: { idPdf: 'pdf-di-prova', chiavi, semaforo: { colore: 'verde' } },
});

const IMPOSTAZIONI: ImpostazioniDaSalvare = {
  versione: 0,
  referente: ' Anna Bianchi ',
  dataAvvio: '2027-01-11',
  urlPubblico: 'https://offerte.esempio.it/',
  legale: { ragioneSociale: 'Mercati Uniti srl', privacy: 'Nessun dato raccolto.', note: 'Salvo esaurimento scorte.' },
};

const STILE: StileConLogo = { ...STILE_PREDEFINITO, marchio: '#004d40', accento: '#00695c', motto: 'Ogni giorno', logo: null, firma: null };

let repository: RepositoryInMemoria;
const edizioni = {
  edizioniDeiKit: vi.fn<IEdizioneWebService['edizioniDeiKit']>(),
  ultimaEdizione: vi.fn(),
  leggiKit: vi.fn(),
};

const servizio = (agenziaLib: Partial<IAgenziaLib> = {}) =>
  new SitoWebService(edizioni as unknown as IEdizioneWebService, agenziaLib as IAgenziaLib, repository);

/** Il sito mostra questi volantini, con quante offerte ha ognuno. */
function sulSito(...voci: Array<[VolantinoDellaGdo, number, Partial<VolantinoDelSito>?]>): void {
  finti.sulSito = voci.map(([{ idKit, idCanale, idArea, dal, al, nomeSito, inEvidenza }, , altro]): VolantinoDelSito =>
    ({
      idKit, idPromo: 'PROMO-1', idCanale, idArea, idFormato: FORMATO, dal, al, nomeSito, inEvidenza, visibileDal: dal, idEdizione: `edizione-${idKit}`,
      versioneVeste: null, ...altro,
    }));
  repository.offerte = new Map(voci.map(([{ idKit }, offerte]) => [`edizione-${idKit}`, offerte]));
}

/** I volantini della GDO con la loro edizione. */
function conKit(...voci: Array<[VolantinoDellaGdo, EdizioneDelKit]>): void {
  repository.kit = voci.map(([kit]) => kit);
  edizioni.edizioniDeiKit.mockImplementation(async ids => new Map(voci.flatMap(([{ idKit }, voce]) => (ids.includes(idKit) ? [[idKit, voce] as const] : []))));
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ now: new Date('2027-01-11T09:00:00Z'), toFake: ['Date'] });
  finti.cliente = GDO;
  finti.configurato = false;
  finti.inLinea = false;
  finti.assicuraIndirizzi.mockResolvedValue(undefined);
  repository = new RepositoryInMemoria();
  ritocchiSalvati.clear();
  conKit();
  sulSito();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('impostazioni', () => {
  it('senza niente di salvato: versione 0, sito spento, stile della libreria agenzia o quello predefinito', async () => {
    expect(await servizio().impostazioni(GDO)).toEqual({
      versione: 0, fase: 'spento', conCliente: true, nomeGdo: 'Mercati Uniti', referente: null, dataAvvio: null, urlPubblico: null, urlProposto: null,
      legale: { ragioneSociale: '', privacy: '', note: '' }, stile: { ...STILE_PREDEFINITO, logo: null, firma: null },
    });

    const { logo: _logo, firma: _firma, ...stile } = STILE;
    expect((await servizio({ sitoWeb: { stile } }).impostazioni(GDO)).stile).toEqual(STILE);
  });

  it('uno stile salvato prima dei campi nuovi si legge intero: fascia e motto di partenza, accento uguale al marchio', async () => {
    const { fascia: _fascia, accento: _accento, motto: _motto, firma: _firma, ...vecchio } = STILE;
    repository.riga = { ...(repository.riga as unknown as SitoWebGdoAttributes), versione: 3, stile: vecchio as StileConLogo };

    expect((await servizio().impostazioni(GDO)).stile)
      .toEqual({ ...vecchio, fascia: STILE_PREDEFINITO.fascia, accento: '#004d40', motto: STILE_PREDEFINITO.motto, firma: null });
  });

  it('propone l\'indirizzo dell\'installazione solo se va bene per un sito pubblico', async () => {
    const proposto = async (indirizzo: string) => {
      vi.spyOn(config, 'CLIENT_URL', 'get').mockReturnValue(indirizzo);
      return (await servizio().impostazioni(GDO)).urlProposto;
    };
    expect(await proposto('https://offerte.esempio.it/accesso')).toBe('https://offerte.esempio.it');
    // Un QR stampato con un indirizzo di rete interna non lo apre nessuno
    expect(await proposto('https://192.168.10.20:8443')).toBeNull();
    expect(await proposto('http://offerte.esempio.it')).toBeNull();
  });

  it.each([
    ['il referente', { referente: ' ' }],
    ['la ragione sociale', { legale: { ...IMPOSTAZIONI.legale, ragioneSociale: '' } }],
    ["l'informativa privacy", { legale: { ...IMPOSTAZIONI.legale, privacy: '' } }],
    ["l'indirizzo pubblico", { urlPubblico: null }],
  ])('la data di avvio e\' rifiutata se manca %s, e il messaggio lo dice', async (mancante, modifica) => {
    await expect(servizio().salvaImpostazioni(GDO, { ...IMPOSTAZIONI, ...modifica }, MARIO))
      .rejects.toMatchObject({ ...NON_VALIDA, message: expect.stringContaining(mancante) });
    expect(repository.riga).toBeNull();

    // Senza la data le stesse impostazioni si salvano: si preparano un po' alla volta
    await servizio().salvaImpostazioni(GDO, { ...IMPOSTAZIONI, ...modifica, dataAvvio: null }, MARIO);
    expect(finti.assicuraIndirizzi).not.toHaveBeenCalled();
  });

  it('senza un cliente nell\'installazione la data di avvio e\' rifiutata', async () => {
    finti.cliente = null;

    await expect(servizio().salvaImpostazioni(GDO, IMPOSTAZIONI, MARIO)).rejects.toMatchObject({ ...NON_VALIDA, message: expect.stringContaining('cliente') });
    expect(repository.riga).toBeNull();
    expect((await servizio().salvaImpostazioni(GDO, { ...IMPOSTAZIONI, dataAvvio: null }, MARIO)).conCliente).toBe(false);
  });

  it('con la data salva l\'origine senza barra finale e crea gli indirizzi; i campi in piu\' non si salvano', async () => {
    finti.configurato = true;
    const salvate = await servizio().salvaImpostazioni(GDO, { ...IMPOSTAZIONI, stile: 'x', legale: { ...IMPOSTAZIONI.legale, altro: 'x' } }, MARIO);

    expect(salvate).toMatchObject({ versione: 1, fase: 'programmato', referente: 'Anna Bianchi', dataAvvio: '2027-01-11', urlPubblico: 'https://offerte.esempio.it' });
    expect(repository.riga).toMatchObject({ stile: null, legale: IMPOSTAZIONI.legale, aggiornato_da: MARIO });
    expect(repository.riga?.legale).not.toHaveProperty('altro');
    expect(finti.assicuraIndirizzi).toHaveBeenCalledExactlyOnceWith(GDO);
  });

  it('un errore negli indirizzi non fa sembrare fallito il salvataggio, e la data si puo\' togliere', async () => {
    finti.assicuraIndirizzi.mockRejectedValue(new Error('database occupato'));

    expect(await servizio().salvaImpostazioni(GDO, IMPOSTAZIONI, MARIO)).toMatchObject({ versione: 1, dataAvvio: '2027-01-11' });
    expect(await servizio().salvaImpostazioni(GDO, { ...IMPOSTAZIONI, versione: 1, dataAvvio: null }, MARIO)).toMatchObject({ versione: 2, dataAvvio: null });
  });
});

describe('stile e immagini', () => {
  const PNG = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from('resto')]);
  it('salva lo stile e rifiuta un contrasto insufficiente', async () => {
    await expect(servizio().salvaStile(GDO, { versione: 0, stile: { ...STILE, testoMarchio: '#00695c' } }, MARIO)).rejects.toMatchObject(NON_VALIDA);
    expect(repository.riga).toBeNull();

    expect(await servizio().salvaStile(GDO, { versione: 0, stile: { ...STILE, motto: ' Ogni giorno ', css: 'x' } }, MARIO)).toMatchObject({ versione: 1, stile: STILE });
    expect(repository.riga?.stile).toEqual(STILE);
  });

  it('carica un\'immagine con il tipo del contenuto e il passaporto dell\'utente', async () => {
    finti.invia.mockResolvedValue({ data: { record: { guidId: 'guid-logo' } }, status: 200 });

    const immagine = await servizio().caricaImmagine({ contenuto: PNG, autorizzazione: async () => 'Bearer passaporto' });

    expect(immagine).toEqual({ id: expect.stringMatching(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/), guid: 'guid-logo' });
    const [percorso, dati, autorizzazione] = finti.invia.mock.calls[0] as [string, FormData, string];
    expect([percorso, autorizzazione]).toEqual(['/foto/uploadFotoWebPliant', 'Bearer passaporto']);
    expect(dati.get('file')).toMatchObject({ name: 'immagine.png', type: 'image/png' });
  });

  it.each([
    ['un SVG', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>')],
    ['un HTML', Buffer.from('<!doctype html><p>pagina</p>')],
    ['un file vuoto', Buffer.alloc(0)],
  ])('rifiuta %s, senza chiamare Olimpo', async (_nome, contenuto) => {
    const autorizzazione = vi.fn();
    await expect(servizio().caricaImmagine({ contenuto, autorizzazione })).rejects.toMatchObject(NON_VALIDA);
    expect(finti.invia).not.toHaveBeenCalled();
    expect(autorizzazione).not.toHaveBeenCalled();
  });

  it('se Olimpo non da\' un guid e\' un errore', async () => {
    finti.invia.mockResolvedValue({ data: { record: {}, error: 'File non valido' }, status: 200 });
    await expect(servizio().caricaImmagine({ contenuto: PNG })).rejects.toMatchObject({ httpStatus: 502 });
  });

  it('logo e firma sono solo immagini caricate per il sito di questa GDO', async () => {
    finti.invia.mockImplementation(async () => ({ data: { record: { guidId: '99999999-0000-4000-8000-000000000001' } }, status: 200 }));
    const caricata = await servizio().caricaImmagine({ contenuto: PNG });
    const salva = (versione: number, immagini: Partial<StileConLogo>) => servizio().salvaStile(GDO, { versione, stile: { ...STILE, ...immagini } }, MARIO);

    await salva(0, { logo: { ...caricata, nome: 'x' } as StileConLogo['logo'], firma: caricata });
    expect(repository.riga?.stile).toEqual({ ...STILE, logo: caricata, firma: caricata });

    const altroGuid = { id: caricata.id, guid: '99999999-0000-4000-8000-000000000002' };
    await expect(salva(1, { logo: altroGuid })).rejects.toMatchObject(NON_TROVATO);
    await expect(salva(1, { logo: caricata, firma: altroGuid })).rejects.toMatchObject(NON_TROVATO);
    finti.cliente = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    await expect(salva(1, { firma: caricata })).rejects.toMatchObject(NON_TROVATO);
    expect(repository.riga?.versione).toBe(1);
  });

  it('una versione superata e\' un conflitto per impostazioni e stile, e non cambia niente', async () => {
    const sito = servizio();
    await sito.salvaStile(GDO, { versione: 0, stile: STILE }, MARIO);
    await sito.salvaImpostazioni(GDO, { ...IMPOSTAZIONI, versione: 1, dataAvvio: null }, MARIO);
    const prima = repository.riga;

    for (const versione of [0, 1, 3]) {
      await expect(sito.salvaImpostazioni(GDO, { ...IMPOSTAZIONI, versione }, MARIO)).rejects.toMatchObject(CONFLITTO);
      await expect(sito.salvaStile(GDO, { versione, stile: STILE }, MARIO)).rejects.toMatchObject(CONFLITTO);
    }
    expect(repository.riga).toBe(prima);
    expect(finti.assicuraIndirizzi).not.toHaveBeenCalled();
  });
});

describe('punti vendita', () => {
  const CENTRO = {
    id: 'ffffffff-0000-4000-8000-000000000001', nome: 'Superstore Centro', indirizzo: 'Via Roma 1, Orvieto', idCanale: CANALE, insegna: 'Superstore', idArea: UMBRIA, area: 'Umbria',
  };

  it('ognuno ha il suo indirizzo, completo solo con l\'indirizzo pubblico confermato', async () => {
    finti.negozi.mockResolvedValue([CENTRO]);
    const atteso = {
      id: CENTRO.id, nome: 'Superstore Centro', indirizzo: 'Via Roma 1, Orvieto', insegna: { id: CANALE, nome: 'Superstore' }, area: { id: UMBRIA, nome: 'Umbria' },
      href: percorsoNegozio(CENTRO.id, CENTRO.nome),
    };

    expect(await servizio().negozi(GDO)).toEqual([{ ...atteso, url: null }]);
    repository.riga = { ...(repository.riga as unknown as SitoWebGdoAttributes), url_pubblico: 'https://offerte.esempio.it' };
    expect(await servizio().negozi(GDO)).toEqual([{ ...atteso, url: `https://offerte.esempio.it${atteso.href}` }]);
    expect(finti.negozi).toHaveBeenLastCalledWith(GDO);
  });
});

describe('volantini e indirizzi', () => {
  const MAI_SUL_SITO = edizione({ edizione: null });

  it('dice lo stato di ogni volantino con una sola lettura delle edizioni e senza leggere le offerte', async () => {
    sulSito([kitDi(kitN(1)), 10], [kitDi(kitN(2)), 5]);
    conKit(
      [kitDi(kitN(1)), edizione()],
      [kitDi(kitN(2)), edizione({ impronta: 'cambiata' })],
      [kitDi(kitN(3)), MAI_SUL_SITO],
      [kitDi(kitN(4), { ritiratoIl: new Date('2027-01-10T08:00:00Z'), motivoRitiro: 'Prezzo sbagliato' }), edizione()],
      // Pubblicato ma non puo' andare sul sito: non e' da mettere online e non si elenca
      [kitDi(kitN(5)), edizione({ edizione: null, nonAmmesso: 'Il kit non è un volantino' })],
      // Tornato in revisione: ha un'edizione ma il sito non lo mostra
      [kitDi(kitN(6)), edizione({ nonAmmesso: 'Il kit non è pubblicato' })],
    );

    const elenco = await servizio().volantini(GDO);

    expect(elenco.map(({ nonAmmesso }) => nonAmmesso)).toEqual([null, null, null, null, 'Il kit non è pubblicato']);
    expect(elenco.map(({ idKit, stato, impronta, ritiro }) => [idKit, stato, impronta, ritiro])).toEqual([
      [kitN(1), 'online', 'oggi', null],
      [kitN(2), 'dati-nuovi', 'cambiata', null],
      [kitN(3), 'non-sul-sito', 'oggi', null],
      [kitN(4), 'ritirato', 'oggi', { il: '2027-01-10T08:00:00.000Z', motivo: 'Prezzo sbagliato' }],
      [kitN(6), 'non-sul-sito', 'oggi', null],
    ]);
    expect(elenco[0]).toMatchObject({ nome: 'Volantino, Superstore Lazio', promo: 'Sapori di casa', dal: '2027-01-05', al: '2027-01-18' });
    expect(elenco.map(({ href }) => href)).toEqual([
      '/offerte/superstore/lazio/dal-5-al-18-gennaio-eeeeeeee', '/offerte/superstore/lazio/dal-5-al-18-gennaio-eeeeeeee', null,
      '/offerte/superstore/lazio/dal-5-al-18-gennaio-eeeeeeee', '/offerte/superstore/lazio/dal-5-al-18-gennaio-eeeeeeee',
    ]);
    expect(edizioni.edizioniDeiKit).toHaveBeenCalledOnce();
    expect(edizioni.ultimaEdizione).not.toHaveBeenCalled();
    expect(edizioni.leggiKit).not.toHaveBeenCalled();
  });

  it('il principale di un indirizzo e\' quello che il sito sceglie fra i suoi volantini', async () => {
    const conNome = kitDi(kitN(5), { nomeSito: 'Speciale inverno' });
    const inUmbria = kitDi(kitN(6), { idArea: UMBRIA, area: 'Umbria', dal: '2027-01-19' });
    conKit([kitDi(kitN(2)), MAI_SUL_SITO], [kitDi(kitN(4)), edizione()], [conNome, edizione()], [inUmbria, edizione()]);
    sulSito([kitDi(kitN(4)), 20], [conNome, 30], [inUmbria, 90]);
    repository.riga = { ...(repository.riga as unknown as SitoWebGdoAttributes), url_pubblico: 'https://offerte.esempio.it' };

    expect((await servizio().volantini(GDO)).filter(({ principale }) => principale).map(({ idKit }) => idKit)).toEqual([kitN(5)]);
    expect((await servizio().indirizzi(GDO)).indirizzi).toEqual([
      {
        id: 'i-1', insegna: { id: CANALE, nome: 'Superstore' }, area: { id: LAZIO, nome: 'Lazio' }, percorso: 'superstore/lazio',
        url: 'https://offerte.esempio.it/offerte/superstore/lazio',
        volantino: { idKit: kitN(5), nome: 'Speciale inverno', dal: '2027-01-05', al: '2027-01-18' },
      },
      expect.objectContaining({ percorso: 'superstore/umbria', volantino: null }),
    ]);
  });

  it('senza indirizzo pubblico confermato non c\'e\' un indirizzo completo per il QR', async () => {
    finti.inLinea = true;
    expect(await servizio().indirizzi(GDO)).toMatchObject({ fase: 'in-linea', indirizzi: [{ url: null }, { url: null }] });
  });

  it('cambia il percorso di un indirizzo solo se e\' valido', async () => {
    await expect(servizio().salvaPercorso(GDO, 'i-1', { percorso: 'immagini/lazio' })).rejects.toMatchObject(NON_VALIDA);
    expect(finti.cambiaPercorso).not.toHaveBeenCalled();

    expect((await servizio().salvaPercorso(GDO, 'i-1', { percorso: 'super/lazio' })).indirizzi).toHaveLength(2);
    expect(finti.cambiaPercorso).toHaveBeenCalledExactlyOnceWith(GDO, 'i-1', 'super/lazio');
  });

  it('toglie e rimette un volantino, con il motivo e chi lo ha tolto; cambia solo i campi ricevuti', async () => {
    conKit([kitDi(kitN(1)), edizione()]);
    const cambia = (corpo: unknown) => servizio().modificaVolantino(GDO, kitN(1), corpo, MARIO);

    await cambia({ ritirato: true, motivo: ' Prezzo sbagliato ' });
    await cambia({ ritirato: true });
    await cambia({ ritirato: false });
    await cambia({ nomeSito: ' Speciale inverno ', inEvidenza: true });
    expect((await cambia({ nomeSito: '' })).idKit).toBe(kitN(1));

    expect(repository.scelte.map(([, scelte]) => scelte)).toEqual([
      { ritirato_il: new Date('2027-01-11T09:00:00Z'), ritirato_da: MARIO, motivo_ritiro: 'Prezzo sbagliato' },
      { ritirato_il: new Date('2027-01-11T09:00:00Z'), ritirato_da: MARIO, motivo_ritiro: null },
      { ritirato_il: null, ritirato_da: null, motivo_ritiro: null },
      { nome_sito: 'Speciale inverno', in_evidenza: true },
      { nome_sito: null },
    ]);
  });

  it('un kit che non e\' nell\'elenco della GDO non si modifica: 404', async () => {
    conKit([kitDi(kitN(1)), edizione({ edizione: null, nonAmmesso: 'Il kit non è un volantino' })]);

    await expect(servizio().modificaVolantino(GDO, kitN(1), { ritirato: true }, MARIO)).rejects.toMatchObject(NON_TROVATO);
    await expect(servizio().modificaVolantino(GDO, kitN(2), { ritirato: true }, MARIO)).rejects.toMatchObject(NON_TROVATO);
    await expect(servizio().modificaVolantino(GDO, kitN(1), {}, MARIO)).rejects.toMatchObject(NON_VALIDA);
    expect(repository.scelte).toEqual([]);
  });
});

describe('ritocchi', () => {
  // Il pane sta in due offerte (due prezzi); il latte e' in un box con lo yogurt; la frutta non ha un codice
  const CHIAVI = { a: ['c-pane'], b: ['c-latte', 'c-yogurt'], 'a-2': ['c-pane'], d: [] };
  const NASCONDI_PANE: Ritocco = { chiave: 'c-pane', tipo: 'nascondi', valore: null };
  const NOTA_YOGURT: Ritocco = { chiave: 'c-yogurt', tipo: 'nota', valore: 'Anche alla frutta' };
  const ORFANO: Ritocco = { chiave: 'c-sparito', tipo: 'nascondi', valore: null };

  beforeEach(() => {
    edizioni.ultimaEdizione.mockResolvedValue(volantinoLetto(CHIAVI));
  });

  it('elenca i prodotti ritoccabili con le offerte che un ritocco tocca, anche quelle nascoste, e gli orfani', async () => {
    ritocchiSalvati.set(kitN(1), [NASCONDI_PANE, NOTA_YOGURT, ORFANO]);

    const { baseImmagini, prodotti, orfani } = await servizio().ritocchi(GDO, kitN(1));

    expect(prodotti.map(({ chiave, offerte, ritocchi }) => [chiave, offerte.map(({ id }) => id), ritocchi])).toEqual([
      ['c-pane', ['a', 'a-2'], [NASCONDI_PANE]],
      // Lo yogurt non e' piu' il principale: il ritocco segue l'unico box che lo contiene
      ['c-latte', ['b'], [NOTA_YOGURT]],
    ]);
    expect(orfani).toEqual([ORFANO]);
    expect(baseImmagini).toBe(`/api/edizioni-web/kit/${kitN(1)}/immagini/0123456789abcdef`);
    expect(edizioni.leggiKit).not.toHaveBeenCalled();
  });

  it('un kit mai andato sul sito si ritocca sui dati vivi; uno di un\'altra GDO resta un 404', async () => {
    edizioni.ultimaEdizione.mockResolvedValue(null);
    edizioni.leggiKit.mockResolvedValue(volantinoLetto({ z: ['c-riso'] }));
    expect((await servizio().ritocchi(GDO, kitN(1))).prodotti.map(({ chiave }) => chiave)).toEqual(['c-riso']);
    expect(edizioni.leggiKit).toHaveBeenCalledWith(kitN(1), GDO);

    edizioni.ultimaEdizione.mockRejectedValue(Object.assign(new Error('Volantino non trovato'), { httpStatus: 404 }));
    await expect(servizio().salvaRitocchi(GDO, kitN(1), { salva: [NASCONDI_PANE], togli: [] }, MARIO)).rejects.toMatchObject(NON_TROVATO);
    expect(ritocchiSalvati.size).toBe(0);
  });

  it('salva e toglie insieme, orfani compresi, e risponde con i ritocchi aggiornati', async () => {
    ritocchiSalvati.set(kitN(1), [ORFANO, NASCONDI_PANE]);
    const nota: Ritocco = { chiave: 'c-latte', tipo: 'nota', valore: ' Fresco di giornata ' };

    const { prodotti, orfani } = await servizio().salvaRitocchi(GDO, kitN(1), {
      salva: [nota, { ...NASCONDI_PANE, tipo: 'evidenza', valore: '1' }], togli: [ORFANO, NASCONDI_PANE],
    }, MARIO);

    expect(orfani).toEqual([]);
    expect(prodotti.map(({ ritocchi }) => ritocchi)).toEqual([
      [{ chiave: 'c-pane', tipo: 'evidenza', valore: '1' }], [{ ...nota, valore: 'Fresco di giornata' }],
    ]);
  });

  it('mai prezzi o sconti, e mai un prodotto che non e\' nel volantino', async () => {
    const prova = (ritocco: Ritocco) => servizio().salvaRitocchi(GDO, kitN(1), { salva: [ritocco], togli: [] }, MARIO);

    await expect(prova({ chiave: 'c-pane', tipo: 'nota', valore: 'Solo 1 euro' })).rejects.toMatchObject(NON_VALIDA);
    await expect(prova({ chiave: 'c-pane', tipo: 'nota', valore: 'Sconto 20%' })).rejects.toMatchObject(NON_VALIDA);
    await expect(prova({ chiave: 'c-altro', tipo: 'nascondi', valore: null })).rejects.toMatchObject({ ...NON_VALIDA, message: expect.stringContaining('ricarica') });
    expect(ritocchiSalvati.size).toBe(0);
  });

  it('l\'elenco dei volantini conta i ritocchi rimasti senza prodotto', async () => {
    conKit([kitDi(kitN(1)), edizione()], [kitDi(kitN(2)), edizione()]);
    ritocchiSalvati.set(kitN(1), [NASCONDI_PANE, NOTA_YOGURT, ORFANO]);
    repository.chiavi.set(kitN(1), CHIAVI);

    expect((await servizio().volantini(GDO)).map(({ ritocchiOrfani }) => ritocchiOrfani)).toEqual([1, 0]);
  });
});
