import { describe, expect, it } from 'vitest';
import { DATI_API_CONADCNO } from '../../agenzia_lib/conadcno/dati-api';
import { EAN_DI_PROVA, SORGENTI_PROVA } from '../datiProvaApi';

// Dati d'esempio delle chiavi di prova: stessa forma dei dati veri, nessun legame con dati reali.

type Riga = Record<string, unknown>;
const storia = DATI_API_CONADCNO.find(d => d.codice === 'storia_referenza')!;
const leggi = (parametri: Record<string, unknown>) => storia.leggi(SORGENTI_PROVA, parametri, 'gdo-qualunque') as Promise<Riga[]>;
const SEMPRE = { dal: null, al: null };

describe('SORGENTI_PROVA', () => {
  it('l\'EAN d\'esempio è in tutti e tre i volantini d\'esempio; un altro EAN in nessuno', async () => {
    expect((await SORGENTI_PROVA.volantini.conEan('gdo-qualunque', EAN_DI_PROVA, SEMPRE)).map(v => v.id)).toEqual(['prova-kit-1', 'prova-kit-2', 'prova-kit-3']);
    expect(await SORGENTI_PROVA.volantini.conEan('gdo-qualunque', '8001234567890', SEMPRE)).toEqual([]);
  });

  it('i volantini rispettano le date', async () => {
    expect((await SORGENTI_PROVA.volantini.conEan('g', EAN_DI_PROVA, { dal: '2026-10-15', al: null })).map(v => v.id)).toEqual(['prova-kit-2', 'prova-kit-3']);
    expect((await SORGENTI_PROVA.volantini.conEan('g', EAN_DI_PROVA, { dal: null, al: '2026-06-30' })).map(v => v.id)).toEqual(['prova-kit-1']);
  });

  it('gli insight d\'esempio hanno i box con la posizione e il PDF; un volantino sconosciuto non si trova', async () => {
    const insight = await SORGENTI_PROVA.insight.getFlyerInsights('prova-kit-2', { idGdo: 'g' });
    expect(insight.pdf).toEqual({ idOlimpoCloud: 'prova-pdf-2', pagine: 2 });
    expect((insight.box as Riga[]).map(b => b.geometria)).toEqual([{ x: 0.05, y: 0.1, w: 0.4, h: 0.3 }, { x: 0.5, y: 0.1, w: 0.4, h: 0.3 }]);
    await expect(SORGENTI_PROVA.insight.getFlyerInsights('sconosciuto', { idGdo: 'g' })).rejects.toMatchObject({ httpStatus: 404 });
  });

  it('il ritaglio d\'esempio è un JPEG in base64, uguale per ogni box', async () => {
    const ritaglio = await SORGENTI_PROVA.immagini.ritaglio({ idOlimpo: 'prova-pdf-1', pagina: 1, geometria: { x: 0, y: 0, w: 1, h: 1 } });
    expect(ritaglio).toMatch(/^data:image\/jpeg;base64,\/9j\//);
    expect(Buffer.from(ritaglio!.split(',')[1], 'base64').subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
  });

  it('il codice dell\'iniziativa viene dal nome della promozione d\'esempio', () => {
    expect(SORGENTI_PROVA.codiceIniziativa('Autunno (esempio)')).toBe('ES01');
    expect(SORGENTI_PROVA.codiceIniziativa('Altro')).toBeNull();
  });

  it('la storia dell\'EAN d\'esempio passa dalla stessa lettura dei dati veri', async () => {
    const righe = await leggi({ ean: EAN_DI_PROVA });
    expect(righe.map(r => [r.volantino && (r.volantino as Riga).id, r.periodo, r.prezzo])).toEqual([
      ['prova-kit-1', 'storico', 0.99], ['prova-kit-2', 'attivi', 0.89], ['prova-kit-3', 'prossimi', 0.79],
    ]);
    expect(righe[1].promozione).toEqual({ id: 'prova-promo-2', nome: 'Autunno (esempio)', codice_iniziativa: 'ES01', valida_dal: '2026-10-01', valida_al: '2026-10-31' });
  });

  it('i dati sono esplicitamente d\'esempio: nessun nome reale', async () => {
    const testo = JSON.stringify(await leggi({ ean: EAN_DI_PROVA }));
    expect(testo).not.toMatch(/conad|coop|esselunga/i);
    expect(testo).toContain('(esempio)');
  });
});
