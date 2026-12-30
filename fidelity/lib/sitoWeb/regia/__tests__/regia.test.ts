import { describe, expect, it } from 'vitest';
import type { OffertaRitoccata, SezionePagina } from '../../tipi';
import { capitoliDelVolantino } from '../capitoli';
import {
  blocchiSpostati, componiPagina, immaginiVisibili, mostraOfferte, offerteDellaPagina, offerteInApertura, regiaDellArea, ricordaOfferte, soloFissi, soloRegia,
} from '../regia';
import {
  CAPITOLO_SENZA_SCELTE,
  REGIA_VUOTA,
  VISIBILE_A_TUTTI,
  type BlocchiFissi,
  type CapitoloDelVolantino,
  type ContestoVisita,
  type Regia,
  type SceltaCapitolo,
  type Visibilita,
  type VoceRegia,
} from '../tipi';
import { OFFERTE_RICORDATE_MASSIME, problemaContenutoRegia } from '../validatori';
import {
  ALTRO, AREA, bloccoImmagine, bloccoOfferte, bloccoTesto, CANALE, capitoloFinto, CONTESTO, graficaFinta, immagineFinta, inPagina, letturaFinta, NEGOZIO, OGGI, REGOLA_LIBERA, scelta,
  visibile,
} from './finti';

const SENZA_FISSI: BlocchiFissi = { formato: 2, blocchi: [] };

const OFFERTE = [
  inPagina('a', [1, 2], { reparto: 'Frutta', sconto: 20 }), inPagina('b', [2], { reparto: 'Frutta', sconto: 50 }),
  inPagina('c', [3], { reparto: 'Pane', prezzo: 1 }), inPagina('d', [4], { reparto: 'Pesce', prezzo: 9 }),
];
const CAPITOLI = [capitoloFinto('g-1', ['a', 'b']), capitoloFinto('g-2', ['c']), capitoloFinto('g-3', ['d'])];

interface Prova {
  capitoli?: CapitoloDelVolantino[];
  regia?: Partial<Regia>;
  fissi?: BlocchiFissi;
  offerte?: OffertaRitoccata[];
  contesto?: Partial<ContestoVisita>;
}
const ingresso = ({ capitoli = CAPITOLI, regia = {}, fissi = SENZA_FISSI, offerte = OFFERTE, contesto = {} }: Prova) =>
  ({ capitoli, regia: { ...REGIA_VUOTA, ...regia }, fissi, offerte, contesto: { ...CONTESTO, ...contesto } });
const componi = (prova: Prova) =>
  componiPagina({ ...ingresso(prova), srcImmagine: ({ id }) => `/immagini/${id}`, srcVeste: ({ impronta }) => `/veste/${impronta}` });

const id = (sezioni: ReadonlyArray<{ id: string }>): string[] => sezioni.map(voce => voce.id);
const trattenute = (voci: readonly VoceRegia[]): Record<string, string[]> =>
  Object.fromEntries(voci.flatMap(voce => (voce.trattenute ? [[voce.id, voce.trattenute]] : [])));
const motivi = (voci: readonly VoceRegia[]): Record<string, VoceRegia['nonSiVede']> => Object.fromEntries(voci.map(voce => [voce.id, voce.nonSiVede]));
const conScelta = (capitolo: string, campi: Partial<SceltaCapitolo>): Prova => ({ regia: { capitoli: { [capitolo]: scelta(campi) } } });
const primoCapitolo = (prova: Prova) => {
  const sezione = componi(prova).sezioni[0];
  if (sezione?.tipo !== 'capitolo') throw new Error('Il primo non è un capitolo');
  return sezione;
};

describe('regia di un\'area', () => {
  it('l\'eccezione dell\'area vale solo per ciò che sceglie', () => {
    const regia: Regia = {
      ...REGIA_VUOTA, titolo: { tipo: 'copertina' }, fondo: '#112233', forma: 'grande',
      aree: { [AREA]: { titolo: null, fondo: '#445566', forma: null } },
    };
    expect(regiaDellArea(regia, AREA)).toEqual({ titolo: { tipo: 'copertina' }, fondo: '#445566', forma: 'grande' });
    expect(regiaDellArea(regia, ALTRO)).toEqual({ titolo: { tipo: 'copertina' }, fondo: '#112233', forma: 'grande' });
  });
});

describe('capitoli nella pagina', () => {
  it('senza scelte escono tutti, nell\'ordine del volantino', () => {
    const { sezioni, voci, orfani, riservate } = componi({});
    expect(sezioni).toEqual(CAPITOLI.map(({ id: capitolo, nome, offerte }) =>
      ({ id: capitolo, titolo: nome, tipo: 'capitolo', forma: 'reparto', testata: null, fondo: null, testo: null, offerte })));
    expect(voci).toEqual(CAPITOLI.map(capitolo => ({ id: capitolo.id, tipo: 'capitolo', nonSiVede: null })));
    expect([orfani, riservate]).toEqual([[], []]);
  });

  it('un\'offerta fuori dalle sue date non entra; un capitolo senza offerte oggi non esce e lo dice', () => {
    const offerte = OFFERTE.map((offerta): OffertaRitoccata => (offerta.id === 'b' || offerta.id === 'c' ? { ...offerta, dal: '2027-01-14' } : offerta));
    const { sezioni, voci, riservate } = componi({ offerte });
    expect(primoCapitolo({ offerte }).offerte).toEqual(['a']);
    expect(id(sezioni)).toEqual(['g-1', 'g-3']);
    expect(motivi(voci)).toEqual({ 'g-1': null, 'g-2': 'vuoto', 'g-3': null });
    // Dallo sfogliabile si apre lo stesso, con le sue date
    expect(riservate).toEqual([]);
  });

  it('nome, forma, testo e testata scelti', () => {
    const capitoli = [capitoloFinto('g-1', ['a'], { testata: immagineFinta('t1') })];
    const con = (campi: Partial<SceltaCapitolo>) => primoCapitolo({ capitoli, ...conScelta('g-1', campi) });
    expect(con({ nome: ' Frutta di stagione ', forma: 'vetrina' })).toMatchObject({
      titolo: 'Frutta di stagione', forma: 'vetrina', testata: { src: '/veste/t1', larghezza: 600, altezza: 200 }, testo: null,
    });
    expect(con({ senzaTestata: true })).toMatchObject({ titolo: 'Capitolo g-1', testata: null });
    expect(con({ forma: 'racconto', testo: ' Dal nostro orto ' })).toMatchObject({ forma: 'racconto', testo: 'Dal nostro orto' });
    // Senza testo un racconto non ha niente da raccontare; un testo senza la sua forma non si mostra
    expect(con({ forma: 'cedola', testo: ' ' })).toMatchObject({ forma: 'reparto', testo: null });
    expect(con({ forma: 'tavola', testo: 'Dal nostro orto' })).toMatchObject({ forma: 'tavola', testo: null });
  });

  it('la testata sta sulla tinta, in una fascia bianca o si scrive il titolo: sempre dove si legge', () => {
    const testata = (tinta: string | null, colore?: string) =>
      primoCapitolo({ capitoli: [capitoloFinto('g-1', ['a'], { tinta, testata: { ...immagineFinta('t1'), colore } })] }).testata;
    const immagine = { src: '/veste/t1', larghezza: 600, altezza: 200 };
    expect(testata('#0a6e2c', '#ffffff')).toEqual(immagine);
    expect(testata('#f26018', '#f26018')).toEqual({ ...immagine, suBianco: true });
    expect(testata('#fff200', '#ffffff')).toBeNull();
    expect(testata(null, '#ffffff')).toBeNull();
    expect(testata(null, '#f26018')).toEqual(immagine);
    expect(testata('#fff200')).toEqual(immagine);
  });

  it('una testata non confermata non si disegna: si scrive il nome, e la sua immagine non si chiede', () => {
    const testata = { ...immagineFinta('t1'), colore: '#ffffff' };
    const con = (campi: Partial<CapitoloDelVolantino>, scelte: Partial<SceltaCapitolo> = {}) => {
      const chieste: string[] = [];
      // Non è il primo del volantino, che ha un nome tutto suo
      const capitoli = [capitoloFinto('g-0', []), capitoloFinto('g-1', ['a'], { nome: 'Ortofrutta', testata, tinta: '#0a6e2c', ...campi })];
      const prova: Prova = { capitoli, ...conScelta('g-1', scelte) };
      const { sezioni: [sezione] } = componiPagina({ ...ingresso(prova), srcImmagine: () => '', srcVeste: ({ impronta }) => { chieste.push(impronta); return `/veste/${impronta}`; } });
      if (sezione.tipo !== 'capitolo') throw new Error('Non è un capitolo');
      return { id: sezione.id, titolo: sezione.titolo, tinta: sezione.fondo?.tinta, testata: sezione.testata?.src ?? null, chieste };
    };
    const scritta = { id: 'g-1', titolo: 'Ortofrutta', tinta: '#0a6e2c', testata: null, chieste: [] };
    expect(con({})).toEqual({ ...scritta, testata: '/veste/t1', chieste: ['t1'] });
    expect(con({ nomeDaConfermare: true })).toEqual(scritta);
    // Un nome scritto nella regia vale come titolo; la testata la conferma la pubblicazione
    expect(con({ nomeDaConfermare: true }, { nome: 'I freschi' })).toEqual({ ...scritta, titolo: 'I freschi' });
    // Confermata, ma non si legge né sulla tinta né sul bianco; o tolta dalla GDO
    expect(con({ tinta: '#fff200' })).toMatchObject({ testata: null, chieste: [] });
    expect(con({}, { senzaTestata: true })).toEqual(scritta);
  });

  it('il fondo del capitolo ha un testo che ci si legge', () => {
    const fondo = (tinta: string) => primoCapitolo({ capitoli: [capitoloFinto('g-1', ['a'], { tinta })] }).fondo;
    expect(fondo('#0a6e2c')).toEqual({ tinta: '#0a6e2c', testo: '#ffffff' });
    expect(fondo('#fff200')?.testo).toBe('#16181d');
  });
});

describe('capitoli con il nome del reparto, finché le testate non sono confermate', () => {
  const nelReparto = (nomi: string, pagina: number, reparto: string) => nomi.split('').map(nome => inPagina(nome, [pagina], { reparto }));
  // Dopo la prima, ogni pagina ha la sua testata: due di frutta, separate dalla carne
  const offerte = [
    ...nelReparto('ab', 2, 'Frutta'), ...nelReparto('c', 2, 'Carne'), ...nelReparto('de', 3, 'Frutta'), ...nelReparto('fg', 4, 'Carne'), ...nelReparto('hi', 5, 'Frutta'),
    inPagina('l', [3, 5], { reparto: 'Frutta' }),
  ];
  const lettura = letturaFinta([
    { pagine: [2], grafica: '2' }, { pagine: [3], grafica: '3', tinta: '#0a6e2c' }, { pagine: [4], grafica: '4' }, { pagine: [5], grafica: '5', tinta: '#fff200' },
  ]);
  const letti = (confermate: Record<string, string> = {}, tutte = offerte) => capitoliDelVolantino({
    offerte: tutte, lettura, forma: 'grande', grafiche: Object.entries(confermate).map(([grafica, testo]) => graficaFinta(grafica, { testo })),
  });
  const pagina = (regia: Partial<Regia> = {}, capitoli = letti(), altro: Prova = {}) => {
    const { sezioni, voci } = componi({ capitoli, offerte, regia, ...altro });
    const uscite = sezioni.flatMap(sezione => ('offerte' in sezione ? sezione.offerte : []));
    expect(new Set(uscite).size).toBe(uscite.length);
    expect(id(voci.filter(voce => voce.tipo === 'capitolo')).sort()).toEqual(id(capitoli).sort());
    return sezioni.map(sezione => [sezione.id, sezione.titolo, 'offerte' in sezione ? sezione.offerte.join('') : '']);
  };
  const TUTTI = [['g-2', 'In primo piano', 'abc'], ['g-3', 'Frutta', 'delhi'], ['g-4', 'Carne', 'fg']];

  it('con lo stesso nome escono in una sezione sola, anche se non sono vicini; il primo del volantino è a parte', () => {
    expect(letti().map(({ id: capitolo, nome, forma, offerte: sue }) => [capitolo, nome, forma, sue.join('')])).toEqual([
      ['g-2', 'In primo piano', 'protagonista', 'abc'], ['g-3', 'Frutta', 'vetrina', 'del'], ['g-4', 'Carne', 'vetrina', 'fg'], ['g-5', 'Frutta', 'vetrina', 'hi'],
    ]);
    expect(pagina()).toEqual(TUTTI);
    // Tinta del primo; la vetrina era per tre offerte, adesso sono cinque
    const { sezioni, voci } = componi({ capitoli: letti(), offerte });
    expect(sezioni[1]).toMatchObject({ forma: 'reparto', fondo: { tinta: '#0a6e2c' }, testata: null });
    expect(sezioni.map(sezione => sezione.tipo === 'capitolo' && sezione.forma)).toEqual(['protagonista', 'reparto', 'vetrina']);
    expect(motivi(voci)).toEqual({ 'g-2': null, 'g-3': null, 'g-4': null, 'g-5': null });
  });

  it('con tre offerte in tutto resta una vetrina', () => {
    const poche = offerte.filter(({ id: nome }) => 'adhi'.includes(nome));
    const { sezioni } = componi({ capitoli: letti({}, poche), offerte: poche });
    expect(sezioni[1]).toMatchObject({ id: 'g-3', forma: 'vetrina', offerte: ['d', 'h', 'i'] });
  });

  it('una testata confermata torna per conto suo, anche con lo stesso nome', () => {
    expect(pagina({}, letti({ 5: 'Frutta' }))).toEqual([['g-2', 'In primo piano', 'abc'], ['g-3', 'Frutta', 'del'], ['g-4', 'Carne', 'fg'], ['g-5', 'Frutta', 'hi']]);
    expect(pagina({}, letti({ 2: 'Festa del gusto' }))[0]).toEqual(['g-2', 'Festa del gusto', 'abc']);
  });

  it.each<[string, Partial<SceltaCapitolo>]>([
    ['un nome', { nome: 'Frutta' }], ['una forma', { forma: 'vetrina' }], ['un testo', { testo: 'Dal nostro orto' }],
  ])('%s scelto tiene separato il capitolo, che sia il primo o il secondo', (_caso, campi) => {
    const separati = [TUTTI[0], ['g-3', 'Frutta', 'del'], TUTTI[2], ['g-5', 'Frutta', 'hi']];
    expect(pagina({ capitoli: { 'g-5': scelta(campi) } })).toEqual(separati);
    expect(pagina({ capitoli: { 'g-3': scelta(campi) } })).toEqual(separati);
  });

  it('un nome o un testo di soli spazi e le altre scelte non lo tengono separato', () => {
    expect(pagina({ capitoli: { 'g-3': scelta({ nome: ' ', testo: ' ' }), 'g-5': scelta({ senzaTestata: true, visibilita: visibile({ dal: OGGI }) }) } })).toEqual(TUTTI);
  });

  it('nell\'ordine scelto dalla GDO si uniscono alla prima della pagina, con le altre offerte come sono stampate', () => {
    const conAltra = [...offerte, ...nelReparto('mn', 6, 'Frutta')];
    const capitoli = capitoliDelVolantino({
      offerte: conAltra, grafiche: [], forma: 'grande', lettura: letturaFinta([2, 3, 4, 5, 6].map(numero => ({ pagine: [numero], grafica: `${numero}`, tinta: numero === 6 ? '#fff200' : null }))),
    });
    const regia = { ordine: ['g-6', 'b-1', 'g-5', 'g-4', 'g-3', 'g-2'], blocchi: [bloccoTesto('b-1')] };
    expect(pagina(regia, capitoli, { offerte: conAltra })).toEqual([['g-6', 'Frutta', 'mndelhi'], ['b-1', 'Avviso', ''], TUTTI[2], TUTTI[0]]);
    expect(componi({ capitoli, offerte: conAltra, regia }).sezioni[0]).toMatchObject({ fondo: { tinta: '#fff200' } });
  });

  it('un\'offerta nascosta, trattenuta o fuori dalle sue date non rientra con l\'unione', () => {
    expect(pagina({ capitoli: { 'g-5': scelta({ nascosto: true }) } })).toEqual([TUTTI[0], ['g-3', 'Frutta', 'del'], TUTTI[2]]);
    // Nascosto il primo dei due: l'altro resta, con il suo id
    expect(pagina({ capitoli: { 'g-3': scelta({ nascosto: true }) } })).toEqual([TUTTI[0], TUTTI[2], ['g-5', 'Frutta', 'hi']]);
    expect(pagina({ capitoli: { 'g-4': scelta({ nascosto: true, offerte: ['f', 'g', 'e', 'h'] }) } })).toEqual([TUTTI[0], ['g-3', 'Frutta', 'dli']]);
    expect(pagina({ capitoli: { 'g-5': scelta({ visibilita: visibile({ puntiVendita: [NEGOZIO] }) }) } })).toEqual([TUTTI[0], ['g-3', 'Frutta', 'del'], TUTTI[2]]);
    const future = offerte.map(offerta => (offerta.id === 'i' ? { ...offerta, dal: '2027-01-14' } : offerta));
    expect(pagina({}, letti(), { offerte: future })[1]).toEqual(['g-3', 'Frutta', 'delh']);
  });

  it('"In primo piano" è solo il primo del volantino, con le testate e senza un nome scelto', () => {
    expect(pagina({ capitoli: { 'g-2': scelta({ nome: 'Frutta' }) } })[0]).toEqual(['g-2', 'Frutta', 'abc']);
    expect(pagina({ capitoli: { 'g-2': scelta({ forma: 'tavola' }) } })[0]).toEqual(['g-2', 'In primo piano', 'abc']);
    // Nascosto, non passa il nome al secondo
    expect(pagina({ capitoli: { 'g-2': scelta({ nascosto: true }) } })).toEqual(TUTTI.slice(1));
    // Le prime pagine possono non avere una testata
    const senzaPrima = capitoliDelVolantino({ offerte, grafiche: [], forma: 'grande', lettura: letturaFinta([{ pagine: [2] }, { pagine: [3, 4, 5], grafica: '3' }]) });
    expect(pagina({}, senzaPrima)).toEqual([['r-frutta-1-pagine', 'In primo piano', 'abc'], ['g-3', 'Frutta', 'defghil']]);
    // Senza lettura ogni capitolo è un reparto intero
    const perReparto = capitoliDelVolantino({ offerte, grafiche: [], forma: 'grande', lettura: null });
    expect(pagina({}, perReparto).map(([, titolo]) => titolo)).toEqual(['Frutta', 'Carne']);
  });
});

describe('chi vede i capitoli', () => {
  it.each<[string, Partial<SceltaCapitolo>, VoceRegia['nonSiVede']]>([
    ['nascosto', { nascosto: true }, 'nascosto'],
    ['futuro', { visibilita: visibile({ dal: '2027-01-14' }) }, 'visibilita'],
    ['di un\'altra insegna', { visibilita: visibile({ insegne: [ALTRO] }) }, 'visibilita'],
    ['di un\'altra area', { visibilita: visibile({ aree: [ALTRO] }) }, 'visibilita'],
    ['di un punto vendita', { visibilita: visibile({ puntiVendita: [NEGOZIO] }) }, 'visibilita'],
  ])('%s: non esce, e nemmeno le sue offerte da un\'altra porta', (_caso, campi, motivo) => {
    const prova: Prova = { regia: { capitoli: { 'g-1': scelta(campi) }, blocchi: [bloccoOfferte('b-1', { ordine: 'sconto' })] } };
    const { sezioni, voci, riservate } = componi(prova);
    expect(motivi(voci)['g-1']).toBe(motivo);
    expect(riservate).toEqual(['a', 'b']);
    expect(JSON.stringify(sezioni)).not.toMatch(/g-1|"a"|"b"/);

    const visibili = offerteDellaPagina(ingresso(prova));
    expect(id(visibili)).toEqual(['c', 'd']);
    // "a" è in copertina
    expect(offerteInApertura(OFFERTE, OGGI)).toEqual(['a']);
    expect(offerteInApertura(visibili, OGGI)).toEqual([]);
  });

  it('dal punto vendita giusto si vede', () => {
    const prova = { ...conScelta('g-1', { visibilita: visibile({ puntiVendita: [NEGOZIO] }) }), contesto: { idPuntoVendita: NEGOZIO } };
    expect(id(componi(prova).sezioni)).toEqual(['g-1', 'g-2', 'g-3']);
  });

  it('un\'offerta riservata non fa comparire ciò che dipende da un\'offerta così', () => {
    const seFrutta = visibile({ seOfferte: { ...REGOLA_LIBERA, reparto: 'Frutta' } });
    const prova = (nascosto: boolean): Prova => ({
      regia: { capitoli: { 'g-1': scelta({ nascosto }), 'g-2': scelta({ visibilita: seFrutta }) }, blocchi: [bloccoTesto('b-1', { visibilita: seFrutta })] },
    });
    expect(id(componi(prova(false)).sezioni)).toEqual(['g-1', 'g-2', 'g-3', 'b-1']);
    expect(id(componi(prova(true)).sezioni)).toEqual(['g-3']);
    expect(componi(prova(true)).riservate).toEqual(['a', 'b', 'c']);
  });
});

describe('scelte su un capitolo che non si ritrova', () => {
  const offerte = 'abcdefghij'.split('').map(nome => inPagina(nome, [2], { reparto: nome < 'g' ? 'Frutta' : 'Pane' }));
  // g-1 ha sei offerte, g-2 quattro
  const capitoli = [capitoloFinto('g-1', ['a', 'b', 'c', 'd', 'e', 'f']), capitoloFinto('g-2', ['g', 'h', 'i', 'j'])];
  const conOrfana = (campi: Partial<SceltaCapitolo>, altre: Regia['capitoli'] = {}, contesto: Partial<ContestoVisita> = {}): Prova =>
    ({ capitoli, offerte, regia: { capitoli: { 'g-9': scelta({ nascosto: true, ...campi }), ...altre } }, contesto });
  const esito = (prova: Prova) => {
    const { sezioni, voci, orfani, riservate } = componi(prova);
    expect(id(offerteDellaPagina(ingresso(prova)))).toEqual(id(offerte).filter(nome => riservate.indexOf(nome) === -1));
    return { sezioni: id(sezioni), motivi: motivi(voci), blocca: orfani.map(orfano => orfano.blocca), riservate };
  };

  it('il volantino non ha nessuna delle sue offerte: si elenca e non perde niente', () => {
    const prova = conOrfana({ offerte: ['x', 'y'] });
    expect(esito(prova)).toEqual({ sezioni: ['g-1', 'g-2'], motivi: { 'g-1': null, 'g-2': null }, blocca: [false], riservate: [] });
    expect(componi(prova).orfani).toEqual([{ idCapitolo: 'g-9', scelta: scelta({ nascosto: true, offerte: ['x', 'y'] }), blocca: false }]);
    expect(esito(conOrfana({})).blocca).toEqual([false]);
  });

  it('il capitolo con la maggior parte delle sue offerte è lui: resta fuori intero, da decidere', () => {
    // Tre offerte su sei ricordate: metà del capitolo
    expect(esito(conOrfana({ offerte: ['a', 'b', 'c'] })))
      .toEqual({ sezioni: ['g-2'], motivi: { 'g-1': 'da-decidere', 'g-2': null }, blocca: [true], riservate: ['a', 'b', 'c', 'd', 'e', 'f'] });
    // In g-2 due su sette ritrovate, che però sono metà del capitolo
    expect(esito(conOrfana({ offerte: ['a', 'b', 'c', 'd', 'e', 'g', 'h'] })).motivi['g-2']).toBe('da-decidere');
    // Due su sei del capitolo, ma metà delle quattro ritrovate; le altre due sono metà di g-2
    expect(esito(conOrfana({ offerte: ['a', 'b', 'g', 'h', 'x'] })).motivi).toEqual({ 'g-1': 'da-decidere', 'g-2': 'da-decidere' });
  });

  it('dove ne è finita una minoranza restano fuori solo quelle', () => {
    const prova = conOrfana({ offerte: ['a', 'g', 'h', 'i'] });
    expect(esito(prova)).toEqual({ sezioni: ['g-1'], motivi: { 'g-1': null, 'g-2': 'da-decidere' }, blocca: [true], riservate: ['a', 'g', 'h', 'i', 'j'] });
    expect(primoCapitolo(prova).offerte).toEqual(['b', 'c', 'd', 'e', 'f']);
    // Una sola offerta ritrovata non basta a dire che il capitolo è quello
    expect(esito(conOrfana({ offerte: ['a'] }))).toMatchObject({ sezioni: ['g-1', 'g-2'], blocca: [true], riservate: ['a'] });
    expect(esito({ ...conOrfana({ offerte: ['a'] }), capitoli: [capitoloFinto('g-1', ['a']), ...capitoli.slice(1)] }).motivi['g-1']).toBe('da-decidere');
  });

  it('un\'offerta trattenuta non esce nemmeno da un blocco o da ciò che dipende da lei', () => {
    const seFrutta = visibile({ seOfferte: { ...REGOLA_LIBERA, reparto: 'Frutta' } });
    const prova = conOrfana({ offerte: ['a', 'b', 'c', 'd', 'e', 'f'] });
    const { sezioni } = componi({ ...prova, regia: { ...prova.regia, blocchi: [bloccoOfferte('b-1'), bloccoTesto('b-2', { visibilita: seFrutta })] } });
    expect(sezioni.map(sezione => [sezione.id, 'offerte' in sezione ? sezione.offerte : null])).toEqual([['g-2', ['g', 'h', 'i', 'j']], ['b-1', ['g', 'h', 'i', 'j']]]);
  });

  it('un capitolo con una scelta sua, anche vuota, non resta fuori intero; le offerte trattenute sì, finché non si rimettono', () => {
    const tutte = { offerte: ['a', 'b', 'c', 'g'] };
    const guardati = { 'g-1': scelta({ nome: 'Frutta' }), 'g-2': CAPITOLO_SENZA_SCELTE };
    expect(esito(conOrfana(tutte, guardati))).toEqual({ sezioni: ['g-1', 'g-2'], motivi: { 'g-1': null, 'g-2': null }, blocca: [true], riservate: ['a', 'b', 'c', 'g'] });
    expect(primoCapitolo(conOrfana(tutte, guardati)).offerte).toEqual(['d', 'e', 'f']);
    expect(esito(conOrfana(tutte, { ...guardati, 'g-1': scelta({ mostrate: ['a', 'b', 'c'] }) }))).toMatchObject({ blocca: [true], riservate: ['g'] });
    expect(esito(conOrfana(tutte, { 'g-1': scelta({ mostrate: ['a', 'b', 'c'] }), 'g-2': scelta({ mostrate: ['g'] }) }))).toMatchObject({ blocca: [false], riservate: [] });
  });

  it('chi poteva vedere il capitolo vede le sue offerte, gli altri no', () => {
    const riservato = { nascosto: false, visibilita: visibile({ puntiVendita: [NEGOZIO] }), offerte: ['a', 'b', 'c'] };
    expect(esito(conOrfana(riservato))).toMatchObject({ sezioni: ['g-2'], blocca: [true] });
    expect(esito(conOrfana(riservato, {}, { idPuntoVendita: ALTRO }))).toMatchObject({ sezioni: ['g-2'], blocca: [true] });
    expect(esito(conOrfana(riservato, {}, { idPuntoVendita: NEGOZIO }))).toMatchObject({ sezioni: ['g-1', 'g-2'], blocca: [false], riservate: [] });
    const futuro = { nascosto: false, visibilita: visibile({ dal: '2027-01-14' }), offerte: ['a', 'b', 'c'] };
    expect([OGGI, '2027-01-14'].map(oggi => esito(conOrfana(futuro, {}, { oggi })).blocca)).toEqual([[true], [false]]);
  });

  it('anche "solo se c\'è un\'offerta di..." si guarda sulle offerte rimaste', () => {
    const sePane = { nascosto: false, visibilita: visibile({ seOfferte: { ...REGOLA_LIBERA, reparto: 'Pane' } }), offerte: ['a', 'b', 'c'] };
    expect(esito(conOrfana(sePane)).blocca).toEqual([false]);
    expect(esito(conOrfana(sePane, { 'g-2': scelta({ nascosto: true }) }))).toMatchObject({ sezioni: [], blocca: [true] });
  });

  it('una scelta che non limita niente non trattiene niente', () => {
    expect(esito(conOrfana({ nascosto: false, nome: 'Dolci', offerte: ['a', 'b', 'c'] }))).toMatchObject({ sezioni: ['g-1', 'g-2'], blocca: [false], riservate: [] });
  });
});

describe('offerte trattenute da una scelta su un altro capitolo', () => {
  it('restano fuori anche se il capitolo nascosto c\'è ancora, e la voce dice quali sono', () => {
    const prova: Prova = { regia: { capitoli: { 'g-1': scelta({ nascosto: true, offerte: ['a', 'b', 'c'] }), 'g-3': scelta({ nome: 'Pesce' }) } } };
    const { sezioni, voci, orfani, riservate } = componi(prova);
    expect([id(sezioni), orfani, riservate]).toEqual([['g-3'], [], ['a', 'b', 'c']]);
    // Solo una scelta orfana lascia un capitolo intero da decidere
    expect(motivi(voci)).toEqual({ 'g-1': 'nascosto', 'g-2': 'vuoto', 'g-3': null });
    expect(trattenute(voci)).toEqual({ 'g-2': ['c'] });
    expect(voci[2]).toEqual({ id: 'g-3', tipo: 'capitolo', nonSiVede: null });
    expect(id(offerteDellaPagina(ingresso(prova)))).toEqual(['d']);
  });

  it('solo per chi la scelta esclude', () => {
    const capitoli = { 'g-1': scelta({ visibilita: visibile({ puntiVendita: [NEGOZIO] }), offerte: ['a', 'b', 'c'] }) };
    expect(trattenute(componi({ regia: { capitoli } }).voci)).toEqual({ 'g-2': ['c'] });
    const dalNegozio = componi({ regia: { capitoli }, contesto: { idPuntoVendita: NEGOZIO } });
    expect([trattenute(dalNegozio.voci), dalNegozio.riservate]).toEqual([{}, []]);
  });

  it('chi la rimette in un capitolo non la rimette negli altri, e il capitolo nascosto resta nascosto', () => {
    const capitoli = [capitoloFinto('g-1', ['a']), capitoloFinto('g-2', ['b', 'c']), capitoloFinto('g-3', ['d'])];
    const regia = mostraOfferte({ ...REGIA_VUOTA, capitoli: { 'g-1': scelta({ nascosto: true, offerte: ['a', 'b', 'd'] }) } }, 'g-2', ['a', 'b']);
    const { sezioni, voci, riservate } = componi({ capitoli, regia });
    expect([id(sezioni), riservate, trattenute(voci)]).toEqual([['g-2'], ['a', 'd'], { 'g-3': ['d'] }]);
  });

  it('due scelte che la tengono fuori: si elenca una volta sola', () => {
    const nascosta = scelta({ nascosto: true, offerte: ['c'] });
    expect(trattenute(componi({ regia: { capitoli: { 'g-1': nascosta, 'g-3': nascosta } } }).voci)).toEqual({ 'g-2': ['c'] });
  });

  it('un capitolo da decidere dice quali tornano con il gesto: tutte, e il capitolo con loro', () => {
    const regia: Regia = { ...REGIA_VUOTA, capitoli: { 'g-9': scelta({ nascosto: true, offerte: ['a'] }) } };
    const prima = componi({ regia });
    expect([motivi(prima.voci)['g-1'], trattenute(prima.voci)]).toEqual(['da-decidere', { 'g-1': ['a'] }]);
    const dopo = componi({ regia: mostraOfferte(regia, 'g-1', prima.voci[0].trattenute ?? []) });
    expect([id(dopo.sezioni), dopo.riservate, dopo.orfani[0].blocca]).toEqual([['g-1', 'g-2', 'g-3'], [], false]);
  });
});

/** Con la lettura vera dei capitoli: le offerte nascoste non tornano sul sito da sole. */
describe('offerte nascoste quando il volantino si legge o si riesporta', () => {
  const reparto = (nomi: string, pagina: number, nome: string) => nomi.split('').map(offerta => inPagina(offerta, [pagina], { reparto: nome }));
  const offerte = [...reparto('abcd', 2, 'Macelleria'), ...reparto('efgh', 4, 'Pescheria')];
  const capitoliCon = (lettura: ReturnType<typeof letturaFinta> | null, tutte = offerte) => capitoliDelVolantino({ offerte: tutte, lettura, grafiche: [], forma: 'grande' });
  const escono = (capitoli: CapitoloDelVolantino[], regia: Regia, tutte = offerte) => id(offerteDellaPagina(ingresso({ capitoli, regia, offerte: tutte }))).join('');
  const conScelte = (regia: Regia, scelte: Regia['capitoli']): Regia => ({ ...regia, capitoli: { ...regia.capitoli, ...scelte } });

  const NON_LETTO = capitoliCon(null);
  const LETTO = capitoliCon(letturaFinta([{ pagine: [2, 3], grafica: 'carne' }, { pagine: [4], grafica: 'pesce' }]));

  it('un nome dato prima della lettura non le rimette nell\'area ancora da leggere', () => {
    let regia = ricordaOfferte(conScelte(REGIA_VUOTA, { 'r-macelleria-1': scelta({ nome: 'Carni scelte' }) }), NON_LETTO);
    regia = ricordaOfferte(conScelte(regia, { 'g-carne': scelta({ nascosto: true }) }), LETTO);
    expect([id(NON_LETTO), id(LETTO)]).toEqual([['r-macelleria-1', 'r-pescheria-1'], ['g-carne', 'g-pesce']]);
    expect([escono(LETTO, regia), escono(NON_LETTO, regia)]).toEqual(['efgh', 'efgh']);

    // Rimesse con il gesto nell'area non letta, dall'altra restano nascoste
    const rimesse = ricordaOfferte(mostraOfferte(regia, 'r-macelleria-1', ['a', 'b', 'c', 'd']), NON_LETTO);
    expect([escono(LETTO, rimesse), escono(NON_LETTO, rimesse)]).toEqual(['efgh', 'abcdefgh']);
  });

  it('una testata sparita le porta nel capitolo prima, che ha una forma scelta: restano fuori', () => {
    const prima = capitoliCon(letturaFinta([{ pagine: [2], grafica: 'carne' }, { pagine: [4], grafica: 'pesce' }]));
    const regia = ricordaOfferte(conScelte(REGIA_VUOTA, { 'g-carne': scelta({ forma: 'vetrina' }), 'g-pesce': scelta({ nascosto: true }) }), prima);
    const dopo = capitoliCon(letturaFinta([{ pagine: [2, 4], grafica: 'carne' }]));
    expect([escono(prima, regia), escono(dopo, regia)]).toEqual(['abcd', 'abcd']);
    // Salvare di nuovo per un altro motivo non rimette niente
    const risalvata = ricordaOfferte(conScelte(regia, { 'g-carne': { ...regia.capitoli['g-carne'], nome: 'Carni' } }), dopo);
    expect(escono(dopo, risalvata)).toBe('abcd');
    expect(trattenute(componi({ capitoli: dopo, regia: risalvata, offerte }).voci)).toEqual({ 'g-carne': ['e', 'f', 'g', 'h'] });
  });

  it('una pagina letta male passa al capitolo prima: restano fuori anche se quello nascosto c\'è ancora', () => {
    const tutte = [...reparto('abc', 2, 'Dolci'), ...reparto('def', 4, 'Alcolici'), ...reparto('gh', 5, 'Alcolici')];
    const prima = capitoliCon(letturaFinta([{ pagine: [2, 3], grafica: 'dolci' }, { pagine: [4, 5], grafica: 'alcolici' }]), tutte);
    const regia = ricordaOfferte(conScelte(REGIA_VUOTA, { 'g-alcolici': scelta({ nascosto: true }) }), prima);
    const dopo = capitoliCon(letturaFinta([{ pagine: [2, 3, 4], grafica: 'dolci' }, { pagine: [5], grafica: 'alcolici' }]), tutte);
    expect([escono(prima, regia, tutte), escono(dopo, regia, tutte)]).toEqual(['abc', 'abc']);
  });

  it('un\'area che rimette il suo capitolo non rimette quelle nascoste da un\'altra, nemmeno se l\'altra si rilegge', () => {
    let regia = ricordaOfferte(conScelte(REGIA_VUOTA, { 'r-macelleria-1': scelta({ nascosto: true }) }), NON_LETTO);
    regia = ricordaOfferte(conScelte(regia, { 'g-carne': scelta({ nascosto: true }) }), LETTO);
    regia = ricordaOfferte(conScelte(regia, { 'r-macelleria-1': { ...regia.capitoli['r-macelleria-1'], nascosto: false } }), NON_LETTO);
    expect(regia.capitoli['r-macelleria-1'].offerte).toEqual([]);
    const riletto = capitoliCon(letturaFinta([{ pagine: [2, 3], grafica: 'carne-nuova' }, { pagine: [4], grafica: 'pesce' }]));
    expect([LETTO, riletto, NON_LETTO].map(capitoli => escono(capitoli, regia))).toEqual(['efgh', 'efgh', 'efgh']);
  });
});

describe('offerte ricordate al salvataggio', () => {
  const regia = (scelte: Regia['capitoli']): Regia => ({ ...REGIA_VUOTA, fondo: '#112233', capitoli: scelte });

  it('un capitolo nascosto o limitato ricorda le sue, insieme a quelle delle altre aree', () => {
    const nascosto = scelta({ nascosto: true, offerte: ['b', 'z'] });
    const limitati = ([{ dal: OGGI }, { al: OGGI }, { ricorrenza: { tipo: 'mese', giorni: [1] } }, { insegne: [CANALE] }, { aree: [AREA] }, { puntiVendita: [NEGOZIO] }, { seOfferte: REGOLA_LIBERA }] as Array<Partial<Visibilita>>)
      .map(campi => scelta({ visibilita: visibile(campi) }));
    expect(ricordaOfferte(regia({ 'g-1': nascosto }), CAPITOLI)).toEqual(regia({ 'g-1': { ...nascosto, offerte: ['a', 'b', 'z'] } }));
    limitati.forEach(limitato => expect(ricordaOfferte(regia({ 'g-2': limitato }), CAPITOLI).capitoli['g-2']).toEqual({ ...limitato, offerte: ['c'] }));
  });

  it('risalvare da un\'area che non aggiunge niente lascia la regia identica, ordine compreso', () => {
    const salvata = regia({ 'g-1': scelta({ nascosto: true, offerte: ['b', 'z', 'a'] }) });
    expect(ricordaOfferte(salvata, CAPITOLI)).toEqual(salvata);
    expect(ricordaOfferte(salvata, [capitoloFinto('g-1', ['a'])])).toEqual(salvata);
  });

  it('un capitolo che in quest\'area non c\'è resta com\'è; chi non limita non ricorda niente', () => {
    const assente = scelta({ nascosto: true, offerte: ['x'] });
    const libera = scelta({ nome: 'Pane', offerte: ['c'] });
    expect(ricordaOfferte(regia({ 'g-9': assente, 'g-2': libera }), CAPITOLI).capitoli).toEqual({ 'g-9': assente, 'g-2': { ...libera, offerte: [] } });
  });

  it('vale l\'ultima decisione: nascoste adesso, escono dalle offerte rimesse negli altri capitoli', () => {
    const rimesse = scelta({ mostrate: ['a', 'x', 'c'] });
    expect(ricordaOfferte(regia({ 'g-9': rimesse, 'g-1': scelta({ nascosto: true }) }), CAPITOLI).capitoli['g-9'].mostrate).toEqual(['x', 'c']);
    // Già ricordate quando qualcuno le ha rimesse: il gesto viene dopo
    const salvata = regia({ 'g-9': rimesse, 'g-1': scelta({ nascosto: true, offerte: ['a', 'b'] }) });
    expect(ricordaOfferte(salvata, CAPITOLI)).toEqual(salvata);
  });

  it('limitare il capitolo in cui sono state rimesse non annulla il gesto', () => {
    const limitato = scelta({ visibilita: visibile({ puntiVendita: [NEGOZIO] }), mostrate: ['c'] });
    const salvata = ricordaOfferte(regia({ 'g-9': scelta({ nascosto: true, offerte: ['c'] }), 'g-2': limitato }), CAPITOLI);
    expect(salvata.capitoli['g-2']).toEqual({ ...limitato, offerte: ['c'] });
    expect([null, NEGOZIO].map(idPuntoVendita => id(componi({ regia: salvata, contesto: { idPuntoVendita } }).sezioni))).toEqual([['g-1', 'g-3'], ['g-1', 'g-2', 'g-3']]);
  });

  it('una regia salvata senza le offerte rimesse si legge lo stesso, e si riscrive con l\'elenco vuoto', () => {
    const { mostrate: _manca, ...vecchia } = scelta({ nascosto: true, offerte: ['a', 'b', 'c'] });
    expect(ricordaOfferte(regia({ 'g-1': vecchia }), CAPITOLI).capitoli['g-1']).toEqual({ ...vecchia, mostrate: [] });
    expect(soloRegia(regia({ 'g-1': vecchia })).capitoli['g-1']).toEqual({ ...vecchia, mostrate: [] });
    const { mostrate: _mancaAnche, ...ospite } = CAPITOLO_SENZA_SCELTE;
    expect(componi({ regia: { capitoli: { 'g-1': vecchia, 'g-2': ospite } } }).riservate).toEqual(['a', 'b', 'c']);
    expect(mostraOfferte(regia({ 'g-2': ospite }), 'g-2', ['c']).capitoli['g-2'].mostrate).toEqual(['c']);
  });

  it('non cambia la regia ricevuta, e oltre il massimo perde le più vecchie', () => {
    const molte = regia({ 'g-1': scelta({ nascosto: true, offerte: Array.from({ length: OFFERTE_RICORDATE_MASSIME }, (_, n) => `v-${n}`) }) });
    const { offerte } = ricordaOfferte(molte, CAPITOLI).capitoli['g-1'];
    expect([offerte.length, offerte.slice(0, 3)]).toEqual([OFFERTE_RICORDATE_MASSIME, ['a', 'b', 'v-0']]);
    expect(molte.capitoli['g-1'].offerte[0]).toBe('v-0');
  });

  it('ciò che si ricorda in un\'area vale nell\'altra, dove il capitolo ha un altro id', () => {
    const salvata = ricordaOfferte(regia({ 'g-1': scelta({ nascosto: true }) }), CAPITOLI);
    const altraArea = [capitoloFinto('r-frutta-1', ['a', 'b']), capitoloFinto('r-pane-1', ['c', 'd'])];
    expect(id(componi({ capitoli: altraArea, regia: salvata }).sezioni)).toEqual(['r-pane-1']);
  });
});

describe('rimettere le offerte trattenute', () => {
  it('le aggiunge alla scelta del capitolo senza toccare il resto, una volta sola', () => {
    const regia: Regia = { ...REGIA_VUOTA, fondo: '#112233', capitoli: { 'g-1': scelta({ nome: 'Frutta', nascosto: true, offerte: ['z'], mostrate: ['a'] }), 'g-2': scelta({ nome: 'Pane' }) } };
    const prima = structuredClone(regia);
    expect(mostraOfferte(regia, 'g-1', ['b', 'a', 'b'])).toEqual({ ...regia, capitoli: { ...regia.capitoli, 'g-1': { ...regia.capitoli['g-1'], mostrate: ['b', 'a'] } } });
    expect(regia).toEqual(prima);
  });

  it('un capitolo senza scelte ne prende una; oltre il massimo la regia resta valida', () => {
    expect(mostraOfferte(REGIA_VUOTA, 'g-1', ['a']).capitoli).toEqual({ 'g-1': scelta({ mostrate: ['a'] }) });
    const molte = Array.from({ length: OFFERTE_RICORDATE_MASSIME + 1 }, (_, n) => n.toString(16).padStart(16, '0'));
    const regia = mostraOfferte(REGIA_VUOTA, 'g-1', molte);
    expect(regia.capitoli['g-1'].mostrate).toHaveLength(OFFERTE_RICORDATE_MASSIME);
    expect(problemaContenutoRegia({ regia, fissi: SENZA_FISSI })).toBeNull();
  });
});

describe('blocchi nella pagina', () => {
  it('ogni tipo di blocco, senza guid né condizioni', () => {
    const semplice = { titolo: 'Titolo', visibilita: VISIBILE_A_TUTTI };
    const { sezioni } = componi({
      capitoli: [],
      regia: {
        blocchi: [
          bloccoTesto('b-1'), bloccoImmagine('b-2', { collegamento: 'https://esempio.it/', proporzione: 2.5 }),
          { ...semplice, id: 'b-3', tipo: 'buono', valore: '10 €', testo: 'Sulla prossima spesa', condizione: 'Con una spesa di almeno 60 €' },
          { ...semplice, id: 'b-4', tipo: 'punti-vendita' }, { ...semplice, id: 'b-5', tipo: 'sfogliabile' }, bloccoOfferte('b-6'),
        ],
      },
    });
    expect(sezioni).toEqual<SezionePagina[]>([
      { id: 'b-1', titolo: 'Avviso', tipo: 'testo', testo: 'Domenica aperti' },
      { id: 'b-2', titolo: '', tipo: 'immagine', src: `/immagini/${ALTRO}`, proporzione: 2.5, descrizione: 'Il banco del pane', collegamento: 'https://esempio.it/' },
      { id: 'b-3', titolo: 'Titolo', tipo: 'buono', valore: '10 €', testo: 'Sulla prossima spesa', condizione: 'Con una spesa di almeno 60 €' },
      { id: 'b-4', titolo: 'Titolo', tipo: 'punti-vendita' },
      { id: 'b-5', titolo: 'Titolo', tipo: 'sfogliabile' },
      { id: 'b-6', titolo: 'Scelte', tipo: 'offerte', offerte: ['a', 'b', 'c', 'd'] },
    ]);
  });

  it('offerte per regola: ordine, quantità e solo quelle valide nel giorno del volantino', () => {
    const scelte = (campi: Parameters<typeof bloccoOfferte>[1], prova: Prova = {}) => {
      const { sezioni } = componi({ capitoli: [], regia: { blocchi: [bloccoOfferte('b-1', campi)] }, ...prova });
      return sezioni[0]?.tipo === 'offerte' ? sezioni[0].offerte : null;
    };
    expect(scelte({ ordine: 'sconto', quantita: 2 })).toEqual(['b', 'a']);
    expect(scelte({ regola: { ...REGOLA_LIBERA, reparto: 'Pane' } })).toEqual(['c']);
    const futura = { offerte: [inPagina('f', [2], { dal: '2027-01-20' })] };
    expect(scelte({}, futura)).toBeNull();
    expect(scelte({}, { ...futura, contesto: { giorno: '2027-01-20' } })).toEqual(['f']);
  });

  it('una regola senza offerte e un blocco che oggi non si vede non lasciano un titolo vuoto', () => {
    const { sezioni, voci } = componi({
      capitoli: [],
      regia: { blocchi: [bloccoOfferte('b-1', { regola: { ...REGOLA_LIBERA, reparto: 'Giochi' } }), bloccoTesto('b-2', { visibilita: visibile({ dal: '2027-01-14' }) })] },
      fissi: { formato: 2, blocchi: [{ posizione: 'fine', blocco: bloccoTesto('b-3') }] },
    });
    expect(id(sezioni)).toEqual(['b-3']);
    expect(voci).toEqual([
      { id: 'b-1', tipo: 'blocco', nonSiVede: 'vuoto' }, { id: 'b-2', tipo: 'blocco', nonSiVede: 'visibilita' }, { id: 'b-3', tipo: 'blocco-fisso', nonSiVede: null },
    ]);
  });
});

describe('immagini caricate che si possono chiedere', () => {
  const immagine = (n: string) => ({ id: n, guid: `guid-${n}` });
  const blocchi = [
    bloccoImmagine('b-1', { immagine: immagine('oggi') }),
    bloccoImmagine('b-2', { immagine: immagine('futura'), visibilita: visibile({ dal: '2027-01-14' }) }),
    bloccoImmagine('b-3', { immagine: immagine('negozio'), visibilita: visibile({ puntiVendita: [NEGOZIO] }) }),
    bloccoImmagine('b-4', { immagine: immagine('se-frutta'), visibilita: visibile({ seOfferte: { ...REGOLA_LIBERA, reparto: 'Frutta' } }) }),
  ];
  const fissi: BlocchiFissi = { formato: 2, blocchi: [{ posizione: 'inizio', blocco: bloccoImmagine('b-5', { immagine: immagine('fissa') }) }] };

  it('solo quelle dei blocchi che questo visitatore vede', () => {
    expect(id(immaginiVisibili(ingresso({ regia: { blocchi }, fissi })))).toEqual(['oggi', 'se-frutta', 'fissa']);
    expect(id(immaginiVisibili(ingresso({ regia: { blocchi, capitoli: { 'g-1': scelta({ nascosto: true }) } }, fissi })))).toEqual(['oggi', 'fissa']);
    expect(id(immaginiVisibili(ingresso({ regia: { blocchi }, contesto: { idPuntoVendita: NEGOZIO, oggi: '2027-01-14' } })))).toEqual(['oggi', 'futura', 'negozio', 'se-frutta']);
  });
});

describe('ordine della pagina', () => {
  const fissi: BlocchiFissi = {
    formato: 2,
    blocchi: [
      { posizione: 'fine', blocco: bloccoTesto('b-fine') }, { posizione: 'inizio', blocco: bloccoTesto('b-inizio') },
      { posizione: 'meta', blocco: bloccoTesto('b-meta') }, { posizione: 'inizio', blocco: bloccoTesto('b-inizio-2') },
    ],
  };
  const blocchi = [bloccoTesto('b-1'), bloccoTesto('b-2')];
  const ordinati = (ordine: string[], prova: Prova = {}) => id(componi({ fissi, ...prova, regia: { blocchi, ordine, ...prova.regia } }).voci);

  it('senza un ordine ognuno va al suo posto', () => {
    expect(ordinati([])).toEqual(['b-inizio', 'b-inizio-2', 'g-1', 'g-2', 'b-meta', 'g-3', 'b-1', 'b-2', 'b-fine']);
  });

  it('l\'ordine scelto vale, gli id sconosciuti o ripetuti si ignorano', () => {
    const ordine = ['g-3', 'b-fine', 'b-1', 'g-99', 'g-3', 'g-1', 'b-inizio', 'g-2', 'b-meta', 'b-2', 'b-inizio-2'];
    expect(ordinati(ordine)).toEqual(['g-3', 'b-fine', 'b-1', 'g-1', 'b-inizio', 'g-2', 'b-meta', 'b-2', 'b-inizio-2']);
  });

  it('chi non è nell\'ordine va dove starebbe da solo, accanto a quelli spostati', () => {
    // g-1 è il primo del volantino, g-2 segue g-1, i blocchi della promozione seguono i capitoli
    expect(ordinati(['b-2', 'g-3'])).toEqual(['b-inizio', 'b-inizio-2', 'b-2', 'g-1', 'g-2', 'b-meta', 'g-3', 'b-1', 'b-fine']);
    expect(ordinati(['g-3', 'g-1'])).toEqual(['b-inizio', 'b-inizio-2', 'g-3', 'g-1', 'b-meta', 'g-2', 'b-1', 'b-2', 'b-fine']);
  });

  it('senza capitoli restano i blocchi', () => {
    expect(ordinati([], { capitoli: [] })).toEqual(['b-inizio', 'b-inizio-2', 'b-meta', 'b-1', 'b-2', 'b-fine']);
  });
});

describe('offerte in apertura', () => {
  it('prima quelle in evidenza nella loro posizione, poi quelle della copertina, al massimo quattro', () => {
    const offerte = [
      inPagina('a', [1]), inPagina('b', [3], { evidenza: 2 }), inPagina('c', [1], { evidenza: 1 }), inPagina('d', [5]), inPagina('e', [1, 7]), inPagina('f', [1]),
    ];
    expect(offerteInApertura(offerte, OGGI)).toEqual(['c', 'b', 'a', 'e']);
  });

  it('solo valide nel giorno, e può non essercene nessuna', () => {
    const offerte = [inPagina('a', [1], { al: '2027-01-12' }), inPagina('b', [2], { evidenza: 1, dal: '2027-01-14' }), inPagina('c', [2])];
    expect(offerteInApertura(offerte, OGGI)).toEqual([]);
    expect(offerteInApertura(offerte, '2027-01-14')).toEqual(['b']);
  });
});

it('un blocco è spostato se passa fra questa promozione e tutte, non se cambia, si aggiunge o si toglie', () => {
  const con = (questa: string[], tutte: string[], titolo = 'Avviso') => ({
    regia: { ...REGIA_VUOTA, blocchi: questa.map(nome => bloccoTesto(nome, { titolo })) },
    fissi: { formato: 2 as const, blocchi: tutte.map(nome => ({ posizione: 'fine' as const, blocco: bloccoTesto(nome, { titolo }) })) },
  });
  const pubblicata = con(['b-1', 'b-2'], ['b-3', 'b-4']);

  expect(blocchiSpostati(pubblicata, pubblicata)).toEqual([]);
  expect(blocchiSpostati(pubblicata, con(['b-1', 'b-5'], ['b-4', 'b-6'], 'Altro'))).toEqual([]);
  // Com'è in bozza, per dirne il titolo di adesso
  expect(blocchiSpostati(pubblicata, con(['b-2', 'b-3'], ['b-4', 'b-1'], 'Altro'))).toEqual([bloccoTesto('b-1', { titolo: 'Altro' }), bloccoTesto('b-3', { titolo: 'Altro' })]);
});

describe('regia da salvare', () => {
  it('tiene i campi del tipo e solo quelli, comprese le scelte vuote', () => {
    const regia: Regia = {
      formato: 1, titolo: { tipo: 'grafica', grafica: ALTRO }, fondo: '#112233', forma: 'festa',
      capitoli: { 'g-1': CAPITOLO_SENZA_SCELTE, 'r-pane-1': scelta({ nome: 'Pane', nascosto: true, offerte: ['0123456789abcdef'], mostrate: ['fedcba9876543210'], visibilita: visibile({ ricorrenza: { tipo: 'anno', dal: '12-08', al: '01-06' }, seOfferte: REGOLA_LIBERA }) }) },
      blocchi: [
        bloccoTesto('b-1', { visibilita: visibile({ ricorrenza: { tipo: 'settimana', giorni: [3] } }) }), bloccoImmagine('b-2'), bloccoOfferte('b-3'),
        { id: 'b-4', tipo: 'buono', titolo: '', valore: '10 €', testo: '', condizione: '', visibilita: VISIBILE_A_TUTTI },
        { id: 'b-5', tipo: 'punti-vendita', titolo: '', visibilita: VISIBILE_A_TUTTI },
      ],
      ordine: ['b-1', 'g-1'], aree: { [AREA]: { titolo: { tipo: 'copertina' }, fondo: null, forma: null } },
    };
    const fissi: BlocchiFissi = { formato: 2, blocchi: [{ posizione: 'meta', blocco: bloccoTesto('b-6') }] };
    expect(problemaContenutoRegia({ regia, fissi })).toBeNull();
    expect(soloRegia(regia)).toEqual(regia);
    expect(soloFissi(fissi)).toEqual(fissi);

    /** Lo stesso valore con un campo in più in ogni oggetto, tranne gli elenchi per id. */
    const sporca = (valore: unknown, perId = false): unknown => {
      if (Array.isArray(valore)) return valore.map(voce => sporca(voce));
      if (valore === null || typeof valore !== 'object') return valore;
      const campi = Object.entries(valore).map(([chiave, voce]) => [chiave, sporca(voce, chiave === 'capitoli' || chiave === 'aree' && !Array.isArray(voce))]);
      return Object.fromEntries(perId ? campi : [...campi, ['script', 'x']]);
    };
    expect(problemaContenutoRegia({ regia: sporca(regia), fissi: sporca(fissi) })).toBeNull();
    expect(soloRegia(sporca(regia) as Regia)).toEqual(regia);
    expect(soloFissi(sporca(fissi) as BlocchiFissi)).toEqual(fissi);
  });
});
