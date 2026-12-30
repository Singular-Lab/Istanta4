import express from 'express';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatiPagina } from '../../../../lib/sitoWeb/tipi';

vi.mock('../../repositories/SitoPubblicoRepository', async () => (await import('./letture')).sitoPubblico);
vi.mock('../../repositories/RegiaWebRepository', async () => (await import('./letture')).regiaWeb);
vi.mock('../../repositories/VesteWebRepository', async () => (await import('./letture')).vesteWeb);
vi.mock('../../repositories/NegoziWebRepository', async () => (await import('./letture')).negoziWeb);
vi.mock('../../services/configPerGdo', async importOriginal => ({
  ...await importOriginal<typeof import('../../services/configPerGdo')>(), idGdoCliente: vi.fn(async () => 'gdo-cliente'),
}));
vi.mock('../../logger', () => ({ log: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() } }));

import { REGIA_VUOTA } from '../../../../lib/sitoWeb/regia/tipi';
import { STILE_PREDEFINITO } from '../../../../lib/sitoWeb/tipi';
import { container, TYPES } from '../../di';
import { log } from '../../logger';
import { GDO } from '../../models/gdo';
import { SitoWebGdo } from '../../models/sito_web_gdo';
import { creaSitoPubblico } from '..';
import {
  ALTRO_KIT, aPagina, CLUB, edizione, FRESCHI, IMPRONTA, indirizzo, KIT, lettura, NEGOZIO, negozio, offerta, PERCORSO_NEGOZIO, scelta, testata, TESTATA_CLUB, volantino,
} from './dati';
import { azzeraLetture, negoziWeb, regiaWeb, sitoPubblico as repository, vesteWeb } from './letture';

const NOME = 'Mercati <di prova>';
const LOGO = { id: '77777777-7777-4777-8777-777777777777', guid: '66666666-6666-4666-8666-666666666666' };
const URL_PUBBLICO = 'https://offerte.esempio.it';
const DEL_VOLANTINO = '/offerte/superstore/nord/dal-5-al-18-gennaio-11111111';

const cartellaClient = mkdtempSync(path.join(tmpdir(), 'pagine-sito-'));
const INGRESSO = { file: 'assets/ingresso.js', css: ['assets/sito.css'] };
/** Il manifest di Vite, con altre voci o un altro ingresso. */
const scriviManifest = (altro: Record<string, unknown> = {}) =>
  writeFileSync(path.join(cartellaClient, '.vite/manifest.json'), JSON.stringify({ 'src/sito/ingresso.tsx': INGRESSO, ...altro }));
const render = vi.fn(async (dati: DatiPagina) => ({ html: `<main>${dati.tipo}</main>` }));
let riga: Record<string, unknown> | null;

const app = express().use(creaSitoPubblico({ cartellaClient, render })).use((_req, res) => void res.status(200).send('SPA'));
const chiedi = (percorso: string) => request(app).get(percorso).set('Host', 'altro-dominio.esempio.it').set('Accept', 'text/html').redirects(0);

beforeAll(() => {
  container.bind(TYPES.AgenziaLib).toConstantValue({});
  mkdirSync(path.join(cartellaClient, '.vite'));
  scriviManifest();
});
afterAll(async () => {
  rmSync(cartellaClient, { recursive: true, force: true });
  await container.unbind(TYPES.AgenziaLib);
});

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2027-01-10T12:00:00Z'), toFake: ['Date'] });
  azzeraLetture();
  vi.mocked(log.error).mockReset();
  render.mockReset();
  riga = { data_avvio: '2027-01-01', url_pubblico: URL_PUBBLICO, stile: { ...STILE_PREDEFINITO, logo: LOGO } };
  repository.trovaIndirizzo.mockResolvedValue(indirizzo());
  repository.indirizziDelSito.mockResolvedValue([indirizzo()]);
  repository.volantiniDelSito.mockResolvedValue([volantino(KIT)]);
  repository.contenutoEdizione.mockResolvedValue(edizione(KIT, [offerta('a')]));
  vi.spyOn(SitoWebGdo, 'findByPk').mockImplementation((async () => riga) as unknown as typeof SitoWebGdo.findByPk);
  vi.spyOn(GDO, 'findByPk').mockImplementation((async () => ({ nome_gdo: NOME })) as unknown as typeof GDO.findByPk);
});

describe('una pagina del sito', () => {
  it('risponde 200 con l\'HTML, e 304 se le offerte sono le stesse', async () => {
    const res = await chiedi('/offerte/superstore/nord');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('private, no-cache');
    expect(res.text).toContain('<main>volantino</main>');

    const conEtag = () => chiedi('/offerte/superstore/nord').set('If-None-Match', res.headers.etag);
    expect((await conEtag()).status).toBe(304);
    repository.contenutoEdizione.mockResolvedValue(edizione(KIT, [offerta('a', { prezzo: 2.49 })]));
    expect((await conEtag()).status).toBe(200);
  });

  it('precarica il carattere dei prezzi, solo quello e solo dove ci sono prezzi', async () => {
    const precarichi = async (percorso = '/offerte/superstore/nord') => {
      const res = await chiedi(percorso);
      expect(res.status).toBe(200);
      return res.text.match(/<link rel="preload"[^>]*>/g);
    };
    const caratteri = {
      'src/assets/fonts/barlow-condensed-500-latin-460f141e.woff2': { file: 'assets/fonts/cinquecento.woff2' },
      'src/assets/fonts/barlow-condensed-700-latin-3787a5a4.woff2': { file: 'assets/fonts/settecento.woff2' },
    };
    const conCss = { ...INGRESSO, assets: ['assets/fonts/cinquecento.woff2', 'assets/fonts/settecento.woff2'] };
    try {
      expect(await precarichi()).toBeNull();
      scriviManifest(caratteri);
      expect(await precarichi()).toBeNull();
      scriviManifest({ ...caratteri, 'src/sito/ingresso.tsx': conCss });
      expect(await precarichi()).toEqual(['<link rel="preload" as="font" type="font/woff2" href="/assets/fonts/settecento.woff2" crossorigin>']);
      expect(await precarichi('/offerte/privacy')).toBeNull();
      repository.contenutoEdizione.mockResolvedValue(edizione(KIT, [], { proporzioni: [0.8] }));
      expect(await precarichi()).toBeNull();
    } finally {
      scriviManifest();
    }
  });

  it('la stessa pagina si calcola una volta sola, una cambiata di nuovo', async () => {
    const nome = (testo: string) => repository.contenutoEdizione.mockResolvedValue(edizione(KIT, [offerta('a', { nome: testo })]));
    nome('Da ricordare');
    const prima = await chiedi('/offerte/superstore/nord');
    expect((await chiedi('/offerte/superstore/nord')).text).toBe(prima.text);
    expect(render).toHaveBeenCalledTimes(1);
    nome('Cambiata');
    expect((await chiedi('/offerte/superstore/nord')).text).toContain('Cambiata');
    expect(render).toHaveBeenCalledTimes(2);
  });

  it('maiuscole e barra finale rimandano per sempre all\'indirizzo unico', async () => {
    for (const [scritto, unico] of [['/Offerte', '/offerte'], ['/offerte/', '/offerte'], ['/offerte/Superstore/Nord/', '/offerte/superstore/nord'], ['/offerte/privacy/', '/offerte/privacy']]) {
      const res = await chiedi(scritto);
      expect([res.status, res.headers.location]).toEqual([301, unico]);
    }
    expect((await chiedi('/offerte//esempio.it/')).status).toBe(404);
  });

  it('un percorso vecchio o un volantino finito rimandano all\'indirizzo di oggi, non per sempre', async () => {
    expect(await chiedi('/offerte/superstore/vecchio')).toMatchObject({ status: 302, headers: { location: '/offerte/superstore/nord', 'cache-control': 'private, no-cache' } });

    repository.haAvutoEdizioni.mockResolvedValue(true);
    expect(await chiedi('/offerte/superstore/nord/natale-22222222')).toMatchObject({ status: 302, headers: { location: '/offerte/superstore/nord' } });
  });

  it('le pagine dei punti vendita non fanno uscire dalla memoria quella di tutti', async () => {
    negoziWeb.negoziDelSito.mockImplementation(async (_idGdo: string, { cifre }: { cifre: string }) => [negozio({ id: `${cifre}${NEGOZIO.slice(8)}`, nome: '' })]);
    repository.contenutoEdizione.mockResolvedValue(edizione(KIT, [offerta('a', { nome: 'Con tanti negozi' })]));
    await chiedi('/offerte/superstore/nord');
    for (let numero = 0; numero < 25; numero += 1) expect((await chiedi(`/offerte/negozio/${String(numero).padStart(8, '0')}`)).status).toBe(200);
    render.mockClear();

    await chiedi('/offerte/superstore/nord');
    await chiedi('/offerte/negozio/00000024');
    expect(render).not.toHaveBeenCalled();
    await chiedi('/offerte/negozio/00000000');
    expect(render).toHaveBeenCalledTimes(1);
  });

  it('quella di un volantino che non si riesce a disegnare torna alla copertina e al volantino da sfogliare', async () => {
    repository.contenutoEdizione.mockResolvedValue(edizione(KIT, [offerta('a', { nome: 'Da non disegnare' })]));
    render.mockRejectedValueOnce(new Error('sezione rovinata'));

    const res = await chiedi('/offerte/superstore/nord');

    expect(res.status).toBe(200);
    expect(render).toHaveBeenLastCalledWith(expect.objectContaining({
      veste: expect.objectContaining({ titolo: null, copertina: expect.objectContaining({ src: `/offerte/immagini/${KIT}/${IMPRONTA}/1/normale` }) }),
      offerte: [], sezioni: [{ id: 'b-sfogliabile', tipo: 'sfogliabile', titolo: 'Sfoglia il volantino' }],
    }));
    expect(res.text).not.toMatch(/Da non disegnare|sezione rovinata/);
    expect(log.error).toHaveBeenCalledWith(expect.stringContaining('volantino non disegnato'), expect.any(Error), { href: DEL_VOLANTINO });
  });

  it('nessun volantino valido: 200 con la data del prossimo', async () => {
    repository.volantiniDelSito.mockResolvedValue([volantino(KIT, { dal: '2027-01-19', al: '2027-01-30', visibileDal: '2027-01-19' })]);

    const res = await chiedi('/offerte/superstore/nord');

    expect(res.status).toBe(200);
    expect(render).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'nessuna-offerta', prossimoDal: '2027-01-19' }));
    expect(res.text).toContain('Le prossime arrivano il 19 gennaio.');
    expect(res.text).not.toContain('noindex');
  });

  it('un indirizzo che non c\'e\', o di un\'altra GDO, e un volantino mai esistito sono 404 del sito', async () => {
    const mancanti = ['/offerte/superstore/nord/natale-22222222'];
    repository.trovaIndirizzo.mockImplementation(async (idGdo: string, { percorso }: { percorso: string }) => (idGdo === 'gdo-cliente' && percorso === 'superstore/nord' ? indirizzo() : null));
    for (const percorso of [...mancanti, '/offerte/altra-gdo/nord', '/offerte/superstore', '/offerte/a/b/c/d']) {
      const res = await chiedi(percorso);
      expect(res.status).toBe(404);
      expect(res.text).toContain('<main>non-trovata</main>');
      expect(res.text).toContain('<meta name="robots" content="noindex">');
      expect(res.text).not.toContain('canonical');
    }
  });

  it('la privacy e la scelta dell\'insegna', async () => {
    riga = { ...riga, legale: { ragioneSociale: '', privacy: 'Informativa di prova', note: '' } };
    await chiedi('/offerte/privacy');
    expect(render).toHaveBeenLastCalledWith(expect.objectContaining({ tipo: 'privacy', testo: 'Informativa di prova' }));
    await chiedi('/offerte');
    expect(render).toHaveBeenLastCalledWith(expect.objectContaining({ tipo: 'scelta', indirizzi: [{ insegna: 'Superstore', area: 'Nord', href: '/offerte/superstore/nord' }] }));
  });

  it('prima della data ogni indirizzo dice quando arrivano le offerte, fuori dai motori di ricerca, senza leggerle', async () => {
    riga = { ...riga, data_avvio: '2027-01-19' };
    for (const percorso of ['/offerte', '/offerte/superstore/nord', DEL_VOLANTINO, '/offerte/privacy']) {
      const res = await chiedi(percorso);
      expect(res.status).toBe(200);
      expect(res.text).toContain('Le offerte online arrivano dal 19 gennaio.');
      expect(res.text).toContain('<meta name="robots" content="noindex">');
      expect(res.text).not.toContain('canonical');
    }
    expect((await chiedi('/offerte/a/b/c/d')).status).toBe(404);
    expect(repository.trovaIndirizzo).not.toHaveBeenCalled();
  });
});

describe('un punto vendita', () => {
  const NOME_NEL_TITOLO = '<title>Offerte Superstore Via Roma dal 5 al 18 gennaio';

  beforeEach(() => {
    negoziWeb.negoziDelSito.mockResolvedValue([negozio()]);
  });

  it('ha la sua pagina, che per i motori di ricerca e\' quella dell\'area', async () => {
    for (const [percorso, canonico] of [[PERCORSO_NEGOZIO, '/offerte/superstore/nord'], [`${PERCORSO_NEGOZIO}/dal-5-al-18-gennaio-11111111`, DEL_VOLANTINO]]) {
      const { status, text } = await chiedi(percorso);
      expect(status).toBe(200);
      expect(text).toContain(NOME_NEL_TITOLO);
      expect(text).toContain(`<link rel="canonical" href="${URL_PUBBLICO}${canonico}">`);
      expect(text).toContain(`<meta property="og:url" content="${URL_PUBBLICO}${canonico}">`);
      expect(text).not.toContain('ld+json');
    }
    repository.volantiniDelSito.mockResolvedValue([]);
    expect((await chiedi(PERCORSO_NEGOZIO)).text).toContain(`<link rel="canonical" href="${URL_PUBBLICO}/offerte/superstore/nord">`);
  });

  it('fuori dall\'elenco del volantino non da\' il nome alla pagina', async () => {
    negoziWeb.negozioNelVolantino.mockResolvedValue(false);
    expect((await chiedi(PERCORSO_NEGOZIO)).text).toContain('<title>Offerte Superstore Nord dal 5 al 18 gennaio');
  });

  it('con un nome vecchio rimanda, con cifre sconosciute o ambigue e\' un 404', async () => {
    expect(await chiedi('/offerte/negozio/a1b2c3d4-nome-vecchio')).toMatchObject({ status: 302, headers: { location: PERCORSO_NEGOZIO, 'cache-control': 'private, no-cache' } });
    expect(await chiedi(PERCORSO_NEGOZIO.toUpperCase())).toMatchObject({ status: 301, headers: { location: PERCORSO_NEGOZIO } });
    for (const trovati of [[], [negozio(), negozio()]]) {
      negoziWeb.negoziDelSito.mockResolvedValue(trovati);
      expect((await chiedi(PERCORSO_NEGOZIO)).status).toBe(404);
    }
  });

  it('un\'offerta riservata a lui esce solo nella sua pagina, nell\'HTML e nei dati', async () => {
    // Il rendering vero scrive i nomi: qui basta che li riceva
    render.mockImplementation(async dati => ({ html: dati.tipo === 'volantino' ? `<main>${dati.offerte.map(({ nome }) => nome).join()}</main>` : '' }));
    repository.contenutoEdizione.mockResolvedValue(edizione(KIT, [aPagina('a', 2), aPagina('b', 3, { nome: 'Solo in via Roma' })], { proporzioni: [0.75, 0.75, 0.75] }));
    repository.vesteDelVolantino.mockResolvedValue({ certa: true, lettura: lettura() });
    vesteWeb.graficheDellaGdo.mockResolvedValue([testata(FRESCHI, 'Freschi'), testata(CLUB, 'Club')]);
    regiaWeb.regiePubblicate.mockResolvedValue([{ ...REGIA_VUOTA, capitoli: { [`g-${CLUB}`]: scelta({ visibilita: { puntiVendita: [NEGOZIO] } }) } }]);

    const [dellArea, sua] = [await chiedi('/offerte/superstore/nord'), await chiedi(PERCORSO_NEGOZIO)];

    expect(dellArea.text).toContain('<main>Prodotto a</main>');
    expect(dellArea.text).not.toMatch(new RegExp(`Solo in via Roma|Club|${TESTATA_CLUB}`));
    expect(sua.text).toContain('<main>Prodotto a,Solo in via Roma</main>');
  });
});

describe('la testata', () => {
  const contenuto = (html: string, proprieta: string) => new RegExp(`<meta property="og:${proprieta}" content="([^"]*)">`).exec(html)?.[1];
  const strutturati = (html: string) => JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/.exec(html)?.[1] ?? 'null');

  it('canonical e og dall\'indirizzo confermato, mai dalla richiesta', async () => {
    const { text } = await chiedi('/offerte/superstore/nord');

    expect(text).toContain('<title>Offerte Superstore Nord dal 5 al 18 gennaio - Mercati &#60;di prova&#62;</title>');
    expect(text).toContain('<meta name="description" content="Il volantino Superstore Nord valido dal 5 al 18 gennaio: 1 offerta con prezzi e condizioni.">');
    expect(text).toContain(`<link rel="canonical" href="${URL_PUBBLICO}/offerte/superstore/nord">`);
    expect(contenuto(text, 'url')).toBe(`${URL_PUBBLICO}/offerte/superstore/nord`);
    expect(contenuto(text, 'image')).toBe(`${URL_PUBBLICO}/offerte/immagini/${KIT}/${IMPRONTA}/1/miniatura`);
    expect(contenuto(text, 'locale')).toBe('it_IT');
    expect(text).not.toContain('altro-dominio');
    expect(text).toContain(`<link rel="icon" href="/offerte/immagini/composizione/${LOGO.id}">`);
    expect(text).not.toContain('<di prova>');
  });

  it('la descrizione dice cio\' che c\'e\' scritto nel titolo disegnato, e non conta zero offerte', async () => {
    const idTitolo = '99999999-0000-4000-8000-00000000000a';
    repository.vesteDelVolantino.mockResolvedValue({ certa: true, lettura: { ...lettura(), titolo: { ...lettura().titolo, grafica: idTitolo } } });
    vesteWeb.graficheDellaGdo.mockResolvedValue([{ ...testata(idTitolo, 'Festa "bis"'), ruolo: 'titolo' }]);
    repository.contenutoEdizione.mockResolvedValue(edizione(KIT, []));

    expect((await chiedi('/offerte/superstore/nord')).text)
      .toContain('<meta name="description" content="Festa &#34;bis&#34;. Il volantino Superstore Nord valido dal 5 al 18 gennaio.">');
  });

  it('la pagina di un volantino ha il suo indirizzo, con il nome di adesso', async () => {
    for (const percorso of [DEL_VOLANTINO, '/offerte/superstore/nord/nome-di-prima-11111111']) {
      expect((await chiedi(percorso)).text).toContain(`<link rel="canonical" href="${URL_PUBBLICO}${DEL_VOLANTINO}">`);
    }
  });

  it('senza conferma nessun indirizzo completo, ne\' og ne\' dati strutturati; senza logo un\'icona vuota', async () => {
    riga = { data_avvio: '2027-01-01', url_pubblico: null, stile: { ...STILE_PREDEFINITO, logo: null } };
    const { text } = await chiedi('/offerte/superstore/nord');

    expect(text).not.toMatch(/canonical|og:|ld\+json|https?:/);
    expect(text).toContain('<title>Offerte Superstore Nord');
    expect(text).toContain('<link rel="icon" href="data:,">');
  });

  it('i dati strutturati hanno solo i prezzi che si possono dire da soli', async () => {
    repository.contenutoEdizione.mockResolvedValue(edizione(KIT, [
      offerta('a', { nome: 'Pasta </script>', marca: 'Marca di prova', prezzo: 1.5 }), offerta('b', { prezzo: 0.9, unita: 'etto', al: '2027-01-12' }),
      offerta('c', { prezzo: null }), offerta('d', { conCarta: true }), offerta('e', { condizioni: ['Massimo 2 pezzi'] }), offerta('f', { etichettaMeccanica: '2x1' }),
      offerta('g', { dal: '2027-01-15' }), offerta('h', { punti: '100 punti' }),
    ]));

    const { text } = await chiedi('/offerte/superstore/nord');

    expect(strutturati(text)).toEqual({
      '@context': 'https://schema.org', '@type': 'OfferCatalog', name: 'Offerte Superstore Nord', url: `${URL_PUBBLICO}/offerte/superstore/nord`, numberOfItems: 2,
      itemListElement: [
        {
          '@type': 'Offer', itemOffered: { '@type': 'Product', name: 'Pasta </script>', brand: { '@type': 'Brand', name: 'Marca di prova' } },
          price: '1.50', priceCurrency: 'EUR', validFrom: '2027-01-05', validThrough: '2027-01-18', priceValidUntil: '2027-01-18',
        },
        {
          '@type': 'Offer', itemOffered: { '@type': 'Product', name: 'Prodotto b' },
          priceSpecification: { '@type': 'UnitPriceSpecification', price: '0.90', priceCurrency: 'EUR', referenceQuantity: { '@type': 'QuantitativeValue', value: 0.1, unitCode: 'KGM' } },
          validFrom: '2027-01-05', validThrough: '2027-01-12', priceValidUntil: '2027-01-12',
        },
      ],
    });
    // Un nome con un tag non chiude lo script
    expect(text).not.toContain('Pasta </script>');
  });

  it('i dati strutturati dicono la nota e il testo di una cedola, che possono essere una condizione', async () => {
    repository.contenutoEdizione.mockResolvedValue(edizione(KIT, [aPagina('a', 2), aPagina('b', 3), aPagina('c', 3)], { proporzioni: [0.75, 0.75, 0.75] }));
    repository.vesteDelVolantino.mockResolvedValue({ certa: true, lettura: lettura() });
    repository.ritocchiDeiVolantini.mockResolvedValue(new Map([[KIT, [{ chiave: 'chiave-a', tipo: 'nota', valore: 'Solo nel fine settimana' }, { chiave: 'chiave-b', tipo: 'nota', valore: 'Al banco' }]]]));
    regiaWeb.regiePubblicate.mockResolvedValue([{ ...REGIA_VUOTA, capitoli: { [`g-${CLUB}`]: scelta({ forma: 'cedola', testo: 'Con una spesa di 30 euro' }) } }]);

    const { itemListElement } = strutturati((await chiedi('/offerte/superstore/nord')).text);
    expect(itemListElement.map(({ description }: { description?: string }) => description))
      .toEqual(['Solo nel fine settimana', 'Al banco - Con una spesa di 30 euro', 'Con una spesa di 30 euro']);
  });

  it('i dati strutturati finiscono con la data piu\' vicina fra volantino, offerta e capitolo', async () => {
    // Domenica 10 gennaio: il capitolo del club ha una data, o torna ogni domenica e lunedi'
    repository.contenutoEdizione.mockResolvedValue(edizione(KIT, [
      aPagina('a', 2), aPagina('b', 3), aPagina('c', 3, { al: '2027-01-11' }), aPagina('d', 2, { al: '2027-01-30' }),
    ], { proporzioni: [0.75, 0.75, 0.75] }));
    repository.vesteDelVolantino.mockResolvedValue({ certa: true, lettura: lettura() });
    const fini = async (visibilita: Parameters<typeof scelta>[0]) => {
      regiaWeb.regiePubblicate.mockResolvedValue([{ ...REGIA_VUOTA, capitoli: { [`g-${CLUB}`]: scelta(visibilita) } }]);
      const { itemListElement } = strutturati((await chiedi('/offerte/superstore/nord')).text);
      return itemListElement.map(({ itemOffered, validThrough, priceValidUntil }: Record<string, unknown> & { itemOffered: { name: string } }) => {
        expect(priceValidUntil).toBe(validThrough);
        return `${itemOffered.name.slice(-1)} ${validThrough}`;
      });
    };

    expect(await fini({ visibilita: { al: '2027-01-14' } })).toEqual(['a 2027-01-18', 'b 2027-01-14', 'c 2027-01-11', 'd 2027-01-18']);
    expect(await fini({ visibilita: { ricorrenza: { tipo: 'settimana', giorni: [7, 1] } } })).toEqual(['a 2027-01-18', 'b 2027-01-11', 'c 2027-01-11', 'd 2027-01-18']);
    expect(await fini({ visibilita: { al: '2027-02-01' } })).toEqual(['a 2027-01-18', 'b 2027-01-18', 'c 2027-01-11', 'd 2027-01-18']);
    // Passata al capitolo dei freschi, finisce lo stesso con la scelta che la ricorda
    expect(await fini({ visibilita: { al: '2027-01-12' }, offerte: ['a'] })).toEqual(['a 2027-01-12', 'b 2027-01-12', 'c 2027-01-11', 'd 2027-01-18']);
  });

  it('un prezzo con la carta, con i punti o con piu\' pezzi non e\' mai per tutti, nemmeno con altri prezzi accanto', async () => {
    const riservate = [{ conCarta: true }, { punti: '100' }, { punti: '' }, { conCarta: true, punti: '50', barrato: 3, sconto: 30 }, { etichettaMeccanica: '1+1' }, { prezzo: null, prezzoIncerto: true }];
    repository.contenutoEdizione.mockResolvedValue(edizione(KIT, riservate.map((altro, i) => offerta(`r${i}`, altro))));
    expect((await chiedi('/offerte/superstore/nord')).text).not.toContain('ld+json');
  });

  it('di un volantino in anticipo non dice prezzi: non valgono ancora', async () => {
    repository.volantiniDelSito.mockResolvedValue([volantino(ALTRO_KIT, { dal: '2027-01-19', al: '2027-01-30', visibileDal: '2027-01-08' })]);
    repository.contenutoEdizione.mockResolvedValue(edizione(ALTRO_KIT, [offerta('a')]));
    expect((await chiedi('/offerte/superstore/nord')).text).not.toContain('ld+json');
  });
});
