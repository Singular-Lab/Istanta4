import { describe, expect, it } from 'vitest';
import { creaGdo, creaKitRuntime } from '../../../../__tests__/integrazione/dati';
import { paginaCollegamentoVolantini } from '../collegamento-volantini';

// I dati di prova hanno sempre il canale SS e l'area TO
const CODICI = { codicePromo: 'P2620', codiceCanale: 'SS', codiceArea: 'TO' };

describe('collegamento CONAD CNO sul database', () => {
  it('trova la promozione con volantini pubblicati e i suoi filtri', async () => {
    const kit = await creaKitRuntime({ nomePromo: 'P2620_KIT_TOSCANA' });

    expect(await paginaCollegamentoVolantini(CODICI, { idGdo: kit.idGdo }))
      .toBe(`/volantini/promozioni/${kit.idPromo}?canale=${kit.idCanale}&area=${kit.idArea}`);
    expect(await paginaCollegamentoVolantini({ codiceArea: 'to' }, { idGdo: kit.idGdo }))
      .toBe(`/volantini/attivi?area=${kit.idArea}`);
  });

  it('trova la promozione e il canale dai codici come li scrive CONAD CNO', async () => {
    const kit = await creaKitRuntime({ nomePromo: 'P2701_VOL_07-01-27' });

    expect(await paginaCollegamentoVolantini({ codicePromo: '2701P', codiceCanale: 'superstore' }, { idGdo: kit.idGdo }))
      .toBe(`/volantini/promozioni/${kit.idPromo}?canale=${kit.idCanale}`);
  });

  it('ricava il periodo dai volantini pubblicati di una promozione conclusa', async () => {
    const kit = await creaKitRuntime({ nomePromo: 'P2620_KIT_TOSCANA', statoPromo: 'ARCHIVIATA' });
    const ambito = { idGdo: kit.idGdo };

    expect(await paginaCollegamentoVolantini({ codicePromo: 'P2620' }, ambito)).toBe(`/volantini/promozioni/${kit.idPromo}`);
    expect(await paginaCollegamentoVolantini({ codiceArea: 'TO' }, ambito)).toBe(`/volantini/storico?area=${kit.idArea}`);
    expect(await paginaCollegamentoVolantini({ codicePromo: 'P262' }, ambito)).toBe('/volantini/storico?cerca=P262');
  });

  it('non trova promozioni di un\'altra GDO, eliminate, senza kit pubblicati o solo POP', async () => {
    const altra = await creaKitRuntime({ nomePromo: 'P2620_KIT_TOSCANA' });
    const idGdo = await creaGdo();
    await creaKitRuntime({ idGdo, nomePromo: 'P2620_ELIMINATA', statoPromo: 'ELIMINATA' });
    await creaKitRuntime({ idGdo, nomePromo: 'P2620_IN_LAVORAZIONE', statoLavorazione: 'IN_LAVORAZIONE' });
    await creaKitRuntime({ idGdo, nomePromo: 'P2620_POP', tipoLavorazione: 2, nomeFormato: 'POP' });

    expect(altra.idGdo).not.toBe(idGdo);
    expect(await paginaCollegamentoVolantini(CODICI, { idGdo })).toBe('/volantini/attivi?cerca=P2620');
    expect(await paginaCollegamentoVolantini(CODICI, 'nessuna')).toBe('/volantini/attivi?cerca=P2620');
  });
});
