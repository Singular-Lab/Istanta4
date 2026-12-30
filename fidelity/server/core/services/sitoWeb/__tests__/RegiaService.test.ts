import { isDeepStrictEqual } from 'node:util';
import type { Transaction } from 'sequelize';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BusinessError, NotFoundError } from '../../../../../lib/errors';
import {
  BLOCCHI_PREDEFINITI,
  type Blocco,
  type BloccoImmagine,
  CAPITOLO_SENZA_SCELTE,
  type ContenutoRegia,
  REGIA_VUOTA,
  type Regia,
  VISIBILE_A_TUTTI,
} from '../../../../../lib/sitoWeb/regia/tipi';
import type { OffertaPubblica, Ritocco } from '../../../../../lib/sitoWeb/tipi';
import type { GraficaConosciuta, LetturaVeste } from '../../../../../lib/sitoWeb/veste/tipi';
import type { EdizioneDelKit, IEdizioneWebService, KitLetto } from '../../../interfaces/IEdizioneWebService';
import type { IVesteService, VesteDelKit, VolantinoConPdf } from '../../../interfaces/IVesteService';
import { chiaveDellaRegia, type IRegiaWebRepository, type RegiaInElenco, type StatoRegia, type VolantinoInRegia } from '../../../repositories/RegiaWebRepository';
import type { ISitoWebRepository } from '../../../repositories/SitoWebRepository';

// La regia: cosa si vede aprendola, cosa si controlla prima di scrivere, cosa succede quando si pubblica e
// la linea del tempo. Repository in memoria: versioni vere e concorrenza stanno nel test d'integrazione.

const finti = vi.hoisted(() => ({
  cliente: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' as string | null,
  configurato: true,
  grafiche: [] as unknown[],
  vesti: new Map<string, unknown>(),
  vestiDeiKit: vi.fn(),
  ritocchi: new Map<string, unknown[]>(),
  indirizzo: null as { percorso: string } | null,
  sulSito: [] as Array<{ idKit: string }>,
  paginaInProva: vi.fn(),
  errore: vi.fn(),
}));

vi.mock('../../configPerGdo', () => ({ idGdoCliente: async () => finti.cliente }));
vi.mock('../interruttore', () => ({ sitoConfigurato: async () => finti.configurato }));
vi.mock('../../../repositories/VesteWebRepository', () => ({
  graficheDellaGdo: async (_idGdo: string, id: readonly string[] = []) => (finti.grafiche as GraficaConosciuta[]).filter(grafica => id.includes(grafica.id)),
  vestiDeiKit: (...argomenti: unknown[]) => finti.vestiDeiKit(...argomenti),
}));
vi.mock('../../../repositories/SitoPubblicoRepository', () => ({
  ritocchiDeiVolantini: async () => finti.ritocchi,
  trovaIndirizzo: async () => finti.indirizzo,
  volantiniDelSito: async () => finti.sulSito,
}));
vi.mock('../../../sitoPubblico/datiSito', () => ({ paginaInProva: (...argomenti: unknown[]) => finti.paginaInProva(...argomenti) }));
vi.mock('../../../logger', () => ({ log: { info: vi.fn(), warn: vi.fn(), error: finti.errore, debug: vi.fn() } }));

import { improntaDelPdf } from '../offerteWeb';
import { RegiaService } from '../RegiaService';
import { idImmagine, versioneSuperata } from '../richiesteDelSito';

const GDO = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const MARIO = '11111111-1111-4111-8111-111111111111';
const CANALE = 'cccccccc-0000-4000-8000-000000000001';
const LAZIO = 'dddddddd-0000-4000-8000-000000000001';
const UMBRIA = 'dddddddd-0000-4000-8000-000000000002';
const VOLANTINO = 'ffffffff-0000-4000-8000-000000000001';
const TASCABILE = 'ffffffff-0000-4000-8000-000000000002';
const kitN = (numero: number): string => `eeeeeeee-0000-4000-8000-00000000000${numero}`;
const graficaN = (numero: number): string => `99999999-0000-4000-8000-00000000000${numero}`;
const TITOLO = graficaN(1);
const ALTRO_TITOLO = graficaN(2);
const ORTO = graficaN(3);
const CANTINA = graficaN(4);

const SPOSTATO = { httpStatus: 422, code: 'SITO_WEB_BLOCCO_SPOSTATO' };
const CONFLITTO = { httpStatus: 409, code: 'SITO_WEB_VERSIONE_SUPERATA' };
const NON_VALIDA = { httpStatus: 400 };
const NON_TROVATO = { httpStatus: 404 };

const immagine = (cifra: string) => ({ impronta: cifra.repeat(16), larghezza: 600, altezza: 200 });
const grafica = (id: string, altro: Partial<GraficaConosciuta> = {}): GraficaConosciuta =>
  ({ id, ruolo: 'titolo', segni: ['120.0123456789ab'], testo: 'Sapori di casa', immagine: immagine('a'), confermata: true, ...altro });

const offerta = (id: string, pagina: number, altro: Partial<OffertaPubblica> = {}): OffertaPubblica => ({
  id, nome: `Prodotto ${id}`, marca: null, tipo: null, formato: null, condizioni: [], prezzo: 1.5, prezzoIncerto: false, barrato: null, unita: 'pezzo',
  prezzoAlKg: null, sconto: null, punti: null, sottocosto: false, conCarta: false, etichettaMeccanica: null, reparto: 'Ortofrutta', dal: null, al: null,
  posizioni: [{ pagina, riquadro: null }], foto: [], haRitaglio: false, ...altro,
});

const kitLetto = (altro: Partial<KitLetto> = {}): KitLetto => ({
  idKit: kitN(1), idPromo: 'PROMO-1', idCanale: CANALE, idArea: LAZIO, idFormato: VOLANTINO, dal: '2027-01-05', al: '2027-01-18',
  contenuto: {
    formato: 1, insegna: 'Superstore', area: 'Lazio', improntaPdf: '0123456789abcdef', proporzioni: [0.7, 0.7],
    offerte: [offerta('mele', 1), offerta('pere', 2), offerta('vino', 3, { reparto: 'Bevande' })],
  },
  privato: { idPdf: 'pdf-di-prova', chiavi: { mele: ['c-mele'], pere: ['c-pere'], vino: ['c-vino'] }, semaforo: { colore: 'verde' } },
  ...altro,
});

const pezzo = { riquadro: { x: 0.1, y: 0.1, w: 0.5, h: 0.2 }, elementi: [3], segni: ['120.0123456789ab'] };
const LETTURA: LetturaVeste = {
  titolo: { ...pezzo, dubbi: [], immagine: immagine('a'), grafica: TITOLO },
  fondo: { tinta: '#aa0000', sfumatura: null, scena: null },
  capitoli: [
    { pagine: [2], tinta: null, testata: { ...pezzo, pagina: 2, grafica: ORTO, immagine: immagine('b') } },
    { pagine: [3], tinta: '#003366', testata: { ...pezzo, pagina: 3, grafica: CANTINA, immagine: immagine('c') } },
  ],
};
const veste = (letta: Partial<NonNullable<VesteDelKit['letta']>> = {}, altro: Partial<VesteDelKit> = {}): VesteDelKit =>
  ({ stato: 'certa', motivo: null, letta: { certa: true, lettura: LETTURA, copertina: null, improntaPdf: '0123456789abcdef', ...letta }, ...altro });

const vuoto = (regia: Partial<Regia> = {}): ContenutoRegia => ({ regia: { ...REGIA_VUOTA, ...regia }, fissi: BLOCCHI_PREDEFINITI });
const capitolo = (altro: Partial<Regia['capitoli'][string]>) => ({ ...CAPITOLO_SENZA_SCELTE, ...altro });

/** Una regia in memoria: la transazione e' quella che riceve confermaGrafiche. */
const TRANSAZIONE = { id: 'transazione' } as unknown as Transaction;
class RepositoryInMemoria implements IRegiaWebRepository {
  stato: StatoRegia = { versioni: { regia: 0, sito: 0 }, pubblicata: vuoto(), bozza: null };
  kit: VolantinoInRegia[] = [];
  elenco = new Map<string, RegiaInElenco>();
  passi: string[] = [];

  leggi = async () => this.stato;
  scrivi: IRegiaWebRepository['scrivi'] = async (_idGdo, _chiave, versioni, _idUtente, cambia) => {
    const { regia, sito } = this.stato.versioni;
    if (versioni.regia !== regia || versioni.sito !== sito) throw versioneSuperata();
    const { pubblicata, bozza } = { ...this.stato, ...(await cambia(this.stato, TRANSAZIONE)) };
    this.stato = { versioni: { regia: regia + 1, sito }, pubblicata, bozza: isDeepStrictEqual(bozza, pubblicata) ? null : bozza };
    this.passi.push('scritta');
  };
  volantini = vi.fn<IRegiaWebRepository['volantini']>(async () => this.kit);
  fineUltimoVolantino = vi.fn<IRegiaWebRepository['fineUltimoVolantino']>(async () => null);
  volantiniDellaRegia = vi.fn<IRegiaWebRepository['volantiniDellaRegia']>(async () => this.kit);
  altraConBlocco = vi.fn<IRegiaWebRepository['altraConBlocco']>(async () => null);
  inElenco = vi.fn<IRegiaWebRepository['inElenco']>(async () => this.elenco);
}

let repository: RepositoryInMemoria;
let urlPubblico: string | null;
const edizioni = { leggiKit: vi.fn<IEdizioneWebService['leggiKit']>(), edizioniDeiKit: vi.fn<IEdizioneWebService['edizioniDeiKit']>() };
const vesteFinta = {
  confermaGrafiche: vi.fn<IVesteService['confermaGrafiche']>(),
  rivaluta: vi.fn<IVesteService['rivaluta']>(),
  creaGrafica: vi.fn<IVesteService['creaGrafica']>(),
  rileggi: vi.fn<IVesteService['rileggi']>(),
  chiediLettura: vi.fn<IVesteService['chiediLettura']>(),
};
let regia: RegiaService;

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ now: new Date('2027-01-11T09:00:00Z'), toFake: ['Date'] });
  repository = new RepositoryInMemoria();
  urlPubblico = 'https://offerte.esempio.it';
  finti.cliente = GDO;
  finti.configurato = true;
  finti.grafiche = [
    grafica(TITOLO), grafica(ALTRO_TITOLO, { testo: 'Speciale inverno', confermata: false, immagine: immagine('d') }),
    grafica(ORTO, { ruolo: 'testata', testo: null, confermata: false, immagine: immagine('b') }),
    grafica(CANTINA, { ruolo: 'testata', testo: 'La cantina', immagine: immagine('c') }),
  ];
  finti.vesti = new Map([[kitN(1), veste()]]);
  finti.vestiDeiKit.mockImplementation(async () => finti.vesti);
  finti.ritocchi = new Map();
  finti.indirizzo = { percorso: 'superstore/lazio' };
  finti.sulSito = [];
  edizioni.leggiKit.mockResolvedValue(kitLetto());
  edizioni.edizioniDeiKit.mockResolvedValue(new Map());
  vesteFinta.confermaGrafiche.mockImplementation(async () => { repository.passi.push('confermate'); });
  vesteFinta.rivaluta.mockImplementation(async () => { repository.passi.push('rivalutati'); });
  regia = new RegiaService(
    edizioni as unknown as IEdizioneWebService, vesteFinta as unknown as IVesteService, repository,
    { sito: async () => ({ url_pubblico: urlPubblico }) } as unknown as ISitoWebRepository,
  );
});

afterEach(() => {
  vi.useRealTimers();
});

describe('aprire una regia', () => {
  it('senza niente di salvato mostra la veste letta, i capitoli con le loro offerte e i blocchi di partenza', async () => {
    const aperta = await regia.apri(GDO, kitN(1));

    expect(edizioni.leggiKit).toHaveBeenCalledExactlyOnceWith(kitN(1), GDO);
    // A sito spento si leggono solo i volantini aperti: la veste deve saperlo
    expect(vesteFinta.chiediLettura).toHaveBeenCalledExactlyOnceWith(GDO, { idKit: kitN(1), improntaPdf: '0123456789abcdef' });
    expect(aperta).toMatchObject({ idKit: kitN(1), versioni: { regia: 0, sito: 0 }, pubblicata: vuoto(), bozza: null, reparti: ['Bevande', 'Ortofrutta'] });
    expect(aperta.veste).toEqual({
      stato: 'certa', motivo: null, titolo: { riquadro: pezzo.riquadro, dubbi: [] }, grafica: grafica(TITOLO), tinta: '#aa0000', forma: 'grande',
      copertina: `/api/edizioni-web/kit/${kitN(1)}/immagini/0123456789abcdef/1/normale`, proporzione: 0.7,
    });
    expect(aperta.capitoli.map(({ id, nome, nomeDaConfermare, offerte }) => [id, nome, nomeDaConfermare, offerte])).toEqual([
      [`g-${ORTO}`, 'In primo piano', true, ['mele', 'pere']], [`g-${CANTINA}`, 'La cantina', false, ['vino']],
    ]);
    // Le testate si confermano pubblicando: fra i titoli da scegliere non ci sono
    expect(aperta.grafiche).toEqual([]);
  });

  it('i ritocchi valgono anche qui: un prodotto nascosto non e\' in nessun capitolo ne\' in un messaggio', async () => {
    finti.ritocchi.set(kitN(1), [{ chiave: 'c-mele', tipo: 'nascondi', valore: null } satisfies Ritocco]);

    const { capitoli, messaggi } = await regia.apri(GDO, kitN(1));

    expect(capitoli.flatMap(({ offerte }) => offerte)).toEqual(['pere', 'vino']);
    expect(messaggi.map(({ testo }) => testo).join()).not.toContain('Prodotto mele');
  });

  it('mai letto, o con il PDF illeggibile: un capitolo per reparto e niente titolo', async () => {
    finti.vesti = new Map();
    const aperta = await regia.apri(GDO, kitN(1));
    expect(aperta.veste).toMatchObject({ stato: 'da-leggere', motivo: null, titolo: null, grafica: null, tinta: null });
    expect(aperta.capitoli.map(({ id }) => id)).toEqual(['r-ortofrutta-1', 'r-bevande-1']);

    finti.vesti = new Map([[kitN(1), { stato: 'non-letta', motivo: 'Il PDF è protetto', letta: null }]]);
    expect((await regia.apri(GDO, kitN(1))).veste).toMatchObject({ stato: 'non-letta', motivo: 'Il PDF è protetto' });
  });

  it('i titoli scelti nella bozza, nella pubblicata e per una sola area si vedono tutti', async () => {
    repository.stato = {
      versioni: { regia: 2, sito: 1 },
      pubblicata: vuoto({ titolo: { tipo: 'grafica', grafica: TITOLO } }),
      bozza: vuoto({ titolo: { tipo: 'copertina' }, aree: { [UMBRIA]: { titolo: { tipo: 'grafica', grafica: ALTRO_TITOLO }, fondo: null, forma: null } } }),
    };

    expect((await regia.apri(GDO, kitN(1))).grafiche.map(({ id }) => id)).toEqual([TITOLO, ALTRO_TITOLO]);
  });

  describe('messaggi pronti', () => {
    const testi = async () => (await regia.apri(GDO, kitN(1))).messaggi.map(({ testo }) => testo);

    it('portano all\'indirizzo del volantino, se il sito ne ha uno pubblico', async () => {
      const [anticipazione] = await testi();
      expect(anticipazione).toContain('Superstore: Sapori di casa.');
      expect(anticipazione).toContain('https://offerte.esempio.it/offerte/superstore/lazio');

      urlPubblico = null;
      expect((await testi()).join()).not.toContain('/offerte/');
      urlPubblico = 'https://offerte.esempio.it';
      finti.indirizzo = null;
      expect((await testi()).join()).not.toContain('/offerte/');
    });

    it('valgono le scelte pubblicate: mai un\'offerta nascosta o riservata, nemmeno se la bozza la riapre', async () => {
      repository.stato = {
        versioni: { regia: 2, sito: 0 },
        pubblicata: vuoto({ capitoli: {
          [`g-${ORTO}`]: capitolo({ nascosto: true }),
          [`g-${CANTINA}`]: capitolo({ visibilita: { ...VISIBILE_A_TUTTI, puntiVendita: [graficaN(9)] } }),
        } }),
        bozza: vuoto(),
      };
      expect((await testi()).join()).not.toContain('Prodotto');

      repository.stato = { ...repository.stato, pubblicata: vuoto() };
      expect((await testi()).join()).toContain('Prodotto mele');
    });

    it('valgono le scelte del giorno di cui parla il messaggio, non quelle di oggi', async () => {
      const conMele = async (periodo: { dal?: string; al?: string }) => {
        const soloIn = capitolo({ visibilita: { ...VISIBILE_A_TUTTI, ...periodo } });
        repository.stato = { versioni: { regia: 1, sito: 0 }, pubblicata: vuoto({ capitoli: { [`g-${ORTO}`]: soloIn } }), bozza: null };
        const { messaggi } = await regia.apri(GDO, kitN(1));
        return messaggi.filter(({ testo }) => testo.includes('Prodotto mele')).map(({ tipo }) => tipo);
      };
      // Il volantino va dal 5 al 18 gennaio e oggi e' l'11
      expect(await conMele({ al: '2027-01-11' })).toEqual(['anticipazione', 'partenza']);
      expect(await conMele({ dal: '2027-01-12' })).toEqual(['ultimi-giorni']);
      // Il giorno prima dell'inizio, le offerte che si vedono dal primo giorno ci sono gia'
      vi.setSystemTime(new Date('2027-01-04T09:00:00Z'));
      expect(await conMele({ dal: '2027-01-05' })).toEqual(['anticipazione', 'partenza', 'ultimi-giorni']);
    });

    it('il titolo e\' quello che si vede sul sito', async () => {
      const titoloCon = async (pubblicata: Partial<Regia>, letta = veste()) => {
        repository.stato = { versioni: { regia: 1, sito: 0 }, pubblicata: vuoto(pubblicata), bozza: null };
        finti.vesti = new Map([[kitN(1), letta]]);
        return (await testi())[0].split('\n')[0];
      };
      expect(await titoloCon({ titolo: { tipo: 'grafica', grafica: ALTRO_TITOLO } })).toContain('Superstore: Speciale inverno.');
      expect(await titoloCon({ titolo: { tipo: 'copertina' } })).toMatch(/Superstore\.$/);
      expect(await titoloCon({ aree: { [LAZIO]: { titolo: { tipo: 'grafica', grafica: ALTRO_TITOLO }, fondo: null, forma: null } } })).toContain('Speciale inverno');
      // Una lettura da confermare mostra la copertina: il titolo letto non si dice
      expect(await titoloCon({}, veste({ certa: false }))).toMatch(/Superstore\.$/);
    });
  });
});

describe('i capitoli scelti che in quest\'area mancano', () => {
  const TOSCANA = 'dddddddd-0000-4000-8000-000000000003';
  const LETTO = improntaDelPdf('pdf-2');
  const area = (numero: number, idArea: string, idPdf: string | null = `pdf-${numero}`): VolantinoInRegia => ({
    idKit: kitN(numero), idPromo: 'PROMO-1', idCanale: CANALE, idArea, idFormato: VOLANTINO, insegna: 'Superstore', area: 'Area', formato: 'Volantino',
    promo: 'Sapori di casa', dal: '2027-01-05', al: '2027-01-18', ritirato: false, idPdf,
  });
  const nascosti = (...ids: string[]) => {
    repository.stato = { versioni: { regia: 1, sito: 0 }, pubblicata: vuoto({ capitoli: Object.fromEntries(ids.map(id => [id, capitolo({ nascosto: true })])) }), bozza: null };
  };
  const altrove = async () => (await regia.apri(GDO, kitN(1))).altrove;
  /** Qui il volantino ha solo i vini. */
  const SOLO_VINI: LetturaVeste = { ...LETTURA, capitoli: [LETTURA.capitoli[1]] };

  beforeEach(() => {
    repository.kit = [area(1, LAZIO), area(2, UMBRIA)];
    finti.vesti = new Map([[kitN(1), veste({ lettura: SOLO_VINI })], [kitN(2), veste({ improntaPdf: LETTO })]]);
    edizioni.leggiKit.mockImplementation(async idKit => kitLetto({ idKit }));
  });

  it('se ci sono tutti non si guarda nessun\'altra area', async () => {
    nascosti(`g-${CANTINA}`);
    expect(await altrove()).toEqual([]);
    expect(repository.volantiniDellaRegia).not.toHaveBeenCalled();
    expect(finti.vestiDeiKit).toHaveBeenCalledOnce();
  });

  it('una testata si cerca nelle letture gia\' salvate, tutte insieme, e le offerte si leggono solo dove c\'e\'', async () => {
    repository.kit.push(area(3, TOSCANA));
    finti.vesti.set(kitN(3), veste({ lettura: SOLO_VINI, improntaPdf: improntaDelPdf('pdf-3') }));
    nascosti(`g-${ORTO}`);

    expect(await altrove()).toEqual([{ idCapitolo: `g-${ORTO}`, presente: [UMBRIA], incerto: [] }]);
    expect(edizioni.leggiKit.mock.calls.map(([idKit]) => idKit)).toEqual([kitN(1), kitN(2)]);
  });

  it('una testata letta ma senza piu\' offerte non e\' un capitolo: non si rimanda a un\'area che non la mostra', async () => {
    nascosti(`g-${ORTO}`);
    edizioni.leggiKit.mockImplementation(async (idKit) => {
      const kit = kitLetto({ idKit });
      return idKit === kitN(2) ? { ...kit, contenuto: { ...kit.contenuto, offerte: [offerta('vino', 3)] } } : kit;
    });
    expect(await altrove()).toEqual([{ idCapitolo: `g-${ORTO}`, presente: [], incerto: [] }]);
    // Letto solo il PDF di prima: in quello nuovo il capitolo potrebbe esserci
    finti.vesti.set(kitN(2), veste({}, { stato: 'da-leggere' }));
    expect(await altrove()).toEqual([{ idCapitolo: `g-${ORTO}`, presente: [], incerto: [UMBRIA] }]);
  });

  it('non si puo\' sapere: senza PDF, non ancora letto, o letto solo il PDF di prima', async () => {
    const GELATI = graficaN(7);
    nascosti(`g-${ORTO}`, `g-${GELATI}`);
    const incerto = [{ idCapitolo: `g-${ORTO}`, presente: [], incerto: [UMBRIA] }, { idCapitolo: `g-${GELATI}`, presente: [], incerto: [UMBRIA] }];

    repository.kit = [area(1, LAZIO), area(2, UMBRIA, null)];
    finti.vesti.delete(kitN(2));
    expect(await altrove()).toEqual(incerto);
    repository.kit = [area(1, LAZIO), area(2, UMBRIA)];
    expect(await altrove()).toEqual(incerto);
    finti.vesti.set(kitN(2), { stato: 'da-leggere', motivo: null, letta: null });
    expect(await altrove()).toEqual(incerto);
    // Quello che la lettura di prima ha c'e' ancora sul sito; quello che non ha potrebbe essere arrivato adesso
    finti.vesti.set(kitN(2), veste({}, { stato: 'da-leggere' }));
    expect(await altrove()).toEqual([{ ...incerto[0], presente: [UMBRIA], incerto: [] }, incerto[1]]);
  });

  it('con due volantini nella stessa area basta che il capitolo sia in uno, e l\'area si dice una volta', async () => {
    repository.kit.push(area(3, UMBRIA), area(4, TOSCANA), area(5, TOSCANA));
    finti.vesti.set(kitN(4), veste({ improntaPdf: improntaDelPdf('pdf-4') })).set(kitN(5), veste({ improntaPdf: improntaDelPdf('pdf-5') }));
    nascosti(`g-${ORTO}`);
    expect(await altrove()).toEqual([{ idCapitolo: `g-${ORTO}`, presente: [UMBRIA, TOSCANA], incerto: [] }]);
  });

  it('un capitolo di reparto si cerca fra le offerte dell\'altra area; se non si leggono non si sa', async () => {
    const senzaTestate: LetturaVeste = { ...LETTURA, capitoli: [] };
    finti.vesti = new Map([[kitN(1), veste({ lettura: senzaTestate })], [kitN(2), veste({ lettura: senzaTestate, improntaPdf: LETTO })]]);
    const pesce = kitLetto({ idKit: kitN(2), idArea: UMBRIA });
    pesce.contenuto = { ...pesce.contenuto, offerte: [offerta('orata', 2, { reparto: 'Pesce' })] };
    edizioni.leggiKit.mockImplementation(async idKit => (idKit === kitN(2) ? pesce : kitLetto()));
    nascosti('r-pesce-1', 'r-cantina-1');

    expect(await altrove()).toEqual([{ idCapitolo: 'r-pesce-1', presente: [UMBRIA], incerto: [] }, { idCapitolo: 'r-cantina-1', presente: [], incerto: [] }]);

    edizioni.leggiKit.mockImplementation(async (idKit) => {
      if (idKit === kitN(2)) throw new BusinessError({ message: 'Il volantino non ha offerte con un prezzo.', rule: 'semaforo' });
      return kitLetto();
    });
    expect((await altrove()).map(({ presente, incerto }) => [presente, incerto])).toEqual([[[], [UMBRIA]], [[], [UMBRIA]]]);
  });
});

describe('scrivere', () => {
  const salva = (corpo: unknown) => regia.salvaBozza(GDO, kitN(1), corpo, MARIO);
  const VERSIONI = { versioni: { regia: 0, sito: 0 } };

  it('un corpo non valido e\' un 400 e non legge il kit; i campi in piu\' non si salvano', async () => {
    await expect(salva({ ...VERSIONI, ...vuoto({ fondo: 'rosso' }) })).rejects.toMatchObject(NON_VALIDA);
    await expect(regia.pubblica(GDO, kitN(1), {}, MARIO)).rejects.toMatchObject(NON_VALIDA);
    await expect(regia.pubblica(GDO, kitN(1), VERSIONI, MARIO)).rejects.toMatchObject(NON_VALIDA);
    await expect(regia.ripristina(GDO, kitN(1), { versioni: { regia: 1 }, fissi: true }, MARIO)).rejects.toMatchObject(NON_VALIDA);
    await expect(regia.ripristina(GDO, kitN(1), { ...VERSIONI, fissi: 'no' }, MARIO)).rejects.toMatchObject(NON_VALIDA);
    await expect(regia.prova(GDO, kitN(1), vuoto())).rejects.toMatchObject(NON_VALIDA);
    await expect(regia.creaGrafica(GDO, kitN(1), { ruolo: 'titolo' }, MARIO)).rejects.toMatchObject(NON_VALIDA);
    expect(edizioni.leggiKit).not.toHaveBeenCalled();

    const { regia: scritta, fissi } = vuoto({ fondo: '#aa0000' });
    const aperta = await salva({ ...VERSIONI, regia: { ...scritta, css: 'x' }, fissi: { ...fissi, script: 'x' } });
    expect(aperta).toMatchObject({ versioni: { regia: 1, sito: 0 }, pubblicata: vuoto() });
    expect(aperta.bozza).toEqual(vuoto({ fondo: '#aa0000' }));
  });

  it.each([
    ['un kit con il semaforo rosso', new BusinessError({ message: 'Il volantino non ha offerte con un prezzo.', rule: 'semaforo' }), 422],
    ['un kit di un\'altra GDO', new NotFoundError({ message: 'Kit non trovato.', entityType: 'runtime_kit' }), 404],
  ])('%s da\' lo stesso errore a ogni rotta, e non si scrive niente', async (_nome, errore, httpStatus) => {
    edizioni.leggiKit.mockRejectedValue(errore);
    const { regia: scritta, fissi } = vuoto();

    for (const chiamata of [
      () => regia.apri(GDO, kitN(1)),
      () => salva({ ...VERSIONI, regia: scritta, fissi }),
      () => regia.pubblica(GDO, kitN(1), { ...VERSIONI, fissi: true }, MARIO),
      () => regia.ripristina(GDO, kitN(1), { ...VERSIONI, fissi: true }, MARIO),
      () => regia.prova(GDO, kitN(1), { regia: scritta, fissi, giorno: '2027-01-11', idPuntoVendita: null }),
      () => regia.elementi(GDO, kitN(1)),
      () => regia.rileggi(GDO, kitN(1)),
      () => regia.creaGrafica(GDO, kitN(1), { ruolo: 'servizio', scelta: { tipo: 'elementi', elementi: [1] }, testo: '' }, MARIO),
    ]) await expect(chiamata()).rejects.toMatchObject({ httpStatus, message: errore.message });
    expect(repository.passi).toEqual([]);
    expect(vesteFinta.rileggi).not.toHaveBeenCalled();
    expect(vesteFinta.creaGrafica).not.toHaveBeenCalled();
    expect(finti.paginaInProva).not.toHaveBeenCalled();
  });

  it('un titolo che la GDO non ha, o che non e\' un titolo, e\' un 404: in bozza e se sparisce prima di pubblicare', async () => {
    const con = (parte: Partial<Regia>) => ({ ...VERSIONI, ...vuoto(parte) });
    await expect(salva(con({ titolo: { tipo: 'grafica', grafica: graficaN(8) } }))).rejects.toMatchObject(NON_TROVATO);
    await expect(salva(con({ titolo: { tipo: 'grafica', grafica: CANTINA } }))).rejects.toMatchObject(NON_TROVATO);
    await expect(salva(con({ aree: { [UMBRIA]: { titolo: { tipo: 'grafica', grafica: graficaN(8) }, fondo: null, forma: null } } }))).rejects.toMatchObject(NON_TROVATO);
    expect(repository.passi).toEqual([]);

    await salva(con({ titolo: { tipo: 'grafica', grafica: ALTRO_TITOLO } }));
    finti.grafiche = [];
    await expect(regia.pubblica(GDO, kitN(1), { versioni: { regia: 1, sito: 0 }, fissi: true }, MARIO)).rejects.toMatchObject(NON_TROVATO);
    expect(vesteFinta.confermaGrafiche).not.toHaveBeenCalled();
  });

  it('un blocco usa solo immagini caricate da questa GDO, anche fra quelli di tutte le promozioni', async () => {
    const guid = '77777777-0000-4000-8000-000000000001';
    const bloccoCon = (immagineCaricata: BloccoImmagine['immagine']): Blocco =>
      ({ id: 'b-banco', tipo: 'immagine', titolo: 'Il banco', visibilita: VISIBILE_A_TUTTI, immagine: immagineCaricata, descrizione: 'Il banco del pesce', collegamento: null });
    const caricata = { id: await idImmagine(guid), guid };
    const altrui = { id: caricata.id, guid: '77777777-0000-4000-8000-000000000002' };
    const nellaRegia = (voce: BloccoImmagine['immagine']) => ({ ...VERSIONI, ...vuoto({ blocchi: [bloccoCon(voce)] }) });
    const neiFissi = (voce: BloccoImmagine['immagine']) =>
      ({ ...VERSIONI, regia: REGIA_VUOTA, fissi: { formato: 2, blocchi: [{ posizione: 'inizio', blocco: bloccoCon(voce) }] } });

    await expect(salva(nellaRegia(altrui))).rejects.toMatchObject(NON_TROVATO);
    await expect(salva(neiFissi(altrui))).rejects.toMatchObject(NON_TROVATO);
    expect(repository.passi).toEqual([]);
    expect((await salva(nellaRegia(caricata))).bozza?.regia.blocchi).toEqual([bloccoCon(caricata)]);
  });
});

describe('nascondere un capitolo mentre il volantino viene letto', () => {
  const nascosto = (parte: Partial<Regia> = {}) => vuoto({ ...parte, capitoli: { 'r-bevande-1': capitolo({ nascosto: true }) } });
  const salva = (contenuto: ContenutoRegia) => regia.salvaBozza(GDO, kitN(1), { versioni: repository.stato.versioni, ...contenuto }, MARIO);

  it('la scelta fatta sul capitolo di prima e\' un conflitto, e non si salva niente', async () => {
    finti.vesti = new Map();
    expect((await regia.apri(GDO, kitN(1))).capitoli.map(({ id }) => id)).toContain('r-bevande-1');
    finti.vesti = new Map([[kitN(1), veste()]]);

    await expect(salva(nascosto())).rejects.toMatchObject({ httpStatus: 409, code: 'SITO_WEB_CAPITOLO_SUPERATO', message: expect.stringContaining('ripeti la scelta') });
    await expect(salva(vuoto({ capitoli: { 'r-bevande-1': capitolo({ visibilita: { ...VISIBILE_A_TUTTI, dal: '2027-01-12' } }) } }))).rejects.toMatchObject({ httpStatus: 409 });
    expect(repository.passi).toEqual([]);
  });

  it('non e\' un conflitto se il capitolo c\'e\', se la scelta non toglie niente o se ricorda le sue offerte', async () => {
    await salva(vuoto({ capitoli: { [`g-${CANTINA}`]: capitolo({ nascosto: true }) } }));
    await salva(vuoto({ capitoli: { 'r-bevande-1': capitolo({ nome: 'Da bere' }) } }));
    await salva(vuoto({ capitoli: { 'r-bevande-1': capitolo({ nascosto: true, offerte: ['c'.repeat(16)] }) } }));
    expect(repository.passi).toHaveLength(3);
  });

  it.each(['pubblicata', 'bozza'] as const)('una scelta gia\' cosi\' nella %s non ferma chi salva altro', async (dove) => {
    repository.stato = { versioni: { regia: 4, sito: 2 }, pubblicata: vuoto(), bozza: null, [dove]: nascosto() };
    expect((await salva(nascosto({ forma: 'festa' }))).bozza).toEqual(nascosto({ forma: 'festa' }));
  });

  it('se intanto ha salvato un\'altra persona, il conflitto e\' quello', async () => {
    await expect(regia.salvaBozza(GDO, kitN(1), { versioni: { regia: 7, sito: 0 }, ...nascosto() }, MARIO)).rejects.toMatchObject(CONFLITTO);
  });
});

describe('pubblicare', () => {
  const pubblica = (conFissi = true) => regia.pubblica(GDO, kitN(1), { versioni: repository.stato.versioni, fissi: conFissi }, MARIO);
  const conBozza = (parte: Partial<Regia>) => { repository.stato = { versioni: { regia: 4, sito: 2 }, pubblicata: vuoto(), bozza: vuoto(parte) }; };

  it('conferma i titoli scelti e dice cosa c\'e\' scritto nelle testate senza testo, nella stessa transazione; poi rivaluta', async () => {
    conBozza({
      titolo: { tipo: 'grafica', grafica: ALTRO_TITOLO },
      aree: { [UMBRIA]: { titolo: { tipo: 'grafica', grafica: TITOLO }, fondo: null, forma: null } },
      capitoli: {
        [`g-${ORTO}`]: capitolo({ nome: ' Il nostro orto ' }),
        // Una testata che un testo ce l'ha gia', e un capitolo senza testata: il nome vale solo qui
        [`g-${CANTINA}`]: capitolo({ nome: 'Vini' }),
        'r-bevande-1': capitolo({ nome: 'Da bere' }),
      },
    });
    const bozza = repository.stato.bozza;

    expect(await pubblica()).toMatchObject({ pubblicata: bozza, bozza: null });
    expect(vesteFinta.confermaGrafiche).toHaveBeenCalledExactlyOnceWith(
      GDO, [{ id: ALTRO_TITOLO, testo: null }, { id: TITOLO, testo: null }, { id: ORTO, testo: 'Il nostro orto' }], MARIO, TRANSAZIONE,
    );
    expect(repository.passi).toEqual(['confermate', 'scritta', 'rivalutati']);
    expect(vesteFinta.rivaluta).toHaveBeenCalledExactlyOnceWith(GDO);
  });

  it('un nome scritto al posto della testata non dice cosa c\'e\' disegnato: nessuna conferma', async () => {
    conBozza({ capitoli: { [`g-${ORTO}`]: capitolo({ nome: 'Il nostro orto', senzaTestata: true }) } });
    await pubblica();

    expect(repository.passi).toEqual(['scritta']);
    expect(vesteFinta.confermaGrafiche).not.toHaveBeenCalled();
  });

  it('se i volantini non si rivalutano la regia resta pubblicata, e l\'errore va nel log', async () => {
    conBozza({ titolo: { tipo: 'grafica', grafica: TITOLO } });
    vesteFinta.rivaluta.mockRejectedValue(new Error('database occupato'));

    expect((await pubblica()).bozza).toBeNull();
    expect(finti.errore).toHaveBeenCalledOnce();
  });

  it('senza modifiche non c\'e\' niente da pubblicare; con una versione superata e\' un conflitto', async () => {
    await expect(pubblica()).rejects.toMatchObject(NON_VALIDA);
    conBozza({ fondo: '#aa0000' });
    for (const versioni of [{ regia: 3, sito: 2 }, { regia: 4, sito: 1 }]) {
      await expect(regia.pubblica(GDO, kitN(1), { versioni, fissi: true }, MARIO)).rejects.toMatchObject(CONFLITTO);
    }
    expect(repository.passi).toEqual([]);
  });

  it('nel perimetro di una sola promozione i blocchi di tutte non contano come modifica', async () => {
    const conAvviso: ContenutoRegia = {
      regia: REGIA_VUOTA,
      fissi: { formato: 2, blocchi: [{ posizione: 'inizio', blocco: { id: 'b-avviso', tipo: 'testo', titolo: 'Avviso', testo: 'Da finire', visibilita: VISIBILE_A_TUTTI } }] },
    };
    repository.stato = { versioni: { regia: 4, sito: 2 }, pubblicata: vuoto(), bozza: conAvviso };

    await expect(pubblica(false)).rejects.toMatchObject(NON_VALIDA);
    expect(repository.passi).toEqual([]);
    expect(await pubblica(true)).toMatchObject({ pubblicata: conAvviso, bozza: null });
  });

  describe('un blocco spostato fra questa promozione e tutte', () => {
    const buono: Blocco = { id: 'b-buono', tipo: 'buono', titolo: 'Buono spesa', valore: '10 €', testo: '', condizione: '', visibilita: VISIBILE_A_TUTTI };
    const inQuesta: ContenutoRegia = { regia: { ...REGIA_VUOTA, blocchi: [buono] }, fissi: { formato: 2, blocchi: [] } };
    const inTutte: ContenutoRegia = { regia: REGIA_VUOTA, fissi: { formato: 2, blocchi: [{ posizione: 'fine', blocco: buono }] } };
    const ripristina = (conFissi: boolean) => regia.ripristina(GDO, kitN(1), { versioni: repository.stato.versioni, fissi: conFissi }, MARIO);

    it.each([['da questa a tutte', inQuesta, inTutte], ['da tutte a questa', inTutte, inQuesta]])('%s: si pubblica o si scarta solo insieme', async (_nome, pubblicata, bozza) => {
      const iniziale: StatoRegia = { versioni: { regia: 4, sito: 2 }, pubblicata, bozza };
      repository.stato = iniziale;

      for (const chiamata of [pubblica, ripristina]) {
        await expect(chiamata(false)).rejects.toMatchObject({ ...SPOSTATO, message: expect.stringMatching(/^La sezione "Buono spesa" è stata spostata/) });
      }
      expect(repository.passi).toEqual([]);
      expect(await pubblica(true)).toMatchObject({ pubblicata: bozza, bozza: null });
      repository.stato = iniziale;
      expect(await ripristina(true)).toMatchObject({ pubblicata, bozza: null });
    });

    it('se l\'ha spostato un\'altra promozione si decide da li\': il messaggio dice quale', async () => {
      repository.stato = { versioni: { regia: 4, sito: 2 }, pubblicata: { ...inTutte, regia: REGIA_VUOTA }, bozza: { regia: { ...REGIA_VUOTA, forma: 'festa' }, fissi: { formato: 2, blocchi: [] } } };
      repository.altraConBlocco.mockResolvedValue({ idBlocco: buono.id, promo: 'Sapori di casa', insegna: 'Superstore', formato: 'Tascabile' });

      for (const chiamata of [pubblica, ripristina]) {
        await expect(chiamata(true)).rejects.toMatchObject({ ...SPOSTATO, message: expect.stringContaining('"Sapori di casa" (Superstore, Tascabile)') });
      }
      expect(repository.altraConBlocco).toHaveBeenCalledWith(GDO, expect.objectContaining({ idPromo: 'PROMO-1' }), [buono.id], '2027-01-11', TRANSAZIONE);
      expect(repository.passi).toEqual([]);
      // Senza i blocchi di tutte non lo si tocca
      expect((await pubblica(false)).pubblicata).toEqual({ regia: { ...REGIA_VUOTA, forma: 'festa' }, fissi: inTutte.fissi });
    });
  });

  it('tornare alla pubblicata toglie la bozza e non conferma niente', async () => {
    conBozza({ titolo: { tipo: 'grafica', grafica: ALTRO_TITOLO } });
    expect(await regia.ripristina(GDO, kitN(1), { versioni: { regia: 4, sito: 2 }, fissi: true }, MARIO)).toMatchObject({ pubblicata: vuoto(), bozza: null });
    expect(repository.passi).toEqual(['scritta']);
  });
});

it('la prova chiede la pagina con le scelte ricevute, solo i campi noti, e non salva niente', async () => {
  const PAGINA = { pagina: {}, voci: [], orfani: [] };
  finti.paginaInProva.mockResolvedValue(PAGINA);
  const { regia: scelta, fissi } = vuoto({ forma: 'festa' });

  expect(await regia.prova(GDO, kitN(1), { regia: { ...scelta, css: 'x' }, fissi, giorno: '2027-02-01', idPuntoVendita: null })).toBe(PAGINA);
  expect(finti.paginaInProva).toHaveBeenCalledExactlyOnceWith(GDO, kitLetto(), { regia: scelta, fissi, giorno: '2027-02-01', idPuntoVendita: null });
  expect(repository.passi).toEqual([]);
});

describe('la copertina', () => {
  const VOLANTINO_LETTO: VolantinoConPdf = { idKit: kitN(1), improntaPdf: '0123456789abcdef' };
  const elemento = { n: 3, tipo: 'forma' as const, riquadro: { x: 0, y: 0, w: 1, h: 0.2 } };
  const copertina = {
    proporzione: 0.7, larghezza: 595, altezza: 842,
    elementi: [{ ...elemento, colore: '#aa0000', sfumatura: null, opacita: 1, segno: '120.0123456789ab', tratti: 120, ritagliato: false, lettere: 0, cifre: false }],
  };

  it('da\' gli elementi da toccare, senza le sagome', async () => {
    finti.vesti = new Map([[kitN(1), veste({ copertina })]]);
    expect(await regia.elementi(GDO, kitN(1))).toEqual({ proporzione: 0.7, elementi: [elemento] });
    expect(finti.vestiDeiKit).toHaveBeenCalledExactlyOnceWith([VOLANTINO_LETTO], { conCopertina: true });
  });

  it('non ancora letta, o letta da un PDF sostituito: un messaggio, non un elenco sbagliato', async () => {
    finti.vesti = new Map();
    await expect(regia.elementi(GDO, kitN(1))).rejects.toMatchObject({ ...NON_VALIDA, message: expect.stringContaining('riprova') });
    finti.vesti = new Map([[kitN(1), veste({ copertina, improntaPdf: 'fedcba9876543210' })]]);
    await expect(regia.elementi(GDO, kitN(1))).rejects.toMatchObject(NON_VALIDA);
  });

  it('una grafica scelta a mano e una nuova lettura passano dalla veste, con il PDF di adesso', async () => {
    vesteFinta.creaGrafica.mockResolvedValue(grafica(TITOLO));
    const scelta = { tipo: 'elementi' as const, elementi: [3] };
    expect(await regia.creaGrafica(GDO, kitN(1), { ruolo: 'titolo', scelta, testo: ' Sapori di casa ' }, MARIO)).toEqual(grafica(TITOLO));
    expect(vesteFinta.creaGrafica).toHaveBeenCalledExactlyOnceWith(GDO, VOLANTINO_LETTO, { ruolo: 'titolo', scelta, testo: 'Sapori di casa' }, MARIO);

    expect((await regia.rileggi(GDO, kitN(1))).idKit).toBe(kitN(1));
    expect(vesteFinta.rileggi).toHaveBeenCalledExactlyOnceWith(GDO, kitN(1), '0123456789abcdef');
  });
});

describe('la linea del tempo', () => {
  const inElenco = (numero: number, altro: Partial<VolantinoInRegia> = {}): VolantinoInRegia => ({
    idKit: kitN(numero), idPromo: 'PROMO-1', idCanale: CANALE, idArea: LAZIO, idFormato: VOLANTINO, insegna: 'Superstore', area: 'Lazio', formato: 'Volantino',
    promo: 'Sapori di casa', dal: '2027-01-05', al: '2027-01-18', ritirato: false, idPdf: `pdf-${numero}`, ...altro,
  });
  const edizione = (altro: Partial<EdizioneDelKit> = {}): EdizioneDelKit =>
    ({ idGdo: GDO, impronta: 'oggi', nonAmmesso: null, edizione: { versione: 1, impronta: 'oggi', creataIl: '2027-01-04T10:00:00.000Z' }, ...altro });

  it('una voce per promozione, insegna e formato, con le sue aree e lo stato di ognuna', async () => {
    repository.kit = [
      inElenco(1, { idPdf: null }), inElenco(2, { idArea: UMBRIA, area: 'Umbria' }), inElenco(3, { idFormato: TASCABILE, formato: 'Tascabile' }),
      inElenco(4, { idPromo: 'PROMO-2', promo: 'Speciale inverno', dal: '2027-01-19', al: '2027-01-31' }),
    ];
    repository.elenco = new Map([[chiaveDellaRegia(repository.kit[0]), { pubblicata: REGIA_VUOTA, modificata: true }]]);
    edizioni.edizioniDeiKit.mockResolvedValue(new Map([[kitN(2), edizione()], [kitN(3), edizione({ impronta: 'cambiata' })], [kitN(4), edizione({ edizione: null })]]));
    finti.sulSito = [{ idKit: kitN(2) }, { idKit: kitN(3) }];
    finti.vesti = new Map([[kitN(2), veste({}, { stato: 'da-confermare' })]]);

    const elenco = await regia.elenco(GDO);

    // Si apre dalla prima area con un PDF: senza, i dati del volantino non si leggono
    expect(elenco.map(({ idKit, promo, formato, modificata }) => [idKit, promo, formato, modificata])).toEqual([
      [kitN(2), 'Sapori di casa', 'Volantino', true], [kitN(3), 'Sapori di casa', 'Tascabile', false], [kitN(4), 'Speciale inverno', null, false],
    ]);
    expect(elenco[0]).toMatchObject({ insegna: { id: CANALE, nome: 'Superstore' }, dal: '2027-01-05', al: '2027-01-18' });
    expect(elenco[0].aree).toEqual([
      { idKit: kitN(1), area: { id: LAZIO, nome: 'Lazio' }, veste: 'da-leggere', sito: 'non-sul-sito' },
      { idKit: kitN(2), area: { id: UMBRIA, nome: 'Umbria' }, veste: 'da-confermare', sito: 'online' },
    ]);
    expect([elenco[1].aree[0].sito, elenco[2].aree[0].sito]).toEqual(['dati-nuovi', 'non-sul-sito']);
    // Il giorno di Roma e due mesi di promozioni finite; una lettura sola di ogni cosa
    expect(repository.volantini).toHaveBeenCalledExactlyOnceWith(GDO, '2027-01-11', '2026-11-12');
    expect(repository.inElenco).toHaveBeenCalledOnce();
    expect(finti.vestiDeiKit).toHaveBeenCalledOnce();
    expect(edizioni.edizioniDeiKit).toHaveBeenCalledOnce();
    expect(edizioni.leggiKit).not.toHaveBeenCalled();
  });

  it('titolo, tinta e copertina sono quelli del sito: la scelta pubblicata, poi la lettura certa', async () => {
    const kit = inElenco(1);
    const aspetto = async (pubblicata: Partial<Regia> = {}, letta: VesteDelKit | null = veste()) => {
      repository.kit = [kit];
      repository.elenco = new Map([[chiaveDellaRegia(kit), { pubblicata: { ...REGIA_VUOTA, ...pubblicata }, modificata: false }]]);
      finti.vesti = new Map(letta ? [[kit.idKit, letta]] : []);
      const [{ copertina, titolo, tinta }] = await regia.elenco(GDO);
      return { copertina, titolo, tinta };
    };
    const base = `/api/edizioni-web/kit/${kit.idKit}/immagini/${improntaDelPdf('pdf-1')}`;
    const copertina = `${base}/1/miniatura`;

    const letto = await aspetto();
    expect(letto).toEqual({ copertina, titolo: expect.stringContaining('a'.repeat(16)), tinta: '#aa0000' });
    expect(letto.titolo?.startsWith(base)).toBe(true);
    expect((await aspetto({ titolo: { tipo: 'grafica', grafica: ALTRO_TITOLO }, fondo: '#003366' }))).toMatchObject({ titolo: expect.stringContaining('d'.repeat(16)), tinta: '#003366' });
    expect((await aspetto({ aree: { [LAZIO]: { titolo: { tipo: 'copertina' }, fondo: null, forma: null } } })).titolo).toBeNull();
    expect(await aspetto({}, veste({ certa: false }))).toEqual({ copertina, titolo: null, tinta: '#aa0000' });
    // Il colore dell'insegna non dice niente del volantino
    expect(await aspetto({}, null)).toEqual({ copertina, titolo: null, tinta: null });

    repository.kit = [inElenco(1, { idPdf: null })];
    expect((await regia.elenco(GDO))[0]).toMatchObject({ idKit: kitN(1), copertina: null, titolo: null, tinta: null });
  });

  it('una promozione finita e\' stata sul sito: mai "dati nuovi", e un ritiro si vede ancora', async () => {
    const finita = { dal: '2026-12-01', al: '2026-12-14' };
    repository.kit = [inElenco(1, finita), inElenco(2, { ...finita, idArea: UMBRIA, area: 'Umbria', ritirato: true })];
    edizioni.edizioniDeiKit.mockResolvedValue(new Map([[kitN(1), edizione({ impronta: 'cambiata' })], [kitN(2), edizione()]]));

    expect((await regia.elenco(GDO))[0].aree.map(({ sito }) => sito)).toEqual(['online', 'ritirato']);
  });

  it.each([
    ['un volantino in corso', '2027-01-18', '2026-11-12'],
    ['solo volantini finiti: due mesi prima della fine dell\'ultimo', '2026-09-10', '2026-07-12'],
    ['nessun volantino', null, '2026-11-12'],
  ])('a sito spento anche quelli finiti senza essere mai stati sul sito, con %s', async (_caso, ultimo, finiteDal) => {
    finti.configurato = false;
    repository.fineUltimoVolantino.mockResolvedValue(ultimo);
    await regia.elenco(GDO);
    expect(repository.volantini).toHaveBeenCalledExactlyOnceWith(GDO, '2027-01-11', finiteDal, true);
  });

  it('senza volantini e\' vuota', async () => {
    expect(await regia.elenco(GDO)).toEqual([]);
  });
});
