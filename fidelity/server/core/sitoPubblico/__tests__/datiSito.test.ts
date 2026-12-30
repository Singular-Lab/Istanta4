import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type BlocchiFissi, type Blocco, type Regia, REGIA_VUOTA, VISIBILE_A_TUTTI } from '../../../../lib/sitoWeb/regia/tipi';
import type { DatiPagina, PaginaVolantino, Ritocco, SezionePagina } from '../../../../lib/sitoWeb/tipi';
import type { LetturaVeste } from '../../../../lib/sitoWeb/veste/tipi';
import type { KitLetto, VolantinoLetto } from '../../interfaces/IEdizioneWebService';

vi.mock('../../repositories/SitoPubblicoRepository', async () => (await import('./letture')).sitoPubblico);
vi.mock('../../repositories/RegiaWebRepository', async () => (await import('./letture')).regiaWeb);
vi.mock('../../repositories/VesteWebRepository', async () => (await import('./letture')).vesteWeb);
vi.mock('../../repositories/NegoziWebRepository', async () => (await import('./letture')).negoziWeb);
vi.mock('../../logger', () => ({ log: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() } }));

import { container, TYPES } from '../../di';
import { log } from '../../logger';
import { GDO } from '../../models/gdo';
import { SitoWebGdo } from '../../models/sito_web_gdo';
import { VolantinoWeb } from '../../models/volantini_web';
import {
  immaginiDeiBlocchiVisibili, immaginiDellInsegna, immaginiVesteVisibili, leggiSito, offerteVisibili, paginaDelKit, paginaDelNegozio, paginaInProva, paginaPubblica,
  paginaScelta, volantinoVisibile,
} from '../datiSito';
import {
  ALTRO_KIT, aPagina, AREA, CANALE, CLUB, edizione, FRESCHI, GUID_PDF, IMPRONTA, indirizzo, KIT, lettura, NEGOZIO, negozio, offerta, PERCORSO_NEGOZIO, SCENA,
  scelta, testata, TESTATA_CLUB, TESTATA_FRESCHI, TITOLO, volantino,
} from './dati';
import { azzeraLetture, negoziWeb, regiaWeb, sitoPubblico as repository, vesteWeb } from './letture';

const GDO_CLIENTE = 'gdo-cliente';
const GUID_LOGO = '66666666-6666-4666-8666-666666666666';
const LOGO = { id: '77777777-7777-4777-8777-777777777777', guid: GUID_LOGO };
const FIRMA = { id: '77777777-7777-4777-8777-777777777778', guid: '66666666-6666-4666-8666-666666666667' };
const INSEGNA = {
  marchio: '#112233', testoMarchio: '#ffffff', prezzo: '#aa0000', fontTitoli: 'Jost', fontTesto: 'Urbanist', scheda: 'squadrata', fascia: 'arco', accento: '#cc3300', motto: 'Ogni giorno',
};
const STILE = { ...INSEGNA, logo: LOGO, firma: FIRMA };
const FOTO = { id: '88888888-7777-4777-8777-777777777777', guid: '88888888-6666-4666-8666-666666666666' };
const CIFRE = NEGOZIO.slice(0, 8);

/** Le edizioni, i ritocchi e la lettura di ogni kit e la regia di tutti, da riempire in ogni test. */
const edizioni = new Map<string, VolantinoLetto>();
const ritocchi = new Map<string, Ritocco[]>();
const vesti = new Map<string, { certa: boolean; lettura: LetturaVeste }>();
let regia: Regia;
let riga: Record<string, unknown> | null = null;

const testo = (id: string, visibilita: Partial<Blocco['visibilita']> = {}): Blocco =>
  ({ id: `b-${id}`, tipo: 'testo', titolo: '', testo: `Testo ${id}`, visibilita: { ...VISIBILE_A_TUTTI, ...visibilita } });
const foto = (visibilita: Partial<Blocco['visibilita']> = {}): Blocco =>
  ({ id: 'b-foto', tipo: 'immagine', titolo: '', immagine: FOTO, descrizione: 'Il negozio', collegamento: null, visibilita: { ...VISIBILE_A_TUTTI, ...visibilita } });
const fissi = (...blocchi: Blocco[]): BlocchiFissi => ({ formato: 2, blocchi: blocchi.map(blocco => ({ blocco, posizione: 'fine' })) });
const PUNTI_VENDITA: Blocco = { id: 'b-negozi', tipo: 'punti-vendita', titolo: 'I nostri negozi', visibilita: VISIBILE_A_TUTTI };

/** Tre pagine: la copertina, i freschi e il club. */
const conCapitoli = () => {
  edizioni.set(KIT, edizione(KIT, [aPagina('a', 1), aPagina('b', 2), aPagina('c', 3), aPagina('d', 3)], { proporzioni: [0.75, 0.75, 0.75] }));
  vesti.set(KIT, { certa: true, lettura: lettura() });
  vesteWeb.graficheDellaGdo.mockResolvedValue([testata(FRESCHI, 'Freschi'), testata(CLUB, 'Club')]);
  repository.volantiniDelSito.mockResolvedValue([volantino(KIT, { versioneVeste: 'v1' })]);
};
const clubDelNegozio = (): Regia => ({ ...REGIA_VUOTA, capitoli: { [`g-${CLUB}`]: scelta({ visibilita: { puntiVendita: [NEGOZIO] }, offerte: ['c', 'd'] }) } });

const delVolantino = (pagina: Awaited<ReturnType<typeof paginaPubblica>>): DatiPagina & PaginaVolantino => {
  if (!pagina || 'rimando' in pagina || pagina.tipo !== 'volantino') throw new Error(`Attesa la pagina di un volantino, non ${JSON.stringify(pagina)}`);
  return pagina;
};
const pubblica = async (percorso = 'superstore/nord', cifre?: string) => paginaPubblica(await leggiSito(GDO_CLIENTE), percorso, cifre);
const paginaDelVolantino = async (...argomenti: Parameters<typeof pubblica>) => delVolantino(await pubblica(...argomenti));
const daNegozio = async (percorso = PERCORSO_NEGOZIO, cifreKit: string | null = null) =>
  paginaDelNegozio(await leggiSito(GDO_CLIENTE), percorso, { cifreNegozio: CIFRE, cifreKit });
const capitoli = ({ sezioni }: PaginaVolantino) => sezioni.filter((sezione): sezione is Extract<SezionePagina, { tipo: 'capitolo' }> => sezione.tipo === 'capitolo');

beforeEach(() => {
  vi.restoreAllMocks();
  vi.mocked(log.error).mockReset();
  vi.useFakeTimers({ now: new Date('2027-01-10T12:00:00Z'), toFake: ['Date'] });
  azzeraLetture();
  edizioni.clear();
  ritocchi.clear();
  vesti.clear();
  regia = REGIA_VUOTA;
  riga = null;
  repository.contenutoEdizione.mockImplementation(async (id: string) => edizioni.get(id.replace('edizione-', '')));
  repository.ritocchiDeiVolantini.mockImplementation(async () => ritocchi);
  repository.vesteDelVolantino.mockImplementation(async (idKit: string) => vesti.get(idKit) ?? null);
  repository.trovaIndirizzo.mockResolvedValue(indirizzo());
  repository.indirizziDelSito.mockResolvedValue([indirizzo()]);
  regiaWeb.regiePubblicate.mockImplementation(async (_idGdo: string, chiavi: readonly unknown[]) => chiavi.map(() => regia));
  negoziWeb.negoziDelSito.mockResolvedValue([negozio()]);
  vi.spyOn(SitoWebGdo, 'findByPk').mockImplementation((async () => riga) as unknown as typeof SitoWebGdo.findByPk);
  vi.spyOn(GDO, 'findByPk').mockImplementation((async () => ({ nome_gdo: 'Mercati di prova' })) as unknown as typeof GDO.findByPk);
  vi.spyOn(VolantinoWeb, 'findByPk').mockImplementation((async () => null) as unknown as typeof VolantinoWeb.findByPk);
  container.bind(TYPES.AgenziaLib).toConstantValue({});
});

afterEach(async () => {
  vi.useRealTimers();
  await container.unbind(TYPES.AgenziaLib);
});

describe('la pagina di un indirizzo', () => {
  it('mostra il volantino di oggi con gli indirizzi pubblici', async () => {
    riga = { stile: STILE, legale: { ragioneSociale: 'Mercati di prova srl', privacy: 'Informativa', note: 'Fino a esaurimento scorte' } };
    edizioni.set(KIT, edizione(KIT, [offerta('a')]));
    repository.volantiniDelSito.mockResolvedValue([volantino(KIT)]);

    const pagina = await paginaDelVolantino();

    expect(repository.volantiniDelSito).toHaveBeenCalledWith(GDO_CLIENTE, '2027-01-10', { idCanale: CANALE, idArea: AREA });
    expect(pagina).toMatchObject({
      anteprima: false,
      cornice: {
        nomeGdo: 'Mercati di prova', stile: INSEGNA, logo: `/offerte/immagini/composizione/${LOGO.id}`, firma: `/offerte/immagini/composizione/${FIRMA.id}`,
        ragioneSociale: 'Mercati di prova srl', note: 'Fino a esaurimento scorte',
      },
      indirizzo: { insegna: 'Superstore', area: 'Nord', href: '/offerte/superstore/nord' },
      negozio: null, negozi: [], oggi: '2027-01-10', giorno: '2027-01-10',
      volantino: {
        nome: 'Dal 5 al 18 gennaio', href: '/offerte/superstore/nord/dal-5-al-18-gennaio-11111111', dal: '2027-01-05', al: '2027-01-18',
        proporzioni: [0.75, 0.75], baseImmagini: `/offerte/immagini/${KIT}/${IMPRONTA}`,
      },
      altri: [],
    });
    expect(negoziWeb.negoziDelSito).not.toHaveBeenCalled();
  });

  it('senza una lettura ha l\'aspetto dell\'insegna, la copertina stampata e un capitolo per reparto', async () => {
    riga = { stile: STILE };
    edizioni.set(KIT, edizione(KIT, [offerta('a'), offerta('b', { reparto: 'Ortofrutta' })]));
    repository.volantiniDelSito.mockResolvedValue([volantino(KIT)]);

    const pagina = await paginaDelVolantino();

    expect(pagina.veste).toMatchObject({
      titolo: null, copertina: { src: `/offerte/immagini/${KIT}/${IMPRONTA}/1/normale`, larghezza: 1200, altezza: 1600 }, fondo: { tinta: '#112233', scena: null }, offerte: ['a', 'b'],
    });
    expect(pagina.sezioni.map(({ tipo, titolo }) => [tipo, titolo])).toEqual([['capitolo', 'Dispensa'], ['capitolo', 'Ortofrutta'], ['sfogliabile', 'Sfoglia il volantino']]);
  });

  it('con una lettura ha il titolo, il fondo e i capitoli del volantino', async () => {
    conCapitoli();
    const base = `/offerte/immagini/${KIT}/${IMPRONTA}/veste`;

    const pagina = await paginaDelVolantino();

    expect(repository.vesteDelVolantino).toHaveBeenCalledWith(KIT, IMPRONTA, 'v1');
    expect(vesteWeb.graficheDellaGdo).toHaveBeenCalledWith(GDO_CLIENTE, [FRESCHI, CLUB]);
    expect(pagina.veste).toMatchObject({ titolo: { src: `${base}/${TITOLO}`, testo: null }, copertina: null, fondo: { tinta: '#004488', scena: { src: `${base}/${SCENA}` } } });
    expect(capitoli(pagina).map(({ id, titolo, testata: disegnata, offerte }) => [id, titolo, disegnata?.src, offerte])).toEqual([
      [`g-${FRESCHI}`, 'Freschi', `${base}/${TESTATA_FRESCHI}`, ['a', 'b']], [`g-${CLUB}`, 'Club', `${base}/${TESTATA_CLUB}`, ['c', 'd']],
    ]);
  });

  it('segue la regia pubblicata: titolo, colore, nomi e blocchi', async () => {
    conCapitoli();
    const idTitolo = '99999999-0000-4000-8000-00000000000a';
    regia = {
      ...REGIA_VUOTA, titolo: { tipo: 'grafica', grafica: idTitolo }, aree: { [AREA]: { titolo: null, fondo: '#5b1f7a', forma: null } },
      capitoli: { [`g-${CLUB}`]: scelta({ nome: 'Per i soci' }) }, blocchi: [testo('promo')], ordine: ['b-promo'],
    };
    vesteWeb.graficheDellaGdo.mockResolvedValue([
      testata(FRESCHI, 'Freschi'), testata(CLUB, 'Club'),
      { ...testata(idTitolo, 'Festa dei soci'), ruolo: 'titolo', immagine: { impronta: 'bbbb000000000001', larghezza: 900, altezza: 300 } },
    ]);

    const pagina = await paginaDelVolantino();

    expect(regiaWeb.regiePubblicate).toHaveBeenCalledWith(GDO_CLIENTE, [expect.objectContaining({ idPromo: 'PROMO-1', idCanale: CANALE, idFormato: 'formato-1' })]);
    expect(pagina.veste).toMatchObject({ titolo: { src: expect.stringMatching(/\/veste\/bbbb000000000001$/), testo: 'Festa dei soci' }, fondo: { tinta: '#5b1f7a', scena: null } });
    expect(pagina.sezioni.map(({ titolo, tipo }) => titolo || tipo)).toEqual(['testo', 'Freschi', 'Per i soci', 'Sfoglia il volantino']);
  });

  it('applica i ritocchi: la nascosta non c\'e\', le altre hanno nota ed evidenza', async () => {
    edizioni.set(KIT, edizione(KIT, [offerta('a'), aPagina('b', 2), aPagina('c', 2)]));
    ritocchi.set(KIT, [
      { chiave: 'chiave-a', tipo: 'nascondi', valore: null }, { chiave: 'chiave-b', tipo: 'nota', valore: 'Solo il sabato' }, { chiave: 'chiave-c', tipo: 'evidenza', valore: '1' },
    ]);
    repository.volantiniDelSito.mockResolvedValue([volantino(KIT)]);

    const pagina = await paginaDelVolantino();

    expect(pagina.offerte.map(({ id, nota, evidenza }) => [id, nota, evidenza])).toEqual([['b', 'Solo il sabato', null], ['c', null, 1]]);
    expect(pagina.veste.offerte).toEqual(['c']);
    expect(JSON.stringify(pagina)).not.toContain('Prodotto a');
  });

  it('dice in quali altri volantini di oggi c\'e\' lo stesso prodotto, tranne nascosti e fuori data', async () => {
    const terzo = '88888888-8888-4888-8888-888888888888';
    edizioni.set(KIT, edizione(KIT, [offerta('a'), offerta('b'), offerta('c'), offerta('d')], { chiavi: { a: ['pasta'], b: ['olio'], c: ['riso'], d: [] } }));
    // La pasta e' in un box con piu' prodotti, l'olio e' nascosto, il riso comincia domani
    edizioni.set(ALTRO_KIT, edizione(ALTRO_KIT, [offerta('x'), offerta('y'), offerta('z', { dal: '2027-01-11' })], { chiavi: { x: ['sugo', 'pasta'], y: ['olio'], z: ['riso'] } }));
    // Si vede gia' ma non e' ancora valido
    edizioni.set(terzo, edizione(terzo, [offerta('p')], { chiavi: { p: ['pasta'] } }));
    vesti.set(terzo, { certa: true, lettura: lettura() });
    ritocchi.set(ALTRO_KIT, [{ chiave: 'olio', tipo: 'nascondi', valore: null }]);
    repository.volantiniDelSito.mockResolvedValue([
      volantino(KIT, { inEvidenza: true }), volantino(ALTRO_KIT, { nomeSito: 'Speciale cucina' }), volantino(terzo, { dal: '2027-01-19', al: '2027-01-30', visibileDal: '2027-01-08' }),
    ]);

    const pagina = await paginaDelVolantino();

    const speciale = { nome: 'Speciale cucina', href: '/offerte/superstore/nord/speciale-cucina-22222222' };
    expect(pagina.offerte.map(({ id, ancheIn }) => [id, ancheIn])).toEqual([['a', [speciale]], ['b', []], ['c', []], ['d', []]]);
    // Quello in arrivo si presenta con il suo titolo, quello senza lettura con la copertina
    expect(pagina.altri).toEqual([
      { ...speciale, dal: '2027-01-05', al: '2027-01-18', offerte: 2, copertina: `/offerte/immagini/${ALTRO_KIT}/${IMPRONTA}/1/miniatura`, veste: null },
      expect.objectContaining({
        nome: 'Dal 19 al 30 gennaio', offerte: 1,
        veste: { titolo: expect.objectContaining({ src: `/offerte/immagini/${terzo}/${IMPRONTA}/veste/${TITOLO}` }), fondo: expect.objectContaining({ tinta: '#004488' }) },
      }),
    ]);
  });

  it('un volantino in anticipo si vede con le offerte del suo primo giorno', async () => {
    edizioni.set(KIT, edizione(KIT, [offerta('a')]));
    repository.volantiniDelSito.mockResolvedValue([volantino(KIT, { dal: '2027-01-19', al: '2027-01-30', visibileDal: '2027-01-10' })]);

    expect(await paginaDelVolantino()).toMatchObject({ oggi: '2027-01-10', giorno: '2027-01-19', volantino: { nome: 'Dal 19 al 30 gennaio' } });
  });

  it('senza volantini da mostrare dice quando arriva il prossimo, senza leggerne le offerte', async () => {
    repository.volantiniDelSito.mockResolvedValue([volantino(KIT, { dal: '2027-01-19', al: '2027-01-30', visibileDal: '2027-01-15' })]);

    expect(await pubblica()).toMatchObject({ tipo: 'nessuna-offerta', indirizzo: { href: '/offerte/superstore/nord' }, prossimoDal: '2027-01-19' });
    expect(repository.contenutoEdizione).not.toHaveBeenCalled();
  });

  it('un indirizzo che non c\'e\' non ha una pagina', async () => {
    repository.trovaIndirizzo.mockResolvedValue(null);
    expect(await pubblica('superstore/sud')).toBeNull();
    expect(repository.volantiniDelSito).not.toHaveBeenCalled();
  });

  it('un percorso vecchio rimanda a quello di adesso, anche per un volantino', async () => {
    edizioni.set(KIT, edizione(KIT, [offerta('a')]));
    repository.volantiniDelSito.mockResolvedValue([volantino(KIT)]);

    expect(await pubblica('superstore/vecchio')).toEqual({ rimando: '/offerte/superstore/nord' });
    expect(await pubblica('superstore/vecchio', '11111111')).toEqual({ rimando: '/offerte/superstore/nord/dal-5-al-18-gennaio-11111111' });
  });
});

describe('quello che non si puo\' vedere non arriva al browser', () => {
  it('i blocchi futuri, finiti, di un\'altra insegna o di un negozio, e quelli della bozza', async () => {
    riga = {
      stile: STILE,
      composizione: fissi(testo('di-oggi', { dal: '2027-01-10', al: '2027-01-10', insegne: [CANALE] }), testo('futuro', { dal: '2027-01-11' }), testo('altrove', { insegne: [ALTRO_KIT] }), foto()),
      composizione_bozza: fissi(testo('bozza')),
    };
    regia = { ...REGIA_VUOTA, blocchi: [testo('finito', { al: '2027-01-09' }), testo('riservato', { puntiVendita: [NEGOZIO] })] };
    edizioni.set(KIT, edizione(KIT, [offerta('a')]));
    repository.volantiniDelSito.mockResolvedValue([volantino(KIT)]);

    const pagina = await paginaDelVolantino();

    expect(SitoWebGdo.findByPk).toHaveBeenCalledWith(GDO_CLIENTE, expect.objectContaining({ attributes: { exclude: ['composizione_bozza'] } }));
    expect(pagina.sezioni.map(({ id }) => id)).toEqual(['r-dispensa-1', 'b-di-oggi', 'b-foto']);
    expect(pagina.sezioni[2]).toMatchObject({ src: `/offerte/immagini/composizione/${FOTO.id}/${KIT}` });
    expect(JSON.stringify(pagina)).not.toMatch(/Testo (futuro|finito|altrove|riservato|bozza)/);
  });

  it.each([
    ['nascosto', scelta({ nascosto: true })], ['di domani', scelta({ visibilita: { dal: '2027-01-11' } })], ['di un\'altra area', scelta({ visibilita: { aree: ['altra'] } })],
    ['di un punto vendita', scelta({ visibilita: { puntiVendita: [NEGOZIO] } })],
  ])('le offerte di un capitolo %s: ne\' nella pagina ne\' fra i dati, ne\' nel conto degli altri volantini', async (_come, delClub) => {
    conCapitoli();
    regia = { ...REGIA_VUOTA, capitoli: { [`g-${CLUB}`]: delClub } };
    ritocchi.set(KIT, [{ chiave: 'chiave-c', tipo: 'evidenza', valore: '1' }]);

    const pagina = await paginaDelVolantino();

    expect(pagina.offerte.map(({ id }) => id)).toEqual(['a', 'b']);
    expect(pagina.veste.offerte).toEqual(['a']);
    const uscito = JSON.stringify(pagina);
    for (const privato of ['Prodotto c', 'Prodotto d', 'Club', TESTATA_CLUB, CLUB, NEGOZIO]) expect(uscito).not.toContain(privato);

    // Visto da un altro volantino: si contano due offerte, e il prodotto del club non dice che e' anche qui
    edizioni.set(ALTRO_KIT, edizione(ALTRO_KIT, [offerta('x'), offerta('y')], { chiavi: { x: ['chiave-c'], y: ['chiave-b'] } }));
    regiaWeb.regiePubblicate.mockImplementation(async (_idGdo: string, chiavi: ReadonlyArray<{ idKit: string }>) => chiavi.map(({ idKit }) => (idKit === KIT ? regia : REGIA_VUOTA)));
    repository.volantiniDelSito.mockResolvedValue([volantino(KIT), volantino(ALTRO_KIT, { inEvidenza: true })]);
    const altra = await paginaDelVolantino();
    expect(altra.offerte.map(({ id, ancheIn }) => [id, ancheIn.length])).toEqual([['x', 0], ['y', 1]]);
    expect(altra.altri).toEqual([expect.objectContaining({ offerte: 2 })]);
  });

  it('i codici, il PDF, i guid delle immagini e i punti vendita delle regole', async () => {
    riga = { stile: STILE, composizione: fissi(foto(), PUNTI_VENDITA) };
    edizioni.set(KIT, edizione(KIT, [offerta('a')], { chiavi: { a: ['codice-interno-a'] } }));
    edizioni.set(ALTRO_KIT, edizione(ALTRO_KIT, [offerta('b')], { chiavi: { b: ['codice-interno-a'] } }));
    regia = { ...REGIA_VUOTA, blocchi: [testo('riservato', { puntiVendita: [NEGOZIO] })] };
    repository.volantiniDelSito.mockResolvedValue([volantino(KIT, { inEvidenza: true }), volantino(ALTRO_KIT)]);

    const uscito = [await paginaDelVolantino(), await daNegozio()].map(pagina => JSON.stringify(pagina)).join('');

    expect(uscito).toContain('Testo riservato');
    for (const privato of [GUID_PDF, GUID_LOGO, FIRMA.guid, FOTO.guid, NEGOZIO, CANALE, AREA, 'codice-interno', 'chiavi', 'semaforo', 'privato', 'idEdizione', 'edizione-', 'visibilita']) {
      expect(uscito).not.toContain(privato);
    }
  });
});

describe('dati scritti male', () => {
  const messaggi = () => vi.mocked(log.error).mock.calls.map(([messaggio]) => messaggio);

  it('una lettura rovinata: l\'aspetto dell\'insegna, con le offerte per reparto', async () => {
    conCapitoli();
    vesti.set(KIT, { certa: true, lettura: { titolo: {}, fondo: null } as unknown as LetturaVeste });

    const pagina = await paginaDelVolantino();

    expect(pagina.veste).toMatchObject({ titolo: null, copertina: { src: expect.stringMatching(/\/1\/normale$/) } });
    expect(pagina.offerte).toHaveLength(4);
    expect(messaggi()).toEqual([expect.stringContaining('veste non applicata')]);
  });

  it('una lettura che non si riesce a prendere non ferma la pagina', async () => {
    conCapitoli();
    repository.vesteDelVolantino.mockRejectedValue(new Error('riga rovinata'));

    expect((await paginaDelVolantino()).veste.titolo).toBeNull();
    expect(messaggi()).toEqual([expect.stringContaining('veste non letta')]);
  });

  it.each<[string, () => void]>([
    ['che non c\'e\'', () => vesti.clear()], ['rovinata', () => vesti.set(KIT, { certa: true, lettura: { titolo: {} } as unknown as LetturaVeste })],
  ])('con una lettura %s le offerte di un capitolo riservato restano fuori, anche se il capitolo non si ritrova', async (_come, togli) => {
    conCapitoli();
    regia = clubDelNegozio();
    togli();
    expect(JSON.stringify(await paginaDelVolantino())).not.toMatch(/Prodotto [cd]/);
  });

  it.each([
    ['vuota', {}], ['con un capitolo rovinato', { ...REGIA_VUOTA, capitoli: { [`g-${CLUB}`]: { nascosto: false } } }], ['con un blocco rovinato', { ...REGIA_VUOTA, blocchi: [{ id: 'b-x' }] }],
  ])('una regia %s: restano la copertina e il volantino da sfogliare, senza offerte che poteva nascondere', async (_come, rovinata) => {
    conCapitoli();
    regia = rovinata as unknown as Regia;

    const pagina = await paginaDelVolantino();

    expect(pagina.sezioni.map(({ tipo }) => tipo)).toEqual(['sfogliabile']);
    expect(pagina.offerte).toEqual([]);
    expect(pagina.veste).toMatchObject({ titolo: null, copertina: { src: expect.stringMatching(/\/1\/normale$/) } });
    expect(messaggi()).toContainEqual(expect.stringContaining('regia non applicata'));
  });

  it('un PDF senza misure non ha ne\' copertina ne\' volantino da sfogliare', async () => {
    edizioni.set(KIT, edizione(KIT, [offerta('a')], { proporzioni: [] }));
    repository.volantiniDelSito.mockResolvedValue([volantino(KIT)]);

    const pagina = await paginaDelVolantino();

    expect(pagina.veste.copertina).toBeNull();
    expect(pagina.sezioni.map(({ tipo }) => tipo)).toEqual(['capitolo']);
  });
});

describe('la pagina di un volantino', () => {
  beforeEach(() => {
    edizioni.set(KIT, edizione(KIT, [offerta('a'), offerta('b')]));
    edizioni.set(ALTRO_KIT, edizione(ALTRO_KIT, [offerta('c')]));
    repository.volantiniDelSito.mockResolvedValue([volantino(KIT), volantino(ALTRO_KIT)]);
  });

  it('si trova dalle cifre del kit, anche se non e\' quello dell\'indirizzo', async () => {
    const pagina = await paginaDelVolantino('superstore/nord', '22222222');
    expect(pagina.offerte.map(({ id }) => id)).toEqual(['c']);
    expect(pagina.altri.map(({ href }) => href)).toEqual(['/offerte/superstore/nord/dal-5-al-18-gennaio-11111111']);
  });

  it('finito, ritirato o non ancora visibile rimanda all\'indirizzo; mai esistito non c\'e\'', async () => {
    repository.volantiniDelSito.mockResolvedValue([volantino(KIT, { dal: '2027-01-19', al: '2027-01-30', visibileDal: '2027-01-15' })]);
    repository.haAvutoEdizioni.mockResolvedValueOnce(true).mockResolvedValueOnce(true).mockResolvedValueOnce(false);

    expect(await pubblica('superstore/nord', '99999999')).toEqual({ rimando: '/offerte/superstore/nord' });
    expect(await pubblica('superstore/nord', '11111111')).toEqual({ rimando: '/offerte/superstore/nord' });
    expect(await pubblica('superstore/nord', '00000000')).toBeNull();
    expect(repository.haAvutoEdizioni).toHaveBeenLastCalledWith(GDO_CLIENTE, CANALE, AREA, '00000000');
  });

  it('i punti vendita ci sono solo se la pagina li mostra', async () => {
    riga = { composizione: fissi(PUNTI_VENDITA) };
    expect(await paginaDelVolantino()).toMatchObject({ negozi: [{ nome: 'Via Roma', indirizzo: 'Via Roma 1, Prova', href: PERCORSO_NEGOZIO }] });
    expect(negoziWeb.negoziDelSito).toHaveBeenCalledExactlyOnceWith(GDO_CLIENTE, { idCanale: CANALE, idArea: AREA });

    negoziWeb.negoziDelSito.mockResolvedValue([]);
    const senza = await paginaDelVolantino();
    expect(senza.negozi).toEqual([]);
    expect(senza.sezioni.map(({ tipo }) => tipo)).toEqual(['capitolo']);
  });
});

describe('la pagina di un punto vendita', () => {
  it('ha le offerte della sua area, e i collegamenti restano nel suo percorso', async () => {
    conCapitoli();
    edizioni.set(ALTRO_KIT, edizione(ALTRO_KIT, [offerta('x')], { chiavi: { x: ['chiave-a'] } }));
    repository.volantiniDelSito.mockResolvedValue([volantino(KIT, { inEvidenza: true, versioneVeste: 'v1' }), volantino(ALTRO_KIT)]);

    const [dellArea, pagina] = [await paginaDelVolantino(), delVolantino(await daNegozio())];

    expect(negoziWeb.negoziDelSito).toHaveBeenCalledWith(GDO_CLIENTE, { cifre: CIFRE });
    expect(repository.trovaIndirizzo).toHaveBeenLastCalledWith(GDO_CLIENTE, { idCanale: CANALE, idArea: AREA });
    expect(pagina).toMatchObject({
      indirizzo: { href: '/offerte/superstore/nord' }, negozio: { nome: 'Via Roma', indirizzo: 'Via Roma 1, Prova', href: PERCORSO_NEGOZIO, nelVolantino: true },
      volantino: { href: `${PERCORSO_NEGOZIO}/dal-5-al-18-gennaio-11111111` }, altri: [{ href: `${PERCORSO_NEGOZIO}/dal-5-al-18-gennaio-22222222` }],
    });
    expect(pagina.offerte[0].ancheIn).toEqual([{ nome: 'Dal 5 al 18 gennaio', href: `${PERCORSO_NEGOZIO}/dal-5-al-18-gennaio-22222222` }]);
    // Senza niente di riservato, sezioni, veste e immagini sono quelle dell'area
    expect([pagina.veste, pagina.sezioni, pagina.volantino.baseImmagini]).toEqual([dellArea.veste, dellArea.sezioni, dellArea.volantino.baseImmagini]);
  });

  it('vede cio\' che e\' riservato a lui, con immagini che rispondono solo da li\'', async () => {
    conCapitoli();
    regia = { ...clubDelNegozio(), blocchi: [foto({ puntiVendita: [NEGOZIO] })] };
    const base = `/offerte/immagini/negozio/${CIFRE}`;

    const pagina = delVolantino(await daNegozio());

    expect(pagina.offerte.map(({ id }) => id)).toEqual(['a', 'b', 'c', 'd']);
    expect(pagina.volantino.baseImmagini).toBe(`${base}/${KIT}/${IMPRONTA}`);
    expect(capitoli(pagina)[1].testata?.src).toBe(`${base}/${KIT}/${IMPRONTA}/veste/${TESTATA_CLUB}`);
    expect(pagina.sezioni.find(({ id }) => id === 'b-foto')).toMatchObject({ src: `${base}/composizione/${FOTO.id}/${KIT}` });

    // Un altro negozio della stessa area no
    negoziWeb.negoziDelSito.mockResolvedValue([negozio({ id: `${CIFRE}-0000-4000-8000-000000000002` })]);
    expect(delVolantino(await daNegozio()).offerte.map(({ id }) => id)).toEqual(['a', 'b']);
  });

  it('dice se il volantino ha un elenco di negozi e lui non c\'e\'', async () => {
    conCapitoli();
    negoziWeb.negozioNelVolantino.mockResolvedValue(false);
    expect(delVolantino(await daNegozio()).negozio?.nelVolantino).toBe(false);
    expect(negoziWeb.negozioNelVolantino).toHaveBeenCalledWith(NEGOZIO, KIT);
  });

  it('un nome vecchio o sbagliato rimanda a quello giusto', async () => {
    conCapitoli();
    expect(await daNegozio(`/offerte/negozio/${CIFRE}`)).toEqual({ rimando: PERCORSO_NEGOZIO });
    expect(await daNegozio(`/offerte/negozio/${CIFRE}-via-rom`)).toEqual({ rimando: PERCORSO_NEGOZIO });
    expect(await daNegozio(`/offerte/negozio/${CIFRE}-nome-vecchio/x-11111111`, '11111111')).toEqual({ rimando: `${PERCORSO_NEGOZIO}/dal-5-al-18-gennaio-11111111` });
    expect(delVolantino(await daNegozio(`${PERCORSO_NEGOZIO}/dal-5-al-18-gennaio-11111111`, '11111111')).volantino.nome).toBe('Dal 5 al 18 gennaio');
  });

  it('cifre di nessuno o di due negozi non hanno una pagina', async () => {
    negoziWeb.negoziDelSito.mockResolvedValue([]);
    expect(await daNegozio()).toBeNull();
    negoziWeb.negoziDelSito.mockResolvedValue([negozio(), negozio({ id: `${CIFRE}-0000-4000-8000-000000000002`, nome: 'Via Milano' })]);
    expect(await daNegozio()).toBeNull();
    expect(repository.volantiniDelSito).not.toHaveBeenCalled();
  });

  it('un volantino finito o ritirato rimanda alla pagina del negozio, mai esistito non c\'e\'', async () => {
    repository.haAvutoEdizioni.mockResolvedValueOnce(true);
    expect(await daNegozio(`${PERCORSO_NEGOZIO}/natale-99999999`, '99999999')).toEqual({ rimando: PERCORSO_NEGOZIO });
    expect(await daNegozio(`${PERCORSO_NEGOZIO}/natale-99999999`, '99999999')).toBeNull();
    expect(await daNegozio()).toMatchObject({ tipo: 'nessuna-offerta', indirizzo: { href: '/offerte/superstore/nord' } });
  });
});

describe('la scelta dell\'insegna', () => {
  it('ha solo gli indirizzi con un volantino che si vede', async () => {
    repository.indirizziDelSito.mockResolvedValue([
      indirizzo(), indirizzo({ idArea: 'sud', area: 'Sud', percorso: 'superstore/sud' }), indirizzo({ idArea: 'est', area: 'Est', percorso: 'superstore/est' }),
    ]);
    repository.volantiniDelSito.mockResolvedValue([volantino(KIT), volantino(ALTRO_KIT, { idArea: 'sud', dal: '2027-01-19', visibileDal: '2027-01-15' })]);

    expect(await paginaScelta(await leggiSito(GDO_CLIENTE))).toMatchObject({
      tipo: 'scelta', indirizzi: [{ insegna: 'Superstore', area: 'Nord', href: '/offerte/superstore/nord' }],
    });
    expect(repository.contenutoEdizione).not.toHaveBeenCalled();
  });

  it('senza volantini in tutto il sito dice quando arriva il prossimo', async () => {
    repository.volantiniDelSito.mockResolvedValue([volantino(KIT, { dal: '2027-02-01', visibileDal: '2027-02-01' }), volantino(ALTRO_KIT, { dal: '2027-01-19', visibileDal: '2027-01-15' })]);
    expect(await paginaScelta(await leggiSito(GDO_CLIENTE))).toMatchObject({ tipo: 'nessuna-offerta', indirizzo: null, prossimoDal: '2027-01-19' });
  });
});

describe('le immagini', () => {
  const OGGI = '2027-01-10';
  const visto = async () => {
    const trovato = await volantinoVisibile(GDO_CLIENTE, KIT, OGGI);
    if (!trovato) throw new Error('Atteso un volantino visibile');
    return trovato;
  };

  it('sono di un volantino solo dal giorno in cui si vede', async () => {
    repository.volantiniDelSito.mockResolvedValueOnce([volantino(KIT)]).mockResolvedValueOnce([volantino(KIT, { visibileDal: '2027-01-11' })]).mockResolvedValueOnce([]);

    expect(await volantinoVisibile(GDO_CLIENTE, KIT, OGGI)).toEqual(volantino(KIT));
    expect(repository.volantiniDelSito).toHaveBeenCalledWith(GDO_CLIENTE, OGGI, { idKit: KIT });
    expect(await volantinoVisibile(GDO_CLIENTE, KIT, OGGI)).toBeNull();
    expect(await volantinoVisibile(GDO_CLIENTE, KIT, OGGI)).toBeNull();
  });

  it('un\'offerta nascosta non e\' visibile; senza scelte sui capitoli non si leggono altri dati', async () => {
    ritocchi.set(KIT, [{ chiave: 'chiave-b', tipo: 'nascondi', valore: null }]);
    edizioni.set(KIT, edizione(KIT, [offerta('a'), offerta('b')]));
    repository.volantiniDelSito.mockResolvedValue([volantino(KIT)]);

    expect([...await offerteVisibili(GDO_CLIENTE, await visto(), OGGI)]).toEqual(['a']);
    expect(repository.vesteDelVolantino).not.toHaveBeenCalled();
    expect(vesteWeb.graficheDellaGdo).not.toHaveBeenCalled();
  });

  it('di un contenuto riservato rispondono solo dal suo punto vendita', async () => {
    conCapitoli();
    regia = { ...clubDelNegozio(), blocchi: [foto({ puntiVendita: [NEGOZIO] })] };
    const volantinoVisto = await visto();
    const siVedono = async (cifreNegozio?: string) => {
      const offerte = await offerteVisibili(GDO_CLIENTE, volantinoVisto, OGGI, cifreNegozio);
      const veste = await immaginiVesteVisibili(GDO_CLIENTE, volantinoVisto, OGGI, cifreNegozio);
      const blocchi = await immaginiDeiBlocchiVisibili(GDO_CLIENTE, volantinoVisto, OGGI, cifreNegozio);
      return [offerte.has('b'), offerte.has('c'), veste.has(TESTATA_FRESCHI), veste.has(TESTATA_CLUB), blocchi.some(({ id }) => id === FOTO.id)];
    };

    expect(await siVedono()).toEqual([true, false, true, false, false]);
    expect(await siVedono(CIFRE)).toEqual([true, true, true, true, true]);
    // Un negozio di un'altra area, o cifre di due negozi, non danno niente in piu'
    negoziWeb.negoziDelSito.mockResolvedValue([negozio({ idArea: 'altra' })]);
    expect(await siVedono(CIFRE)).toEqual([true, false, true, false, false]);
    negoziWeb.negoziDelSito.mockResolvedValue([negozio(), negozio({ id: `${CIFRE}-0000-4000-8000-000000000002` })]);
    expect(await siVedono(CIFRE)).toEqual([true, false, true, false, false]);
  });

  it('della veste solo quelle che la pagina usa: un titolo da confermare o sostituito no', async () => {
    conCapitoli();
    const usate = async () => {
      const veste = await immaginiVesteVisibili(GDO_CLIENTE, await visto(), OGGI);
      return [TITOLO, SCENA, TESTATA_CLUB, 'ffff000000000001'].map(impronta => veste.has(impronta));
    };
    expect(await usate()).toEqual([true, true, true, false]);

    vesti.set(KIT, { certa: false, lettura: lettura() });
    expect(await usate()).toEqual([false, true, true, false]);
    vesteWeb.graficheDellaGdo.mockResolvedValue([testata(FRESCHI, 'Freschi'), testata(CLUB, null)]);
    expect(await usate()).toEqual([false, true, false, false]);
    vesti.set(KIT, { certa: true, lettura: lettura() });
    regia = { ...REGIA_VUOTA, titolo: { tipo: 'copertina' }, fondo: '#5b1f7a', capitoli: { [`g-${CLUB}`]: scelta({ nascosto: true }) } };
    expect(await usate()).toEqual([false, false, false, false]);
  });

  it('con una regia rovinata non esce nessuna immagine che poteva nascondere', async () => {
    conCapitoli();
    regia = { formato: 1 } as unknown as Regia;
    const volantinoVisto = await visto();
    expect((await offerteVisibili(GDO_CLIENTE, volantinoVisto, OGGI)).size).toBe(0);
    expect((await immaginiVesteVisibili(GDO_CLIENTE, volantinoVisto, OGGI)).has(TESTATA_CLUB)).toBe(false);
    expect(await immaginiDeiBlocchiVisibili(GDO_CLIENTE, volantinoVisto, OGGI)).toEqual([]);
  });

  it('caricate dalla GDO: il logo e la firma sempre, quelle dei blocchi nei loro giorni', async () => {
    expect(await immaginiDellInsegna(GDO_CLIENTE)).toEqual([]);
    riga = { stile: { ...STILE, firma: null }, composizione: fissi(foto({ al: OGGI })) };
    expect(await immaginiDellInsegna(GDO_CLIENTE)).toEqual([LOGO]);
    riga = { ...riga, stile: STILE };
    expect(await immaginiDellInsegna(GDO_CLIENTE)).toEqual([LOGO, FIRMA]);

    edizioni.set(KIT, edizione(KIT, [offerta('a')]));
    expect(await immaginiDeiBlocchiVisibili(GDO_CLIENTE, volantino(KIT), OGGI)).toEqual([FOTO]);
    expect(await immaginiDeiBlocchiVisibili(GDO_CLIENTE, volantino(KIT), '2027-01-11')).toEqual([]);
  });
});

describe('le anteprime', () => {
  const kit = (letto = edizione(KIT, [offerta('a'), offerta('b')])): KitLetto =>
    ({ ...letto, idPromo: 'PROMO-1', idCanale: CANALE, idArea: AREA, idFormato: 'formato-1', dal: '2026-12-20', al: '2027-01-02' });
  const ANTEPRIMA = `/anteprima-sito/kit/${KIT}`;

  it('di un kit: i dati vivi con ritocchi e regia pubblicata, immagini e collegamenti interni', async () => {
    riga = { stile: STILE, composizione: fissi(foto(), PUNTI_VENDITA) };
    regia = { ...REGIA_VUOTA, blocchi: [testo('pubblicato')] };
    ritocchi.set(KIT, [{ chiave: 'chiave-b', tipo: 'nascondi', valore: null }]);

    const pagina = await paginaDelKit(GDO_CLIENTE, kit());

    expect(pagina).toMatchObject({
      anteprima: true, tipo: 'volantino', oggi: '2027-01-10', giorno: '2027-01-02',
      indirizzo: { insegna: 'Superstore', area: 'Nord', href: ANTEPRIMA }, negozio: null,
      negozi: [{ nome: 'Via Roma', href: `${ANTEPRIMA}#${CIFRE}` }],
      volantino: { nome: 'Dal 20 dicembre al 2 gennaio', href: ANTEPRIMA, baseImmagini: `/api/edizioni-web/kit/${KIT}/immagini/${IMPRONTA}` },
      offerte: [{ id: 'a', ancheIn: [] }], altri: [],
      sezioni: [{ tipo: 'capitolo' }, { testo: 'Testo pubblicato' }, { src: expect.stringContaining(`guidId=${FOTO.guid}`) }, { tipo: 'punti-vendita' }],
    });
    expect(pagina.cornice.logo).toContain(`guidId=${GUID_LOGO}`);
    expect(JSON.stringify(pagina)).not.toContain(GUID_PDF);
    // I dati sono vivi: anche la lettura del PDF non viene dalla memoria
    expect(repository.vesteDelVolantino).toHaveBeenCalledWith(KIT, IMPRONTA, undefined);
  });

  it('in prova: una regia non salvata, in un giorno e da un punto vendita qualsiasi', async () => {
    conCapitoli();
    const orfana = scelta({ nome: 'Non c\'e\' piu\'' });
    const prova = {
      regia: { ...clubDelNegozio(), capitoli: { ...clubDelNegozio().capitoli, 'g-di-prima': orfana } },
      fissi: fissi(testo('capodanno', { dal: '2026-12-31', al: '2027-01-01' }), PUNTI_VENDITA), giorno: '2026-12-31', idPuntoVendita: null,
    };
    const daProvare = kit(edizioni.get(KIT));

    const { pagina, voci, orfani } = await paginaInProva(GDO_CLIENTE, daProvare, prova);

    expect(pagina).toMatchObject({ anteprima: true, tipo: 'volantino', oggi: '2026-12-31', giorno: '2026-12-31', negozio: null });
    expect(voci).toEqual([
      { id: `g-${FRESCHI}`, tipo: 'capitolo', nonSiVede: null }, { id: `g-${CLUB}`, tipo: 'capitolo', nonSiVede: 'visibilita' },
      { id: 'b-capodanno', tipo: 'blocco-fisso', nonSiVede: null }, { id: 'b-negozi', tipo: 'blocco-fisso', nonSiVede: null },
    ]);
    expect(orfani).toEqual([{ idCapitolo: 'g-di-prima', scelta: orfana, blocca: false }]);
    expect(regiaWeb.regiePubblicate).not.toHaveBeenCalled();

    const daUnNegozio = await paginaInProva(GDO_CLIENTE, daProvare, { ...prova, idPuntoVendita: NEGOZIO.toUpperCase() });
    expect(daUnNegozio.pagina).toMatchObject({
      negozio: { nome: 'Via Roma', href: `${ANTEPRIMA}#${CIFRE}` }, volantino: { baseImmagini: `/api/edizioni-web/kit/${KIT}/immagini/${IMPRONTA}` },
    });
    expect(daUnNegozio.voci[1]).toMatchObject({ nonSiVede: null });

    // Il nome scritto nella prova conferma la testata come fara' Pubblica; l'anteprima del kit resta com'e' il sito
    vesteWeb.graficheDellaGdo.mockResolvedValue([testata(FRESCHI, null), testata(CLUB, 'Club')]);
    regia = { ...REGIA_VUOTA, capitoli: { [`g-${FRESCHI}`]: scelta({ nome: 'Il nostro orto' }) } };
    const disegnata = expect.objectContaining({ titolo: 'Il nostro orto', testata: expect.objectContaining({ src: expect.stringContaining(TESTATA_FRESCHI) }) });
    const nominata = await paginaInProva(GDO_CLIENTE, daProvare, { ...prova, regia });
    expect(nominata.pagina).toMatchObject({ sezioni: expect.arrayContaining([disegnata]) });
    expect(await paginaDelKit(GDO_CLIENTE, daProvare)).toMatchObject({ sezioni: expect.arrayContaining([expect.objectContaining({ titolo: 'Il nostro orto', testata: null })]) });

    // Senza punti vendita la voce lo dice
    negoziWeb.negoziDelSito.mockResolvedValue([]);
    expect((await paginaInProva(GDO_CLIENTE, daProvare, prova)).voci[3]).toEqual({ id: 'b-negozi', tipo: 'blocco-fisso', nonSiVede: 'vuoto' });
  });
});
