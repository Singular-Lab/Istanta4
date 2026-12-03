import { describe, expect, it } from 'vitest';
import { CATALOGO_DATI_API } from '../catalogoDatiApi';
import { SORGENTI_PROVA } from '../datiProvaApi';

// Dati d'esempio delle chiavi di prova: stessa forma dei dati veri, nessun legame con dati reali.

type Riga = Record<string, unknown>;
const leggi = (codice: string, parametri: Record<string, unknown> = {}) =>
  CATALOGO_DATI_API.find(d => d.codice === codice)!.leggi(SORGENTI_PROVA, parametri, 'gdo-qualunque') as Promise<Riga[]>;

const PARAMETRI: Record<string, Record<string, unknown>> = {
  prodotti_volantino: { id_volantino: 'prova-kit-1' }, sintesi_volantino: { id_volantino: 'prova-kit-1' },
  file_volantino: { id_volantino: 'prova-kit-1' }, confronto_edizione: { id_volantino: 'prova-kit-1' },
  volantini_punto_vendita: { id_punto_vendita: 'prova-pv-1' },
};
/** Il mese della promozione attiva d'esempio: i dati con validità si leggono solo per date. */
const OTTOBRE = { valida_dal: '2026-10-01', valida_al: '2026-10-31' };
const GIUGNO = { valida_dal: '2026-06-01', valida_al: '2026-06-30' };
const parametriDi = (codice: string) => ({ ...(CATALOGO_DATI_API.find(d => d.codice === codice)!.validita ? OTTOBRE : {}), ...PARAMETRI[codice] });

describe('SORGENTI_PROVA', () => {
  it('ogni dato del catalogo risponde con righe d\'esempio', async () => {
    for (const d of CATALOGO_DATI_API) {
      expect((await leggi(d.codice, parametriDi(d.codice))).length, d.codice).toBeGreaterThan(0);
    }
  });

  it('i volantini rispettano le date e i filtri, e la promozione esce nella forma comune', async () => {
    const ottobre = await leggi('volantini', OTTOBRE);
    expect(ottobre).toHaveLength(2);
    expect(ottobre.map(r => r.periodo)).toEqual(['attivi', 'attivi']);
    const giugno = await leggi('volantini', GIUGNO);
    expect(giugno.map(r => r.periodo)).toEqual(['storico', 'storico']);
    expect(ottobre[0].promozione).toEqual({ id: 'prova-promo-1', nome: 'Autunno (esempio)', codice_iniziativa: 'ES01', valida_dal: '2026-10-01', valida_al: '2026-10-31' });
    expect(await leggi('volantini', { ...OTTOBRE, id_area: 'prova-area-2' })).toHaveLength(1);
    expect(await leggi('volantini', { ...OTTOBRE, cerca: 'non-esiste' })).toHaveLength(0);
  });

  it('ogni promozione d\'esempio ha una copertina per volantino, solo dei volantini che corrispondono ai filtri', async () => {
    const [promozione] = await leggi('promozioni', OTTOBRE);
    expect(promozione.numero_volantini).toBe(2);
    expect(promozione.copertine).toEqual([
      expect.objectContaining({ id_volantino: 'prova-kit-1', area: { id: 'prova-area-1', nome: 'Area Nord (esempio)' }, id_file: 'prova-file-1', anteprima: '/olimpo/materiali/getThumbnailMaterialePdfs?id=prova-1' }),
      expect.objectContaining({ id_volantino: 'prova-kit-2', id_file: 'prova-file-2' }),
    ]);
    const [filtrata] = await leggi('promozioni', { ...OTTOBRE, id_area: 'prova-area-2' });
    expect(filtrata.numero_volantini).toBe(2);
    expect((filtrata.copertine as Riga[]).map(c => c.id_volantino)).toEqual(['prova-kit-2']);
  });

  it('i prodotti d\'esempio hanno prezzi, reparto, posizione e foto; un volantino sconosciuto non si trova', async () => {
    const prodotti = await leggi('prodotti_volantino', { id_volantino: 'prova-kit-1' });
    expect(prodotti).toHaveLength(4);
    expect(prodotti[0]).toMatchObject({ pagina: 1, prezzo: 0.89, prezzo_barrato: 1.19, sconto_percentuale: 25.21, reparto: { codice: '10' }, posizione: { x: 0.05, y: 0.1, larghezza: 0.4, altezza: 0.3 }, spazio_percentuale: 12.12 });
    expect(prodotti[0].dati_installazione).toEqual([{ campo_esempio: 'valore 1 (esempio)' }]);
    await expect(leggi('prodotti_volantino', { id_volantino: 'sconosciuto' })).rejects.toMatchObject({ httpStatus: 404 });
  });

  it('la sintesi d\'esempio ha i dati della pagina del volantino: Private Labels, pagine con sezione, menabò e sottocosto', async () => {
    const [sintesi] = await leggi('sintesi_volantino', { id_volantino: 'prova-kit-1' });
    expect(sintesi).toMatchObject({ pagine: 2, prodotti: 4, prodotti_per_pagina: 2, prodotti_fidelity: 1, sottocosto: 1 });
    expect(sintesi.private_labels).toMatchObject({
      prodotti: 1,
      linee: [{ codice: 'linea_esempio', logo: '/olimpo/foto/getThumbNailOnDemand?guidId=prova-logo-1', prodotti: 1 }],
      bolli: [{ codice: 'bollo_esempio', logo: null }],
    });
    expect((sintesi.elenco_pagine as Riga[]).map(p => [p.pagina, p.prodotti, (p.sezione as Riga | null)?.nome])).toEqual([[1, 2, 'Esempio uno'], [2, 2, 'Esempio uno']]);
    expect(sintesi.menabo).toEqual([{ nome: 'Esempio uno', pagine: [1, 2] }]);
    expect(sintesi.elenco_sottocosto).toEqual([expect.objectContaining({ id: 'prova-kit-1-ref-4', pagina: 2 })]);
  });

  it('i punti vendita si filtrano come i veri e un punto vendita sconosciuto non si trova', async () => {
    expect(await leggi('punti_vendita', { regione: 'lazio' })).toHaveLength(1);
    expect(await leggi('punti_vendita', {})).toHaveLength(3);
    await expect(leggi('volantini_punto_vendita', { ...OTTOBRE, id_punto_vendita: 'sconosciuto' })).rejects.toMatchObject({ httpStatus: 404 });
  });

  it('i file d\'esempio hanno il download e si scaricano come PDF d\'esempio; un file sconosciuto non si trova', async () => {
    const [file] = await leggi('file_volantino', { id_volantino: 'prova-kit-1' });
    expect(file.download).toBe('/api/v1/q/file_volantino/prova-file-1/download');
    const scaricato = await SORGENTI_PROVA.consultazione.scaricaFile('prova-file-1', { idGdo: 'gdo-qualunque' });
    expect(scaricato).toMatchObject({ nome: 'volantino-1.pdf', mime: 'application/pdf' });
    expect(scaricato.contenuto.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(scaricato.contenuto.toString('latin1')).toContain('(esempio)');
    await expect(SORGENTI_PROVA.consultazione.scaricaFile('sconosciuto', { idGdo: 'gdo-qualunque' })).rejects.toMatchObject({ httpStatus: 404 });
  });

  it('il confronto c\'è solo per il primo volantino d\'esempio', async () => {
    expect(await leggi('confronto_edizione', { id_volantino: 'prova-kit-1' })).toHaveLength(1);
    expect(await leggi('confronto_edizione', { id_volantino: 'prova-kit-3' })).toEqual([]);
  });

  it('i dati sono esplicitamente d\'esempio: nessun nome reale', async () => {
    const testo = JSON.stringify(await Promise.all(CATALOGO_DATI_API.map(d => leggi(d.codice, parametriDi(d.codice)))));
    expect(testo).not.toMatch(/conad|coop|esselunga/i);
    expect(testo).toContain('(esempio)');
  });
});
