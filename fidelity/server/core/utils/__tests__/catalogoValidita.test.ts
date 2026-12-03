import { describe, expect, it } from 'vitest';
import { datoDelCatalogo } from '../catalogoDatiApi';
import { SORGENTI_PROVA } from '../datiProvaApi';
import { risolviParametri } from '../parametriApi';

const leggi = async (codice: string, richiesti: Record<string, unknown>) => {
  const dato = datoDelCatalogo(codice)!;
  return dato.leggi(SORGENTI_PROVA, risolviParametri(dato.parametri, richiesti), 'gdo-prova') as Promise<{ promozione?: { id: string }; id?: string }[]>;
};
const promo = (righe: { promozione?: { id: string } }[]) => [...new Set(righe.map(r => r.promozione?.id))].sort();

describe('validità sui dati del catalogo', () => {
  it('i dati con validità offrono valida_dal, valida_al e valida_come', () => {
    for (const codice of ['volantini', 'promozioni', 'volantini_punto_vendita']) {
      expect(datoDelCatalogo(codice)!.parametri.map(p => p.nome)).toEqual(expect.arrayContaining(['valida_dal', 'valida_al', 'valida_come']));
    }
    for (const codice of ['punti_vendita', 'prodotti_volantino', 'sintesi_volantino']) {
      expect(datoDelCatalogo(codice)!.parametri.map(p => p.nome)).not.toContain('valida_dal');
    }
  });
  it('senza date la chiamata è un errore PARAMETRO_MANCANTE su valida_dal', () => {
    for (const codice of ['volantini', 'promozioni']) {
      expect(() => risolviParametri(datoDelCatalogo(codice)!.parametri, {})).toThrow(expect.objectContaining({ details: { codice: 'PARAMETRO_MANCANTE', parametro: 'valida_dal' } }));
    }
    expect(() => risolviParametri(datoDelCatalogo('volantini_punto_vendita')!.parametri, { id_punto_vendita: 'prova-pv-1' }))
      .toThrow(expect.objectContaining({ details: { codice: 'PARAMETRO_MANCANTE', parametro: 'valida_dal' } }));
  });
  it('periodo e anno sono parametri sconosciuti', () => {
    expect(() => risolviParametri(datoDelCatalogo('volantini')!.parametri, { periodo: 'attivi', valida_dal: 'oggi' }))
      .toThrow(expect.objectContaining({ details: { codice: 'PARAMETRO_SCONOSCIUTO', parametro: 'periodo' } }));
    expect(() => risolviParametri(datoDelCatalogo('promozioni')!.parametri, { anno: 2026, valida_dal: 'oggi' }))
      .toThrow(expect.objectContaining({ details: { codice: 'PARAMETRO_SCONOSCIUTO', parametro: 'anno' } }));
  });
  it('con un intervallo legge tutti i periodi, anche il passato e il futuro', async () => {
    expect(promo(await leggi('volantini', { valida_dal: '2026-06-15', valida_al: '2026-12-15' }))).toEqual(['prova-promo-1', 'prova-promo-2', 'prova-promo-3']);
    expect(promo(await leggi('volantini', { valida_dal: '2026-07-01', valida_al: '2026-12-15' }))).toEqual(['prova-promo-1', 'prova-promo-2']);
    expect(promo(await leggi('volantini', { valida_dal: '2026-06-01', valida_al: '2026-06-30' }))).toEqual(['prova-promo-3']);
  });
  it('un solo estremo', async () => {
    expect(promo(await leggi('volantini', { valida_dal: '2026-12-01' }))).toEqual(['prova-promo-2']);
    expect(promo(await leggi('volantini', { valida_al: '2026-06-30' }))).toEqual(['prova-promo-3']);
  });
  it('ogni riga dice il suo periodo', async () => {
    const righe = await leggi('volantini', { valida_dal: '2026-01-01', valida_al: '2026-12-31' }) as { periodo?: string; promozione?: { id: string } }[];
    expect(new Map(righe.map(r => [r.promozione?.id, r.periodo]))).toEqual(new Map([['prova-promo-2', 'prossimi'], ['prova-promo-1', 'attivi'], ['prova-promo-3', 'storico']]));
  });
  it('i volantini di un punto vendita sono di ogni periodo nell\'intervallo', async () => {
    const righe = await leggi('volantini_punto_vendita', { id_punto_vendita: 'prova-pv-1', valida_dal: '2026-06-01', valida_al: '2026-06-30' }) as { periodo?: string }[];
    expect(righe.length).toBeGreaterThan(0);
    expect(new Set(righe.map(r => r.periodo))).toEqual(new Set(['storico']));
  });
  it('le promozioni non si ripetono e la validità si legge al primo livello', async () => {
    const righe = await leggi('promozioni', { valida_dal: '2026-01-01', valida_al: '2026-12-31' });
    expect(righe).toHaveLength(3);
    expect((await leggi('promozioni', { valida_dal: '2026-12-01' })).map(r => r.id)).toEqual(['prova-promo-2']);
  });
  it('un intervallo invertito è un errore', () => {
    expect(() => risolviParametri(datoDelCatalogo('volantini')!.parametri, { valida_dal: '2026-02-01', valida_al: '2026-01-01' })).toThrow();
  });
});
