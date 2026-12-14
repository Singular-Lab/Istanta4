import { describe, expect, it } from 'vitest';
import { STATO_LAVORAZIONE_KIT_RUNTIME, STATO_PROMO } from '../../enums';
import { fasiPromo, kitPerStato, type PromoPianificazione } from '../pianificazione';

// Spec avanzamento-produzione, "Pianificazione delle promo": le fasi di ogni promozione.

const promo = (altro: Partial<PromoPianificazione> = {}): PromoPianificazione => ({
  id: 'p2610',
  nome: 'P2610 Primavera',
  stato: STATO_PROMO.IN_LAVORAZIONE,
  idGdo: 'gdo',
  nomeGdo: null,
  registrazione: '2027-02-01',
  consegna: '2027-02-20',
  giorniAllaConsegna: 5,
  visibileDal: '2027-02-26',
  dal: '2027-03-01',
  al: '2027-03-14',
  kit: [],
  nonAvviatiDisponibili: true,
  ...altro,
});

describe('fasi di una promozione', () => {
  it('lavorazione dalla registrazione alla consegna, visibilita\' fino al giorno prima della validita\'', () => {
    expect(fasiPromo(promo())).toEqual({
      lavorazione: { dal: '2027-02-01', al: '2027-02-20' },
      consegna: { giorno: '2027-02-20', ritardo: null },
      visibilita: { dal: '2027-02-26', al: '2027-02-28' },
      validita: { dal: '2027-03-01', al: '2027-03-14' },
    });
  });

  it('segna il ritardo solo per una promozione In ritardo con la consegna passata', () => {
    expect(fasiPromo(promo({ stato: STATO_PROMO.IN_RITARDO, giorniAllaConsegna: -5 })).consegna).toEqual({ giorno: '2027-02-20', ritardo: 5 });
    expect(fasiPromo(promo({ stato: STATO_PROMO.VALIDA, giorniAllaConsegna: -5 })).consegna?.ritardo).toBeNull();
  });

  it('senza consegna, senza anticipo o con date fuori ordine non disegna le fasi che mancano', () => {
    const fasi = fasiPromo(promo({ consegna: null, giorniAllaConsegna: null, visibileDal: null }));
    expect(fasi).toMatchObject({ lavorazione: null, consegna: null, visibilita: null });
    expect(fasiPromo(promo({ registrazione: '2027-02-25' })).lavorazione).toBeNull();
  });

  it('conta i kit per stato nell\'ordine di lavorazione, solo gli stati presenti', () => {
    expect(
      kitPerStato([
        { stato: STATO_LAVORAZIONE_KIT_RUNTIME.PUBBLICATO },
        { stato: 'NON_AVVIATO' },
        { stato: STATO_LAVORAZIONE_KIT_RUNTIME.IN_REVISIONE },
        { stato: STATO_LAVORAZIONE_KIT_RUNTIME.PUBBLICATO },
      ])
    ).toEqual([
      { stato: 'NON_AVVIATO', numero: 1 },
      { stato: STATO_LAVORAZIONE_KIT_RUNTIME.IN_REVISIONE, numero: 1 },
      { stato: STATO_LAVORAZIONE_KIT_RUNTIME.PUBBLICATO, numero: 2 },
    ]);
  });
});
