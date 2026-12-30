import { describe, expect, it } from 'vitest';
import type { OffertaRitoccata } from '../../tipi';
import type { GraficaConosciuta, LetturaVeste } from '../../veste/tipi';
import { capitoliDelVolantino, formaDellaPagina } from '../capitoli';
import { graficaFinta, immagineFinta, inPagina, letturaFinta } from './finti';

const G1 = '11111111-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const G2 = '22222222-1d2a-4c3b-9e8f-0a1b2c3d4e5f';

const base = { grafiche: [], forma: 'grande' } as const;
const dove = (capitoli: ReturnType<typeof capitoliDelVolantino>): Record<string, string[]> =>
  Object.fromEntries(capitoli.map(({ id, offerte }) => [id, offerte]));

describe('capitoli senza testate lette', () => {
  const offerte = [
    inPagina('a', [1, 4], { reparto: 'Ortofrutta' }), inPagina('b', [2], { reparto: 'Pane & Dolci' }), inPagina('c', [3], { reparto: 'Ortofrutta' }),
    inPagina('d', [5]), inPagina('e', [], { reparto: 'Pane & Dolci' }),
  ];

  it.each([['senza lettura', null], ['con una lettura senza testate', letturaFinta([{ pagine: [2, 3, 4, 5] }])]])('%s: un capitolo per reparto', (_caso, lettura) => {
    const capitoli = capitoliDelVolantino({ ...base, offerte, lettura });
    expect(dove(capitoli)).toEqual({ 'r-ortofrutta-1': ['a', 'c'], 'r-pane-e-dolci-1': ['b', 'e'], 'r-altre-offerte-1': ['d'] });
    expect(capitoli.map(({ nome, nomeDaConfermare, pagine }) => ({ nome, nomeDaConfermare, pagine }))).toEqual([
      { nome: 'Ortofrutta', nomeDaConfermare: true, pagine: [1, 3, 4] },
      { nome: 'Pane & Dolci', nomeDaConfermare: true, pagine: [2] },
      { nome: 'Altre offerte', nomeDaConfermare: true, pagine: [5] },
    ]);
  });

  it('reparti con lo stesso segmento restano due capitoli', () => {
    const simili = [inPagina('a', [2], { reparto: 'Pane' }), inPagina('b', [2], { reparto: 'PANE' }), inPagina('c', [2], { reparto: '***' })];
    expect(dove(capitoliDelVolantino({ ...base, offerte: simili, lettura: null }))).toEqual({ 'r-pane-1': ['a'], 'r-pane-2': ['b'], 'r-reparto-1': ['c'] });
  });

  it('un volantino senza offerte non ha capitoli', () => {
    expect(capitoliDelVolantino({ ...base, offerte: [], lettura: null })).toEqual([]);
    expect(capitoliDelVolantino({ ...base, offerte: [], lettura: letturaFinta([{ pagine: [2], grafica: G1 }]) })).toEqual([]);
  });
});

describe('capitoli dalle testate', () => {
  const lettura = letturaFinta([
    { pagine: [2, 3], tinta: '#aa0000' },
    { pagine: [4, 5], grafica: G1, tinta: '#00aa00', colore: '#ffffff' },
    { pagine: [6], grafica: G2 },
  ]);
  const offerte = [
    inPagina('copertina', [1], { reparto: 'Cantina' }), inPagina('ripetuta', [1, 6], { reparto: 'Pesce' }), inPagina('a', [2], { reparto: 'Dispensa' }),
    inPagina('b', [3, 4], { reparto: 'Dispensa' }), inPagina('c', [5], { reparto: 'Ortofrutta' }), inPagina('d', [6], { reparto: 'Pesce' }), inPagina('senza', []),
  ];

  it('ogni offerta sta in un solo capitolo, quello della sua prima pagina interna; copertina e senza pagina nel primo', () => {
    const capitoli = capitoliDelVolantino({ ...base, offerte, lettura });
    expect(dove(capitoli)).toEqual({ 'r-dispensa-1-pagine': ['copertina', 'a', 'b', 'senza'], [`g-${G1}`]: ['c'], [`g-${G2}`]: ['ripetuta', 'd'] });
    expect(capitoli.flatMap(capitolo => capitolo.offerte).sort()).toEqual(offerte.map(({ id }) => id).sort());
    expect(capitoli.map(({ pagine, tinta }) => ({ pagine, tinta }))).toEqual([
      { pagine: [2, 3], tinta: '#aa0000' }, { pagine: [4, 5], tinta: '#00aa00' }, { pagine: [6], tinta: null },
    ]);
    expect(capitoli[1].testata).toEqual({ ...immagineFinta(G1), colore: '#ffffff' });
  });

  it('un gruppo di pagine e un reparto intero non hanno mai lo stesso id', () => {
    const [pagine] = capitoliDelVolantino({ ...base, offerte, lettura });
    const reparto = capitoliDelVolantino({ ...base, offerte, lettura: null }).find(({ nome }) => nome === 'Dispensa');
    expect([pagine.id, reparto?.id]).toEqual(['r-dispensa-1-pagine', 'r-dispensa-1']);
  });

  it('il nome è il testo confermato della testata, altrimenti il reparto prevalente', () => {
    const nomi = (testo: string | null, confermata: boolean) => {
      const { nome, nomeDaConfermare } = capitoliDelVolantino({ ...base, offerte, lettura, grafiche: [graficaFinta(G1, { testo, confermata })] })[1];
      return [nome, nomeDaConfermare];
    };
    expect(nomi("l'Ortofrutta", true)).toEqual(["l'Ortofrutta", false]);
    expect(nomi("l'Ortofrutta", false)).toEqual(['Ortofrutta', true]);
    expect(nomi(' ', true)).toEqual(['Ortofrutta', true]);
  });

  it('a parità di offerte il nome è del reparto che viene prima nel volantino', () => {
    const pari = [offerte[2], inPagina('a', [5], { reparto: 'Vini' }), inPagina('b', [5], { reparto: 'Birre' }), inPagina('c', [5], { reparto: 'Birre' }), inPagina('d', [5], { reparto: 'Vini' })];
    expect(capitoliDelVolantino({ ...base, offerte: pari, lettura }).map(({ nome }) => nome)).toEqual(['In primo piano', 'Vini']);
  });

  it('senza un testo confermato il primo si chiama "In primo piano", non come il suo reparto prevalente', () => {
    const primo = (grafiche: GraficaConosciuta[], letta: LetturaVeste | null) => {
      const [{ nome, nomeDaConfermare }] = capitoliDelVolantino({ ...base, offerte: offerte.slice(4), lettura: letta, grafiche });
      return [nome, nomeDaConfermare];
    };
    expect(primo([], lettura)).toEqual(['In primo piano', true]);
    expect(primo([graficaFinta(G1, { testo: 'Festa del gusto' })], lettura)).toEqual(['Festa del gusto', false]);
    // Senza lettura ogni capitolo è un reparto intero
    expect(primo([], null)).toEqual(['Ortofrutta', true]);
  });

  it('la stessa testata trovata due volte è un capitolo solo, con un solo id', () => {
    const ripetuta = letturaFinta([{ pagine: [5, 6], grafica: G1 }, { pagine: [4], grafica: G2 }, { pagine: [2, 3], grafica: G1, tinta: '#00aa00' }]);
    const capitoli = capitoliDelVolantino({ ...base, offerte, lettura: ripetuta });
    expect(capitoli.map(({ id, pagine, tinta }) => ({ id, pagine, tinta }))).toEqual([{ id: `g-${G1}`, pagine: [2, 3, 5, 6], tinta: '#00aa00' }]);
    expect(capitoli[0].offerte).toHaveLength(offerte.length);
  });

  it('una pagina che la lettura non conosce continua quella prima', () => {
    const nuova = [...offerte, inPagina('oltre', [9]), inPagina('anche in copertina', [1, 9])];
    expect(dove(capitoliDelVolantino({ ...base, offerte: nuova, lettura }))[`g-${G2}`]).toEqual(['ripetuta', 'd', 'oltre', 'anche in copertina']);
  });

  it('un volantino con le sole offerte in copertina ha un capitolo', () => {
    const [capitolo, ...altri] = capitoliDelVolantino({ ...base, offerte: [offerte[0]], lettura });
    expect([capitolo.offerte, altri]).toEqual([['copertina'], []]);
  });

  it('gli id non cambiano da un giorno all\'altro né cambiando la forma', () => {
    const conDate = offerte.map((offerta, indice): OffertaRitoccata => (indice % 2 ? { ...offerta, al: '2027-01-01' } : offerta));
    const id = (elenco: OffertaRitoccata[], forma: 'grande' | 'festa') => capitoliDelVolantino({ ...base, offerte: elenco, lettura, forma }).map(capitolo => capitolo.id);
    expect(id(conDate, 'festa')).toEqual(id(offerte, 'grande'));
  });
});

describe('forma di partenza di un capitolo', () => {
  const tante = (pagina: number, quante: number, reparto: string) => Array.from({ length: quante }, (_, n) => inPagina(`${reparto}-${n}`, [pagina], { reparto }));
  const offerte = [...tante(2, 5, 'Dispensa'), ...tante(3, 4, 'Pesce'), ...tante(4, 3, 'Pane')];
  const lettura = letturaFinta([{ pagine: [2] }, { pagine: [3], grafica: G1 }, { pagine: [4], grafica: G2 }]);
  const forme = (forma: 'grande' | 'festa', letta: typeof lettura | null) => capitoliDelVolantino({ grafiche: [], offerte, lettura: letta, forma }).map(capitolo => capitolo.forma);

  it('le prime pagine lette mostrano la promozione, i capitoli piccoli sono una vetrina', () => {
    expect(forme('grande', lettura)).toEqual(['protagonista', 'reparto', 'vetrina']);
    expect(forme('festa', lettura)).toEqual(['tavola', 'reparto', 'vetrina']);
  });

  it('senza testate il primo reparto è un reparto come gli altri', () => {
    expect(forme('grande', null)).toEqual(['reparto', 'reparto', 'vetrina']);
  });
});

describe('forma della pagina', () => {
  const AUTUNNO = { dal: '2026-10-08', al: '2026-10-21' };
  /** `quante` offerte con i campi dati su `totale`, a pagina 2. */
  const conMeccanica = (quante: number, totale: number, campi: Partial<OffertaRitoccata>, pagina = 2) =>
    Array.from({ length: totale }, (_, n) => inPagina(`o-${pagina}-${n}`, [pagina], n < quante ? campi : {}));

  it.each(['1+1', '2x1', '3 x 2', '2 pezzi', '50% sul secondo'])('coppia: "%s"', (etichettaMeccanica) => {
    expect(formaDellaPagina(conMeccanica(6, 10, { etichettaMeccanica }), AUTUNNO)).toBe('coppia');
  });

  it('percentuale con gli sconti tondi, non con quelli calcolati dai due prezzi', () => {
    expect(formaDellaPagina(conMeccanica(6, 10, { sconto: 40 }), AUTUNNO)).toBe('percentuale');
    expect(formaDellaPagina(conMeccanica(10, 10, { sconto: 27 }), AUTUNNO)).toBe('grande');
  });

  it('sottocosto', () => {
    expect(formaDellaPagina(conMeccanica(6, 10, { sottocosto: true, sconto: 48 }), AUTUNNO)).toBe('sottocosto');
  });

  it('una meccanica che non prevale, un\'altra meccanica o un pareggio danno la forma grande', () => {
    expect(formaDellaPagina(conMeccanica(5, 10, { sottocosto: true }), AUTUNNO)).toBe('grande');
    expect(formaDellaPagina(conMeccanica(10, 10, { etichettaMeccanica: 'Spendi punti' }), AUTUNNO)).toBe('grande');
    expect(formaDellaPagina(conMeccanica(10, 10, { sottocosto: true, sconto: 50 }), AUTUNNO)).toBe('grande');
    expect(formaDellaPagina([], AUTUNNO)).toBe('grande');
  });

  it('contano le prime pagine: in tutto il volantino la meccanica è una piccola parte', () => {
    const volantino = [...conMeccanica(8, 10, { etichettaMeccanica: '2 pezzi' }), ...conMeccanica(100, 100, { sconto: 30 }, 9)];
    expect(formaDellaPagina(volantino, AUTUNNO)).toBe('coppia');
  });

  it.each([
    ['2026-12-14', '2026-12-28', 'festa'], // Natale
    ['2026-12-29', '2027-01-06', 'festa'], // Capodanno
    ['2027-03-18', '2027-03-27', 'festa'], // fino al sabato santo del 2027
    ['2026-11-30', '2026-12-13', 'grande'],
    ['2027-01-01', '2027-01-10', 'grande'],
    ['2027-03-28', '2027-04-10', 'grande'], // comincia a Pasqua
    ['2026-11-15', '2027-01-15', 'grande'], // due mesi: non è della festa
  ])('dal %s al %s senza una meccanica: %s', (dal, al, attesa) => {
    expect(formaDellaPagina([inPagina('a', [2])], { dal, al })).toBe(attesa);
  });

  it('una meccanica che prevale vince sul calendario', () => {
    expect(formaDellaPagina(conMeccanica(10, 10, { sottocosto: true }), { dal: '2026-12-14', al: '2026-12-28' })).toBe('sottocosto');
  });
});
