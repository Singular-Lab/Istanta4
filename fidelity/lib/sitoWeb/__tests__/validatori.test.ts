import { describe, expect, it } from 'vitest';
import { STILE_PREDEFINITO, type ImpostazioniDaSalvare } from '../tipi';
import {
  problemaAggiornamento,
  problemaAggiornamentoKit,
  problemaImpostazioni,
  problemaModificaVolantino,
  problemaPercorso,
  problemaRitocchi,
  problemaStile,
  problemaStileDaSalvare,
  problemaUrlPubblico,
  problemaVersione,
} from '../validatori';

const ID = '7f4c2b1e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';

describe('stile', () => {
  it('accetta lo stile predefinito e, in ogni combinazione, i font ospitati', () => {
    expect(problemaStile(STILE_PREDEFINITO)).toBeNull();
    expect(problemaStile({ ...STILE_PREDEFINITO, fontTitoli: 'Barlow Condensed' })).toBeNull();
    expect(problemaStile({ ...STILE_PREDEFINITO, fontTitoli: 'Allura', fontTesto: 'Jost' })).toBeNull();
    expect(problemaStile({ ...STILE_PREDEFINITO, fontTesto: 'Comic Sans' })).toMatch(/^Scegli i font fra Urbanist/);
  });

  it('chiede 4,5 fra testo e marchio, 3 per i prezzi', () => {
    // Il rosso dei prezzi stampati basta per un prezzo, che e' grande, ma non per il testo sul marchio
    expect(problemaStile({ ...STILE_PREDEFINITO, prezzo: '#ed1c24' })).toBeNull();
    expect(problemaStile({ ...STILE_PREDEFINITO, marchio: '#ed1c24' })).toMatch(/colore del marchio/);
    expect(problemaStile({ ...STILE_PREDEFINITO, prezzo: '#f6891e' })).toMatch(/colore dei prezzi/);
  });

  it.each(['rosso', '#fff', '#12345g', 'red;background:url(x)', null])('rifiuta il colore %s', (marchio) => {
    expect(problemaStile({ ...STILE_PREDEFINITO, marchio })).toBe('Scrivi ogni colore come #rrggbb.');
  });

  it('controlla fascia, accento, motto e forma della scheda', () => {
    expect(problemaStile({ ...STILE_PREDEFINITO, fascia: 'arco', motto: 'Vicini a te' })).toBeNull();
    expect(problemaStile({ ...STILE_PREDEFINITO, fascia: 'onda' })).toBe('Scegli la fascia della testata.');
    expect(problemaStile({ ...STILE_PREDEFINITO, scheda: 'tonda' })).toBe('Scegli la forma della scheda.');
    expect(problemaStile({ ...STILE_PREDEFINITO, accento: 'arancione' })).toBe('Scrivi ogni colore come #rrggbb.');
    expect(problemaStile({ ...STILE_PREDEFINITO, motto: 'a'.repeat(81) })).toBe('Motto: al massimo 80 caratteri.');
    expect(problemaStile({ ...STILE_PREDEFINITO, motto: undefined })).toBe('Motto: scrivi un testo.');
  });

  it('la firma e\' facoltativa, ma se c\'e\' viene da un caricamento', () => {
    const corpo = (firma: unknown) => ({ versione: 3, stile: { ...STILE_PREDEFINITO, firma } });
    expect(problemaStileDaSalvare(corpo({ id: ID, guid: ID }))).toBeNull();
    expect(problemaStileDaSalvare(corpo({ id: ID, guid: 'x' }))).toBe('Carica di nuovo la firma.');
  });

  it('il logo e\' facoltativo, ma se c\'e\' viene da un caricamento', () => {
    const corpo = (logo: unknown) => ({ versione: 3, stile: { ...STILE_PREDEFINITO, logo } });
    expect(problemaStileDaSalvare(corpo(null))).toBeNull();
    expect(problemaStileDaSalvare(corpo({ id: ID, guid: ID }))).toBeNull();
    expect(problemaStileDaSalvare(corpo('https://altrove.it/logo.png'))).toBe('Carica di nuovo il logo.');
    expect(problemaStileDaSalvare({ stile: STILE_PREDEFINITO })).toMatch(/Manca la versione/);
    expect(problemaStileDaSalvare({ versione: 0 })).toBe('Lo stile non è valido.');
  });
});

describe('indirizzo pubblico', () => {
  it.each(['https://offerte.esempio.it', 'https://offerte.esempio.it/', 'https://esempio.it:8085'])('accetta %s', (url) => {
    expect(problemaUrlPubblico(url)).toBeNull();
  });

  it.each([
    'http://offerte.esempio.it', 'offerte.esempio.it', 'https://esempio.it/offerte', 'https://esempio.it?x=1', 'https://esempio.it/#a',
    'https://utente@esempio.it', 'https://localhost', '', null,
  ])('rifiuta %s', (url) => {
    expect(problemaUrlPubblico(url)).toMatch(/comincia con https/);
  });
});

describe('impostazioni', () => {
  const completo: ImpostazioniDaSalvare = {
    versione: 0,
    referente: 'Ufficio marketing',
    dataAvvio: '2027-01-10',
    urlPubblico: 'https://offerte.esempio.it',
    legale: { ragioneSociale: 'Esempio S.p.A.', privacy: 'Informativa', note: '' },
  };

  it('accetta le impostazioni complete, e quelle vuote senza la data', () => {
    expect(problemaImpostazioni(completo)).toBeNull();
    expect(problemaImpostazioni({
      versione: 0, referente: null, dataAvvio: null, urlPubblico: null, legale: { ragioneSociale: '', privacy: '', note: '' },
    })).toBeNull();
  });

  it('la data di avvio chiede tutto il resto, e dice cosa manca', () => {
    expect(problemaImpostazioni({ ...completo, referente: ' ' })).toBe('Per impostare la data di avvio manca: il referente.');
    expect(problemaImpostazioni({ ...completo, urlPubblico: null, legale: { ragioneSociale: '', privacy: ' ', note: '' } }))
      .toBe("Per impostare la data di avvio manca: la ragione sociale, l'informativa privacy, l'indirizzo pubblico.");
  });

  it('rifiuta data, indirizzo, testi e versione non validi', () => {
    expect(problemaImpostazioni({ ...completo, dataAvvio: '2027-02-30' })).toMatch(/data di avvio/);
    expect(problemaImpostazioni({ ...completo, dataAvvio: null, urlPubblico: 'http://esempio.it' })).toMatch(/comincia con https/);
    expect(problemaImpostazioni({ ...completo, legale: { ragioneSociale: 'a'.repeat(301), privacy: '', note: '' } })).toBe('Ragione sociale: al massimo 300 caratteri.');
    expect(problemaImpostazioni({ ...completo, legale: null })).toBe('I dati legali non sono validi.');
    expect(problemaImpostazioni(undefined)).toMatch(/Manca la versione/);
    expect([-1, 1.5, '1'].map(versione => problemaVersione({ versione })).every(Boolean)).toBe(true);
  });
});

describe('percorso di un indirizzo', () => {
  it('accetta insegna/area e spiega cosa non va', () => {
    expect(problemaPercorso({ percorso: 'superstore/lazio-nord' })).toBeNull();
    expect(problemaPercorso({ percorso: 'Superstore/Lazio' })).toMatch(/lettere minuscole/);
    expect(problemaPercorso({ percorso: 'privacy/lazio' })).toMatch(/non può essere/);
    expect(problemaPercorso({ percorso: 'negozio/lazio' })).toMatch(/non può essere/);
    expect(problemaPercorso({ percorso: `${'a'.repeat(61)}/lazio` })).toMatch(/al massimo 60/);
    expect(problemaPercorso(null)).toMatch(/insegna\/area/);
  });
});

describe('aggiornamento del sito', () => {
  it('ogni kit porta l\'impronta del confronto visto', () => {
    expect(problemaAggiornamento({ impronta: 'abc' })).toBeNull();
    expect(problemaAggiornamento({})).toMatch(/Apri il confronto/);
    expect(problemaAggiornamentoKit({ kit: [{ idKit: ID, impronta: 'abc' }] })).toBeNull();
    expect(problemaAggiornamentoKit({ kit: [{ idKit: ID, impronta: 'abc' }, { idKit: ID }] })).toMatch(/Apri il confronto/);
    expect(problemaAggiornamentoKit({ kit: [{ idKit: 'x', impronta: 'abc' }] })).toBe('Un volantino scelto non è valido.');
    expect(problemaAggiornamentoKit({ kit: [] })).toBe('Scegli almeno un volantino.');
  });
});

describe('modifica di un volantino', () => {
  it.each([
    { ritirato: true, motivo: 'Prezzo sbagliato' }, { ritirato: true }, { ritirato: false }, { nomeSito: 'Speciale Natale' }, { nomeSito: null }, { inEvidenza: true },
  ])('accetta %o', (corpo) => {
    expect(problemaModificaVolantino(corpo)).toBeNull();
  });

  it.each([{}, null, { motivo: 'x' }, { ritirato: false, motivo: 'x' }, { ritirato: 'si' }, { nomeSito: 'a'.repeat(81) }, { inEvidenza: null }])('rifiuta %o', (corpo) => {
    expect(problemaModificaVolantino(corpo)).not.toBeNull();
  });
});

describe('ritocchi', () => {
  const salva = (...ritocchi: unknown[]) => problemaRitocchi({ salva: ritocchi, togli: [] });

  it('accetta evidenza con la posizione, nota breve e nascondi', () => {
    expect(salva(
      { chiave: 'c-1', tipo: 'evidenza', valore: '1' },
      { chiave: 'c-1', tipo: 'nota', valore: 'Solo nei negozi con pescheria' },
      { chiave: 'd-x', tipo: 'nascondi', valore: null },
    )).toBeNull();
    expect(problemaRitocchi({ salva: [], togli: [{ chiave: 'c-1', tipo: 'nascondi' }] })).toBeNull();
  });

  it('una nota non scrive prezzi o sconti', () => {
    for (const valore of ['Solo € 1,99', 'Sconto 30%', 'A 2 euro']) {
      expect(salva({ chiave: 'c-1', tipo: 'nota', valore })).toMatch(/prezzi o sconti/);
    }
    expect(salva({ chiave: 'c-1', tipo: 'nota', valore: 'Prodotto europeo, 1,50 kg' })).toBeNull();
  });

  it.each([
    { chiave: 'c-1', tipo: 'evidenza', valore: '0' }, { chiave: 'c-1', tipo: 'evidenza', valore: null }, { chiave: 'c-1', tipo: 'nota', valore: ' ' },
    { chiave: 'c-1', tipo: 'nota', valore: 'a'.repeat(121) }, { chiave: 'c-1', tipo: 'nascondi', valore: 'x' }, { chiave: 'c-1', tipo: 'prezzo', valore: '1' },
    { chiave: '', tipo: 'nascondi', valore: null }, null,
  ])('rifiuta %o', (ritocco) => {
    expect(salva(ritocco)).not.toBeNull();
  });

  it('chiede almeno una modifica', () => {
    expect(problemaRitocchi({ salva: [], togli: [] })).toMatch(/Indica i ritocchi/);
    expect(problemaRitocchi({ salva: [] })).toMatch(/Indica i ritocchi/);
  });
});
