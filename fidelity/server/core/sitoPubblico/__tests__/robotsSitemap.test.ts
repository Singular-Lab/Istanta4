import { beforeEach, describe, expect, it, vi } from 'vitest';

const repository = vi.hoisted(() => ({ indirizziDelSito: vi.fn(), volantiniDelSito: vi.fn() }));
vi.mock('../../repositories/SitoPubblicoRepository', () => repository);
vi.mock('../../services/configPerGdo', async importOriginal => ({
  ...await importOriginal<typeof import('../../services/configPerGdo')>(), idGdoCliente: vi.fn(async () => 'gdo-cliente'),
}));

import { SitoWebGdo } from '../../models/sito_web_gdo';
import { testoRobots, testoSitemap } from '../robotsSitemap';
import { ALTRO_KIT, indirizzo, KIT, volantino } from './dati';

const URL_PUBBLICO = 'https://offerte.esempio.it';
let riga: { data_avvio: string; url_pubblico: string | null };
const indirizzi = (xml: string) => [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(([, loc]) => loc);

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2027-01-10T12:00:00Z'), toFake: ['Date'] });
  riga = { data_avvio: '2027-01-01', url_pubblico: URL_PUBBLICO };
  vi.spyOn(SitoWebGdo, 'findByPk').mockImplementation((async () => riga) as unknown as typeof SitoWebGdo.findByPk);
  repository.indirizziDelSito.mockReset().mockResolvedValue([indirizzo(), indirizzo({ idArea: 'sud', area: 'Sud', percorso: 'superstore/sud' })]);
  repository.volantiniDelSito.mockReset().mockResolvedValue([
    volantino(KIT), volantino(ALTRO_KIT, { dal: '2027-01-19', al: '2027-01-30', visibileDal: '2027-01-15' }), volantino('99999999-9999-4999-8999-999999999999', { idArea: 'sud', visibileDal: '2027-01-11' }),
  ]);
});

describe('robots.txt', () => {
  it('apre il sito, i suoi file e le foto, non il gestionale, e dice dov\'e\' la sitemap', async () => {
    expect((await testoRobots('gdo-cliente')).split('\n')).toEqual([
      'User-agent: *', 'Allow: /offerte', 'Allow: /assets/', 'Allow: /olimpo/foto/', 'Allow: /webpliant/volantino', 'Disallow: /', '', `Sitemap: ${URL_PUBBLICO}/sitemap.xml`, '',
    ]);
  });

  it('senza l\'indirizzo confermato, o prima della data, non dice dov\'e\' la sitemap', async () => {
    riga = { data_avvio: '2027-01-01', url_pubblico: null };
    expect(await testoRobots('gdo-cliente')).not.toContain('Sitemap');
    riga = { data_avvio: '2027-01-11', url_pubblico: URL_PUBBLICO };
    expect(await testoRobots('gdo-cliente')).not.toContain('Sitemap');
  });
});

describe('sitemap.xml', () => {
  it('ha solo gli indirizzi con un volantino che si vede, e quel volantino', async () => {
    const xml = await testoSitemap('gdo-cliente');
    expect(xml).toMatch(/^<\?xml version="1.0" encoding="UTF-8"\?>\n<urlset /);
    expect(indirizzi(xml)).toEqual([
      `${URL_PUBBLICO}/offerte`, `${URL_PUBBLICO}/offerte/privacy`, `${URL_PUBBLICO}/offerte/superstore/nord`, `${URL_PUBBLICO}/offerte/superstore/nord/dal-5-al-18-gennaio-11111111`,
    ]);
  });

  it('senza l\'indirizzo confermato, o prima della data, e\' vuota', async () => {
    for (const altra of [{ data_avvio: '2027-01-01', url_pubblico: null }, { data_avvio: '2027-01-11', url_pubblico: URL_PUBBLICO }]) {
      riga = altra;
      expect(indirizzi(await testoSitemap('gdo-cliente'))).toEqual([]);
    }
  });
});
