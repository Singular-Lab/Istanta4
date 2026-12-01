import { beforeEach, expect, it } from 'vitest';
import { RUOLO_UTENTE_GDO, STATO_ORDINI_STAMPA, STATO_PROMO } from '../../../../lib/enums';
import { describeConDatabase, svuotaTabelle, usaDatabase } from '../../../__tests__/integrazione/database';
import { creaKitRuntime, creaUtenteConRuolo } from '../../../__tests__/integrazione/dati';
import type { IGdoService } from '../../interfaces/IGdoService';
import type { IKitRuntimeService } from '../../interfaces/IKitRuntimeService';
import { OrdiniDiStampa } from '../../models/ordini_di_stampa';
import { OrdiniStampaService } from '../OrdiniStampaService';

describeConDatabase('Ordini di stampa su PostgreSQL', () => {
  usaDatabase();
  beforeEach(async () => svuotaTabelle('utenti', 'gdo', 'promo', 'formati', 'ordini_stampa'));

  it('due richieste concorrenti aprono lo stesso ordine e ne creano uno solo', async () => {
    const { idPromo } = await creaKitRuntime({ statoPromo: STATO_PROMO.IN_LAVORAZIONE });
    const { idUtente } = await creaUtenteConRuolo(Object.values(RUOLO_UTENTE_GDO)[0]);
    const data = {
      id_promo_ordinistampa: idPromo,
      idutente_ordinistampa: idUtente,
      stato_ordinistampa: STATO_ORDINI_STAMPA.IN_REVISIONE,
      data_di_conferma_ordinistampa: new Date().toISOString(),
    };
    const workerA = new OrdiniStampaService({} as IGdoService, {} as IKitRuntimeService);
    const workerB = new OrdiniStampaService({} as IGdoService, {} as IKitRuntimeService);

    const [a, b] = await Promise.all([workerA.creaOrdineDiStampa(data), workerB.creaOrdineDiStampa(data)]);

    expect([a.creato, b.creato].sort()).toEqual([false, true]);
    expect(a.ordine.id_ordinistampa).toBeTruthy();
    expect(a.ordine.id_ordinistampa).toBe(b.ordine.id_ordinistampa);
    expect(await OrdiniDiStampa.count({ where: { id_promo_ordinistampa: idPromo } })).toBe(1);
  });
});
