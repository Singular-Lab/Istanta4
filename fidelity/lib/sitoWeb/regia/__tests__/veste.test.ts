import { describe, expect, it } from 'vitest';
import { CONTRASTO_TESTO, contrasto } from '../../veste/contrasto';
import type { LetturaVeste } from '../../veste/tipi';
import type { ComponiVeste, VesteScelta } from '../tipi';
import { componiVeste } from '../veste';
import { graficaFinta, immagineFinta, letturaFinta } from './finti';

type Ingresso = Parameters<ComponiVeste>[0];

const LETTO = '11111111-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const SCELTO = '22222222-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const COPERTINA = { src: '/copertina', larghezza: 700, altezza: 1000 };
const STILE = { marchio: '#1e293b', accento: '#f26018' };
const NESSUNA_SCELTA: VesteScelta = { titolo: null, fondo: null, forma: null };

const lettura = (campi: Partial<LetturaVeste> = {}): LetturaVeste => letturaFinta([], {
  titolo: { riquadro: { x: 0, y: 0, w: 0.5, h: 0.2 }, elementi: [1], segni: [], dubbi: [], immagine: immagineFinta('letto'), grafica: LETTO },
  ...campi,
});
const fondoLetto = (campi: Partial<LetturaVeste['fondo']>) => ({ letta: { certa: true, lettura: lettura({ fondo: { tinta: '#1a5276', sfumatura: null, scena: null, ...campi } }) } });

const componi = ({ scelta, ...campi }: Partial<Omit<Ingresso, 'scelta'>> & { scelta?: Partial<VesteScelta> } = {}) => componiVeste({
  scelta: { ...NESSUNA_SCELTA, ...scelta },
  letta: { certa: true, lettura: lettura() },
  grafiche: [graficaFinta(LETTO, { ruolo: 'titolo', testo: 'Taglio Netto' }), graficaFinta(SCELTO, { ruolo: 'titolo', testo: 'Bis' })],
  forma: 'grande', stile: STILE, copertina: COPERTINA, offerte: ['a'],
  srcVeste: ({ impronta }) => `/veste/${impronta}`,
  ...campi,
});

describe('titolo della veste', () => {
  const disegnato = (impronta: string, testo: string | null) => ({ src: `/veste/${impronta}`, larghezza: 600, altezza: 200, testo });

  it('la grafica scelta vince su quella letta', () => {
    const veste = componi({ scelta: { titolo: { tipo: 'grafica', grafica: SCELTO } } });
    expect([veste.titolo, veste.copertina]).toEqual([disegnato(SCELTO, 'Bis'), null]);
  });

  it('senza una scelta vale il titolo letto, se è certo', () => {
    const veste = componi();
    expect([veste.titolo, veste.copertina]).toEqual([disegnato('letto', 'Taglio Netto'), null]);
    // Un titolo nuovo, che nessuno ha ancora scritto, è decorativo
    expect(componi({ grafiche: [] }).titolo).toEqual(disegnato('letto', null));
  });

  it.each<[string, Parameters<typeof componi>[0]]>([
    ['la lettura è incerta', { letta: { certa: false, lettura: lettura() } }],
    ['non c\'è un titolo', { letta: { certa: true, lettura: lettura({ titolo: null }) } }],
    ['non c\'è una lettura', { letta: null }],
    ['è stata scelta la copertina', { scelta: { titolo: { tipo: 'copertina' } } }],
  ])('c\'è la copertina stampata quando %s', (_caso, ingresso) => {
    const veste = componi(ingresso);
    expect([veste.titolo, veste.copertina]).toEqual([null, COPERTINA]);
  });

  it('una grafica scelta che non c\'è più lascia il posto a quella letta', () => {
    expect(componi({ scelta: { titolo: { tipo: 'grafica', grafica: SCELTO } }, grafiche: [] }).titolo).toEqual(disegnato('letto', null));
    expect(componi({ scelta: { titolo: { tipo: 'grafica', grafica: SCELTO } }, grafiche: [graficaFinta(SCELTO, { immagine: null })], letta: null }).copertina).toEqual(COPERTINA);
  });

  it('senza le misure della copertina non resta niente da mostrare al posto del titolo', () => {
    const veste = componi({ letta: null, copertina: null });
    expect([veste.titolo, veste.copertina]).toEqual([null, null]);
  });
});

describe('fondo della veste', () => {
  const sfumatura = { angolo: 180, fermate: [{ a: 0, colore: '#123c57' }, { a: 1, colore: '#f4f8fa' }] };

  it('tinta, sfumatura e scena lette, anche quando il titolo non è certo', () => {
    const letta = { certa: false, lettura: lettura({ fondo: { tinta: '#1a5276', sfumatura: { ...sfumatura, fermate: [sfumatura.fermate[0]] }, scena: immagineFinta('scena') } }) };
    expect(componi({ letta }).fondo).toEqual({
      tinta: '#1a5276', testo: '#ffffff', sfumatura: { angolo: 180, fermate: [{ a: 0, colore: '#123c57' }] },
      scena: { src: '/veste/scena', larghezza: 600, altezza: 200 },
    });
  });

  it('un colore scelto a mano toglie sfumatura e scena', () => {
    const { fondo, accento } = componi({ scelta: { fondo: '#7a1020' }, ...fondoLetto({ sfumatura, scena: immagineFinta('scena') }) });
    expect(fondo).toEqual({ tinta: '#7a1020', testo: '#ffffff', sfumatura: null, scena: null });
    expect(accento).toBe('#7a1020');
  });

  it('senza lettura il fondo è il colore dell\'insegna', () => {
    const { fondo, accento } = componi({ letta: null });
    expect(fondo).toEqual({ tinta: '#1e293b', testo: '#ffffff', sfumatura: null, scena: null });
    expect(contrasto(accento, '#ffffff')).toBeGreaterThanOrEqual(CONTRASTO_TESTO);
  });

  it.each(['#000000', '#ffffff', '#f26018', '#7f7f7f', '#fff200', '#00a651', '#e30613', '#1a5276'])('su %s il testo si legge ovunque, e l\'accento si legge sul bianco', (tinta) => {
    const { fondo, accento } = componi(fondoLetto({ tinta, sfumatura }));
    const colori = [fondo.tinta, ...(fondo.sfumatura?.fermate ?? []).map(({ colore }) => colore)];
    expect(colori).toHaveLength(3);
    expect(Math.min(...colori.map(colore => contrasto(colore, fondo.testo)))).toBeGreaterThanOrEqual(CONTRASTO_TESTO);
    expect(contrasto(accento, '#ffffff')).toBeGreaterThanOrEqual(CONTRASTO_TESTO);
  });

  it('una copertina quasi bianca non dà un accento grigio: resta quello dell\'insegna', () => {
    expect(componi(fondoLetto({ tinta: '#fdfaf4' })).accento).toBe(componi({ letta: null }).accento);
  });
});

it('forma e offerte dell\'apertura passano come sono', () => {
  expect(componi({ forma: 'coppia', offerte: ['a', 'b'] })).toMatchObject({ forma: 'coppia', offerte: ['a', 'b'] });
});
