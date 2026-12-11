import { describe, expect, it } from 'vitest';
import type { BoxInsight, RepartoInsight } from '../../../lib/insightVolantino/tipi';
import { boxDelKit } from './analisiKit';
import { boxInsight, chiaveMarca, sezioniInsight, type OpzioniInsight } from './insightVolantino';
import { opzioniDellAgenzia } from './insightAgenzia';
import { regoleLinee } from './lineeDistributore';
import { leggiReferenza, type RigaReferenza } from './referenzaStampata';
import { risolutoreReparti } from './repartiGdo';
import { menaboConadCno } from '../agenzia_lib/conadcno/ruoli-menabo';

// Le sezioni nuove degli insight del volantino (spec insight-volantino): uguali per ogni GDO e per
// i kit di Istanta e dello storico, perche' vengono dalla lettura generica delle referenze.

const campo = (labelName: string, content: string, paragraphName = '') => ({ labelName, paragraphName, content });

/** Una riga di referenze: pagina 100×100 salvo indicazione, x relativa alla pagina. */
const riga = (id: string, dati: Partial<RigaReferenza> = {}): RigaReferenza => ({
  id,
  compiled_fields: [],
  data_fields: {},
  foto: [],
  meccanica: '',
  codice_box: id,
  group_elements: [],
  pag: 1,
  x: 0,
  y: 0,
  w: 10,
  h: 100,
  w_page: 100,
  h_page: 100,
  ...dati,
});

const SENZA_GEOMETRIA = { x: null, y: null, w: null, h: null } as const;

const boxDi = (righe: RigaReferenza[], storico = false) => boxDelKit(righe.map(voce => leggiReferenza(voce, { storico })));

const opzioni = (altre: Partial<OpzioniInsight> = {}): OpzioniInsight => ({
  totalePagine: 0,
  anagraficaReparti: [],
  marcheDistributore: [],
  urlFoto: guid => `/foto/${guid}`,
  ...altre,
});

const perId = (box: readonly BoxInsight[]) => new Map(box.map(singolo => [singolo.id, singolo]));

/** Il reparto mappato dalla config, per id referenza. */
const repartiConfigurati = (reparti: Record<string, RepartoInsight>) => (idReferenza: string) => reparti[idReferenza] ?? null;

const ANAGRAFICA = [
  { codice: '01', descrizione: 'DROGHERIA ALIMENTARE' },
  { codice: '03', descrizione: 'BEVANDE' },
  { codice: '33', descrizione: 'ORTOFRUTTA' },
];

describe('sezioniInsight: sintesi per la Direzione', () => {
  it('sconto medio sui soli box con sconto, quota Fidelity, marche distinte e copertura dei dati', () => {
    // Kit di Istanta su pagine 200×300: prezzi nei data_fields, meccanica nella colonna
    const pagina = { w_page: 200, h_page: 300 };
    const box = boxDi([
      riga('r1', {
        ...pagina, pag: 1, w: 100, h: 150, meccanica: 'TP_FID_KgL',
        data_fields: { codice_referenza: 'A1', descrizione_uno: 'Mozzarella', descrizione_due: 'Mulino  Bianco', prezzo: '1,00', prezzo_anziche: '2,00', descrizione_reparto: 'DROGHERIA ALIMENTARE' },
      }),
      riga('r2', {
        ...pagina, pag: 2, w: 100, h: 100,
        data_fields: { codice_referenza: 'A2', descrizione_uno: 'Biscotti', descrizione_due: 'mulino bianco', prezzo: 3, prezzo_anziche: 4, reparto: '1' },
      }),
      riga('r3', { ...pagina, ...SENZA_GEOMETRIA, pag: 2, data_fields: { codice_referenza: 'A3', descrizione_uno: 'Acqua', prezzo: 0.5 } }),
    ]);

    const { sintesi } = sezioniInsight(box, opzioni({ totalePagine: 4 }));

    expect(sintesi).toEqual({
      referenze: 3,
      box: 3,
      pagine: 4,
      scontoMedio: 37.5,
      boxConSconto: 2,
      quotaFidelity: 33.3,
      sottocosto: 0,
      // "Mulino Bianco" e "mulino bianco" sono la stessa marca
      marche: 1,
      copertura: { prezzo: 100, marca: 66.7, reparto: 66.7, geometria: 66.7 },
    });
  });

  it('volantino senza referenze: sezioni vuote, nessuno sconto medio e quote a zero', () => {
    const sezioni = sezioniInsight([], opzioni({ totalePagine: 0, marcheDistributore: ['insegna'] }));

    expect(sezioni.box).toEqual([]);
    expect(sezioni.sintesi).toMatchObject({ referenze: 0, box: 0, pagine: 0, scontoMedio: null, quotaFidelity: 0, marche: 0 });
    expect(sezioni.sintesi.copertura).toEqual({ prezzo: 0, marca: 0, reparto: 0, geometria: 0 });
    expect(sezioni.prezziSconti.fasce.map(fascia => fascia.box)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(sezioni.marche).toEqual({ elenco: [], quotaDistributore: { quotaSpazio: 0, quotaBox: 0 } });
    expect(sezioni.spazio.perPagina).toEqual([]);
  });

  it('con le pagine del PDF ma senza box ogni pagina ha densita\' a zero', () => {
    const sezioni = sezioniInsight([], opzioni({ totalePagine: 2 }));

    expect(sezioni.spazio.perPagina).toEqual([
      { pagina: 1, box: 0, spazioOccupato: 0 },
      { pagina: 2, box: 0, spazioOccupato: 0 },
    ]);
  });
});

describe('sezioniInsight: prezzi e sconti', () => {
  const sconti = [5, 10, 19.5, 35, 50, 70.5];
  const righe = [
    ...sconti.map((sconto, indice) => riga(`s${indice}`, { x: indice * 10, h: 10, data_fields: { descrizione_uno: `Prodotto ${indice}`, prezzo: 1, sconto_effettivo: sconto } })),
    riga('senzaSconto', { x: 60, h: 10, data_fields: { descrizione_uno: 'Pane', prezzo: 2, prezzo_offerta_kgl: '5,00' } }),
    riga('sottocosto', { x: 70, h: 10, data_fields: { descrizione_uno: 'Olio', prezzo: 0.99, sottocosto: true } }),
  ];

  it('fasce di sconto con il limite inferiore incluso e l\'ultima aperta', () => {
    const { prezziSconti } = sezioniInsight(boxDi(righe), opzioni());

    expect(prezziSconti.fasce).toEqual([
      { da: 0, a: 10, box: 1 },
      { da: 10, a: 20, box: 2 },
      { da: 20, a: 30, box: 0 },
      { da: 30, a: 40, box: 1 },
      { da: 40, a: 50, box: 0 },
      { da: 50, a: null, box: 2 },
    ]);
  });

  it('sconto medio per meccanica, sottocosto e prezzo al kg', () => {
    const { prezziSconti } = sezioniInsight(boxDi(righe), opzioni());

    expect(prezziSconti.perMeccanica).toEqual([
      { chiave: 'sconto', etichetta: 'Sconto in %', box: 6, scontoMedio: 31.7 },
      { chiave: 'prezzo', etichetta: 'Prezzo senza sconto', box: 1, scontoMedio: null },
      { chiave: 'sottocosto', etichetta: 'Sottocosto', box: 1, scontoMedio: null },
    ]);
    expect(prezziSconti.sottocosto).toEqual(['sottocosto']);
    expect(prezziSconti.conPrezzoAlKg).toBe(1);
    // Nessun reparto: un solo gruppo, quello dei box senza reparto
    expect(prezziSconti.perReparto).toEqual([{ chiave: '', etichetta: 'Reparto non indicato', box: 8, scontoMedio: 31.7 }]);
  });
});

describe('sezioniInsight: uso dello spazio', () => {
  // Pagine 100×100: un box alto quanto la pagina e largo w occupa w% della pagina
  const righe = [
    riga('s1', { pag: 1, x: 0, w: 30, meccanica: 'TP_FID', data_fields: { descrizione_uno: 'Pasta', descrizione_due: 'Alfa' } }),
    riga('s2', { pag: 1, x: 30, w: 20, data_fields: { descrizione_uno: 'Acqua', descrizione_due: 'Beta', prezzo: 1, prezzo_anziche: 2 } }),
    riga('s3', { pag: 3, x: 0, w: 10, data_fields: { descrizione_uno: 'Sugo', descrizione_due: 'Alfa', prezzo: 1 } }),
    riga('s4', { ...SENZA_GEOMETRIA, pag: 3, data_fields: { descrizione_uno: 'Sale', prezzo: 1 } }),
  ];
  const reparti = repartiConfigurati({
    s1: { codice: '01', descrizione: 'DROGHERIA ALIMENTARE' },
    s2: { codice: '03', descrizione: 'BEVANDE' },
    s3: { codice: '01', descrizione: 'DROGHERIA ALIMENTARE' },
  });

  it('quota di referenze accanto a quota di spazio per reparto, meccanica e marca', () => {
    const { spazio } = sezioniInsight(boxDi(righe), opzioni({ totalePagine: 3, repartoConfigurato: reparti }));

    expect(spazio.perReparto).toEqual([
      { chiave: '01', etichetta: 'Drogheria alimentare', referenze: 2, spazio: 40, quotaReferenze: 50, quotaSpazio: 66.7 },
      { chiave: '03', etichetta: 'Bevande', referenze: 1, spazio: 20, quotaReferenze: 25, quotaSpazio: 33.3 },
      { chiave: '', etichetta: 'Reparto non indicato', referenze: 1, spazio: 0, quotaReferenze: 25, quotaSpazio: 0 },
    ]);
    expect(spazio.perMeccanica).toEqual([
      { chiave: 'fidelity', etichetta: 'Prezzo Fidelity', referenze: 1, spazio: 30, quotaReferenze: 25, quotaSpazio: 50 },
      { chiave: 'sconto', etichetta: 'Sconto in %', referenze: 1, spazio: 20, quotaReferenze: 25, quotaSpazio: 33.3 },
      { chiave: 'prezzo', etichetta: 'Prezzo senza sconto', referenze: 2, spazio: 10, quotaReferenze: 50, quotaSpazio: 16.7 },
    ]);
    expect(spazio.perMarca).toEqual([
      { chiave: 'ALFA', etichetta: 'Alfa', referenze: 2, spazio: 40, quotaReferenze: 50, quotaSpazio: 66.7 },
      { chiave: 'BETA', etichetta: 'Beta', referenze: 1, spazio: 20, quotaReferenze: 25, quotaSpazio: 33.3 },
      { chiave: '', etichetta: 'Marca non indicata', referenze: 1, spazio: 0, quotaReferenze: 25, quotaSpazio: 0 },
    ]);
  });

  it('densita\' di ogni pagina, anche di quelle senza box; il box senza posizione conta ma non occupa spazio', () => {
    const { spazio } = sezioniInsight(boxDi(righe), opzioni({ totalePagine: 3, repartoConfigurato: reparti }));

    expect(spazio.perPagina).toEqual([
      { pagina: 1, box: 2, spazioOccupato: 50 },
      { pagina: 2, box: 0, spazioOccupato: 0 },
      { pagina: 3, box: 2, spazioOccupato: 10 },
    ]);
  });
});

describe('sezioniInsight: marche', () => {
  const righe = [
    riga('m1', { x: 0, w: 30, data_fields: { descrizione_uno: 'Latte', descrizione_due: 'Granarolo', prezzo: 1, sconto_effettivo: 20 } }),
    riga('m2', { x: 30, w: 10, data_fields: { descrizione_uno: 'Pasta', descrizione_due: 'Insegna', prezzo: 1, sconto_effettivo: 10 } }),
    // Tutto maiuscolo nei dati: la lettura lo riporta a "Insegna", la stessa marca
    riga('m3', { x: 40, w: 10, data_fields: { descrizione_uno: 'Riso', descrizione_due: 'INSEGNA', prezzo: 1 } }),
    riga('m4', { x: 50, w: 5, data_fields: { descrizione_uno: 'Mele', descrizione_due: 'Insegna Bio', prezzo: 1 } }),
    riga('m5', { x: 55, w: 10, data_fields: { descrizione_uno: 'Pane', prezzo: 1 } }),
  ];

  it('ordinate per spazio, con le marche del distributore riconosciute dal nome senza maiuscole', () => {
    const { marche, sintesi } = sezioniInsight(boxDi(righe), opzioni({ marcheDistributore: ['insegna'] }));

    expect(marche.elenco).toEqual([
      { chiave: 'GRANAROLO', nome: 'Granarolo', box: 1, referenze: 1, quotaSpazio: 46.2, scontoMedio: 20, distributore: false },
      { chiave: 'INSEGNA', nome: 'Insegna', box: 2, referenze: 2, quotaSpazio: 30.8, scontoMedio: 10, distributore: true },
      { chiave: 'INSEGNA BIO', nome: 'Insegna Bio', box: 1, referenze: 1, quotaSpazio: 7.7, scontoMedio: null, distributore: true },
    ]);
    // 25 su 65 di spazio, 3 box su 5 (anche quello senza marca conta nel totale)
    expect(marche.quotaDistributore).toEqual({ quotaSpazio: 38.5, quotaBox: 60 });
    expect(sintesi.marche).toBe(3);
  });

  it('senza marche del distributore nella config la quota non si calcola', () => {
    const conVuote = sezioniInsight(boxDi(righe), opzioni({ marcheDistributore: ['  ', ''] }));
    const senza = sezioniInsight(boxDi(righe), opzioni());

    expect(senza.marche.quotaDistributore).toBeNull();
    expect(conVuote.marche.quotaDistributore).toBeNull();
    expect(senza.marche.elenco.some(marca => marca.distributore)).toBe(false);
  });

  it('chiave della marca: maiuscole e spazi singoli', () => {
    expect(chiaveMarca('  Mulino   bianco ')).toBe('MULINO BIANCO');
  });
});

describe('niente visibilita\' stimata ne\' zone calde', () => {
  // Per decisione della direzione gli insight non stimano la visibilita' e non hanno mappe di calore
  const pagina = { w_page: 200, h_page: 300 };
  const righe = [
    riga('copertina', { ...pagina, pag: 1, x: 0, y: 0, w: 100, h: 100 }),
    riga('interna', { ...pagina, pag: 5, x: 0, y: 0, w: 100, h: 100 }),
    riga('senzaPosizione', { ...pagina, ...SENZA_GEOMETRIA, pag: 2 }),
  ];

  it('le sezioni non hanno zone calde e nessun box ha la visibilita\'', () => {
    const sezioni = sezioniInsight(boxDi(righe), opzioni({ totalePagine: 8 }));

    expect(Object.keys(sezioni).sort()).toEqual(['box', 'lineeDistributore', 'marche', 'menabo', 'prezziSconti', 'sintesi', 'spazio']);
    expect(sezioni).not.toHaveProperty('zoneCalde');
    expect(sezioni.box).toHaveLength(3);
    for (const singolo of sezioni.box) expect(singolo).not.toHaveProperty('visibilita');
  });

  it('il box senza posizione conta ma non occupa spazio', () => {
    const box = perId(boxInsight(boxDi(righe), opzioni({ totalePagine: 8 })));

    expect(box.get('senzaPosizione')).toMatchObject({ spazio: 0, geometria: null, proporzionePagina: null });
    expect(box.get('copertina')!.spazio).toBe(box.get('interna')!.spazio);
  });
});

describe('boxInsight: il box come lo vede la scheda', () => {
  it('storico: pilota con prezzi stampati, riga compilata a mano nello stesso box, foto, meccanica originale e origine', () => {
    const righe = [
      riga('r1', {
        pag: 2, x: 15, y: 20, w: 63, h: 61.5, w_page: 210, h_page: 287, codice_box: 'B7', foto: ['g1'],
        compiled_fields: [
          campo('prezzo_offerta', '1,69', 'PREZ_FidelityR'),
          campo('campo_offerta', '€ 2,95', 'PREZ_CampoOfferta_barrato'),
          campo('sconto_effettivo_grande', '-42,71%', 'Sconto_SIR_Grande'),
          campo('descrizione', '<DES_descr_nome>Mozzarella</DES_descr_nome><DES_descr_marca>Granarolo</DES_descr_marca><DES_descr_gr>100 g</DES_descr_gr>', 'DES_Descrizione'),
        ],
      }),
      // Compilata a mano: senza posizione, va nel box con lo stesso codice nella stessa pagina
      riga('r1b', { ...SENZA_GEOMETRIA, pag: 2, codice_box: 'B7', foto: ['g2', 'g1'], data_fields: { descrizione_uno: 'Yogurt magro', descrizione_due: 'Alfa' } }),
    ];

    const [box] = boxInsight(boxDi(righe, true), opzioni({
      totalePagine: 4,
      meccanicaOriginale: idReferenza => (idReferenza === 'r1b' ? 'TP_FID_KgL' : null),
      origine: codiceBox => (codiceBox === 'B7' ? 'fuori_listino' : 'listino'),
    }));

    expect(box).toMatchObject({
      id: 'r1',
      codiceBox: 'B7',
      pagina: 2,
      nome: 'Mozzarella',
      marca: 'Granarolo',
      formato: '100 g',
      prezzo: 1.69,
      barrato: 2.95,
      sconto: 42.71,
      meccanica: 'fidelity',
      meccanicaOriginale: 'TP_FID_KgL',
      sottocosto: false,
      prodotti: 2,
      idReferenze: ['r1', 'r1b'],
      foto: ['/foto/g1', '/foto/g2'],
      origine: 'fuori_listino',
    });
    expect(box.chiave).toMatch(/^d-/);
    expect(box.proporzionePagina).toBeCloseTo(210 / 287, 3);
  });

  it('Istanta: la pagina destra della doppia pagina ha la stessa geometria dello storico; nessuna origine', () => {
    const misure = { y: 34, w: 65.3, h: 78.4, w_page: 290, h_page: 320 };
    const [istanta] = boxInsight(boxDi([riga('i1', { ...misure, pag: 3, x: 296.5, data_fields: { codice_referenza: 'B1', descrizione_uno: 'Caffe' } })]), opzioni());
    const [storico] = boxInsight(boxDi([riga('s1', { ...misure, pag: 3, x: 6.5, data_fields: { codice_referenza: 'B1', descrizione_uno: 'Caffe' } })], true), opzioni());

    expect(istanta.geometria).toEqual(storico.geometria);
    expect(istanta.spazio).toBe(storico.spazio);
    expect(istanta.geometria!.x).toBeLessThan(0.1);
    expect(istanta.chiave).toBe('c-B1');
    expect(istanta).not.toHaveProperty('origine');
  });

  it('sottocosto dello storico senza prezzo stampato: il prezzo calcolato da barrato e sconto, segnato come calcolato', () => {
    const box = perId(boxInsight(boxDi([
      riga('s1', {
        compiled_fields: [
          campo('X_campo_offerta', '€ 5,39', 'PREZ_CampoOfferta_barrato'),
          campo('X_sconto_effettivo_grande', '-51,95%', 'Sconto_SIR_Grande'),
          campo('descrizione', '<DES_descr_nome>Olio extra vergine</DES_descr_nome>', 'DES_Descrizione'),
        ],
      }),
      riga('s2', { x: 50, compiled_fields: [campo('prezzo_offerta_EURprima', '€ 1,99', 'PREZ_Sconto_EURprima'), campo('campo_offerta', '€ 2,85', 'PREZ_CampoOfferta_barrato')] }),
    ], true), opzioni()));

    expect(box.get('s1')).toMatchObject({ prezzo: 2.59, prezzoCalcolato: true, barrato: 5.39, sconto: 51.95 });
    expect(box.get('s2')).toMatchObject({ prezzo: 1.99, barrato: 2.85 });
    expect(box.get('s2')).not.toHaveProperty('prezzoCalcolato');
  });

  it('il box a sconto linea di Istanta resta senza prezzo', () => {
    const [box] = boxInsight(boxDi([
      riga('l1', {
        meccanica: 'PERCENTO_FID_ALL',
        compiled_fields: [campo('campo_offerta', '€ 5,49', 'PREZ_CampoOfferta_barrato'), campo('sconto_fid', '20', 'SCONTO_Fidelity')],
        data_fields: { codice_referenza: 'L1', descrizione_uno: 'Linea bimbo', prezzo: '', prezzo_anziche: '5,49' },
      }),
    ]), opzioni());

    expect(box).toMatchObject({ prezzo: null, barrato: 5.49, sconto: 20 });
    expect(box).not.toHaveProperty('prezzoCalcolato');
  });

  it('prezzo stampato all\'etto: il box lo dice, con il prezzo al kg stampato nella descrizione', () => {
    const box = perId(boxInsight(boxDi([
      riga('e1', {
        compiled_fields: [
          campo('prezzo_offerta_etto', '0,99', 'PREZ_NoSconto_boxetto'),
          campo('sy_etto', 'ALL’ETTO', '[Paragrafo base]'),
          campo('descrizione', '<DES_descr_nome>Gorgonzola dolce</DES_descr_nome><CPREZ_CampoOfferta>al kg </CPREZ_CampoOfferta><EURO piccolo>€</EURO piccolo><CPREZ_CampoOfferta> 9,90</CPREZ_CampoOfferta>', 'DIC_Rep_25'),
        ],
        data_fields: { prezzo_offerta_kgl: 9.9, prezzo_anziche_kgl: 16.8 },
      }),
      riga('e2', { x: 50, compiled_fields: [campo('prezzo_offerta', '1,29', 'PREZ_NoSconto')] }),
    ], true), opzioni()));

    expect(box.get('e1')).toMatchObject({ prezzo: 0.99, prezzoAllEtto: true, prezzoAlKg: 'al kg € 9,90' });
    expect(box.get('e2')).toMatchObject({ prezzo: 1.29 });
    expect(box.get('e2')).not.toHaveProperty('prezzoAllEtto');
  });

  it('prodotti del box con i dati anagrafici: EAN separati, codice, settore, tema e ruolo, anche per il gruppo', () => {
    const righe = [
      riga('p1', {
        data_fields: {
          codice_referenza: '7332163',
          ean_referenza: '8033281161575_8033281162091',
          descrizione_uno: 'Completo letto',
          descrizione_due: 'Alviero Martini',
          descrizione_tre: 'Python',
          descrizione_quattro: '2 piazze',
          descrizione_settore: 'TESSILE CASA',
          segmento: 'Letto',
          tema: 'EXCONVENIENTE',
          ruolo: 'BASE',
          prezzo: '29,90',
        },
        group_elements: [{ codice_referenza: '7332164', ean_referenza: '8001420012484', descrizione_uno: 'Federa', descrizione_tre: 'Bianco' }],
      }),
    ];

    const [box] = boxInsight(boxDi(righe), opzioni());

    expect(box.prodotti).toBe(2);
    expect(box.dettaglioProdotti).toHaveLength(2);
    expect(box.dettaglioProdotti?.[0]).toMatchObject({
      chiave: 'c-7332163',
      nome: 'Completo letto',
      marca: 'Alviero Martini',
      formato: '2 piazze',
      gusto: 'Python',
      codice: '7332163',
      ean: ['8033281161575', '8033281162091'],
      prezzo: 29.9,
      settore: 'Tessile casa',
      segmento: 'Letto',
      // Il tema senza etichetta dichiarata con l'iniziale maiuscola; quello della fonte per il suggerimento
      tema: 'Exconveniente',
      temaOriginale: 'EXCONVENIENTE',
      ruolo: 'Base',
    });
    expect(box.dettaglioProdotti?.[1]).toMatchObject({ codice: '7332164', ean: ['8001420012484'], nome: 'Federa', gusto: 'Bianco' });
  });

  it('descrizione completa standard: nome, marca in evidenza, formato e varianti dei prodotti', () => {
    const [semplice] = boxInsight(boxDi([riga('d1', { data_fields: { descrizione_uno: 'Gelato', descrizione_due: 'Nutella', descrizione_quattro: '230 g' } })]), opzioni());
    expect(semplice.nome).toBe('Gelato');
    expect(semplice.descrizione).toEqual([{ testo: 'Gelato' }, { testo: semplice.marca, evidenza: true }, { testo: '230 g' }]);

    // Due prodotti nel box con le loro varianti
    const [gruppo] = boxInsight(
      boxDi([
        riga('d2', {
          data_fields: { descrizione_uno: 'Mozzarella', descrizione_due: 'Granarolo', descrizione_tre: 'Intera', codice_referenza: '1' },
          group_elements: [{ codice_referenza: '2', descrizione_uno: 'Mozzarella', descrizione_tre: 'Light' }],
        }),
      ]),
      opzioni()
    );
    expect(gruppo.descrizione?.at(-1)).toEqual({ testo: 'Intera, Light' });
  });

  it('la libreria agenzia del cliente compone la descrizione a modo suo', () => {
    const [box] = boxInsight(
      boxDi([riga('d3', { data_fields: { descrizione_uno: 'Gelato', descrizione_due: 'Nutella', descrizione_quattro: '230 g' } })]),
      opzioni({ descrizioneBox: testi => [{ testo: `${testi.marca} - ${testi.nome}`, evidenza: true }, { testo: testi.formato ?? '' }] })
    );

    expect(box.descrizione).toEqual([{ testo: `${box.marca} - Gelato`, evidenza: true }, { testo: '230 g' }]);
  });

  it('ogni prodotto ha la sua foto: la prima della riga in cui e\' il principale; una variante senza riga sua non ha foto', () => {
    // Due righe nello stesso box: la prima raggruppa A, B e C; B ha anche una riga sua, con la sua foto
    const righe = [
      riga('rA', {
        codice_box: 'BX', foto: ['gA1', 'gA2'],
        data_fields: { codice_referenza: 'A', descrizione_uno: 'Pasta', ean_referenza: '8000000000101' },
        group_elements: [
          { codice_referenza: 'A', descrizione_uno: 'Pasta', ean_referenza: '8000000000101' },
          { codice_referenza: 'B', descrizione_uno: 'Pasta integrale', ean_referenza: '8000000000102' },
          { codice_referenza: 'C', descrizione_uno: 'Pasta di farro', ean_referenza: '8000000000103' },
        ],
      }),
      riga('rB', { codice_box: 'BX', foto: ['gB'], data_fields: { codice_referenza: 'B', descrizione_uno: 'Pasta integrale', ean_referenza: '8000000000102' } }),
    ];

    const [box] = boxInsight(boxDi(righe), opzioni());

    expect(box.dettaglioProdotti?.map(p => [p.codice, p.foto])).toEqual([['A', '/foto/gA1'], ['B', '/foto/gB'], ['C', null]]);
    // La foto del box resta quella di tutte le righe, come prima
    expect(box.foto).toEqual(['/foto/gA1', '/foto/gA2', '/foto/gB']);
  });

  it('un prodotto senza EAN ha l\'elenco vuoto, non null', () => {
    const [box] = boxInsight(boxDi([riga('n1', { data_fields: { descrizione_uno: 'Pane' } })]), opzioni());

    expect(box.dettaglioProdotti?.[0].ean).toEqual([]);
    expect(box.dettaglioProdotti?.[0].codice).toBeNull();
  });

  it('reparto: quello della config prima della lettura generica, che si riconduce all\'anagrafica se puo\'', () => {
    const righe = [
      // La config dice 24: vale lei, anche se i dati scrivono un'altra descrizione
      riga('k1', { x: 0, data_fields: { descrizione_uno: 'Insalata', descrizione_reparto: 'Ortofrutta' } }),
      // Storico: numero del reparto senza descrizione
      riga('k2', { x: 10, data_fields: { descrizione_uno: 'Pasta', reparto: '1' } }),
      // Stile di paragrafo DIC_Rep_NN del testo stampato
      riga('k3', { x: 20, compiled_fields: [campo('descrizione', '<DES_descr_nome>Mele</DES_descr_nome>', 'DIC_Rep_33')] }),
      // Fuori anagrafica: com'e' stato letto
      riga('k4', { x: 30, data_fields: { descrizione_uno: 'Vino', descrizione_reparto: 'ENOTECA' } }),
      riga('k5', { x: 40, data_fields: { descrizione_uno: 'Varie' } }),
    ];

    const box = perId(boxInsight(boxDi(righe, true), opzioni({
      anagraficaReparti: ANAGRAFICA,
      repartoConfigurato: repartiConfigurati({ k1: { codice: '24', descrizione: 'DEPERIBILI LIBERO SERVIZIO' } }),
    })));

    expect(box.get('k1')?.reparto).toEqual({ codice: '24', descrizione: 'Deperibili libero servizio' });
    expect(box.get('k2')?.reparto).toEqual({ codice: '01', descrizione: 'Drogheria alimentare' });
    expect(box.get('k3')?.reparto).toEqual({ codice: '33', descrizione: 'Ortofrutta' });
    expect(box.get('k4')?.reparto).toEqual({ codice: 'Enoteca', descrizione: 'Enoteca' });
    expect(box.get('k5')?.reparto).toBeNull();
  });
});

describe('reparti della GDO (Impostazioni GDO)', () => {
  const salvati = [
    { codice: '01', nomeDati: 'DROGHERIA ALIMENTARE', nomeMarketing: 'Dispensa', colore: null },
    { codice: '03', nomeDati: 'BEVANDE', nomeMarketing: 'DISPENSA', colore: '#3b82f6' },
    { codice: '33', nomeDati: 'ORTOFRUTTA', nomeMarketing: null, colore: '#22c55e' },
  ];
  const righe = [
    riga('d1', { x: 0, data_fields: { reparto: '1', prezzo: 1, prezzo_anziche: 2 } }),
    riga('d2', { x: 20, data_fields: { reparto: '03', prezzo: 3, prezzo_anziche: 4 } }),
    riga('d3', { x: 40, data_fields: { reparto: '33' } }),
    riga('d4', { x: 60, data_fields: { descrizione_reparto: 'ENOTECA' } }),
  ];

  it('codici con lo stesso nome per il marketing sono un reparto solo nei box e nei gruppi per reparto', () => {
    const risolutore = risolutoreReparti(salvati, ANAGRAFICA);
    const sezioni = sezioniInsight(boxDi(righe, true), opzioni({ anagraficaReparti: ANAGRAFICA, risolviReparto: reparto => risolutore.risolvi(reparto) }));
    const box = perId(sezioni.box);

    expect(box.get('d1')?.reparto).toEqual({ codice: '01', descrizione: 'Dispensa', colore: '#3b82f6', marketing: true });
    expect(box.get('d2')?.reparto).toEqual(box.get('d1')?.reparto);
    expect(box.get('d3')?.reparto).toEqual({ codice: '33', descrizione: 'Ortofrutta', colore: '#22c55e' });
    expect(box.get('d4')?.reparto).toEqual({ codice: 'Enoteca', descrizione: 'Enoteca' });
    expect(sezioni.spazio.perReparto.map(voce => [voce.chiave, voce.etichetta, voce.referenze])).toEqual([
      ['01', 'Dispensa', 2],
      // A parita' di spazio e referenze, per etichetta
      ['Enoteca', 'Enoteca', 1],
      ['33', 'Ortofrutta', 1],
    ]);
    expect(sezioni.prezziSconti.perReparto.find(voce => voce.chiave === '01')).toMatchObject({ etichetta: 'Dispensa', box: 2, scontoMedio: 37.5 });
  });

  it('senza risoluzione i reparti restano quelli dell\'anagrafica', () => {
    const box = perId(boxInsight(boxDi(righe, true), opzioni({ anagraficaReparti: ANAGRAFICA })));

    expect(box.get('d1')?.reparto).toEqual({ codice: '01', descrizione: 'Drogheria alimentare' });
    expect(box.get('d2')?.reparto).toEqual({ codice: '03', descrizione: 'Bevande' });
  });
});

describe('linee del distributore', () => {
  const regole = regoleLinee({
    linee: [
      { sigla: 'conad_logo', nome: 'Conad' },
      { sigla: 'conad_bio', nome: 'Il Biologico', colore: '#558b2f' },
    ],
    bolli: [{ sigla: 'dop', nome: 'DOP' }],
    lineaDaTesti: ({ marca }) => (marca?.toLowerCase().includes('conad') ? 'conad_logo' : null),
  });
  const righe = [
    riga('a', { x: 0, w: 40, data_fields: { descrizione_uno: 'Passata', descrizione_due: 'Granarolo' } }),
    riga('b', { x: 40, w: 20, data_fields: { descrizione_uno: 'Pasta', descrizione_due: 'Conad' } }),
    riga('c', { x: 60, w: 20, data_fields: { descrizione_uno: 'Olio', descrizione_due: 'Conad' } }),
  ];
  const loghi: Record<string, string[]> = { a: ['CONAD_BIO', 'DOP', 'altro'], c: ['dop'] };

  it('la linea assegnata da Istanta prima di quella dai testi; i bolli dichiarati; la sezione con quote e loghi', () => {
    const sezioni = sezioniInsight(boxDi(righe), opzioni({
      lineeDistributore: regole,
      loghiAssegnati: idReferenza => loghi[idReferenza] ?? [],
      urlLogo: sigla => (sigla === 'conad_bio' ? '/olimpo/logo-bio' : null),
    }));
    const box = perId(sezioni.box);

    expect(box.get('a')).toMatchObject({ linea: { sigla: 'conad_bio', nome: 'Il Biologico' }, bolli: ['dop'] });
    expect(box.get('b')).toMatchObject({ linea: { sigla: 'conad_logo', nome: 'Conad' }, bolli: [] });
    expect(box.get('c')).toMatchObject({ linea: { sigla: 'conad_logo', nome: 'Conad' }, bolli: ['dop'] });
    expect(sezioni.lineeDistributore).toEqual({
      quotaSpazio: 100,
      quotaBox: 100,
      box: 3,
      linee: [
        { sigla: 'conad_logo', nome: 'Conad', colore: null, logo: null, box: 2, referenze: 2, quotaSpazio: 50, scontoMedio: null },
        { sigla: 'conad_bio', nome: 'Il Biologico', colore: '#558b2f', logo: '/olimpo/logo-bio', box: 1, referenze: 1, quotaSpazio: 50, scontoMedio: null },
      ],
      bolli: [{ sigla: 'dop', nome: 'DOP', logo: null, box: 2 }],
    });
  });

  it('senza regole i box non hanno linea ne\' bolli e la sezione e\' null', () => {
    const sezioni = sezioniInsight(boxDi(righe), opzioni({ loghiAssegnati: idReferenza => loghi[idReferenza] ?? [] }));

    expect(sezioni.lineeDistributore).toBeNull();
    for (const singolo of sezioni.box) {
      expect(singolo).not.toHaveProperty('linea');
      expect(singolo).not.toHaveProperty('bolli');
    }
  });
});

describe('ruolo della referenza leggibile', () => {
  const ruoloDi = (ruolo: string, altre: Partial<OpzioniInsight> = {}) =>
    boxInsight(boxDi([riga('r', { data_fields: { descrizione_uno: 'Latte', ruolo } })]), opzioni(altre))[0].dettaglioProdotti?.[0].ruolo;

  it('con le etichette della libreria agenzia: lo stesso ruolo scritto in modi diversi e\' uno solo', () => {
    const ruoli = { 'richiamo b&f': 'Richiamo B&F', star: 'Star' };
    expect(ruoloDi('richiamo b&f', { ruoli })).toBe('Richiamo B&F');
    expect(ruoloDi('RICHIAMO  B&F', { ruoli })).toBe('Richiamo B&F');
    expect(ruoloDi('STAR', { ruoli })).toBe('Star');
  });

  it('un ruolo non dichiarato, o senza libreria, con l\'iniziale maiuscola e il resto minuscolo', () => {
    expect(ruoloDi('PROMO TOP', { ruoli: { star: 'Star' } })).toBe('Promo top');
    expect(ruoloDi('richiamo cvs')).toBe('Richiamo cvs');
    expect(ruoloDi('base')).toBe('Base');
  });

  it('un ruolo vuoto non c\'e\'', () => {
    expect(ruoloDi('   ')).toBeNull();
  });
});

describe('tema della referenza leggibile', () => {
  const prodottoCon = (tema: string, altre: Partial<OpzioniInsight> = {}) =>
    boxInsight(boxDi([riga('t', { data_fields: { descrizione_uno: 'Latte', tema } })]), opzioni(altre))[0].dettaglioProdotti?.[0];

  it('con le etichette della libreria agenzia, comunque sia scritto, e il valore della fonte per il suggerimento', () => {
    const temi = { tantealtreoff: 'Tante altre offerte' };
    expect(prodottoCon('TANTEALTREOFF', { temi })).toMatchObject({ tema: 'Tante altre offerte', temaOriginale: 'TANTEALTREOFF' });
    expect(prodottoCon('tantealtreoff', { temi })).toMatchObject({ tema: 'Tante altre offerte', temaOriginale: 'tantealtreoff' });
  });

  it('un tema non dichiarato con l\'iniziale maiuscola e il resto minuscolo; un tema vuoto non c\'e\'', () => {
    expect(prodottoCon('FMONDORCHIDEE', { temi: { uva: 'Uva' } })?.tema).toBe('Fmondorchidee');
    expect(prodottoCon('   ')).toMatchObject({ tema: null, temaOriginale: null });
  });
});

describe('menabo\' del volantino', () => {
  /** Box di Conad CNO: la mastro nei dati della referenza, una pagina per box. */
  const conMastro = (id: string, pag: number, mastro?: string) =>
    riga(id, { pag, data_fields: { descrizione_uno: `Prodotto ${id}`, ...(mastro ? { mastro } : {}) } });
  const agenzia = { menabo: { campo: 'mastro', nome: (valore: string) => valore.slice(valore.indexOf('-') + 1).toLowerCase() } };

  it('la sezione di ogni pagina dalle sue referenze, la piu\' frequente; solo le pagine con una sezione, in ordine', () => {
    const righe = [
      conMastro('a', 3, 'N1-NUMERI1'),
      conMastro('b', 10, 'Og-OFFERTE generiche'),
      conMastro('c', 10, 'OF-ORTOFRUTTA'),
      conMastro('d', 10, 'OF-ORTOFRUTTA'),
      conMastro('e', 2),
      conMastro('f', 1, 'COP-Copertina base'),
    ];
    const { menabo } = sezioniInsight(boxDi(righe), opzioni(opzioniDellAgenzia(agenzia, righe)));

    expect(menabo).toEqual({
      pagine: [
        { pagina: 1, sezione: 'COP-Copertina base', nome: 'copertina base' },
        { pagina: 3, sezione: 'N1-NUMERI1', nome: 'numeri1' },
        { pagina: 10, sezione: 'OF-ORTOFRUTTA', nome: 'ortofrutta' },
      ],
    });
  });

  it('a parita\' di box vale la sezione vista per prima; senza nome dichiarato, il valore com\'e\'', () => {
    const righe = [conMastro('a', 4, 'FRE-FRESCHI_doppia'), conMastro('b', 4, 'DIS-DISPENSA_doppia')];
    const { menabo } = sezioniInsight(boxDi(righe), opzioni(opzioniDellAgenzia({ menabo: { campo: 'mastro' } }, righe)));

    expect(menabo?.pagine).toEqual([{ pagina: 4, sezione: 'FRE-FRESCHI_doppia', nome: 'FRE-FRESCHI_doppia' }]);
  });

  it('Conad CNO: la pagina bianca non e\' una sezione, lo stesso nome scritto in modi diversi e\' una sezione sola', () => {
    const righe = [
      conMastro('a', 5, 'PB-Pagina bianca'),
      conMastro('b', 5, 'PB-Pagina bianca'),
      conMastro('c', 5, 'GAdx-GASTRONOMIA dx'),
      conMastro('d', 6, 'FPC-FOCUS_PULIZIACASA'),
      conMastro('e', 7, 'FPC-Focus Pulizia Casa'),
      conMastro('f', 8, 'PB-Pagina bianca'),
      conMastro('g', 9, 'DIS-DISPENSA_doppia'),
      conMastro('h', 10, 'DIS-DISPENSA_singola'),
    ];
    const { menabo } = sezioniInsight(boxDi(righe), opzioni(opzioniDellAgenzia({ menabo: menaboConadCno }, righe)));

    // Pagina 5: due box sulla pagina bianca non battono l'unico della gastronomia; pagina 8 senza sezione
    expect(menabo?.pagine).toEqual([
      { pagina: 5, sezione: 'GAdx-GASTRONOMIA dx', nome: 'Gastronomia' },
      { pagina: 6, sezione: 'FPC-FOCUS_PULIZIACASA', nome: 'Focus puliziacasa' },
      { pagina: 7, sezione: 'FPC-Focus Pulizia Casa', nome: 'Focus puliziacasa' },
      { pagina: 9, sezione: 'DIS-DISPENSA_doppia', nome: 'Dispensa' },
      { pagina: 10, sezione: 'DIS-DISPENSA_singola', nome: 'Dispensa' },
    ]);
  });

  it('senza dichiarazione della libreria agenzia, o senza nessuna sezione nelle referenze, il menabo\' e\' null', () => {
    const conDati = [conMastro('a', 1, 'N1-NUMERI1')];
    expect(sezioniInsight(boxDi(conDati), opzioni(opzioniDellAgenzia({}, conDati))).menabo).toBeNull();
    expect(sezioniInsight(boxDi(conDati), opzioni()).menabo).toBeNull();

    const senzaDati = [conMastro('a', 1), conMastro('b', 2)];
    expect(sezioniInsight(boxDi(senzaDati), opzioni(opzioniDellAgenzia(agenzia, senzaDati))).menabo).toBeNull();
  });
});
