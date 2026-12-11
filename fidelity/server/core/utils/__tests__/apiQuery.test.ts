import { describe, expect, it } from 'vitest';
import { NOMI_LIBERI, controllaUscite, impaginaRighe, leggiPercorso, ordinaRighe, proiettaRiga, validaCampi, validaFiltri, validaSlug } from '../apiQuery';

// Regole delle query dei dati (spec fidelity/api-per-gdo): validazione, campi, impaginazione.

describe('validaCampi', () => {
  it('tiene il nome in uscita solo se chi chiama lo sceglie', () => {
    expect(validaCampi([{ campo: 'promozione.nome', come: 'promozione_nome' }, { campo: 'descrizione' }, { campo: 'id', come: ' ' }])).toEqual([
      { campo: 'promozione.nome', come: 'promozione_nome' }, { campo: 'descrizione' }, { campo: 'id' },
    ]);
  });

  it('rifiuta campi che puntano al prototipo o con caratteri strani, e nomi in uscita non validi', () => {
    expect(() => validaCampi([{ campo: '__proto__.x' }])).toThrow(/Campo non valido/);
    expect(() => validaCampi([{ campo: 'a;drop' }])).toThrow(/Campo non valido/);
    expect(() => validaCampi([{ campo: 'a', come: 'x.y' }])).toThrow(/Nome in uscita non valido/);
  });
});

describe('controllaUscite', () => {
  it('rifiuta lo stesso nome due volte e un campo dentro un oggetto già restituito', () => {
    expect(() => controllaUscite([{ sorgente: 'a', destinazione: ['x'] }, { sorgente: 'b', destinazione: ['x'] }])).toThrow(/due volte/);
    expect(() => controllaUscite([
      { sorgente: 'promozione.nome', destinazione: ['promozione', 'nome'] },
      { sorgente: 'promozione.nome', destinazione: ['promozione'] },
    ])).toThrow(/già dentro promozione/);
  });

  it('accetta campi diversi dello stesso oggetto e nomi che cominciano allo stesso modo', () => {
    expect(() => controllaUscite([
      { sorgente: 'promozione.id', destinazione: ['promozione', 'id'] },
      { sorgente: 'promozione.nome', destinazione: ['promozione', 'nome'] },
      { sorgente: 'promozione_x', destinazione: ['promozione_x'] },
      { sorgente: 'promozione1', destinazione: ['promozione1'] },
    ])).not.toThrow();
  });
});

describe('validaFiltri', () => {
  it('rifiuta un filtro con operatore sconosciuto', () => {
    expect(() => validaFiltri([[{ field: 'a', operator: 'boh', value: '1' }]])).toThrow(/operatore/);
  });
  it('porta i valori a testo', () => {
    expect(validaFiltri([[{ field: 'a', operator: 'equals', value: 5 }]])).toEqual([[{ field: 'a', operator: 'equals', value: '5' }]]);
  });
});

describe('validaSlug', () => {
  it('accetta minuscole, cifre e trattini; normalizza le maiuscole', () => {
    expect(validaSlug(' Conad-Sito ', 'Cliente')).toBe('conad-sito');
  });
  it('rifiuta spazi, trattini ai bordi e lunghezze fuori misura', () => {
    for (const cattivo of ['ab', '-abc', 'abc-', 'a b c', 'a'.repeat(61), 5]) {
      expect(() => validaSlug(cattivo, 'Cliente')).toThrow();
    }
  });
});

describe('proiezione dei campi', () => {
  const riga = { descrizione: 'Pasta', promozione: { id: 'p1', nome: 'Autunno', interno: 'x' }, interno: 'non esce' };

  it('esce solo quello che è elencato, annidato come nella riga o piatto con il nome scelto', () => {
    const campi = [
      { sorgente: 'promozione.nome', destinazione: ['promozione', 'nome'] },
      { sorgente: 'promozione.id', destinazione: ['promozione', 'id'] },
      { sorgente: 'descrizione', destinazione: ['prodotto'] },
    ];
    expect(proiettaRiga(riga, campi)).toEqual({ promozione: { nome: 'Autunno', id: 'p1' }, prodotto: 'Pasta' });
  });

  it('un campo mancante vale null, anche dentro un oggetto che manca', () => {
    expect(proiettaRiga(riga, [{ sorgente: 'sconto', destinazione: ['sconto'] }])).toEqual({ sconto: null });
    expect(proiettaRiga({ copertina: null }, [{ sorgente: 'copertina.anteprima', destinazione: ['copertina', 'anteprima'] }])).toEqual({ copertina: { anteprima: null } });
  });

  it('non legge dal prototipo', () => {
    expect(leggiPercorso({}, 'constructor')).toBeUndefined();
    expect(leggiPercorso({ a: 1 }, 'toString')).toBeUndefined();
  });
});

describe('ordinamento e impaginazione', () => {
  const righe = [{ p: '10' }, { p: '9' }, { p: null }, { p: '100' }];

  it('ordina i numeri come numeri, i vuoti in fondo', () => {
    expect(ordinaRighe(righe, 'p', 'asc').map(r => r.p)).toEqual(['9', '10', '100', null]);
    expect(ordinaRighe(righe, 'p', 'desc').map(r => r.p)).toEqual(['100', '10', '9', null]);
  });

  it('ordina anche per un campo annidato', () => {
    const annidate = [{ promozione: { valida_dal: '2026-12-01' } }, { promozione: { valida_dal: '2026-10-01' } }, { promozione: null }];
    expect(ordinaRighe(annidate, 'promozione.valida_dal', 'asc').map(r => (r.promozione as { valida_dal: string } | null)?.valida_dal ?? null))
      .toEqual(['2026-10-01', '2026-12-01', null]);
  });

  it('il cliente può chiedere meno righe del tetto, mai di più', () => {
    const tante = Array.from({ length: 250 }, (_, i) => i);
    expect(impaginaRighe(tante, 100, undefined, undefined).dati).toHaveLength(100);
    expect(impaginaRighe(tante, 100, 1, 10).dati).toHaveLength(10);
    expect(impaginaRighe(tante, 100, 1, 9999).righe_per_pagina).toBe(100);
    const terza = impaginaRighe(tante, 100, 3, undefined);
    expect(terza.dati).toHaveLength(50);
    expect(terza.totale_pagine).toBe(3);
  });

  it('pagina non valida: richiesta non valida', () => {
    expect(() => impaginaRighe([1], 10, 0, undefined)).toThrow(/pagina/);
    expect(() => impaginaRighe([1], 10, 'x', undefined)).toThrow(/pagina/);
  });
});

describe('proiettaRiga con i campi dell\'installazione', () => {
  const riga = { id: 'b1', sezione: 'DISPENSA', mastro: 'Og', segreto: 'non esce', [NOMI_LIBERI]: ['sezione', 'mastro'] };

  it('un campo dell\'installazione si legge solo se la riga lo dichiara', () => {
    const campi = [
      { sorgente: 'id', destinazione: ['id'] },
      { sorgente: 'sezione', destinazione: ['reparto_stampa'], libero: true },
      { sorgente: 'segreto', destinazione: ['segreto'], libero: true },
    ];
    expect(proiettaRiga(riga, campi)).toEqual({ id: 'b1', reparto_stampa: 'DISPENSA', segreto: null });
  });

  it('con tutti i liberi escono dopo gli altri quelli dichiarati che l\'uscita non ha già', () => {
    const uscita = proiettaRiga(riga, [{ sorgente: 'id', destinazione: ['id'] }, { sorgente: 'mastro', destinazione: ['mastro'], libero: true }], true);
    expect(Object.keys(uscita)).toEqual(['id', 'mastro', 'sezione']);
    expect(uscita).toEqual({ id: 'b1', mastro: 'Og', sezione: 'DISPENSA' });
    expect(proiettaRiga({ id: 'b1', segreto: 'non esce' }, [{ sorgente: 'id', destinazione: ['id'] }], true)).toEqual({ id: 'b1' });
  });
});
