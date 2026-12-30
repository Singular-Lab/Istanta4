import { describe, expect, it } from 'vitest';
import { leggiCapitoli } from '../capitoli';
import { disegno, foto, interna, pagina, scritta, testo } from './finti';

/** Il logo ha un carattere suo: nessuna lettera in comune con le testate. */
const LOGO = scritta('LOGO', [400, 20, 15, 30], '#cc0000').map((lettera, i) => ({ ...lettera, tratti: 25, segno: `25.${i}` }));
const COPERTINA = pagina(LOGO);
const FASCIA = (colore: string) => disegno([0, 0, 500, 80], { colore });
const FORNO = scritta('FORNO', [30, 20, 20, 30]);
const PESCE = scritta('PESCE', [30, 20, 20, 30]);

const pagine = (capitoli: ReturnType<typeof leggiCapitoli>) => capitoli.map(capitolo => capitolo.pagine);

/** Una scritta con lettere vere: ognuna ha i suoi tratti, ma il 6 e il 9 ne hanno quanti l'altro. */
const parola = (lettere: string, lati: Parameters<typeof scritta>[1]) => scritta(lettere, lati).map((lettera, i) => {
  const tratti = 10 + ('9' === lettere[i] ? '6' : lettere[i]).charCodeAt(0) % 40;
  return { ...lettera, tratti, segno: `${tratti}.${lettere[i]}` };
});

/** Un volantino con una testata per pagina, dalla pagina 2. */
const conTestate = (testate: string[]) => leggiCapitoli(testate.map((testata, i) => interna(i + 2, parola(testata, [30, 20, 14, 30]))), COPERTINA);

describe('capitoli del volantino', () => {
  it('una testata apre un capitolo, una pagina senza lo continua, le stesse testate si uniscono', () => {
    const capitoli = leggiCapitoli([
      interna(2, [FASCIA('#884400'), ...FORNO, ...LOGO]), interna(3, [...LOGO]), interna(4, [FASCIA('#0066aa'), ...PESCE, ...LOGO]),
      interna(5, [...LOGO]), interna(6, [FASCIA('#884400'), ...FORNO, ...LOGO]),
    ], COPERTINA);
    expect(pagine(capitoli)).toEqual([[2, 3, 6], [4, 5]]);
    expect(capitoli[0]).toMatchObject({ tinta: '#884400', testata: { pagina: 2, elementi: [1, 2, 3, 4, 5], colore: '#ffffff' } });
    expect(capitoli[1]).toMatchObject({ tinta: '#0066aa', testata: { pagina: 4 } });
  });

  it('riconosce la stessa testata spostata dall\'altro lato', () => {
    const adestra = scritta('FORNO', [370, 20, 20, 30]);
    expect(pagine(leggiCapitoli([interna(2, FORNO), interna(3, PESCE), interna(4, adestra), interna(5, [])]))).toEqual([[2, 4, 5], [3]]);
  });

  it('le pagine senza offerte non contano, e l\'ordine è quello dei numeri', () => {
    expect(pagine(leggiCapitoli([interna(5, PESCE), interna(3, FORNO, []), interna(2, FORNO), interna(4, [])]))).toEqual([[2, 4], [5]]);
    expect(leggiCapitoli([])).toEqual([]);
  });

  it('prima di ogni testata il capitolo non ne ha una', () => {
    const capitoli = leggiCapitoli([interna(2, LOGO), interna(3, [...LOGO, ...FORNO]), interna(4, LOGO)], COPERTINA);
    expect(pagine(capitoli)).toEqual([[2], [3, 4]]);
    expect(capitoli[0].testata).toBeNull();
  });

  it('il nome del reparto è la scritta di un colore vicina a un lato, non lo slogan o il bollino', () => {
    const slogan = scritta('CONVENIENZA', [150, 15, 15, 40]);
    const bollino = scritta('MARCA', [440, 15, 8, 60]).map((lettera, i) => ({ ...lettera, colore: `#${i}0${i}0ff` }));
    const [capitolo] = leggiCapitoli([interna(2, [...slogan, ...bollino, ...FORNO]), interna(3, []), interna(4, [])]);
    expect(capitolo.testata?.segni).toEqual(['20.F', '20.O', '20.R', '20.N', 'riga..0>1>2>3>1']);
  });

  it('date, prezzi, scritte nei box e disegni troppo semplici non sono una testata', () => {
    const data = testo([30, 20, 200, 20], { cifre: true });
    const nelBox = scritta('SALDI', [30, 60, 20, 30]);
    const [capitolo] = leggiCapitoli([
      interna(2, [data, ...nelBox, ...scritta('OK', [300, 20, 20, 30])], [[20, 50, 300, 300]]), interna(3, []), interna(4, []),
    ]);
    expect(capitolo).toEqual({ pagine: [2, 3, 4], testata: null, tinta: null });
  });

  it('una riga con una data si scarta intera, e una decorazione di cento pezzi non è una scritta', () => {
    const riga = [...scritta('VALIDO', [30, 20, 14, 30]), testo([140, 20, 60, 30], { cifre: true }), ...scritta('MARZO', [205, 20, 14, 30])];
    const neve = Array.from({ length: 100 }, (_, i) => disegno([20 + i * 4, 20, 4, 30], { tratti: 20, segno: `20.neve${i}` }));
    expect(leggiCapitoli([interna(2, riga), interna(3, neve)])).toEqual([{ pagine: [2, 3], testata: null, tinta: null }]);
  });

  it('funziona con numeri di elementi a salti', () => {
    const elementi = pagina([FASCIA('#884400'), ...FORNO, ...LOGO], posto => posto * 9 + 4);
    const [capitolo] = leggiCapitoli([{ ...interna(2, []), elementi }, interna(3, LOGO), interna(4, LOGO), interna(5, LOGO)], COPERTINA);
    expect(capitolo).toMatchObject({ tinta: '#884400', testata: { elementi: [13, 22, 31, 40, 49] } });
  });
});

describe('numeri nelle testate', () => {
  const senzaSegno = { segno: null, tratti: 4 };

  it.each([
    ['una cifra diversa', scritta('SCONTI40%', [30, 20, 14, 30]), scritta('SCONTI50%', [30, 20, 14, 30])],
    ['una cifra in più', scritta('SCONTI10%', [30, 20, 14, 30]), scritta('SCONTI100%', [30, 20, 14, 30])],
    ['le stesse cifre in un altro ordine', scritta('SCONTI15%', [30, 20, 14, 30]), scritta('SCONTI51%', [30, 20, 14, 30])],
    ['cifre troppo semplici per un segno',
      [...scritta('SCONTI', [30, 20, 14, 30]), disegno([140, 20, 6, 30], senzaSegno)], [...scritta('SCONTI', [30, 20, 14, 30]), disegno([140, 20, 20, 30], senzaSegno)]],
  ])('%s: sono due capitoli', (_, una, altra) => {
    expect(pagine(leggiCapitoli([interna(2, una), interna(3, altra), interna(4, una)]))).toEqual([[2, 4], [3]]);
  });

  it('la testata è quella della sua pagina, anche in un volantino di due, quattro o dieci', () => {
    const due = conTestate(['SCONTI40%', 'SCONTI50%']);
    expect(pagine(due)).toEqual([[2], [3]]);
    expect(due.map(({ testata }) => testata?.pagina)).toEqual([2, 3]);
    expect(pagine(conTestate(['PESCHERIA', 'SCONTI40%', 'SCONTI50%', 'SCONTI40%']))).toEqual([[2], [3, 5], [4]]);
    for (const [una, altra] of [['SCONTI40%', 'SCONTI50%'], ['SCONTI60%', 'SCONTI90%']]) {
      expect(pagine(conTestate(Array.from({ length: 10 }, (_, i) => i % 2 ? altra : una)))).toEqual([[2, 4, 6, 8, 10], [3, 5, 7, 9, 11]]);
    }
  });
});

describe('insegna e testate', () => {
  const senzaTestata = (capitoli: ReturnType<typeof leggiCapitoli>) => capitoli.every(({ testata }) => testata === null);

  it('in un volantino corto una testata che si ripete resta una testata', () => {
    const tre = conTestate(['ORTOFRUTTA', 'ORTOFRUTTA', 'ORTOFRUTTA', 'MACELLERIA']);
    expect(pagine(tre)).toEqual([[2, 3, 4], [5]]);
    expect(senzaTestata(tre)).toBe(false);
    for (const parole of [['ORTOFRUTTA'], ['ORTOFRUTTA', 'ORTOFRUTTA']]) {
      const [capitolo, ...altri] = conTestate(parole);
      expect(altri).toEqual([]);
      expect(capitolo.testata?.elementi).toHaveLength(10);
    }
  });

  it('l\'insegna della copertina non è una testata, nemmeno in una pagina sola, più piccola o capovolta', () => {
    const [x, y] = [30, 20];
    const piccola = LOGO.map((lettera, i) => ({ ...lettera, ...disegno([x + i * 9.5, y, 7.5, 15], { tratti: 25, segno: `25.piccola${i}` }) }));
    const capovolta = LOGO.map((lettera, i) => ({ ...lettera, ...disegno([x + (3 - i) * 19, y, 15, 30], { tratti: 25, segno: `25.capovolta${i}` }) }));
    for (const logo of [LOGO, piccola, capovolta]) expect(senzaTestata(leggiCapitoli([interna(2, logo)], COPERTINA))).toBe(true);
  });

  it('il nome di un reparto resta una testata anche se si ripete quasi ovunque', () => {
    const nove = conTestate(Array.from({ length: 9 }, (_, i) => i === 4 ? 'BEVANDE' : 'ORTOFRUTTA'));
    expect(pagine(nove)).toEqual([[2, 3, 4, 5, 7, 8, 9, 10], [6]]);
    expect(senzaTestata(nove)).toBe(false);
  });

  it('una testata che sta anche in cima alla copertina resta una testata, con o senza un\'insegna', () => {
    // La stessa scritta, una volta e mezza più grande
    const inCopertina = parola('SCONTI50%', [30, 20, 14, 30]).map((lettera, i) => ({ ...lettera, ...disegno([30 + i * 27, 10, 21, 45], { tratti: lettera.tratti, segno: `${lettera.tratti}.grande${i}` }) }));
    const testate = ['SCONTI50%', 'SCONTI40%', 'ORTOFRUTTA', 'SCONTI50%'];
    const interne = (altro: typeof LOGO) => testate.map((testata, i) => interna(i + 2, [...parola(testata, [30, 20, 14, 30]), ...altro]));
    for (const logo of [[], LOGO]) {
      const capitoli = leggiCapitoli(interne(logo), pagina([...inCopertina, ...logo]));
      expect(pagine(capitoli)).toEqual([[2, 5], [3], [4]]);
      expect(capitoli.map(({ testata }) => testata?.elementi.length)).toEqual([9, 9, 10]);
    }
  });

  it('un\'insegna in mezzo a una frase non le lascia un buco', () => {
    const logo = LOGO.map((lettera, i) => ({ ...lettera, ...disegno([140 + i * 19, 20, 15, 30], { tratti: 25, segno: `25.${i}` }) }));
    const frase = [...scritta('NELLA', [30, 20, 18, 30]), ...logo, ...scritta('TROVI', [218, 20, 18, 30])];
    expect(leggiCapitoli([interna(2, frase)], COPERTINA)[0].testata?.elementi).toHaveLength(14);
  });

  it('una lettera uguale a una dell\'insegna, o che si ripete altrove, non sparisce dalla testata', () => {
    // Due pagine vere: "Buon Natale" e "Natale dai sapori che uniscono di", con la "o" del logo e la "a" di tutte le altre testate
    const logo = LOGO.map((lettera, i) => i % 2 ? { ...lettera, ...parola('o', [0, 0, 1, 1])[0], riquadro: lettera.riquadro } : lettera);
    const capitoli = leggiCapitoli([
      interna(7, [...parola('Natale', [48, 14, 11, 16]), ...parola('daisaporicheunisconodi', [48, 36, 11, 16]), ...logo]),
      interna(22, [...parola('BuonNatale', [48, 28, 11, 20]), ...logo]),
      ...Array.from({ length: 10 }, (_, i) => interna(30 + i, [...parola(i % 2 ? 'lapasta' : 'macelleria', [48, 28, 11, 20]), ...logo])),
    ], pagina(logo));
    expect(capitoli.map(({ testata }) => testata?.elementi.length)).toEqual([28, 10, 10, 7]);
    expect(pagine(capitoli).slice(0, 2)).toEqual([[7], [22]]);
    expect(capitoli[1].testata?.segni).toContain(logo[1].segno);
  });
});

describe('testata su più righe', () => {
  /** La fascia in cui la testata comincia finisce a 112 punti, il posto in cui può arrivare a 168. */
  const PRIMA = parola('UNFARELE', [300, 20, 18, 60]);
  const SECONDA = parola('CHECHE', [336, 88, 18, 60]);
  const elementi = (sotto: ReturnType<typeof scritta>, box?: Parameters<typeof interna>[2]) =>
    leggiCapitoli([interna(6, [...PRIMA, ...sotto], box)])[0].testata?.elementi.length;

  it('prende le righe sotto, anche oltre la fascia in cui comincia', () => {
    const terza = parola('svegliarsi', [330, 152, 10, 12]);
    expect(elementi([...SECONDA, ...terza])).toBe(24);
  });

  it('non prende una riga di un altro colore, una data, un box, un testo lungo o ciò che sta più in basso', () => {
    expect(elementi(SECONDA.map(lettera => ({ ...lettera, colore: '#fccd46' })))).toBe(8);
    expect(elementi([...parola('dal', [336, 88, 18, 60]), testo([402, 88, 40, 60], { colore: '#ffffff', cifre: true })])).toBe(8);
    expect(elementi(SECONDA, [[320, 85, 160, 200]])).toBe(8);
    expect(elementi(scritta('testo'.repeat(13), [100, 88, 2, 26]))).toBe(8);
    expect(elementi(parola('CHECHE', [336, 120, 18, 60]))).toBe(8);
  });
});

describe('scritte che non sono testate', () => {
  const ROSSO = disegno([0, 0, 500, 700], { colore: '#6f131d' });
  const fantasma = (colore: string) => parola('PIEDESTRO', [260, 5, 22, 90]).map(lettera => ({ ...lettera, colore }));
  const NOME = parola('UNFARELE', [300, 20, 18, 60]);

  it('una scritta del colore del fondo è un motivo: la pagina continua il capitolo di prima', () => {
    const capitoli = leggiCapitoli([interna(6, [ROSSO, ...NOME]), interna(7, [ROSSO, ...fantasma('#7f272a')])]);
    expect(capitoli).toMatchObject([{ pagine: [6, 7], testata: { pagina: 6, colore: '#ffffff' }, tinta: '#6f131d' }]);
  });

  it('tono su tono si legge se cambia la tinta, se il fondo è una foto o se in mezzo c\'è un altro fondo', () => {
    const testataSu = (sotto: ReturnType<typeof scritta>, colore: string) => leggiCapitoli([interna(7, [...sotto, ...fantasma(colore)])])[0].testata;
    expect(testataSu([disegno([0, 0, 500, 700], { colore: '#f46b78' })], '#33bbb4')).not.toBeNull();
    expect(testataSu([foto([0, 0, 500, 700], '#6f131d')], '#7f272a')).not.toBeNull();
    const bianco = disegno([0, 0, 500, 100]);
    expect(testataSu([ROSSO, bianco], '#7f272a')).not.toBeNull();
    expect(testataSu([bianco, ROSSO], '#7f272a')).toBeNull();
  });

  it('un motivo più grande non copre la testata vera della pagina', () => {
    expect(leggiCapitoli([interna(7, [ROSSO, ...fantasma('#7f272a'), ...parola('VINI', [20, 20, 12, 20])])])[0].testata?.elementi).toEqual([10, 11, 12, 13]);
  });

  it('un testo disegnato una riga per volta non è un nome, anche se ha pochi pezzi', () => {
    const righe = Array.from({ length: 5 }, (_, i) => disegno([20, 20 + i * 16, 400, 12], { tratti: 2000, segno: `2000.${i}` }));
    expect(leggiCapitoli([interna(6, [ROSSO, ...NOME]), interna(7, [ROSSO, ...righe])])).toMatchObject([{ pagine: [6, 7] }]);
  });
});

describe('quanto costa', () => {
  it('quaranta pagine piene di decorazioni tutte uguali non fermano il processo', () => {
    // Senza un tetto alle prove qui servivano più di venti secondi: il limite è largo per non dipendere dalla macchina
    const stelle = (n: number, x: number) => Array.from({ length: n }, (_, i) =>
      disegno([x + (i % 15) * 4 + (i * 3) % 5 * 0.4, 10 + Math.floor(i / 15) * 5, 3.5, 3.5], { tratti: 90 + i % 2, segno: `${90 + i % 2}.${i % 6}` }));
    const stacco = Array.from({ length: 6 }, () => foto([480, 680, 5, 5]));
    const righe = (n: number) => Array.from({ length: 6 }, (_, i) => [...stacco, ...stelle(n, 5 + i * 80)]).reduce((tutte, riga) => tutte.concat(riga), []);
    const volantino = Array.from({ length: 40 }, (_, i) => interna(i + 2, righe(60)));
    const inizio = Date.now();
    leggiCapitoli(volantino, pagina(righe(30)));
    leggiCapitoli(volantino, pagina(righe(60)));
    expect(Date.now() - inizio).toBeLessThan(3000);
  });
});

describe('tinta di un capitolo', () => {
  const tinta = (disegni: ReturnType<typeof scritta>) => leggiCapitoli([interna(2, disegni), interna(3, []), interna(4, [])])[0].tinta;
  const sfondo = (colore: string) => disegno([0, 80, 500, 620], { colore });
  const verde = scritta('FORNO', [30, 20, 20, 30], '#117733');

  it('se dietro la testata è bianco, è quella della pagina', () => {
    expect(tinta([disegno([0, 0, 500, 700]), sfondo('#f57a14'), ...verde])).toBe('#f57a14');
  });

  it('un fondo coperto da un altro non si vede', () => {
    expect(tinta([sfondo('#ee1a97'), sfondo('#572789'), disegno([0, 0, 500, 80]), ...verde])).toBe('#572789');
  });

  it('se è tutto bianco o i fondi sono piccoli, non c\'è', () => {
    expect(tinta([disegno([0, 0, 500, 700]), ...verde])).toBeNull();
    expect(tinta([disegno([0, 600, 500, 100], { colore: '#f57a14' }), ...verde])).toBeNull();
  });

  it('di una testata di molti colori vale solo quello dietro di lei', () => {
    const mista = scritta('FORNO', [30, 20, 20, 30]).map((lettera, i) => ({ ...lettera, colore: ['#cc0022', '#117733', '#0055aa', '#884400', '#572789'][i] }));
    expect(tinta([disegno([0, 0, 500, 80]), sfondo('#f57a14'), ...mista])).toBeNull();
    expect(tinta([FASCIA('#ffcc00'), sfondo('#f57a14'), ...mista])).toBe('#ffcc00');
  });
});
