import { describe, expect, it } from 'vitest';
import { calcola, FUNZIONI_CALCOLATE, ORIGINE_ESEMPIO, validaCampiCalcolati, type CampoCalcolato } from '../campiCalcolatiApi';

// Campi calcolati dei dati delle API: solo funzioni fisse, calcolate a ogni chiamata.

const contesto = { origine: 'https://fidelity.example.com/' };
const campo = (funzione: CampoCalcolato['funzione'], ...argomenti: CampoCalcolato['argomenti']): CampoCalcolato => ({ come: 'x', funzione, argomenti });
const c = (nome: string) => ({ campo: nome });
const v = (valore: string | number) => ({ valore });

describe('calcola', () => {
  const riga = { prezzo: '1,50', barrato: 2, vuoto: '', nome: 'Pasta', marca: 'Barilla', data: '2026-11-15T10:00:00Z', foto: '/api/foto/1.jpg' };

  it('percentuale_sconto: quanto è sceso il prezzo, anche con la virgola italiana', () => {
    expect(calcola(riga, campo('percentuale_sconto', c('prezzo'), c('barrato')), contesto)).toBe(25);
  });

  it('percentuale_sconto: senza un numero o con barrato zero non si calcola', () => {
    expect(calcola(riga, campo('percentuale_sconto', c('nome'), c('barrato')), contesto)).toBeNull();
    expect(calcola(riga, campo('percentuale_sconto', c('prezzo'), v(0)), contesto)).toBeNull();
    expect(calcola(riga, campo('percentuale_sconto', c('mancante'), c('barrato')), contesto)).toBeNull();
  });

  it('concat unisce campi e testi saltando i vuoti; tutti vuoti: null', () => {
    expect(calcola(riga, campo('concat', c('marca'), v(' '), c('nome'), c('vuoto')), contesto)).toBe('Barilla Pasta');
    expect(calcola(riga, campo('concat', c('vuoto'), c('mancante')), contesto)).toBeNull();
  });

  it('se_vuoto sceglie il secondo quando il primo è vuoto', () => {
    expect(calcola(riga, campo('se_vuoto', c('vuoto'), c('nome')), contesto)).toBe('Pasta');
    expect(calcola(riga, campo('se_vuoto', c('marca'), c('nome')), contesto)).toBe('Barilla');
  });

  it('arrotonda ai decimali dati, al massimo 6', () => {
    expect(calcola({ n: 1.23456 }, campo('arrotonda', c('n'), v(2)), contesto)).toBe(1.23);
    expect(calcola({ n: 1.5 }, campo('arrotonda', c('n')), contesto)).toBe(2);
    expect(calcola({ n: 'x' }, campo('arrotonda', c('n')), contesto)).toBeNull();
  });

  it('data scrive gg/mm/aaaa', () => {
    expect(calcola(riga, campo('data', c('data')), contesto)).toBe('15/11/2026');
    expect(calcola(riga, campo('data', c('nome')), contesto)).toBeNull();
  });

  it('url aggiunge l\'origine ai percorsi e lascia stare gli indirizzi completi', () => {
    expect(calcola(riga, campo('url', c('foto')), contesto)).toBe('https://fidelity.example.com/api/foto/1.jpg');
    expect(calcola({ f: 'https://altro.it/a.jpg' }, campo('url', c('f')), contesto)).toBe('https://altro.it/a.jpg');
    expect(calcola(riga, campo('url', c('vuoto')), contesto)).toBeNull();
  });

  it('maiuscolo e minuscolo', () => {
    expect(calcola(riga, campo('maiuscolo', c('nome')), contesto)).toBe('PASTA');
    expect(calcola(riga, campo('minuscolo', c('marca')), contesto)).toBe('barilla');
  });
});

describe('validaCampiCalcolati', () => {
  const ok = { come: 'sconto', funzione: 'percentuale_sconto', argomenti: [{ campo: 'prezzo' }, { campo: 'barrato' }] };

  it('accetta una funzione dell\'elenco con i suoi argomenti', () => {
    expect(validaCampiCalcolati([ok], [])).toEqual([ok]);
    expect(validaCampiCalcolati(undefined, [])).toEqual([]);
  });

  it('rifiuta funzione sconosciuta, argomenti fuori numero e argomenti senza forma', () => {
    expect(() => validaCampiCalcolati([{ ...ok, funzione: 'eval' }], [])).toThrow(/funzione sconosciuta/);
    expect(() => validaCampiCalcolati([{ ...ok, argomenti: [{ campo: 'prezzo' }] }], [])).toThrow(/argomenti/);
    expect(() => validaCampiCalcolati([{ ...ok, argomenti: [{ campo: 'a' }, { boh: 1 }] }], [])).toThrow(/campo o un valore fisso/);
  });

  it('rifiuta un campo che punta al prototipo e un nome già usato', () => {
    expect(() => validaCampiCalcolati([{ ...ok, argomenti: [{ campo: '__proto__.a' }, { campo: 'b' }] }], [])).toThrow(/campo non valido/);
    expect(() => validaCampiCalcolati([ok], ['sconto'])).toThrow(/due volte/);
    expect(() => validaCampiCalcolati([ok, ok], [])).toThrow(/due volte/);
  });

  it('rifiuta nomi non validi e troppi campi', () => {
    expect(() => validaCampiCalcolati([{ ...ok, come: 'con spazio' }], [])).toThrow(/lettere, cifre/);
    expect(() => validaCampiCalcolati(Array.from({ length: 21 }, (_, i) => ({ ...ok, come: `c${i}` })), [])).toThrow(/Al massimo/);
  });
});

describe('FUNZIONI_CALCOLATE: la spiegazione mostrata nel costruttore e nel riferimento', () => {
  it.each(FUNZIONI_CALCOLATE.map(f => [f.nome, f] as const))('%s: l\'esempio dà davvero il risultato scritto', (_nome, f) => {
    const calcolato = { come: 'esempio', funzione: f.nome, argomenti: f.esempio.argomenti } as CampoCalcolato;
    expect(validaCampiCalcolati([calcolato], [])).toEqual([calcolato]);
    expect(calcola(f.esempio.riga, calcolato, { origine: ORIGINE_ESEMPIO })).toEqual(f.esempio.risultato);
  });

  it.each(FUNZIONI_CALCOLATE.map(f => [f.nome, f] as const))('%s: argomenti spiegati, risultato e caso null scritti', (_nome, f) => {
    // Con argomenti a piacere (unisci testi) l'ultimo descritto vale anche per quelli in più
    if (f.maxArgomenti === null) expect(f.argomenti.length).toBeGreaterThanOrEqual(1);
    else expect(f.argomenti.length).toBe(f.maxArgomenti);
    for (const a of f.argomenti) {
      expect(a.nome.trim()).not.toBe('');
      expect(a.aiuto.trim()).not.toBe('');
    }
    expect(f.descrizione.trim()).not.toBe('');
    expect(f.risultato.trim()).not.toBe('');
    expect(f.nullo.trim()).not.toBe('');
  });
});
