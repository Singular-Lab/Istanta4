import { randomUUID } from 'node:crypto';
import { beforeEach, expect, it } from 'vitest';
import { describeConDatabase, svuotaTabelle, usaDatabase } from '../../../__tests__/integrazione/database';
import { creaGdo } from '../../../__tests__/integrazione/dati';
import { Config } from '../../models/config';
import { dimenticaGdoCliente } from '../../services/configPerGdo';
import { ConfigWebpliantGdoRepository } from '../ConfigWebpliantGdoRepository';

// Spec impostazioni-gdo, "Salvataggio di una sezione": il colore della GDO si salva sulla riga config
// che WebPliant legge, senza toccare webpliant. Su PostgreSQL vero, perche' il salvataggio falliva
// nella validazione di Sequelize (il validatore di modello di Config vuole webpliant anche in un
// update del solo colore), che i test del servizio con il repository finto non eseguono.
describeConDatabase('ConfigWebpliantGdoRepository', () => {
  usaDatabase();
  const repository = new ConfigWebpliantGdoRepository();
  const webpliant = { css_text: '.box{color:red}', stili: [] };

  beforeEach(async () => {
    dimenticaGdoCliente();
    await svuotaTabelle('config', 'gdo');
  });

  /** La riga config dell'installazione (senza GDO): quella che le Impostazioni GDO leggono e scrivono. */
  const creaRigaConfig = async (colore: string | null = null): Promise<string> => {
    const id = randomUUID();
    await Config.create({ id, webpliant, id_gdo_config: null, ...(colore ? { color: colore } : {}) });
    return id;
  };

  it('aggiornaColore salva il colore della GDO e lascia webpliant com\'era', async () => {
    const idGdo = await creaGdo();
    const id = await creaRigaConfig();

    await repository.aggiornaColore(idGdo, '#c62828');

    expect(await repository.leggi(idGdo)).toEqual({ id, colore: '#c62828', webpliant });
  });

  it('aggiornaColore con null toglie il colore della GDO', async () => {
    const idGdo = await creaGdo();
    const id = await creaRigaConfig('#c62828');

    await repository.aggiornaColore(idGdo, null);

    expect(await repository.leggi(idGdo)).toEqual({ id, colore: null, webpliant });
  });
});
