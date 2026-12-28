import { describe, expect, it } from 'vitest';
import {
  applicaTrascinamento,
  avvisiModifica,
  datiAggiornamento,
  descriviModifica,
  impostaData,
  stesseDate,
  type DatePromo,
} from '../modificheDate';

// Spec avanzamento-produzione, "Spostamento delle date nella Pianificazione".

/** "P2610 Primavera": valida dal 1 al 14 marzo 2027, 3 giorni d'anticipo, consegna il 20 febbraio. */
const PRIMAVERA: DatePromo = { dal: '2027-03-01', al: '2027-03-14', consegna: '2027-02-20', visibileDal: '2027-02-26' };

describe('trascinamenti', () => {
  it('la barra sposta inizio, fine e visibilita\' insieme; la consegna resta', () => {
    expect(applicaTrascinamento(PRIMAVERA, 'sposta', 7)).toEqual({ dal: '2027-03-08', al: '2027-03-21', consegna: '2027-02-20', visibileDal: '2027-03-05' });
  });

  it('si sposta a giorni interi', () => {
    expect(applicaTrascinamento(PRIMAVERA, 'sposta', 2.4).dal).toBe('2027-03-03');
    expect(applicaTrascinamento(PRIMAVERA, 'sposta', -0.4)).toEqual(PRIMAVERA);
  });

  it('il bordo destro cambia la fine, mai prima dell\'inizio', () => {
    expect(applicaTrascinamento(PRIMAVERA, 'fine', 4).al).toBe('2027-03-18');
    expect(applicaTrascinamento(PRIMAVERA, 'fine', -30).al).toBe('2027-03-01');
  });

  it('il bordo sinistro cambia l\'inizio e la visibilita\', mai dopo la fine', () => {
    expect(applicaTrascinamento(PRIMAVERA, 'inizio', 2)).toEqual({ ...PRIMAVERA, dal: '2027-03-03', visibileDal: '2027-02-28' });
    expect(applicaTrascinamento(PRIMAVERA, 'inizio', 40).dal).toBe('2027-03-14');
  });

  it('la consegna puo\' cadere dopo l\'inizio e anche dopo la fine della validita\'', () => {
    expect(applicaTrascinamento(PRIMAVERA, 'consegna', 4).consegna).toBe('2027-02-24');
    expect(applicaTrascinamento(PRIMAVERA, 'consegna', 13)).toEqual({ ...PRIMAVERA, consegna: '2027-03-05' });
    expect(applicaTrascinamento(PRIMAVERA, 'consegna', 30).consegna).toBe('2027-03-22');
  });

  it('la validita\' si sposta anche prima della consegna, che resta dov\'era', () => {
    expect(applicaTrascinamento(PRIMAVERA, 'sposta', -15)).toMatchObject({ dal: '2027-02-14', al: '2027-02-27', consegna: '2027-02-20' });
    expect(applicaTrascinamento(PRIMAVERA, 'inizio', -15)).toMatchObject({ dal: '2027-02-14', al: '2027-03-14', consegna: '2027-02-20' });
  });

  it('senza consegna il rombo non c\'e\' e niente cambia', () => {
    const senza: DatePromo = { ...PRIMAVERA, consegna: null };
    expect(applicaTrascinamento(senza, 'consegna', 3)).toEqual(senza);
    expect(applicaTrascinamento(senza, 'sposta', -30).dal).toBe('2027-01-30');
  });
});

describe('date scelte nel dettaglio a lato', () => {
  it('un inizio dopo la fine porta con se\' la fine', () => {
    expect(impostaData(PRIMAVERA, 'dal', '2027-03-20')).toMatchObject({ dal: '2027-03-20', al: '2027-03-20', visibileDal: '2027-03-17' });
    expect(impostaData(PRIMAVERA, 'al', '2027-03-18').al).toBe('2027-03-18');
    expect(impostaData(PRIMAVERA, 'consegna', '2027-02-25').consegna).toBe('2027-02-25');
    expect(impostaData(PRIMAVERA, 'consegna', '2027-03-05').consegna).toBe('2027-03-05');
  });
});

describe('salvataggio', () => {
  it('manda solo le date cambiate, a mezzanotte UTC', () => {
    expect(datiAggiornamento(PRIMAVERA, applicaTrascinamento(PRIMAVERA, 'fine', 4))).toEqual({ validita_al: '2027-03-18T00:00:00.000Z' });
    expect(datiAggiornamento(PRIMAVERA, applicaTrascinamento(PRIMAVERA, 'sposta', 7))).toEqual({
      validita_dal: '2027-03-08T00:00:00.000Z',
      validita_al: '2027-03-21T00:00:00.000Z',
    });
    expect(datiAggiornamento(PRIMAVERA, applicaTrascinamento(PRIMAVERA, 'consegna', 4))).toEqual({ data_scadenza: '2027-02-24T00:00:00.000Z' });
    expect(stesseDate(PRIMAVERA, applicaTrascinamento(PRIMAVERA, 'sposta', 0))).toBe(true);
  });

  it('avvisa di volantini pubblicati, validita\' iniziata e consegna dopo la visibilita\'', () => {
    const spostata = applicaTrascinamento(PRIMAVERA, 'sposta', 7);
    expect(avvisiModifica(PRIMAVERA, spostata, { oggi: '2027-01-10', volantiniPubblicati: true })).toEqual(['volantini-pubblicati']);
    expect(avvisiModifica(PRIMAVERA, spostata, { oggi: '2027-03-05', volantiniPubblicati: false })).toEqual(['validita-iniziata']);
    const consegnaTardi = applicaTrascinamento(PRIMAVERA, 'consegna', 8);
    expect(avvisiModifica(PRIMAVERA, consegnaTardi, { oggi: '2027-01-10', volantiniPubblicati: true })).toEqual(['consegna-dopo-visibilita']);
  });

  it('avvisa anche di una consegna dopo l\'inizio della validita\', con o senza visibilita\' anticipata', () => {
    const contesto = { oggi: '2027-01-10', volantiniPubblicati: false };
    const senzaAnticipo: DatePromo = { ...PRIMAVERA, visibileDal: null };
    expect(avvisiModifica(PRIMAVERA, impostaData(PRIMAVERA, 'consegna', '2027-03-05'), contesto)).toEqual(['consegna-dopo-visibilita']);
    expect(avvisiModifica(senzaAnticipo, impostaData(senzaAnticipo, 'consegna', '2027-03-05'), contesto)).toEqual(['consegna-dopo-visibilita']);
    expect(avvisiModifica(senzaAnticipo, impostaData(senzaAnticipo, 'consegna', '2027-03-01'), contesto)).toEqual([]);
  });

  it('descrive le modifiche a parole', () => {
    expect(descriviModifica(PRIMAVERA, applicaTrascinamento(PRIMAVERA, 'fine', 4))).toEqual(['Valida 1 mar - 18 mar 2027 (prima 1 mar - 14 mar 2027)']);
    expect(descriviModifica(PRIMAVERA, applicaTrascinamento(PRIMAVERA, 'consegna', 4))).toEqual(['Consegna il 24 feb 2027 (prima 20 feb 2027)']);
  });
});
