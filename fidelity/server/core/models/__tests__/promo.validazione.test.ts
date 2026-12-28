import { describe, expect, it } from 'vitest';
import { STATO_PROMO } from '../../../../lib/enums';
import { Promo } from '../promo';

const giorno = (data: string) => new Date(`${data}T00:00:00.000Z`);

/** Una promozione valida dal 1 al 14 marzo 2027, con le date indicate al posto delle sue. */
const promo = (date: Partial<Record<'validita_dal' | 'validita_al' | 'data_scadenza', Date>>) =>
  Promo.build({
    id_promo: '11111111-2222-4333-8444-555555555555',
    nome_promo: 'P2610 Primavera',
    data_registrazione: giorno('2027-02-01'),
    validita_dal: giorno('2027-03-01'),
    validita_al: giorno('2027-03-14'),
    data_scadenza: giorno('2027-02-20'),
    offset_visibilita: 0,
    stato: STATO_PROMO.PIANIFICATA,
    context: [],
    gdo: '11111111-2222-4333-8444-666666666666',
  } as never).set(date as never);

describe('Promo: validatore delle date', () => {
  it.each([
    ['prima dell\'inizio', '2027-02-20'],
    ['il giorno dell\'inizio', '2027-03-01'],
    ['dopo l\'inizio', '2027-03-05'],
    ['dopo la fine', '2027-03-20'],
  ])('accetta una scadenza %s della validità (IST-660)', async (_quando, scadenza) => {
    await expect(promo({ data_scadenza: giorno(scadenza) }).validate()).resolves.toBeTruthy();
  });

  it('rifiuta ancora un inizio che non precede la fine', async () => {
    await expect(promo({ validita_dal: giorno('2027-03-20') }).validate())
      .rejects.toThrow('La data di inizio validità deve essere precedente alla data di fine validità');
  });
});
