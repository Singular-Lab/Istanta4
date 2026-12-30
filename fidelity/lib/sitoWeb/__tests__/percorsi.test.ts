import { describe, expect, it } from 'vitest';
import { cambiaDati } from '../../../server/core/realtime/classificazione';
import {
  apiEdizioni,
  apiRegia,
  apiSito,
  baseImmaginiAnteprima,
  baseImmaginiSito,
  indirizzoAssoluto,
  isIdOfferta,
  isPercorsoIndirizzo,
  leggiImmagineVolantino,
  leggiPercorsoSito,
  LUNGHEZZA_MASSIMA_SEGMENTO,
  MISURE_RITAGLIO,
  nomeDelVolantino,
  paginaAnteprimaKit,
  paginaRegia,
  paginaSitoWeb,
  percorsoDaNomi,
  percorsoFoto,
  percorsoImmagineCaricata,
  percorsoImmaginePagina,
  percorsoImmagineVeste,
  percorsoIndirizzo,
  percorsoNegozio,
  percorsoRitaglio,
  percorsoUnico,
  percorsoVolantino,
  percorsoVolantinoNegozio,
  PERCORSO_PRIVACY,
  RADICE_SITO,
  RESE_PAGINA,
  SCHEDE_SITO_WEB,
  segmentoDaNome,
  testoGiorno,
  testoPeriodo,
} from '../percorsi';

const KIT = '1a2b3c4d-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const IMMAGINE = '7f4c2b1e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const IMPRONTA = '0123456789abcdef';
const OFFERTA = 'fedcba9876543210';

describe('segmento di un nome', () => {
  it.each([
    ['Superstore', 'superstore'],
    ['Città & Spesa', 'citta-e-spesa'],
    ["Valle d'Aosta", 'valle-d-aosta'],
    ['  Lazio / Nord  ', 'lazio-nord'],
    ['A-', 'a'],
    ['A', 'a'],
    ['+++', ''],
  ])('%s diventa %s', (nome, segmento) => {
    expect(segmentoDaNome(nome)).toBe(segmento);
  });

  it('un nome lungo si taglia senza lasciare un trattino in fondo', () => {
    expect(segmentoDaNome(`${'a'.repeat(LUNGHEZZA_MASSIMA_SEGMENTO - 1)} b`)).toBe('a'.repeat(LUNGHEZZA_MASSIMA_SEGMENTO - 1));
  });
});

describe('percorso di insegna e area', () => {
  it.each([
    ['Superstore', 'Lazio', 'superstore/lazio'],
    ['Privacy', 'Lazio', 'insegna-privacy/lazio'],
    ['Immagini', '', 'insegna-immagini/area'],
    ['Negozio', 'Lazio', 'insegna-negozio/lazio'],
    ['***', 'Sardegna', 'insegna/sardegna'],
  ])('%s e %s danno sempre un percorso valido', (insegna, area, percorso) => {
    expect(percorsoDaNomi(insegna, area)).toBe(percorso);
    expect(isPercorsoIndirizzo(percorso)).toBe(true);
  });

  it('resta valido con il suffisso del server, anche su un nome gia\' alla lunghezza massima', () => {
    expect(isPercorsoIndirizzo(`${percorsoDaNomi('Conad', 'a'.repeat(200))}-2`)).toBe(true);
  });

  it.each(['superstore', 'privacy/lazio', 'immagini/lazio', 'negozio/lazio', 'Superstore/Lazio', 'a/b/c', 'a/', 'citta/è', 'a--b/c', null])('rifiuta %s', (percorso) => {
    expect(isPercorsoIndirizzo(percorso)).toBe(false);
  });
});

describe('percorsi pubblici: si compongono e si rileggono uguali', () => {
  it('un percorso lunghissimo di barre si legge subito: non deve fermare il server', () => {
    // Con una ricerca quadratica questo test dura decine di secondi
    const ostile = `${RADICE_SITO}${'/'.repeat(200_000)}x`;
    expect(leggiPercorsoSito(ostile)).toBeNull();
    expect(percorsoUnico(ostile)).toBe(ostile);
    expect(percorsoUnico('/Offerte/Superstore///')).toBe('/offerte/superstore');
  });

  it('scelta, privacy e indirizzo stabile, anche con maiuscole e barra finale', () => {
    expect(leggiPercorsoSito(RADICE_SITO)).toEqual({ tipo: 'scelta' });
    expect(leggiPercorsoSito('/offerte/')).toEqual({ tipo: 'scelta' });
    expect(leggiPercorsoSito(PERCORSO_PRIVACY)).toEqual({ tipo: 'privacy' });
    expect(leggiPercorsoSito(percorsoIndirizzo('superstore/lazio'))).toEqual({ tipo: 'indirizzo', percorso: 'superstore/lazio' });
    expect(leggiPercorsoSito('/Offerte/Superstore/Lazio/')).toEqual({ tipo: 'indirizzo', percorso: 'superstore/lazio' });
  });

  it.each([
    ['Dal 5 al 18 gennaio', '/offerte/superstore/lazio/dal-5-al-18-gennaio-1a2b3c4d'],
    ['Speciale città', '/offerte/superstore/lazio/speciale-citta-1a2b3c4d'],
    ['...', '/offerte/superstore/lazio/volantino-1a2b3c4d'],
  ])('il volantino "%s" si ritrova dalle 8 cifre del kit', (nome, percorso) => {
    expect(percorsoVolantino('superstore/lazio', nome, KIT.toUpperCase())).toBe(percorso);
    expect(leggiPercorsoSito(percorso)).toEqual({ tipo: 'volantino', percorso: 'superstore/lazio', cifreKit: '1a2b3c4d' });
  });

  it('ogni resa di pagina e misura di ritaglio, sul sito e nelle anteprime', () => {
    const base = baseImmaginiSito(KIT, IMPRONTA);
    const anteprima = baseImmaginiAnteprima(KIT, IMPRONTA);
    const inAnteprima = (percorso: string) => leggiImmagineVolantino(percorso.split('/immagini/')[1].split('/'));

    for (const resa of RESE_PAGINA) {
      const immagine = { tipo: 'pagina', improntaPdf: IMPRONTA, pagina: 12, resa };
      expect(leggiPercorsoSito(percorsoImmaginePagina(base, 12, resa))).toEqual({ tipo: 'immagine', idKit: KIT, immagine });
      expect(inAnteprima(percorsoImmaginePagina(anteprima, 12, resa))).toEqual(immagine);
    }
    for (const misura of MISURE_RITAGLIO) {
      const immagine = { tipo: 'ritaglio', improntaPdf: IMPRONTA, offerta: `${OFFERTA}-2`, misura };
      expect(leggiPercorsoSito(percorsoRitaglio(base, `${OFFERTA}-2`, misura))).toEqual({ tipo: 'immagine', idKit: KIT, immagine });
      expect(inAnteprima(percorsoRitaglio(anteprima, `${OFFERTA}-2`, misura))).toEqual(immagine);
    }
    const veste = { tipo: 'veste', improntaPdf: IMPRONTA, impronta: OFFERTA };
    expect(leggiPercorsoSito(percorsoImmagineVeste(base, OFFERTA))).toEqual({ tipo: 'immagine', idKit: KIT, immagine: veste });
    expect(inAnteprima(percorsoImmagineVeste(anteprima, OFFERTA))).toEqual(veste);
    expect(leggiPercorsoSito(percorsoImmagineCaricata(IMMAGINE))).toEqual({ tipo: 'immagine-caricata', id: IMMAGINE });
  });

  it.each([
    '/', '/offertespeciali', '/webpliant/volantino', '/offerte/superstore', '/offerte/superstore/lazio/dal-5',
    '/offerte/superstore/lazio/x-1a2b3c4d/altro', '/offerte/superstore/%2e%2e', '/offerte/immagini', '/offerte/immagini/composizione/logo',
    `/offerte/immagini/${KIT}/${IMPRONTA}/0/alta`, `/offerte/immagini/${KIT}/${IMPRONTA}/1/600`, `/offerte/immagini/${KIT}/pdf/1/alta`,
    `/offerte/immagini/${KIT}/${IMPRONTA}/veste`, `/offerte/immagini/${KIT}/${IMPRONTA}/veste/titolo`, `/offerte/immagini/${KIT}/${IMPRONTA}/veste/${OFFERTA}/alta`,
    '/offerte/negozio', '/offerte/negozio/via-roma', '/offerte/negozio/1a2b3c4d-via-roma/dal-5', '/offerte/negozio/1a2b3c4d/x-1a2b3c4d/altro',
    `/offerte/immagini/${KIT}/${IMPRONTA}/ritaglio/${OFFERTA}`, `/offerte/immagini/${KIT}/${IMPRONTA}/ritaglio/c-12345/grande`,
  ])('%s non e\' un percorso del sito', (percorso) => {
    expect(leggiPercorsoSito(percorso)).toBeNull();
  });

  it.each([
    ['Via Roma 1', '/offerte/negozio/7f4c2b1e-via-roma-1'],
    ['...', '/offerte/negozio/7f4c2b1e'],
  ])('un punto vendita ("%s") si ritrova dalle sue 8 cifre, anche se cambia nome', (nome, negozio) => {
    expect(percorsoNegozio(IMMAGINE.toUpperCase(), nome)).toBe(negozio);
    expect(leggiPercorsoSito(negozio)).toEqual({ tipo: 'negozio', cifreNegozio: '7f4c2b1e', cifreKit: null });
    const volantino = percorsoVolantinoNegozio(negozio, 'Dal 5 al 18 gennaio', KIT);
    expect(volantino).toBe(`${negozio}/dal-5-al-18-gennaio-1a2b3c4d`);
    expect(leggiPercorsoSito(volantino)).toEqual({ tipo: 'negozio', cifreNegozio: '7f4c2b1e', cifreKit: '1a2b3c4d' });
  });

  it('l\'id di un\'offerta ha 16 cifre e, se si ripete, un numero', () => {
    expect([OFFERTA, `${OFFERTA}-3`].every(isIdOfferta)).toBe(true);
    expect(['c-12345', OFFERTA.slice(1), `${OFFERTA}-`, null].some(isIdOfferta)).toBe(false);
  });
});

describe('indirizzi fuori dal sito', () => {
  it('l\'indirizzo assoluto usa solo quello pubblico confermato', () => {
    expect(indirizzoAssoluto('https://Offerte.Esempio.it/', '/offerte/superstore/lazio')).toBe('https://offerte.esempio.it/offerte/superstore/lazio');
    expect(indirizzoAssoluto(null, '/offerte')).toBeNull();
  });

  it('la foto passa dal proxy di Olimpo, con una misura', () => {
    expect(percorsoFoto(IMMAGINE, 320)).toBe(`/olimpo/foto/getThumbNailOnDemand?guidId=${IMMAGINE}&width=320&height=320&performante=true`);
  });
});

describe('giorni e nome del volantino', () => {
  it('l\'8 e l\'11 vogliono l\'apostrofo', () => {
    expect(testoGiorno('dal', '2027-01-19')).toBe('dal 19 gennaio');
    expect(testoGiorno('il', '2027-01-11')).toBe("l'11 gennaio");
    expect(testoPeriodo('2027-03-08', '2027-03-11')).toBe("dall'8 all'11 marzo");
  });

  it('il mese si scrive una volta sola se e\' lo stesso', () => {
    expect(testoPeriodo('2027-01-05', '2027-01-18')).toBe('dal 5 al 18 gennaio');
    expect(testoPeriodo('2026-12-28', '2027-01-10')).toBe('dal 28 dicembre al 10 gennaio');
    expect(testoPeriodo('2026-01-28', '2027-01-10')).toBe('dal 28 gennaio al 10 gennaio');
    expect(testoPeriodo('2027-01-05', '2027-01-05')).toBe('il 5 gennaio');
  });

  it('senza un nome scelto vale il periodo', () => {
    expect(nomeDelVolantino('  Speciale Natale ', '2027-01-05', '2027-01-18')).toBe('Speciale Natale');
    expect(nomeDelVolantino('  ', '2027-01-05', '2027-01-18')).toBe('Dal 5 al 18 gennaio');
    expect(nomeDelVolantino(null, '2027-01-08', '2027-01-18')).toBe("Dall'8 al 18 gennaio");
  });
});

describe('API interne', () => {
  it('ogni scrittura avvisa le altre pagine aperte', () => {
    const scritture: Array<[string, string]> = [
      ['POST', apiEdizioni.aggiorna(KIT)],
      ['POST', apiEdizioni.aggiornaKit],
      ['PUT', apiSito.impostazioni],
      ['PUT', apiSito.stile],
      ['POST', apiSito.immagini],
      ['PUT', apiSito.indirizzo(KIT)],
      ['PATCH', apiSito.volantino(KIT)],
      ['PUT', apiSito.ritocchi(KIT)],
      ['PUT', apiRegia.bozza(KIT)],
      ['POST', apiRegia.pubblica(KIT)],
      ['POST', apiRegia.ripristina(KIT)],
      ['POST', apiRegia.grafica(KIT)],
      ['POST', apiRegia.rileggi(KIT)],
    ];
    expect(scritture.filter(([metodo, percorso]) => !cambiaDati(metodo, `/api${percorso}`))).toEqual([]);
  });
});

describe('pagine interne', () => {
  it('ogni scheda di Sito web ha il suo indirizzo, e la regia si apre su un volantino', () => {
    expect(SCHEDE_SITO_WEB.map(paginaSitoWeb)).toEqual([
      '/sito-web?scheda=regia', '/sito-web?scheda=volantini', '/sito-web?scheda=insegna', '/sito-web?scheda=indirizzi', '/sito-web?scheda=impostazioni',
    ]);
    expect(paginaRegia(KIT)).toBe(`/sito-web?scheda=regia&volantino=${KIT}`);
    expect(paginaAnteprimaKit(KIT)).toBe(`/anteprima-sito/kit/${KIT}`);
  });
});
