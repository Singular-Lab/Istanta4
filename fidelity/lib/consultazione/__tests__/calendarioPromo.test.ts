import { describe, expect, it } from 'vitest';
import {
  calendarioPromo,
  giorniDelPeriodo,
  isGiornoIso,
  periodoInizialeCalendario,
  problemaPeriodoCalendario,
  type PromoLetta,
  spostaPeriodoCalendario,
} from '../calendarioPromo';

// Spec calendario-volantini (Calendario promo): una riga per promozione non eliminata della GDO,
// anche senza volantini pubblicati, ordinate dal primo giorno di validita'.

const MARZO = { dal: '2027-03-01', al: '2027-03-31' };

const promo = (nome: string, dal: string | null, al: string | null, altro: Partial<PromoLetta> = {}): PromoLetta => ({
  id: `id-${nome}`,
  nome,
  dal,
  al,
  idGdo: 'gdo-a',
  nomeGdo: 'Conad',
  volantiniPubblicati: 1,
  kit: [],
  ...altro,
});

describe('giorni e periodo del calendario', () => {
  it('riconosce solo giorni AAAA-MM-GG che esistono', () => {
    expect(isGiornoIso('2027-02-28')).toBe(true);
    expect(isGiornoIso('2028-02-29')).toBe(true);
    expect(isGiornoIso('2027-02-29')).toBe(false);
    expect(isGiornoIso('2027-4-01')).toBe(false);
    expect(isGiornoIso(20270401)).toBe(false);
  });

  it('accetta un periodo fino a un anno, anche bisestile, e spiega cosa non va negli altri', () => {
    expect(problemaPeriodoCalendario('2027-03-01', '2027-03-31')).toBeNull();
    expect(problemaPeriodoCalendario('2028-01-01', '2028-12-31')).toBeNull();
    expect(giorniDelPeriodo({ dal: '2028-01-01', al: '2028-12-31' })).toBe(366);
    expect(problemaPeriodoCalendario('2027-01-01', '2028-01-02')).toBe('Il periodo può essere al massimo di un anno.');
    expect(problemaPeriodoCalendario('2027-03-10', '2027-03-01')).toBe('La data di inizio viene dopo la data di fine.');
    expect(problemaPeriodoCalendario('2027-03-01', undefined)).toMatch(/due date valide/);
  });

  it('si apre dal primo giorno del mese scorso all ultimo giorno del mese prossimo', () => {
    expect(periodoInizialeCalendario('2027-03-15')).toEqual({ dal: '2027-02-01', al: '2027-04-30' });
    expect(periodoInizialeCalendario('2027-01-31')).toEqual({ dal: '2026-12-01', al: '2027-02-28' });
  });

  it('sposta un periodo a mesi interi restando a mesi interi, gli altri giorno per giorno', () => {
    expect(spostaPeriodoCalendario({ dal: '2027-02-01', al: '2027-04-30' }, 1)).toEqual({ dal: '2027-03-01', al: '2027-05-31' });
    expect(spostaPeriodoCalendario({ dal: '2027-03-01', al: '2027-05-31' }, -1)).toEqual({ dal: '2027-02-01', al: '2027-04-30' });
    expect(spostaPeriodoCalendario({ dal: '2027-01-10', al: '2027-01-31' }, 1)).toEqual({ dal: '2027-02-10', al: '2027-02-28' });
  });
});

describe('promozioni del calendario', () => {
  it('tiene le promozioni che toccano il periodo, anche solo per un giorno, dalla prima che inizia', () => {
    const calendario = calendarioPromo(MARZO, [
      promo('P2611 Pasqua', '2027-03-15', '2027-03-28'),
      promo('P2609 Inverno', '2027-02-15', '2027-03-01'),
      promo('P2610 Primavera', '2027-03-01', '2027-03-14'),
      promo('P2613 Aprile', '2027-04-01', '2027-04-14'),
      promo('P2608 Febbraio', '2027-02-01', '2027-02-28'),
      promo('P2615 Fine mese', '2027-03-31', '2027-04-20'),
    ]);

    expect(calendario).toMatchObject({ dal: '2027-03-01', al: '2027-03-31' });
    expect(calendario.promozioni.map(p => [p.nome, p.dal, p.al])).toEqual([
      ['P2609 Inverno', '2027-02-15', '2027-03-01'],
      ['P2610 Primavera', '2027-03-01', '2027-03-14'],
      ['P2611 Pasqua', '2027-03-15', '2027-03-28'],
      ['P2615 Fine mese', '2027-03-31', '2027-04-20'],
    ]);
  });

  it('a parita\' di inizio ordina per nome', () => {
    const calendario = calendarioPromo(MARZO, [promo('Vini', '2027-03-10', '2027-03-20'), promo('Arredo casa', '2027-03-10', '2027-03-12')]);
    expect(calendario.promozioni.map(p => p.nome)).toEqual(['Arredo casa', 'Vini']);
  });

  it('mostra anche le promozioni senza volantini pubblicati, con il loro numero di volantini', () => {
    const calendario = calendarioPromo(MARZO, [promo('P2614 Estate', '2027-03-20', '2027-04-02', { volantiniPubblicati: 0 })]);
    expect(calendario.promozioni).toEqual([
      { id: 'id-P2614 Estate', nome: 'P2614 Estate', dal: '2027-03-20', al: '2027-04-02', idGdo: 'gdo-a', nomeGdo: null, volantiniPubblicati: 0, kit: [] },
    ]);
  });

  it('passa i kit pubblicati della promozione, per nome', () => {
    const kit = (id: string, nome: string, tipo: 'VOL' | 'POP') => ({ id, nome, tipo, canale: { id: 'c1', nome: 'Conad' }, area: { id: 'a1', nome: 'Emilia' } });
    const [riga] = calendarioPromo(MARZO, [promo('P2610', '2027-03-01', '2027-03-14', { kit: [kit('2', 'Volantino, Conad Emilia', 'VOL'), kit('1', 'Cartello, Conad Emilia', 'POP')] })]).promozioni;
    expect(riga.kit.map(k => [k.nome, k.tipo])).toEqual([['Cartello, Conad Emilia', 'POP'], ['Volantino, Conad Emilia', 'VOL']]);
  });

  it('lascia fuori le promozioni senza date valide; una validita\' al contrario vale un giorno', () => {
    const calendario = calendarioPromo(MARZO, [
      promo('Senza inizio', null, '2027-03-10'),
      promo('Senza fine', '2027-03-10', null),
      promo('Data impossibile', '2027-02-30', '2027-03-10'),
      promo('Al contrario', '2027-03-10', '2027-03-05'),
    ]);
    expect(calendario.promozioni.map(p => [p.nome, p.dal, p.al])).toEqual([['Al contrario', '2027-03-10', '2027-03-10']]);
  });

  it('nomina la GDO solo quando le promozioni sono di piu\' GDO', () => {
    const una = calendarioPromo(MARZO, [promo('A', '2027-03-01', '2027-03-05'), promo('B', '2027-03-02', '2027-03-05')]);
    expect(una.promozioni.map(p => p.nomeGdo)).toEqual([null, null]);

    const due = calendarioPromo(MARZO, [
      promo('A', '2027-03-01', '2027-03-05'),
      promo('B', '2027-03-02', '2027-03-05', { idGdo: 'gdo-b', nomeGdo: 'Coop' }),
      promo('C', '2027-03-03', '2027-03-05', { idGdo: 'gdo-c', nomeGdo: null }),
    ]);
    expect(due.promozioni.map(p => p.nomeGdo)).toEqual(['Conad', 'Coop', 'gdo-c']);
  });
});
