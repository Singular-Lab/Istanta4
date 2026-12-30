import { describe, expect, it } from 'vitest';
import type { RigaReferenza } from '../../../utils/referenzaStampata';
import { controlliDelKit } from '../controlliDelKit';
import type { FonteOfferte } from '../offerteWeb';
import { boxPasta, campo, leggi, PASTA, riga } from './righeFinte';

const semaforo = (righe: RigaReferenza[], dati: Partial<FonteOfferte> = {}) =>
  controlliDelKit({ ...leggi(righe, dati), conPdf: true, altraGdo: false });

/** Il box della pasta con questi prezzi stampati. */
const conPrezzi = (prezzo: string, barrato: string, sconto?: string, dati: Partial<RigaReferenza> = {}) => boxPasta('a', {
  compiled_fields: [
    campo('descrizione', PASTA), campo('prezzo', prezzo), campo('campo_offerta', barrato, 'PREZ_barrato'),
    ...(sconto ? [campo('sconto_norm', sconto, 'SCONTO_Normale')] : []),
  ],
  ...dati,
});

const VERDE = { colore: 'verde' };
const giallo = (tipo: string, esempi = ['Pasta di prova (pagina 1)']) => ({ colore: 'giallo', segnali: [{ tipo, quanti: 1, esempi }] });

describe('controlliDelKit: impedimenti', () => {
  it('senza offerte, senza PDF o con un\'altra GDO e\' rosso, con tutti i motivi', () => {
    const letto = leggi([boxPasta('a')]);
    expect(controlliDelKit({ ...leggi([]), conPdf: true, altraGdo: false })).toEqual({ colore: 'rosso', impedimenti: ['nessun-box'] });
    expect(controlliDelKit({ ...letto, conPdf: false, altraGdo: false })).toEqual({ colore: 'rosso', impedimenti: ['nessun-pdf'] });
    expect(controlliDelKit({ ...letto, conPdf: false, altraGdo: true })).toEqual({ colore: 'rosso', impedimenti: ['nessun-pdf', 'altra-gdo'] });
  });
});

describe('controlliDelKit: segnali', () => {
  it('un volantino a posto e\' verde, anche con un box che sborda', () => {
    expect(semaforo([conPrezzi('1,50', '€ 2,00', '25%'), boxPasta('b', { pag: 2, x: 180, y: 260 })])).toEqual(VERDE);
  });

  it('raggruppa per tipo, conta i box e ne nomina alcuni', () => {
    expect(semaforo([
      boxPasta('a', { foto: [] }), boxPasta('b', { pag: 2, foto: [] }),
      boxPasta('c', { pag: 3, h: null }),
      boxPasta('d', { pag: 4, compiled_fields: [campo('prezzo', '0,00')] }),
    ])).toEqual({
      colore: 'giallo',
      segnali: [
        { tipo: 'prezzo-illeggibile', quanti: 1, esempi: ['Prodotto in offerta (pagina 4)'] },
        { tipo: 'riquadro-assente', quanti: 1, esempi: ['Pasta di prova (pagina 3)'] },
        { tipo: 'foto-mancante', quanti: 2, esempi: ['Pasta di prova (pagina 1)', 'Pasta di prova (pagina 2)'] },
      ],
    });
  });

  it('di molte offerte ne nomina cinque', () => {
    const box = Array.from({ length: 7 }, (_, indice) => boxPasta(String(indice), { pag: indice + 1, foto: [] }));
    expect(semaforo(box, { pagine: 7 })).toMatchObject({ segnali: [{ quanti: 7, esempi: { length: 5 } }] });
  });

  it('un box fuori dal PDF si segnala anche se non diventa un\'offerta', () => {
    expect(semaforo([boxPasta('a'), riga('b', { pag: 9 })])).toEqual(giallo('riquadro-assente', ['Prodotto in offerta']));
  });

  it('una testata senza prodotto non ha una foto mancante', () => {
    expect(semaforo([boxPasta('a'), riga('b', { y: 100, foto: [] })])).toEqual(VERDE);
  });

  it('barrato non maggiore del prezzo', () => {
    expect(semaforo([conPrezzi('2,00', '€ 2,00')])).toEqual(giallo('barrato-non-maggiore'));
    expect(semaforo([conPrezzi('1,99', '€ 2,00')])).toEqual(VERDE);
  });

  it('sconto stampato diverso dal calcolato oltre un punto', () => {
    expect(semaforo([conPrezzi('1,50', '€ 2,00', '30%')])).toEqual(giallo('sconto-diverso'));
    expect(semaforo([conPrezzi('1,50', '€ 2,00', '24%')])).toEqual(VERDE);
  });

  it.each([
    ['N x M', { meccanica: 'NM_MM' }, {}],
    ['meccanica incerta della libreria', {}, { agenzia: { meccanicaIncerta: () => ({ etichetta: null }) } }],
    ['punti', { meccanica: 'PUNTI_TP' }, {}],
    ['50 al 50', { meccanica: '50al50Norm' }, {}],
    ['prodotti a prezzi diversi', { group_elements: [{ codice_referenza: 'ALTRO', prezzo: '9,00' }] }, {}],
  ])('%s: barrato e sconto non si confrontano', (_caso, dati, fonte) => {
    expect(semaforo([conPrezzi('2,00', '€ 1,50', '30%', dati)], fonte)).toEqual(VERDE);
  });

  it('con due sconti stampati non si sa quale confrontare', () => {
    const box = conPrezzi('1,50', '€ 2,00', '10%');
    expect(semaforo([{ ...box, compiled_fields: [...box.compiled_fields as object[], campo('sconto_fid', '40%', 'SCONTO_Fidelity')] }])).toEqual(VERDE);
  });

  it.each([
    ['4006381333930', giallo('ean-errato')],
    ['4006381333931_4006381333930', giallo('ean-errato')],
    ['96385075', giallo('ean-errato')],
    ['4006381333931', VERDE],
    ['96385074', VERDE],
    ['2000000000001', VERDE],
    ['12345', VERDE],
    ['', VERDE],
  ])('EAN "%s"', (ean, atteso) => {
    expect(semaforo([boxPasta('a', { data_fields: { codice_referenza: 'C', ean_referenza: ean } })])).toEqual(atteso);
  });
});
