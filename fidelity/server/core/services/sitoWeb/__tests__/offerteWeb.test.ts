import { afterEach, describe, expect, it, vi } from 'vitest';
import { isIdOfferta } from '../../../../../lib/sitoWeb/percorsi';
import type { RigaReferenza } from '../../../utils/referenzaStampata';
import { contestoDallaConfig } from '../../InsightConfrontiService';
import { improntaDelPdf, offerteWeb, segretoOfferte } from '../offerteWeb';
import { boxPasta, campo, fonteFinta, leggi, PASTA, riga } from './righeFinte';

const unica = (righe: RigaReferenza[], dati: Parameters<typeof leggi>[1] = {}) => {
  const { offerte } = leggi(righe, dati);
  expect(offerte).toHaveLength(1);
  return offerte[0];
};

/** Un box con questa descrizione stampata e un prezzo. */
const conDescrizione = (descrizione: string, dati: Partial<RigaReferenza> = {}) =>
  boxPasta('a', { compiled_fields: [campo('descrizione', descrizione), campo('prezzo', '1,50')], ...dati });

describe('offerteWeb: cosa e\' stampato', () => {
  it('nome, marca, formato, prezzo, barrato e sconto del box', () => {
    const offerta = unica([boxPasta('a', {
      compiled_fields: [
        campo('descrizione', PASTA), campo('prezzo', '1,50'), campo('campo_offerta', '€ 2,00', 'PREZ_CampoOfferta_barrato'),
        campo('sconto_norm', '-25%', 'SCONTO_Normale'), campo('campo_offerta_KgL', 'al kg da € 4,00 a € 3,00'),
      ],
    })]);
    expect(offerta).toMatchObject({
      nome: 'Pasta di prova', marca: 'Marca Finta', tipo: null, formato: '500 g', condizioni: [],
      prezzo: 1.5, prezzoIncerto: false, barrato: 2, unita: 'pezzo', prezzoAlKg: 'al kg da € 4,00 a € 3,00', sconto: 25, punti: null,
      sottocosto: false, conCarta: false, etichettaMeccanica: null, dal: null, al: null, foto: ['foto-1'], haRitaglio: true,
      posizioni: [{ pagina: 1, riquadro: { x: 0.05, y: 0.0357, w: 0.25, h: 0.1786 } }],
    });
    expect(isIdOfferta(offerta.id)).toBe(true);
  });

  it('il prezzo per 100 g o 100 ml stampato esce come quello al kg; un altro testo no', () => {
    const conUnita = (testo: string) => unica([boxPasta('a', {
      compiled_fields: [campo('descrizione', PASTA), campo('prezzo', '1,50'), campo('campo_offerta_KgL', testo)],
    })]).prezzoAlKg;
    expect(conUnita('per 100 g da € 3,19 a € 2,79')).toBe('per 100 g da € 3,19 a € 2,79');
    expect(conUnita('per 100 ml € 4,78')).toBe('per 100 ml € 4,78');
    expect(conUnita('per 2 persone')).toBeNull();
  });

  it('i valori che stanno solo nei dati della referenza non escono', () => {
    const offerta = unica([riga('a', {
      compiled_fields: [campo('descrizione', '<DES_descr_nome>Pasta di prova</DES_descr_nome>')],
      data_fields: { codice_referenza: 'COD-PASTA', prezzo: '7,00', prezzo_anziche: '10,00', sconto_norm: '30', prezzo_offerta_kgl: '14,00', descrizione_due: 'MARCA DEI DATI', descrizione_quattro: '900 g', note: 'nota interna' },
    })]);
    expect(offerta).toMatchObject({ prezzo: null, prezzoIncerto: false, barrato: null, sconto: null, prezzoAlKg: null, marca: null, formato: null });
    expect(JSON.stringify(offerta)).not.toContain('nota interna');
  });

  it('lo sconto calcolato dai prezzi non e\' uno sconto stampato', () => {
    expect(unica([boxPasta('a')])).toMatchObject({ prezzo: 1.5, barrato: 2, sconto: null });
  });

  it('una referenza senza campi stampati, compilata a mano, usa i suoi dati', () => {
    const offerta = unica([riga('a', { data_fields: { codice_referenza: 'COD-1', descrizione_uno: 'RISO DI PROVA', prezzo: '3,00', prezzo_anziche: '4,00' } })]);
    expect(offerta).toMatchObject({ nome: 'Riso Di Prova', prezzo: 3, barrato: 4, sconto: null });
  });

  it('un box senza testi ne\' codice ha un nome generico e nessuna chiave', () => {
    const { offerte, chiavi } = leggi([riga('a', { compiled_fields: [campo('prezzo', '1,00')] })]);
    expect(offerte[0].nome).toBe('Prodotto in offerta');
    expect(chiavi).toEqual({ [offerte[0].id]: [] });
  });

  it('il reparto ha il nome per il marketing; un numero o una sigla non escono', () => {
    const contesto = {
      ...contestoDallaConfig(null),
      risolviReparto: (reparto: { codice: string; descrizione: string }) =>
        (reparto.descrizione === 'BIO' ? { codice: '9', descrizione: 'Bio', marketing: true } : reparto),
    };
    const reparto = (dati: object) => unica([boxPasta('a', { data_fields: dati })], { contesto }).reparto;
    expect(reparto({ codice_referenza: 'C', descrizione_reparto: 'DROGHERIA DI PROVA' })).toBe('Drogheria di prova');
    expect(reparto({ codice_referenza: 'C', sigla_reparto: 'bio' })).toBe('Bio');
    expect(reparto({ codice_referenza: 'C', sigla_reparto: 'of' })).toBeNull();
    expect(reparto({ codice_referenza: 'C', reparto: '21' })).toBeNull();
    expect(reparto({ codice_referenza: 'C' })).toBeNull();
  });
});

describe('offerteWeb: condizioni', () => {
  it('le diciture accanto a nome, marca e formato, una per riga', () => {
    expect(unica([conDescrizione(`${PASTA}<br>vari tipi<br><27_dicitura>con carta<br>massimo 2 pezzi</27_dicitura>`)]).condizioni)
      .toEqual(['vari tipi', 'con carta', 'massimo 2 pezzi']);
  });

  it('"un esempio" e\' una condizione e il formato dei dati non prende il suo posto', () => {
    const offerta = unica([conDescrizione(
      '<DES_descr_nome>Biscotti di prova</DES_descr_nome><DES_descr_marca><br>Marca Finta</DES_descr_marca><DES_descr_es><br>un esempio: </DES_descr_es><DES_descr_es2>frollini 300 g</DES_descr_es2><DES_descr_gr_$Hidden><br>700 g</DES_descr_gr_$Hidden>',
      { data_fields: { codice_referenza: 'C', descrizione_quattro: '700 g' } },
    )]);
    expect(offerta).toMatchObject({ nome: 'Biscotti di prova', formato: null, condizioni: ['un esempio: frollini 300 g'] });
  });

  it('gli stili della libreria agenzia valgono anche se gli altri non sono riconosciuti', () => {
    const descrizione = '<TITOLO_X>Tonno di prova</TITOLO_X><MISURA_X>\n80 g x 3</MISURA_X><LIMITE_X>\nMAX 2 PEZZI PER CARTA</LIMITE_X>';
    const agenzia = { stiliCondizioni: /^LIMITE_/ };
    expect(unica([conDescrizione(descrizione)], { agenzia })).toMatchObject({ nome: 'Tonno di prova', formato: '80 g x 3', condizioni: ['MAX 2 PEZZI PER CARTA'] });
    // Senza stili riconosciuti la descrizione e' tutta nome: nessuna condizione da indovinare
    expect(unica([conDescrizione(descrizione)]).condizioni).toEqual([]);
  });

  it('gli stili con un prefisso valgono come quelli comuni', () => {
    const offerta = unica([conDescrizione('<A.DES_descr_nome_SC>Olio di prova</A.DES_descr_nome_SC><PROMO_A.PROMO_A_DES_descr_gr><br>1 litro</PROMO_A.PROMO_A_DES_descr_gr><27_DES_descr_tipo><br>extra</27_DES_descr_tipo>')]);
    expect(offerta).toMatchObject({ nome: 'Olio di prova', formato: '1 litro', tipo: 'extra', condizioni: [] });
  });

  it('il prezzo al kg scritto nella descrizione esce una volta sola', () => {
    const offerta = unica([conDescrizione(`${PASTA}<CPREZ_CampoOfferta><br>al kg </CPREZ_CampoOfferta><EURO piccolo>€</EURO piccolo><CPREZ_CampoOfferta> 3,00</CPREZ_CampoOfferta>`)]);
    expect(offerta).toMatchObject({ prezzoAlKg: 'al kg € 3,00', condizioni: [], unita: 'pezzo' });
  });
});

describe('offerteWeb: prezzo, unita\' e carta', () => {
  it.each([
    ['prezzo al kg dalla combinazione', { meccanica: 'TP_MM_KgL_ofalkg' }, 'kg'],
    ['il prezzo al kg in piu\' non cambia l\'unita\'', { meccanica: 'TP_MM_KgL' }, 'pezzo'],
    ['prezzo all\'etto dalla combinazione', { meccanica: 'TP_MM_boxetto' }, 'etto'],
    ['prezzo all\'etto dalla meccanica dei dati', { meccanica: '', data_fields: { codice_referenza: 'C', meccanica: 'TP_MM_bdp_boxetto' } }, 'etto'],
  ])('%s', (_caso, dati, unita) => {
    expect(unica([boxPasta('a', dati)]).unita).toBe(unita);
  });

  it.each([
    ['riquadro all\'etto', [campo('prezzo_offerta_etto', '0,99')], 'etto'],
    ['stile del prezzo al kg', [campo('prezzo', '9,90', 'PREZ_offerta_KgL')], 'kg'],
    ['"al kg" accanto al prezzo', [campo('prezzo', '9,90'), campo('prezzo_info_pack', '<PACK>al kg</PACK>')], 'kg'],
    ['"al kg" nella descrizione', [campo('prezzo', '9,90'), campo('descrizione', '<DES_descr_nome>Mele</DES_descr_nome><DES_descr_alkg><br>al kg</DES_descr_alkg>')], 'kg'],
    ['"al kg" come formato', [campo('prezzo', '9,90'), campo('descrizione', '<DES_descr_nome>Mele</DES_descr_nome><DES_descr_gr><br>al kg</DES_descr_gr>')], 'kg'],
  ])('%s', (_caso, compilati, unita) => {
    expect(unica([boxPasta('a', { compiled_fields: compilati })])).toMatchObject({ unita, formato: null, condizioni: [] });
  });

  it.each([
    ['combinazione', { meccanica: 'TP_FID' }],
    ['meccanica dei dati', { data_fields: { codice_referenza: 'C', meccanica: 'sottocosto_FID' } }],
    ['sconto con la carta nei dati', { data_fields: { codice_referenza: 'C', sconto_fid: '20' } }],
    ['stile del prezzo, anche in un sottocosto', { meccanica: 'sottocosto', compiled_fields: [campo('prezzo', '1,50', 'PREZ_FidelityR')] }],
  ])('conCarta: %s', (_caso, dati) => {
    expect(unica([boxPasta('a', dati)]).conCarta).toBe(true);
  });

  it('una meccanica incerta non scrive il prezzo e porta l\'etichetta della libreria', () => {
    const agenzia = { meccanicaIncerta: ({ meccanica }: RigaReferenza) => (meccanica === 'DUE_PER_UNO' ? { etichetta: '2x1' } : null) };
    expect(unica([boxPasta('a', { meccanica: 'DUE_PER_UNO' })], { agenzia })).toMatchObject({ prezzo: null, barrato: null, prezzoIncerto: true, etichettaMeccanica: '2x1' });
    expect(unica([boxPasta('a')], { agenzia })).toMatchObject({ prezzo: 1.5, prezzoIncerto: false, etichettaMeccanica: null });
  });

  it('un N x M della lettura comune e\' incerto anche senza libreria', () => {
    expect(unica([boxPasta('a', { meccanica: 'NM_MM' })])).toMatchObject({ prezzo: null, barrato: null, prezzoIncerto: true, etichettaMeccanica: null });
  });

  it('prezzo illeggibile, sola percentuale e solo barrato non diventano un prezzo', () => {
    const letti = [
      [campo('prezzo', 'n.d.'), campo('campo_offerta', '€ 2,00', 'barrato')],
      [campo('sconto_norm', '40%', 'SCONTO_Normale')],
      [campo('campo_offerta', '€ 2,00', 'barrato'), campo('sconto_norm', '40%', 'SCONTO_Normale')],
    ].map(compilati => unica([boxPasta('a', { compiled_fields: compilati })]));
    for (const offerta of letti) expect(offerta).toMatchObject({ prezzo: null, barrato: null, prezzoIncerto: true });
    expect(letti.map(offerta => offerta.sconto)).toEqual([null, 40, 40]);
  });

  it('i punti senza prezzo non sono un prezzo incerto', () => {
    const offerta = unica([boxPasta('a', { meccanica: 'PUNTI', compiled_fields: [campo('punti1', '3'), campo('tipo_punti1', 'bollini')] })]);
    expect(offerta).toMatchObject({ punti: '3 bollini', prezzo: null, prezzoIncerto: false });
  });
});

describe('offerteWeb: date proprie', () => {
  const conDate = (id: string, dal: unknown, al: unknown, y = 10) =>
    boxPasta(id, { y, data_fields: { codice_referenza: id, data_da: dal, data_a: al } });
  const date = (righe: RigaReferenza[], periodo = { dal: '2027-01-08', al: '2027-01-18' }) =>
    leggi(righe, { periodo }).offerte.map(({ dal, al }) => [dal, al]);

  it('solo dove cambiano l\'arco complessivo del kit', () => {
    expect(date([
      conDate('a', '08/01/2027 00:00:00', '18/01/2027 00:00:00'),
      conDate('b', '2027-01-08T00:00:00', '2027-01-18T00:00:00', 80),
      conDate('c', '12/1/2027', '14/1/2027', 150),
      conDate('d', '08/01/2027', '11/01/2027', 220),
    ])).toEqual([[null, null], [null, null], ['2027-01-12', '2027-01-14'], [null, '2027-01-11']]);
  });

  it('un\'offerta senza date vale per tutta la promozione, e le altre tengono le loro', () => {
    expect(date([boxPasta('a'), conDate('b', '10/01/2027', '12/01/2027', 80)])).toEqual([[null, null], ['2027-01-10', '2027-01-12']]);
  });

  it('se tutto il kit vale meno della promozione le date restano', () => {
    const righe = [conDate('a', '08/01/2027', '18/01/2027'), conDate('b', '08/01/2027', '18/01/2027', 80)];
    expect(date(righe, { dal: '2027-01-07', al: '2027-01-20' })).toEqual([['2027-01-08', '2027-01-18'], ['2027-01-08', '2027-01-18']]);
    expect(date(righe, { dal: '2027-01-08', al: '2027-01-20' })).toEqual([[null, '2027-01-18'], [null, '2027-01-18']]);
  });

  it('una data illeggibile vale come assente, un istante e\' il giorno di Roma', () => {
    expect(date([
      boxPasta('a'),
      conDate('b', 'domani', '31/02/2027', 80),
      conDate('c', '2027-01-09T23:00:00Z', '15/01/2027', 150),
      conDate('d', '15/01/2027', '10/01/2027', 220),
    ])).toEqual([[null, null], [null, null], ['2027-01-10', '2027-01-15'], [null, null]]);
  });
});

describe('offerteWeb: posizioni e identita\'', () => {
  it('stesso prodotto e prezzo in piu\' pagine: una offerta, con i dati piu\' completi', () => {
    const copertina = boxPasta('a', { foto: ['foto-2'], compiled_fields: [campo('descrizione', 'Pasta di prova'), campo('prezzo', '1,50')] });
    const { offerte, chiavi } = leggi([copertina, boxPasta('b', { pag: 3 })]);
    expect(offerte).toHaveLength(1);
    expect(offerte[0]).toMatchObject({ marca: 'Marca Finta', barrato: 2, foto: ['foto-1', 'foto-2'] });
    expect(offerte[0].posizioni.map(({ pagina }) => pagina)).toEqual([1, 3]);
    expect(chiavi).toEqual({ [offerte[0].id]: ['c-COD-PASTA'] });
  });

  it('la stessa chiave con un altro prezzo prende -2 e -3 in ordine di pagina, comunque arrivino le righe', () => {
    const prezzo = (id: string, pag: number, testo: string) => boxPasta(id, { pag, compiled_fields: [campo('descrizione', PASTA), campo('prezzo', testo)] });
    const righe = [prezzo('a', 1, '1,00'), prezzo('b', 2, '2,00'), prezzo('c', 3, '3,00')];
    const { offerte } = leggi(righe);
    const [prima] = offerte;
    expect(offerte.map(({ id, prezzo: importo }) => [id, importo])).toEqual([[prima.id, 1], [`${prima.id}-2`, 2], [`${prima.id}-3`, 3]]);
    expect(offerte.every(({ id }) => isIdOfferta(id))).toBe(true);
    expect(leggi([...righe].reverse()).offerte).toEqual(offerte);
  });

  it('una riesportazione cambia gli id delle righe, non quelli delle offerte', () => {
    const righe = (id: string) => [
      boxPasta(`${id}1`), boxPasta(`${id}2`, { compiled_fields: [campo('descrizione', PASTA), campo('prezzo', '9,00')] }),
      riga(`${id}3`, { y: 200, compiled_fields: [campo('prezzo', '1,00')] }), riga(`${id}4`, { y: 100, compiled_fields: [campo('prezzo', '1,00')] }),
    ];
    const prima = leggi(righe('x'));
    const dopo = leggi(righe('y').reverse());
    expect(dopo.offerte).toEqual(prima.offerte);
    expect(dopo.chiavi).toEqual(prima.chiavi);
    expect(new Set(prima.offerte.map(({ id }) => id)).size).toBe(4);
  });

  it('il prodotto principale di un box non dipende dall\'ordine delle sue righe', () => {
    const nelBox = (codice: string, prezzo: string | null) => boxPasta(codice, {
      codice_box: 'BOX-1', data_fields: { codice_referenza: codice },
      compiled_fields: [campo('descrizione', `<DES_descr_nome>${codice}</DES_descr_nome>`), ...(prezzo ? [campo('prezzo', prezzo)] : [])],
    });
    const righe = [nelBox('ACETO', null), nelBox('SUGO', '1,50'), nelBox('PASTA', '1,50')];
    const offerta = unica(righe);
    // Prima chi ha il prezzo, poi la chiave
    expect(offerta).toMatchObject({ nome: 'Pasta', prezzo: 1.5 });
    expect(unica([...righe].reverse())).toEqual(offerta);
    expect(unica([righe[1], righe[0], righe[2]])).toEqual(offerta);
  });

  it('le chiavi sono quelle dei prodotti del box, la principale per prima', () => {
    const { chiavi } = leggi([boxPasta('a', { group_elements: [{ codice_referenza: 'COD-PENNE' }, { codice_referenza: 'COD-PASTA' }, { sconosciuto: 'x' }] })]);
    expect(Object.values(chiavi)).toEqual([['c-COD-PASTA', 'c-COD-PENNE']]);
  });

  it('un box fuori dal PDF esce senza ritaglio se ha un prezzo, altrimenti non esce', () => {
    const { offerte } = leggi([boxPasta('a', { pag: 9 }), riga('b', { pag: 9, data_fields: { codice_referenza: 'COD-2' } })]);
    expect(offerte).toHaveLength(1);
    expect(offerte[0]).toMatchObject({ prezzo: 1.5, posizioni: [], haRitaglio: false });
  });

  it('senza misure la posizione resta, il riquadro no', () => {
    expect(unica([boxPasta('a', { w: null })])).toMatchObject({ posizioni: [{ pagina: 1, riquadro: null }], haRitaglio: false });
  });

  it('una proporzione per ogni pagina del PDF', () => {
    expect(leggi([boxPasta('a', { pag: 2, w_page: 300, h_page: 200 }), boxPasta('b', { pag: 3 })]).proporzioni).toEqual([1.5, 1.5, 0.7143, 1.5]);
    // Il file non dice quante pagine ha: fino all'ultima con un box
    expect(leggi([boxPasta('b', { pag: 2 })], { pagine: 0 }).proporzioni).toEqual([0.7143, 0.7143]);
    expect(leggi([], { pagine: 1 }).proporzioni).toEqual([0.7071]);
  });
});

describe('offerteWeb: cosa non deve uscire', () => {
  it('nessun codice, EAN, chiave o id di riga nelle offerte', () => {
    const { offerte, chiavi } = leggi([
      boxPasta('riga-segreta', { codice_box: 'BOX-SEGRETO', group_elements: [{ codice_referenza: 'COD-PENNE', ean_referenza: '8000000000002' }] }),
    ]);
    const pubblico = JSON.stringify(offerte);
    for (const valore of ['COD-PASTA', 'COD-PENNE', '4006381333931', '8000000000002', 'riga-segreta', 'BOX-SEGRETO', 'TP_MM', ...Object.values(chiavi).flat()]) {
      expect(pubblico).not.toContain(valore);
    }
  });

  it('l\'id dipende dal segreto: provando i codici non si risale al prodotto', () => {
    const [id, altro] = ['segreto-di-prova', 'altro-segreto'].map(segreto => offerteWeb(fonteFinta([boxPasta('A')]), segreto).offerte[0].id);
    expect(id).not.toBe(altro);
  });

  it('l\'impronta del PDF non e\' il suo id', () => {
    expect(improntaDelPdf('guid-del-pdf')).toMatch(/^[0-9a-f]{16}$/);
    expect(improntaDelPdf('guid-del-pdf')).not.toBe(improntaDelPdf('altro-pdf'));
  });

  describe('segretoOfferte', () => {
    afterEach(() => vi.unstubAllEnvs());

    it('viene da SESSION_SECRET, obbligatorio', () => {
      vi.stubEnv('SESSION_SECRET', 'uno');
      const primo = segretoOfferte();
      vi.stubEnv('SESSION_SECRET', 'due');
      expect(segretoOfferte()).not.toBe(primo);
      vi.stubEnv('SESSION_SECRET', '');
      expect(segretoOfferte).toThrow('SESSION_SECRET');
    });
  });
});
