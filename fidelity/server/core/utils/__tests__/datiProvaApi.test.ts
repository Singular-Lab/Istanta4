import { describe, expect, it } from 'vitest';
import { CATALOGO_DATI_API } from '../catalogoDatiApi';
import { SORGENTI_PROVA } from '../datiProvaApi';

// Dati d'esempio delle chiavi di prova: stessa forma dei dati veri, nessun legame con dati reali.

const leggi = (codice: string, parametri: Record<string, unknown> = {}) => CATALOGO_DATI_API.find(d => d.codice === codice)!.leggi(SORGENTI_PROVA, parametri, 'gdo-qualunque');

describe('SORGENTI_PROVA', () => {
  it('ogni dato del catalogo risponde con righe d\'esempio', async () => {
    const parametri: Record<string, Record<string, unknown>> = {
      prodotti: { template: ['t'] }, file: { tipo_export: ['VOL'] }, volantini_punto_vendita: { idPuntoVendita: 'prova-pv-1' },
      insight_volantino: { idKit: 'prova-kit-1' }, confronto_edizione: { idKit: 'prova-kit-1' },
    };
    for (const d of CATALOGO_DATI_API) {
      const righe = await leggi(d.codice, { ...(d.parametri.find(p => p.nome === 'periodo') ? { periodo: 'attivi' } : {}), ...(parametri[d.codice] ?? {}) });
      expect(righe.length, d.codice).toBeGreaterThan(0);
    }
  });

  it('i volantini rispettano il periodo e i filtri, e la promozione esce senza il campo interno', async () => {
    const attivi = await leggi('volantini', { periodo: 'attivi' }) as { promo: Record<string, unknown>; area: { id: string } }[];
    const storico = await leggi('volantini', { periodo: 'storico' }) as unknown[];
    expect(attivi).toHaveLength(2);
    expect(storico).toHaveLength(2);
    expect(attivi[0].promo).not.toHaveProperty('periodo');
    expect(await leggi('volantini', { periodo: 'attivi', idArea: 'prova-area-2' })).toHaveLength(1);
    expect(await leggi('volantini', { periodo: 'attivi', cerca: 'non-esiste' })).toHaveLength(0);
  });

  it('i punti vendita si filtrano come i veri e un punto vendita sconosciuto non ha volantini', async () => {
    expect(await leggi('punti_vendita', { regione: 'lazio' })).toHaveLength(1);
    expect(await leggi('punti_vendita', {})).toHaveLength(3);
    expect(await leggi('volantini_punto_vendita', { idPuntoVendita: 'sconosciuto' })).toEqual([]);
  });

  it('il confronto c\'è solo per il primo volantino d\'esempio', async () => {
    expect(await leggi('confronto_edizione', { idKit: 'prova-kit-1' })).toHaveLength(1);
    expect(await leggi('confronto_edizione', { idKit: 'prova-kit-3' })).toEqual([]);
  });

  it('i dati sono esplicitamente d\'esempio: nessun nome reale', async () => {
    const testo = JSON.stringify(await Promise.all(CATALOGO_DATI_API.map(d => leggi(d.codice, { periodo: 'attivi', template: ['t'], tipo_export: ['VOL'], idPuntoVendita: 'prova-pv-1', idKit: 'prova-kit-1' }))));
    expect(testo).not.toMatch(/conad|coop|esselunga/i);
    expect(testo).toContain('(esempio)');
  });
});
