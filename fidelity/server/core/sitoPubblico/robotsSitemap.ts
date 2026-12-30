import { indirizzoAssoluto, nomeDelVolantino, PERCORSO_PRIVACY, percorsoIndirizzo, percorsoVolantino, RADICE_SITO } from '../../../lib/sitoWeb/percorsi';
import { PREFISSO_PROXY_OLIMPO } from '../../../lib/olimpo/url';
import { SitoWebGdo } from '../models/sito_web_gdo';
import { indirizziDelSito, volantiniDelSito } from '../repositories/SitoPubblicoRepository';
import { sitoInLinea } from '../services/sitoWeb/interruttore';
import { giornoDiRoma } from '../utils/visibilitaWebpliant';

/** robots.txt e sitemap.xml del sito delle offerte. Gli indirizzi completi nascono solo da quello confermato nelle impostazioni. */

/** L'indirizzo pubblico confermato, solo con il sito in linea: prima non c'e' niente da indicizzare. */
async function urlPubblicoInLinea(idGdo: string): Promise<string | null> {
  if (!(await sitoInLinea(idGdo))) return null;
  return (await SitoWebGdo.findByPk(idGdo, { attributes: ['url_pubblico'], raw: true }))?.url_pubblico ?? null;
}

/** Del dominio si leggono il sito, i suoi file e le sue foto; il gestionale no. Il vecchio volantino rimanda al sito. */
export async function testoRobots(idGdo: string): Promise<string> {
  const sitemap = indirizzoAssoluto(await urlPubblicoInLinea(idGdo), '/sitemap.xml');
  return [
    'User-agent: *',
    ...[RADICE_SITO, `${process.env.BASE_URL || '/'}assets/`, `${PREFISSO_PROXY_OLIMPO}/foto/`, '/webpliant/volantino'].map(percorso => `Allow: ${percorso}`),
    'Disallow: /',
    ...(sitemap ? ['', `Sitemap: ${sitemap}`] : []),
    '',
  ].join('\n');
}

/** Le pagine con qualcosa da leggere: gli indirizzi principali con un volantino visibile e quei volantini. */
export async function testoSitemap(idGdo: string): Promise<string> {
  const urlPubblico = await urlPubblicoInLinea(idGdo);
  const percorsi = urlPubblico ? await percorsiDelSito(idGdo) : [];
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...percorsi.map(percorso => `<url><loc>${indirizzoAssoluto(urlPubblico, percorso)}</loc></url>`),
    '</urlset>',
    '',
  ].join('\n');
}

async function percorsiDelSito(idGdo: string): Promise<string[]> {
  const oggi = giornoDiRoma(new Date());
  const [indirizzi, volantini] = await Promise.all([indirizziDelSito(idGdo), volantiniDelSito(idGdo, oggi)]);
  const visibili = volantini.filter(({ visibileDal }) => visibileDal <= oggi);
  return [RADICE_SITO, PERCORSO_PRIVACY, ...indirizzi.flatMap(({ percorso, idCanale, idArea }) => {
    const suoi = visibili.filter(volantino => volantino.idCanale === idCanale && volantino.idArea === idArea);
    if (suoi.length === 0) return [];
    return [
      percorsoIndirizzo(percorso),
      ...suoi.map(({ idKit, nomeSito, dal, al }) => percorsoVolantino(percorso, nomeDelVolantino(nomeSito, dal, al), idKit)),
    ];
  })];
}
