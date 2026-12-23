import { describe, expect, it } from 'vitest';
import { eFormattato, testoInRiga, testoPiano } from '../testoFormattato';

describe('eFormattato', () => {
  it.each(['<p>Ciao</p>', '<ul><li>uno</li></ul>', '  <ol><li>uno</li></ol>'])('riconosce l\'HTML dell\'editor: %s', testo => {
    expect(eFormattato(testo)).toBe(true);
  });

  it.each(['sconto < 10%', '<10 pagine', 'usa <p> come tag', '<prezzo> da rivedere', '', null, undefined])('lascia semplice %s', testo => {
    expect(eFormattato(testo)).toBe(false);
  });
});

describe('testoPiano', () => {
  it('non tocca un testo semplice, tranne gli spazi ai lati', () => {
    expect(testoPiano('  sconto < 10% &amp; altro\nseconda riga ')).toBe('sconto < 10% &amp; altro\nseconda riga');
  });

  it('una riga per paragrafo, "a capo" e voce di elenco', () => {
    expect(testoPiano('<p>Uno<br>due</p><p><br></p><ul><li>a</li><li><ul><li>b</li></ul></li></ul><p>fine</p>'))
      .toBe('Uno\ndue\n\n- a\n- b\nfine');
  });

  it('decodifica le entità una volta sola', () => {
    expect(testoPiano('<p>&lt;b&gt; &amp;lt; 5&nbsp;€</p>')).toBe('<b> &lt; 5 €');
  });

  it('un HTML senza testo è vuoto', () => {
    expect(testoPiano('<p><br></p><p>&nbsp;</p>')).toBe('');
    expect(testoPiano(null)).toBe('');
  });

  it('conserva gli indirizzi solo se richiesto', () => {
    const html = '<p>Vedi <a href="https://esempio.it/?a=1&amp;b=2" title="x">la guida</a> e <a href="https://a.it">https://a.it</a></p>';
    expect(testoPiano(html)).toBe('Vedi la guida e https://a.it');
    expect(testoPiano(html, { indirizzi: true })).toBe('Vedi la guida (https://esempio.it/?a=1&b=2) e https://a.it');
  });

  it('testoInRiga mette tutto su una riga', () => {
    expect(testoInRiga('<p>Uno</p><p>due</p>')).toBe('Uno due');
    expect(testoInRiga('Uno\n\ndue')).toBe('Uno due');
  });
});
