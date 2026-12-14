import { randomUUID } from 'node:crypto';
import { beforeEach, expect, it } from 'vitest';
import { BadRequestError } from '../../../../lib/errors';
import { describeConDatabase, svuotaTabelle, usaDatabase } from '../../../__tests__/integrazione/database';
import { creaGdo, creaKitRuntime } from '../../../__tests__/integrazione/dati';
import { sequelize } from '../../db/SequelizeConnector';
import { ConsultazioneRepository } from '../../repositories/ConsultazioneRepository';
import { MaterialiRepository } from '../../repositories/MaterialiRepository';
import { ConsultazioneService } from '../ConsultazioneService';

// Il calendario promo su PostgreSQL (spec calendario-volantini): una riga per ogni promozione non
// eliminata della GDO dell'ambito che tocca il periodo, anche senza kit; dei kit contano solo i
// volantini PUBBLICATI non manuali.
describeConDatabase('ConsultazioneService, calendario promo', () => {
  usaDatabase();
  const service = new ConsultazioneService(new MaterialiRepository(), new ConsultazioneRepository(), { scriviZipDaOlimpo: async () => undefined });
  /** Il fuso di Roma a quell'ora del 2027: l'ora legale va dalle 2 del 28 marzo alle 3 del 31 ottobre. */
  const fuso = (giorno: string, ora: string) => {
    const istante = `${giorno}T${ora}`;
    return istante >= '2027-03-28T02' && istante < '2027-10-31T03' ? '+02:00' : '+01:00';
  };
  /** Inizio e fine di un giorno del calendario italiano. */
  const inizio = (giorno: string) => new Date(`${giorno}T00:00:00${fuso(giorno, '00:00:00')}`);
  const fine = (giorno: string) => new Date(`${giorno}T23:59:59${fuso(giorno, '23:59:59')}`);
  const MARZO = { dal: '2027-03-01', al: '2027-03-31' };

  beforeEach(async () => {
    await svuotaTabelle('gdo', 'promo', 'formati');
  });

  /** Una promozione senza kit: pianificata, non ancora lavorata. */
  async function creaPromo(idGdo: string, nome: string, dal: string, al: string, stato = 'VALIDA'): Promise<string> {
    const id = randomUUID();
    await sequelize.query(
      `INSERT INTO promo (id_promo, nome_promo, data_registrazione, validita_dal, validita_al, offset_visibilita, stato, gdo, createdat, updatedat)
       VALUES (:id, :nome, NOW(), :dal, :al, 0, :stato, :idGdo, NOW(), NOW())`,
      { replacements: { id, nome, dal: inizio(dal), al: fine(al), stato, idGdo } }
    );
    return id;
  }

  it('mostra tutte le promozioni non eliminate della GDO che toccano il periodo, anche senza volantini pubblicati', async () => {
    const pubblicata = await creaKitRuntime({ nomePromo: 'P2610 Primavera', validitaDal: inizio('2027-02-20'), validitaAl: fine('2027-03-05') });
    const idGdo = pubblicata.idGdo;
    const inLavorazione = await creaKitRuntime({ idGdo, nomePromo: 'P2612 In lavorazione', statoLavorazione: 'IN_LAVORAZIONE', validitaDal: inizio('2027-03-10'), validitaAl: fine('2027-03-20') });
    const pianificata = await creaPromo(idGdo, 'P2614 Pianificata', '2027-03-25', '2027-04-10');
    await creaPromo(idGdo, 'P2613 Eliminata', '2027-03-10', '2027-03-20', 'ELIMINATA');
    await creaPromo(idGdo, 'P2616 Aprile', '2027-04-01', '2027-04-14');
    await creaPromo(idGdo, 'P2608 Febbraio', '2027-02-01', '2027-02-28');
    await creaKitRuntime({ idGdo: await creaGdo('Altra GDO'), nomePromo: 'Altra GDO', validitaDal: inizio('2027-03-01'), validitaAl: fine('2027-03-31') });

    const calendario = await service.getCalendarioPromo(MARZO, { idGdo });

    expect(calendario).toEqual({
      dal: '2027-03-01',
      al: '2027-03-31',
      promozioni: [
        {
          id: pubblicata.idPromo, nome: 'P2610 Primavera', dal: '2027-02-20', al: '2027-03-05', idGdo, nomeGdo: null, volantiniPubblicati: 1,
          kit: [{ id: pubblicata.idRuntime, tipo: 'VOL', nome: 'Volantino, Superstore Toscana', canale: { id: pubblicata.idCanale, nome: 'Superstore' }, area: { id: pubblicata.idArea, nome: 'Toscana' } }],
        },
        { id: inLavorazione.idPromo, nome: 'P2612 In lavorazione', dal: '2027-03-10', al: '2027-03-20', idGdo, nomeGdo: null, volantiniPubblicati: 0, kit: [] },
        { id: pianificata, nome: 'P2614 Pianificata', dal: '2027-03-25', al: '2027-04-10', idGdo, nomeGdo: null, volantiniPubblicati: 0, kit: [] },
      ],
    });
  });

  it('conta solo i volantini pubblicati non manuali, non i POP; tra i kit mostra volantini e POP pubblicati non manuali', async () => {
    const promo = await creaKitRuntime({ nomePromo: 'P2610 Primavera', validitaDal: inizio('2027-03-01'), validitaAl: fine('2027-03-14') });
    const nellaPromo = { promo: { idGdo: promo.idGdo, idPromo: promo.idPromo } };
    await creaKitRuntime({ ...nellaPromo, stessaCombinazioneDi: promo });
    await creaKitRuntime({ ...nellaPromo, tipo: 'MANUALE', titolo: 'SS TO MAN' });
    await creaKitRuntime({ ...nellaPromo, tipoLavorazione: 2, nomeFormato: 'Cartello' });
    await creaKitRuntime({ ...nellaPromo, statoLavorazione: 'IN_REVISIONE' });

    const [riga] = (await service.getCalendarioPromo(MARZO, { idGdo: promo.idGdo })).promozioni;

    expect(riga).toMatchObject({ id: promo.idPromo, volantiniPubblicati: 2 });
    expect(riga.kit.map(k => k.tipo).sort()).toEqual(['POP', 'VOL', 'VOL']);
    expect(riga.kit.find(k => k.tipo === 'POP')?.nome).toBe('Cartello, Superstore Toscana');
  });

  it('una promozione a cavallo del cambio d\'ora resta sui suoi giorni italiani', async () => {
    const idGdo = await creaGdo('Conad');
    // 1 aprile 00:00 ora legale = 31 marzo 22:00 UTC: il giorno italiano e' il 1 aprile
    const id = randomUUID();
    await sequelize.query(
      `INSERT INTO promo (id_promo, nome_promo, data_registrazione, validita_dal, validita_al, offset_visibilita, stato, gdo, createdat, updatedat)
       VALUES (:id, 'P2616 Aprile', NOW(), '2027-04-01T00:00:00+02:00', '2027-04-14T23:59:59+02:00', 0, 'VALIDA', :idGdo, NOW(), NOW())`,
      { replacements: { id, idGdo } }
    );

    expect((await service.getCalendarioPromo(MARZO, { idGdo })).promozioni).toEqual([]);
    expect((await service.getCalendarioPromo({ dal: '2027-04-01', al: '2027-04-30' }, { idGdo })).promozioni.map(p => [p.dal, p.al])).toEqual([['2027-04-01', '2027-04-14']]);
  });

  it('senza GDO scelta il Superadmin vede le promozioni di tutte le GDO, con il loro nome; nessuna GDO non vede niente', async () => {
    await creaPromo(await creaGdo('Coop'), 'P2611 Coop', '2027-03-01', '2027-03-31');
    await creaPromo(await creaGdo('Conad'), 'P2610 Conad', '2027-03-01', '2027-03-31');

    const tutte = await service.getCalendarioPromo(MARZO, 'tutte');
    expect(tutte.promozioni.map(p => [p.nome, p.nomeGdo])).toEqual([['P2610 Conad', 'Conad'], ['P2611 Coop', 'Coop']]);

    expect((await service.getCalendarioPromo(MARZO, 'nessuna')).promozioni).toEqual([]);
  });

  it('rifiuta un periodo di piu\' di un anno, con le date invertite o incompleto', async () => {
    await expect(service.getCalendarioPromo({ dal: '2027-01-01', al: '2028-03-01' }, 'tutte')).rejects.toBeInstanceOf(BadRequestError);
    await expect(service.getCalendarioPromo({ dal: '2027-03-31', al: '2027-03-01' }, 'tutte')).rejects.toBeInstanceOf(BadRequestError);
    await expect(service.getCalendarioPromo({ dal: '2027-03-01' }, 'tutte')).rejects.toBeInstanceOf(BadRequestError);
  });
});
