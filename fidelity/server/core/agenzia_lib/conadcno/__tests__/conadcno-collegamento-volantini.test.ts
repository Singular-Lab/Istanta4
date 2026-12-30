import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../db', () => ({ sequelize: { query: vi.fn() } }));

import { paginaCollegamentoVolantini, type RigaCollegamento } from '../collegamento-volantini';

const GDO = { idGdo: 'gdo-1' };
const SS = { id_canale: 'id-ss', codice_canale: 'SS' };
const CY = { id_canale: 'id-cy', codice_canale: 'CY' };
const TO = { id_area: 'id-to', codice_area: 'TO' };
const EM = { id_area: 'id-em', codice_area: 'EM' };

const riga = (id: string, nome: string, altro: Partial<RigaCollegamento> = {}): RigaCollegamento => ({
  id_promo: id, nome_promo: nome, stato_promo: 'VALIDA', validita_dal: '2026-12-01T00:00:00Z', ...SS, ...TO, ...altro,
});

const pagina = (codici: Parameters<typeof paginaCollegamentoVolantini>[0], righe: RigaCollegamento[] = []) =>
  paginaCollegamentoVolantini(codici, GDO, async () => righe);

describe('conadcno: pagina del collegamento esterno verso i volantini', () => {
  it('senza codici apre Volantini Attivi senza leggere nulla', async () => {
    const leggi = vi.fn();
    expect(await paginaCollegamentoVolantini({}, GDO, leggi)).toBe('/volantini/attivi');
    expect(leggi).not.toHaveBeenCalled();
  });

  it('legge solo nell\'ambito di GDO dell\'utente', async () => {
    const leggi = vi.fn().mockResolvedValue([]);
    await paginaCollegamentoVolantini({ codicePromo: 'P2620' }, GDO, leggi);
    expect(leggi).toHaveBeenCalledWith(GDO, 'P2620');
  });

  it('senza codicePromo filtra Volantini Attivi per canale e area', async () => {
    const righe = [riga('p1', 'P2620_KIT'), riga('p2', 'P2621_KIT', { ...CY, ...EM })];
    expect(await pagina({ codiceCanale: 'cy', codiceArea: 'TO' }, righe)).toBe('/volantini/attivi?canale=id-cy&area=id-to');
    expect(await pagina({ codiceArea: 'TO' }, righe)).toBe('/volantini/attivi?area=id-to');
  });

  it('senza codicePromo apre il primo periodo che ha volantini del canale e dell\'area', async () => {
    const attiva = riga('p1', 'P2620_KIT', EM);
    const prossima = riga('p2', 'P2621_KIT', { stato_promo: 'IN_LAVORAZIONE' });
    const conclusa = riga('p3', 'P2610_KIT', { stato_promo: 'ARCHIVIATA' });
    const diCy = riga('p4', 'P2611_KIT', { stato_promo: 'ARCHIVIATA', ...CY });

    expect(await pagina({ codiceArea: 'TO' }, [conclusa, prossima, attiva])).toBe('/volantini/prossimi?area=id-to');
    expect(await pagina({ codiceArea: 'TO' }, [conclusa, attiva])).toBe('/volantini/storico?area=id-to');
    expect(await pagina({ codiceArea: 'TO' }, [conclusa, prossima, riga('p5', 'P2622_KIT')])).toBe('/volantini/attivi?area=id-to');
    // Il canale e l'area devono essere dello stesso volantino
    expect(await pagina({ codiceCanale: 'CY', codiceArea: 'TO' }, [attiva, prossima, diCy]))
      .toBe('/volantini/storico?canale=id-cy&area=id-to');
  });

  it('senza un canale o un\'area riconosciuti apre Volantini Attivi', async () => {
    expect(await pagina({ codiceCanale: 'XX' }, [riga('p1', 'P2610_KIT', { stato_promo: 'ARCHIVIATA' })])).toBe('/volantini/attivi');
  });

  it('apre la promozione riconosciuta in qualunque periodo', async () => {
    for (const stato_promo of ['IN_LAVORAZIONE', 'VALIDA', 'ARCHIVIATA']) {
      expect(await pagina({ codicePromo: 'P2620' }, [riga('p1', 'P2620_KIT', { stato_promo })])).toBe('/volantini/promozioni/p1');
    }
  });

  it('apre la promozione dal codice iniziativa o dal nome intero, senza distinguere le maiuscole', async () => {
    const righe = [riga('p1', 'P2620_KIT_TOSCANA')];
    expect(await pagina({ codicePromo: 'p2620' }, righe)).toBe('/volantini/promozioni/p1');
    expect(await pagina({ codicePromo: 'P2620_KIT_TOSCANA' }, righe)).toBe('/volantini/promozioni/p1');
    expect(await pagina({ codicePromo: 'P2620', codiceCanale: 'SS', codiceArea: 'TO' }, righe))
      .toBe('/volantini/promozioni/p1?canale=id-ss&area=id-to');
  });

  it('un codice solo contenuto nel nome non basta: cerca il codice in Volantini Attivi', async () => {
    expect(await pagina({ codicePromo: 'P262' }, [riga('p1', 'P2620_KIT')])).toBe('/volantini/attivi?cerca=P262');
  });

  it('cerca il codice parziale nel primo periodo che ha promozioni con quel testo', async () => {
    const prossima = riga('p1', 'P2620_KIT', { stato_promo: 'IN_LAVORAZIONE' });
    const conclusa = riga('p2', 'P2621_KIT', { stato_promo: 'ARCHIVIATA' });
    expect(await pagina({ codicePromo: 'P262' }, [conclusa, prossima])).toBe('/volantini/prossimi?cerca=P262');
    expect(await pagina({ codicePromo: 'P262' }, [conclusa])).toBe('/volantini/storico?cerca=P262');
  });

  it('un codice sconosciuto resta un testo da cercare, mai un indirizzo', async () => {
    expect(await pagina({ codicePromo: 'https://altro.it/?a=1&b' })).toBe('/volantini/attivi?cerca=https%3A%2F%2Faltro.it%2F%3Fa%3D1%26b');
  });

  it('un canale o un\'area che la promozione non ha non filtrano', async () => {
    expect(await pagina({ codicePromo: 'P2620', codiceCanale: 'XX', codiceArea: 'TO' }, [riga('p1', 'P2620_KIT')]))
      .toBe('/volantini/promozioni/p1?area=id-to');
  });

  describe('codici come li scrive CONAD CNO', () => {
    it('apre la promozione e il canale di 2701P e superstore', async () => {
      const leggi = vi.fn().mockResolvedValue([riga('p1', 'P2701_VOL_07-01-27')]);
      expect(await paginaCollegamentoVolantini({ codicePromo: '2701P', codiceCanale: 'superstore' }, GDO, leggi))
        .toBe('/volantini/promozioni/p1?canale=id-ss');
      expect(leggi).toHaveBeenCalledWith(GDO, 'P2701');
    });

    it.each([
      ['2701P', 'p'],
      ['2701p', 'p'],
      ['2701LP', 'lp'],
      ['2701A', 'a'],
    ])('la promozione %s e\' solo quella con le stesse lettere', async (codicePromo, id) => {
      const righe = [riga('lp', 'LP2701_LAZIO_07-01-27'), riga('a', 'A2701_SC_08-01-27'), riga('p', 'P2701_VOL_07-01-27')];
      expect(await pagina({ codicePromo }, righe)).toBe(`/volantini/promozioni/${id}`);
    });

    it('un codice senza promozione si cerca come lo scrive Fidelity', async () => {
      expect(await pagina({ codicePromo: '2701P', codiceCanale: 'superstore' })).toBe('/volantini/attivi?cerca=P2701');
    });

    it.each([
      ['superstore', 'SS'],
      ['super', 'CN'],
      ['city', 'CY'],
      ['iper', 'SC'],
      ['petstore', 'PT'],
      ['benessity', 'BY'],
      ['SuperStore', 'SS'],
    ])('il canale %s e\' %s', async (codiceCanale, codice) => {
      const righe = ['SS', 'CN', 'CY', 'SC', 'PT', 'BY'].map(canale =>
        riga('p1', 'P2701_VOL', { id_canale: `id-${canale}`, codice_canale: canale }));
      expect(await pagina({ codicePromo: '2701P', codiceCanale }, righe)).toBe(`/volantini/promozioni/p1?canale=id-${codice}`);
      expect(await pagina({ codiceCanale }, righe)).toBe(`/volantini/attivi?canale=id-${codice}`);
    });

    it.each(['ecommerce', 'parafarmacia', '9', 'constructor'])('il canale %s non filtra', async codiceCanale => {
      const righe = [riga('p1', 'P2701_VOL')];
      expect(await pagina({ codicePromo: '2701P', codiceCanale }, righe)).toBe('/volantini/promozioni/p1');
      expect(await pagina({ codiceCanale }, righe)).toBe('/volantini/attivi');
    });
  });

  describe('piu\' promozioni con lo stesso codice', () => {
    it('sceglie quella con un volantino del canale e dell\'area chiesti', async () => {
      const righe = [riga('p1', 'P2620_KIT_EMILIA', EM), riga('p2', 'P2620_KIT_TOSCANA', { stato_promo: 'ARCHIVIATA' })];
      expect(await pagina({ codicePromo: 'P2620', codiceArea: 'TO' }, righe)).toBe('/volantini/promozioni/p2?area=id-to');
    });

    it('preferisce quella in corso, poi la prossima, poi la piu\' recente conclusa', async () => {
      const vecchia = riga('vecchia', 'P2620_A', { stato_promo: 'ARCHIVIATA', validita_dal: '2026-01-01T00:00:00Z' });
      const recente = riga('recente', 'P2620_B', { stato_promo: 'ARCHIVIATA', validita_dal: '2026-06-01T00:00:00Z' });
      const lontana = riga('lontana', 'P2620_C', { stato_promo: 'PIANIFICATA', validita_dal: '2027-06-01T00:00:00Z' });
      const vicina = riga('vicina', 'P2620_D', { stato_promo: 'PIANIFICATA', validita_dal: '2027-01-01T00:00:00Z' });
      const inCorso = riga('in-corso', 'P2620_E');
      const apre = (righe: RigaCollegamento[]) => pagina({ codicePromo: 'P2620' }, righe);

      expect(await apre([vecchia, recente, lontana, vicina, inCorso])).toBe('/volantini/promozioni/in-corso');
      expect(await apre([vecchia, recente, lontana, vicina])).toBe('/volantini/promozioni/vicina');
      expect(await apre([vecchia, recente])).toBe('/volantini/promozioni/recente');
    });
  });
});
