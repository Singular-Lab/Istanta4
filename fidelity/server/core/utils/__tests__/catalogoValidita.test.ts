import { describe, expect, it } from 'vitest';
import { catalogoDi, datoDi } from '../catalogoDatiApi';
import { SORGENTI_PROVA } from '../datiProvaApi';
import { risolviParametri } from '../parametriApi';
import { creaFonte, datiDiProva } from './catalogoDiProva';

// La validità dei dati che la dichiarano: si leggono solo per date, con valida_dal, valida_al e valida_come.

const catalogo = catalogoDi(datiDiProva(creaFonte()));
const eventi = datoDi(catalogo, 'eventi')!;
const leggi = async (richiesti: Record<string, unknown>) =>
  ((await eventi.leggi(SORGENTI_PROVA, risolviParametri(eventi.parametri, richiesti), 'gdo-prova')) as { id: string }[]).map(r => r.id);

describe('validità sui dati del catalogo', () => {
  it('i dati con validità offrono valida_dal, valida_al e valida_come; gli altri no', () => {
    expect(eventi.parametri.map(p => p.nome)).toEqual(['luogo', 'valida_dal', 'valida_al', 'valida_come']);
    for (const codice of ['dettagli', 'scheda', 'costosi']) {
      expect(datoDi(catalogo, codice)!.parametri.map(p => p.nome)).not.toContain('valida_dal');
    }
  });

  it('senza date la chiamata è un errore PARAMETRO_MANCANTE su valida_dal', () => {
    expect(() => risolviParametri(eventi.parametri, { luogo: 'l1' })).toThrow(expect.objectContaining({ details: { codice: 'PARAMETRO_MANCANTE', parametro: 'valida_dal' } }));
  });

  it('periodo e anno sono parametri sconosciuti', () => {
    expect(() => risolviParametri(eventi.parametri, { luogo: 'l1', periodo: 'attivi', valida_dal: 'oggi' }))
      .toThrow(expect.objectContaining({ details: { codice: 'PARAMETRO_SCONOSCIUTO', parametro: 'periodo' } }));
    expect(() => risolviParametri(eventi.parametri, { luogo: 'l1', anno: 2026, valida_dal: 'oggi' }))
      .toThrow(expect.objectContaining({ details: { codice: 'PARAMETRO_SCONOSCIUTO', parametro: 'anno' } }));
  });

  it('con un intervallo legge passato e futuro, dalla validità che comincia più tardi', async () => {
    expect(await leggi({ luogo: 'l1', valida_dal: '2026-06-15', valida_al: '2026-12-15' })).toEqual(['v2', 'v1']);
    expect(await leggi({ luogo: 'l1', valida_dal: '2026-07-01', valida_al: '2026-12-15' })).toEqual(['v2']);
    expect(await leggi({ luogo: 'l2', valida_dal: '2026-06-01', valida_al: '2026-06-30' })).toEqual([]);
  });

  it('basta un solo estremo', async () => {
    expect(await leggi({ luogo: 'l1', valida_dal: '2026-10-15' })).toEqual(['v2']);
    expect(await leggi({ luogo: 'l1', valida_al: '2026-06-30' })).toEqual(['v1']);
  });

  it('valida_come sceglie la relazione con l\'intervallo', async () => {
    const ottobre = { luogo: 'l1', valida_dal: '2026-10-10', valida_al: '2026-10-20' };
    expect(await leggi({ ...ottobre, valida_come: 'contiene' })).toEqual(['v2']);
    expect(await leggi({ ...ottobre, valida_come: 'contenuta' })).toEqual([]);
    expect(await leggi({ luogo: 'l1', valida_dal: '2026-09-15', valida_al: '2026-10-05', valida_come: 'inizia' })).toEqual(['v2']);
    expect(() => risolviParametri(eventi.parametri, { ...ottobre, valida_come: 'sempre' })).toThrow(/uno fra/);
  });

  it('un intervallo invertito è un errore', () => {
    expect(() => risolviParametri(eventi.parametri, { luogo: 'l1', valida_dal: '2026-02-01', valida_al: '2026-01-01' })).toThrow();
  });
});
