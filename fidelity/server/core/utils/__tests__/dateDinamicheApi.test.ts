import { describe, expect, it } from 'vitest';
import { intervalloDaParametri, oggiARoma, risolviData, validitaNellIntervallo } from '../dateDinamicheApi';
import { risolviParametri } from '../parametriApi';

// Mercoledì 15 ottobre 2025, mezzogiorno a Roma
const ADESSO = new Date('2025-10-15T10:00:00Z');
const r = (v: unknown) => risolviData(v, 'valida_dal', ADESSO);

describe('risolviData', () => {
  it('lascia una data ISO valida', () => expect(r('2026-12-01')).toBe('2026-12-01'));
  it('rifiuta una data che non esiste', () => expect(() => r('2026-02-30')).toThrow(/non esiste/));
  it('calcola oggi nel fuso di Roma, non in UTC', () => {
    expect(oggiARoma(new Date('2025-12-31T23:30:00Z'))).toBe('2026-01-01');
    expect(risolviData('oggi', 'x', new Date('2025-12-31T23:30:00Z'))).toBe('2026-01-01');
  });
  it('applica lo scostamento in giorni, settimane, mesi e anni', () => {
    expect(r('oggi')).toBe('2025-10-15');
    expect(r('oggi+30g')).toBe('2025-11-14');
    expect(r('oggi-7g')).toBe('2025-10-08');
    expect(r('oggi+2s')).toBe('2025-10-29');
    expect(r('oggi-1m')).toBe('2025-09-15');
    expect(r('oggi+1a')).toBe('2026-10-15');
  });
  it('porta a inizio e fine di settimana (lunedì-domenica), mese e anno', () => {
    expect(r('inizio_settimana')).toBe('2025-10-13');
    expect(r('fine_settimana')).toBe('2025-10-19');
    expect(r('inizio_mese')).toBe('2025-10-01');
    expect(r('fine_mese')).toBe('2025-10-31');
    expect(r('inizio_anno')).toBe('2025-01-01');
    expect(r('fine_anno')).toBe('2025-12-31');
  });
  it('applica lo scostamento prima dell\'ancora', () => {
    expect(r('inizio_mese+1m')).toBe('2025-11-01');
    expect(r('fine_mese+1m')).toBe('2025-11-30');
    expect(r('fine_mese-8m')).toBe('2025-02-28');
    expect(r('inizio_anno+1a')).toBe('2026-01-01');
  });
  it('porta all\'ultimo giorno un mese più corto e passa l\'anno', () => {
    expect(risolviData('oggi+1m', 'x', new Date('2025-01-31T10:00:00Z'))).toBe('2025-02-28');
    expect(risolviData('oggi+3m', 'x', new Date('2025-11-30T10:00:00Z'))).toBe('2026-02-28');
    expect(risolviData('oggi+1g', 'x', new Date('2025-12-31T10:00:00Z'))).toBe('2026-01-01');
  });
  it('ignora maiuscole e spazi', () => expect(r('  OGGI+1G ')).toBe('2025-10-16'));
  it('rifiuta espressioni non valide nominando il parametro', () => {
    for (const v of ['prossimamente', 'oggi+7', 'oggi+g', 'oggi*2', '', 'ieri', 5, null]) {
      expect(() => r(v), String(v)).toThrow();
    }
    try { r('boh'); } catch (e) { expect((e as { details: { codice: string; parametro: string } }).details).toEqual({ codice: 'PARAMETRO_NON_VALIDO', parametro: 'valida_dal' }); }
  });
});

describe('intervalloDaParametri', () => {
  it('è null senza estremi', () => expect(intervalloDaParametri({ periodo: 'attivi' })).toBeNull());
  it('accetta un solo estremo e di default è sovrapposta', () => {
    expect(intervalloDaParametri({ valida_al: '2026-01-31' })).toEqual({ dal: null, al: '2026-01-31', come: 'sovrapposta' });
  });
  it('rifiuta un inizio dopo la fine', () => {
    expect(() => intervalloDaParametri({ valida_dal: '2026-02-01', valida_al: '2026-01-01' })).toThrow(/dopo/);
  });
});

describe('validitaNellIntervallo', () => {
  const dicembre = { dal: '2026-12-01', al: '2026-12-31' };
  const prova = (come: 'sovrapposta' | 'contenuta' | 'contiene' | 'inizia' | 'finisce', dal: unknown, al: unknown) =>
    validitaNellIntervallo(dal, al, { ...dicembre, come });
  it('sovrapposta: basta un giorno in comune', () => {
    expect(prova('sovrapposta', '2026-11-20', '2026-12-01')).toBe(true);
    expect(prova('sovrapposta', '2026-12-31', '2027-01-10')).toBe(true);
    expect(prova('sovrapposta', '2026-11-01', '2026-11-30')).toBe(false);
    expect(prova('sovrapposta', '2027-01-01', '2027-01-31')).toBe(false);
  });
  it('contenuta, contiene, inizia, finisce', () => {
    expect(prova('contenuta', '2026-12-05', '2026-12-10')).toBe(true);
    expect(prova('contenuta', '2026-11-30', '2026-12-10')).toBe(false);
    expect(prova('contiene', '2026-11-01', '2027-01-31')).toBe(true);
    expect(prova('contiene', '2026-12-05', '2027-01-31')).toBe(false);
    expect(prova('inizia', '2026-12-31', '2027-01-15')).toBe(true);
    expect(prova('inizia', '2026-11-30', '2026-12-15')).toBe(false);
    expect(prova('finisce', '2026-11-20', '2026-12-01')).toBe(true);
    expect(prova('finisce', '2026-12-05', '2027-01-01')).toBe(false);
  });
  it('un solo estremo dell\'intervallo e date con ora', () => {
    expect(validitaNellIntervallo('2026-12-05T00:00:00Z', '2026-12-10T00:00:00Z', { dal: null, al: '2026-12-05', come: 'sovrapposta' })).toBe(true);
    expect(validitaNellIntervallo('2026-12-06', '2026-12-10', { dal: null, al: '2026-12-05', come: 'sovrapposta' })).toBe(false);
    expect(validitaNellIntervallo('2026-01-01', '2026-01-31', { dal: '2026-02-01', al: null, come: 'sovrapposta' })).toBe(false);
  });
  it('una riga senza date resta fuori; una validità aperta si estende', () => {
    expect(prova('sovrapposta', null, null)).toBe(false);
    expect(prova('sovrapposta', '2026-12-10', null)).toBe(true);
    expect(prova('sovrapposta', null, '2026-12-10')).toBe(true);
  });
});

describe('parametri di tipo data', () => {
  it('risolve le espressioni e controlla l\'intervallo', () => {
    const schema = [
      { nome: 'valida_dal', tipo: 'data', titolo: 'a', descrizione: '' },
      { nome: 'valida_al', tipo: 'data', titolo: 'b', descrizione: '' },
    ] as const;
    expect(risolviParametri(schema, { valida_dal: '2026-01-01', valida_al: '2026-01-31' })).toEqual({ valida_dal: '2026-01-01', valida_al: '2026-01-31' });
    expect(() => risolviParametri(schema, { valida_dal: '2026-02-01', valida_al: '2026-01-31' })).toThrow();
    expect(risolviParametri(schema, { valida_dal: 'oggi' }).valida_dal).toBe(oggiARoma());
  });
});
