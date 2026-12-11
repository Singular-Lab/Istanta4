import { describe, expect, it } from 'vitest';
import {
  byteRicevuti,
  DIMENSIONE_PARTE,
  dimensioneDellaParte,
  dimensioneLeggibile,
  durataLeggibile,
  intervalloDellaParte,
  nomeFileValido,
  numeroParti,
  partiMancanti,
  secondiRestanti,
  stessoFile,
  velocita,
} from '../caricamento';

describe('parti del file', () => {
  it('parti da 16 MiB, l\'ultima con il resto', () => {
    const dimensione = DIMENSIONE_PARTE * 2 + 10;
    expect(numeroParti(dimensione)).toBe(3);
    expect(dimensioneDellaParte(0, dimensione)).toBe(DIMENSIONE_PARTE);
    expect(dimensioneDellaParte(2, dimensione)).toBe(10);
    expect(intervalloDellaParte(2, dimensione)).toEqual({ da: DIMENSIONE_PARTE * 2, a: dimensione });
  });

  it('un file lungo esattamente due parti ne ha due, piene', () => {
    expect(numeroParti(DIMENSIONE_PARTE * 2)).toBe(2);
    expect(dimensioneDellaParte(1, DIMENSIONE_PARTE * 2)).toBe(DIMENSIONE_PARTE);
  });

  it('fuori dal file la parte è vuota; un file vuoto non ha parti', () => {
    expect(dimensioneDellaParte(3, 25, 10)).toBe(0);
    expect(dimensioneDellaParte(-1, 25, 10)).toBe(0);
    expect(dimensioneDellaParte(0.5, 25, 10)).toBe(0);
    expect(numeroParti(0)).toBe(0);
  });

  it('parti mancanti e byte già arrivati, anche con parti ripetute', () => {
    expect(partiMancanti(4, [2, 0])).toEqual([1, 3]);
    expect(byteRicevuti([0, 2, 2], 25, 10)).toBe(15);
  });
});

describe('riprendere lo stesso file', () => {
  const caricamento = { nomeFile: 'volantino.pdf', dimensione: 100, ultimaModifica: 1700000000000 };

  it('nome, dimensione e ultima modifica uguali', () => {
    expect(stessoFile(caricamento, { ...caricamento })).toBe(true);
    expect(stessoFile(caricamento, { ...caricamento, ultimaModifica: 1 })).toBe(false);
    expect(stessoFile(caricamento, { ...caricamento, dimensione: 101 })).toBe(false);
  });
});

describe('nome del file', () => {
  it('solo PDF, senza percorso', () => {
    expect(nomeFileValido('C:\\Users\\a\\Volantino P26.PDF')).toBe('Volantino P26.PDF');
    expect(nomeFileValido('../../etc/volantino.pdf')).toBe('volantino.pdf');
    expect(nomeFileValido('volantino.indd')).toBeNull();
    expect(nomeFileValido('')).toBeNull();
    expect(nomeFileValido(`${'a'.repeat(252)}.pdf`)).toBeNull();
    expect(nomeFileValido(42)).toBeNull();
  });
});

describe('velocità e tempo che manca', () => {
  it('velocità media fra il primo e l\'ultimo campione', () => {
    expect(velocita([{ il: 0, byte: 0 }, { il: 2000, byte: 4_000_000 }])).toBe(2_000_000);
    expect(velocita([{ il: 0, byte: 0 }, { il: 200, byte: 1000 }])).toBeNull();
    expect(velocita([{ il: 0, byte: 0 }])).toBeNull();
  });

  it('secondi restanti solo con una velocità', () => {
    expect(secondiRestanti(10_000_000, 2_000_000)).toBe(5);
    expect(secondiRestanti(10, null)).toBeNull();
  });

  it('durate e dimensioni leggibili', () => {
    expect(durataLeggibile(35)).toBe('35 s');
    expect(durataLeggibile(252)).toBe('4 min 12 s');
    expect(durataLeggibile(3900)).toBe('1 h 05 min');
    expect(dimensioneLeggibile(512 * 1024)).toBe('512 KB');
    expect(dimensioneLeggibile(16 * 1024 * 1024)).toBe('16,0 MB');
  });
});
