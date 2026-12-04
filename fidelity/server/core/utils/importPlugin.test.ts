import { describe, expect, it } from 'vitest';
import type { DataFields, OrigineStorico } from '../../../lib/types';
import type { SyncJsonPluginPayload, SyncJsonPluginRef } from '../agenzia_lib/types';
import { loghiDelPlugin, senzaBoxDoppi, validaImportFinale } from './importPlugin';
import { lineaEBolli, regoleLinee, sigleAssegnate } from './lineeDistributore';

describe('loghiDelPlugin', () => {
  it('porta i loghi e i bolli del plugin nella forma di Istanta, attivi e con guidId', () => {
    expect(loghiDelPlugin([
      { sigla: 'conad_saporidintorni', tipo: 3, guid_id: 'g-1' },
      { sigla: ' boll_STAR ', tipo: 2, guid_id: ' g-2 ' },
    ])).toEqual([
      { tipo: 3, sigla: 'conad_saporidintorni', guidId: 'g-1', attiva: true },
      { tipo: 2, sigla: 'boll_STAR', guidId: 'g-2', attiva: true },
    ]);
  });

  it('accetta anche guidId, come nei loghi di Istanta', () => {
    expect(loghiDelPlugin([{ sigla: 'conad_cpq', tipo: 3, guidId: 'g-istanta' }]))
      .toEqual([{ tipo: 3, sigla: 'conad_cpq', guidId: 'g-istanta', attiva: true }]);
  });

  it('scarta i loghi non caricati su Olimpo, senza sigla o senza tipo numerico', () => {
    expect(loghiDelPlugin([
      { sigla: 'Logo_VistoinTV', tipo: 3, guid_id: '' },
      { sigla: 'Logo_VistoinTV', tipo: 3, guid_id: '   ' },
      { sigla: 'conad_bio', tipo: 3 },
      { sigla: '', tipo: 3, guid_id: 'g-1' },
      { sigla: 'conad_vn', tipo: '3', guid_id: 'g-2' },
      { sigla: 'conad_vn', tipo: Number.NaN, guid_id: 'g-3' },
      null,
      'conad_logo',
    ])).toEqual([]);
  });

  it('senza foto_extra, o con un valore che non e un elenco, nessun logo', () => {
    expect(loghiDelPlugin(undefined)).toEqual([]);
    expect(loghiDelPlugin(null)).toEqual([]);
    expect(loghiDelPlugin({ sigla: 'conad_cpq', tipo: 3, guid_id: 'g-1' })).toEqual([]);
  });

  it('i loghi salvati danno agli insight la linea e i bolli del box dello storico', () => {
    const regole = regoleLinee({
      linee: [{ sigla: 'conad_saporidintorni', nome: 'Sapori & Dintorni' }, { sigla: 'conad_cpq', nome: 'Percorso Qualità' }],
      bolli: [{ sigla: 'LOGO_filiera', nome: 'Filiera controllata' }],
      // Il testo direbbe Percorso Qualità: il logo stampato nel box vince
      lineaDaTesti: () => 'conad_cpq',
    });
    const salvati = loghiDelPlugin([
      { sigla: 'conad_saporidintorni', tipo: 3, guid_id: 'g-1' },
      { sigla: 'LOGO_filiera', tipo: 3, guid_id: 'g-2' },
    ]);

    const assegnate = sigleAssegnate(salvati);

    expect(assegnate).toEqual(['conad_saporidintorni', 'LOGO_filiera']);
    expect(lineaEBolli(assegnate, { marca: 'Conad Percorso Qualità', descrizione: 'Passata', gusto: null }, regole!)).toEqual({
      linea: { sigla: 'conad_saporidintorni', nome: 'Sapori & Dintorni' },
      bolli: ['LOGO_filiera'],
    });
  });
});

// ─── Box doppi ──────────────────────────────────────────────────────

/** Un box del volantino come lo invia il plugin, con la sua posizione nella pagina. */
const box = (groupId: number, dataFields: DataFields, posizione: Partial<SyncJsonPluginRef> = {}): SyncJsonPluginRef => ({
  groupId,
  foto: [{ nome: 'mozzarella.psd', guidId: 'g-1' }],
  compiledFields: [{ labelName: 'descrizione', paragraphName: 'DES_descr', content: 'MOZZARELLA SANTA LUCIA' }],
  dataFields,
  pag: 1, x: 120.5, y: 300.25, w: 180, h: 240,
  ...posizione,
});

/** La copia del box che DB1 lascia senza abbinamento: il plugin le aggiunge solo il mastro della pagina. */
const soloMastro = (groupId: number, posizione: Partial<SyncJsonPluginRef> = {}) => box(groupId, { mastro: 'COP-Copertina BASE' }, posizione);
const conCodice = (groupId: number, codice: string, posizione: Partial<SyncJsonPluginRef> = {}) =>
  box(groupId, { mastro: 'COP-Copertina BASE', codice_referenza: codice, descrizione_uno: 'Mozzarella Santa Lucia' }, posizione);

describe('senzaBoxDoppi', () => {
  it('lo stesso box senza dati e col codice nella stessa posizione: resta quello col codice', () => {
    const doppione = soloMastro(77248);
    const buono = conCodice(77248, '650363');

    const esito = senzaBoxDoppi([doppione, buono, conCodice(79286, '47134', { y: 600 })]);

    expect(esito.refs).toEqual([buono, conCodice(79286, '47134', { y: 600 })]);
    expect(esito.scartate).toBe(1);
  });

  it('un box senza dati e senza doppione col codice resta', () => {
    const fuoriListino = soloMastro(77248);

    expect(senzaBoxDoppi([fuoriListino, conCodice(77248, '650363', { x: 400 })])).toEqual({
      refs: [fuoriListino, conCodice(77248, '650363', { x: 400 })],
      scartate: 0,
    });
  });

  it('due referenze col codice nella stessa posizione restano tutte e due', () => {
    const refs = [conCodice(77248, '650363'), conCodice(77248, '13176')];

    expect(senzaBoxDoppi(refs)).toEqual({ refs, scartate: 0 });
  });

  it('lo stesso codice box su pagine diverse non e un doppione', () => {
    const refs = [soloMastro(77248, { pag: 1 }), conCodice(77248, '650363', { pag: 5 })];

    expect(senzaBoxDoppi(refs)).toEqual({ refs, scartate: 0 });
  });

  it('una referenza con descrizione, prezzo o un elemento del gruppo col codice non e senza dati', () => {
    const refs = [
      box(77248, { descrizione1: 'Mozzarella' }),
      box(77248, { prezzo_offerta: 1.99 }),
      box(77248, { mastro: 'COP' }, { groupElements: [{ codice_referenza: '650363' }] }),
      conCodice(77248, '650363'),
    ];

    expect(senzaBoxDoppi(refs)).toEqual({ refs, scartate: 0 });
  });

  it('senza codice box o senza posizione completa non si toglie niente', () => {
    const refs = [
      soloMastro(77248, { x: undefined }),
      conCodice(77248, '650363', { x: undefined }),
      { ...soloMastro(0), groupId: undefined },
      { ...conCodice(0, '650363'), groupId: undefined },
    ];

    expect(senzaBoxDoppi(refs)).toEqual({ refs, scartate: 0 });
  });
});

describe('validaImportFinale', () => {
  const report = (referenzeDaListino: number): Omit<OrigineStorico, 'importatoIl' | 'nomeFile'> => ({
    boxNelVolantino: 2,
    referenzeDaListino,
    nonImpaginate: [],
    lasciapassareNonImpaginate: false,
    totaleFuoriListino: 0,
    fuoriListinoIgnorati: 0,
    boxFuoriListino: [],
  });
  const payload = (refs: SyncJsonPluginRef[], referenzeDaListino: number) =>
    ({ refs, reportStorico: report(referenzeDaListino) }) as unknown as SyncJsonPluginPayload;

  it('toglie i box doppi e conta fra le referenze da listino solo quelle che restano', () => {
    const refs = [soloMastro(77248), conCodice(77248, '650363'), soloMastro(79286, { y: 600 }), conCodice(79286, '47134', { y: 600 })];

    const esito = validaImportFinale(payload(refs, 4));

    expect(esito.refs).toEqual([conCodice(77248, '650363'), conCodice(79286, '47134', { y: 600 })]);
    expect(esito.scartate).toBe(2);
    expect(esito.report).toEqual(report(2));
  });

  it('senza box doppi restituisce referenze e report come sono arrivati', () => {
    const refs = [conCodice(77248, '650363'), conCodice(79286, '47134', { y: 600 })];

    expect(validaImportFinale(payload(refs, 2))).toEqual({ refs, report: report(2), scartate: 0 });
  });

  it('la coerenza del report si verifica sulle referenze arrivate, prima di togliere i doppioni', () => {
    // Il plugin conta anche il doppione: un report che non lo conta non e coerente
    expect(() => validaImportFinale(payload([soloMastro(77248), conCodice(77248, '650363')], 1)))
      .toThrow('Il report del plugin non e coerente con le referenze finali');
  });
});
