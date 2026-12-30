import { execFile } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { promisify } from 'util';
import { configuraSharp } from '../configurazione-sharp';
import { leggiDisegni } from './disegni';
import { elementiDellaPagina, latiDellaRifilata, latiVisibili, paroleConCifre } from './elementi';
import { disegnaEstratto, filtraSvg, misureEstratto, unioneDi } from './estratto';
import { coloraLeFotoDiFondo } from './fondo';
import { Lavoro, SVG_MASSIMO, TROPPO_PESANTE, USCITA_NON_LEGGIBILE, USCITA_PAGINA_INESISTENTE } from './lavoro';
import { Lati, PaginaNonLeggibile } from './svg';

/*
 * Il processo figlio della veste: apre il PDF, legge l'SVG e disegna l'estratto. Una pagina arriva a 24 MB
 * di SVG e il PDF è caricato da un utente: se qualcosa va storto cade questo processo, non quello che serve
 * foto e caricamenti. I limiti di memoria, CPU e tempo glieli mette processo.ts, e valgono anche per
 * pdftocairo e pdftotext.
 */

class PaginaInesistente extends Error {}

/** Con questo codice poppler dice che la pagina chiesta non c'è. */
const POPPLER_PAGINA_FUORI = 99;

async function poppler(comando: 'pdftocairo' | 'pdftotext', { pdf, pagina }: Lavoro, opzioni: string[], uscita: string): Promise<string> {
  try {
    const argomenti = [...opzioni, '-f', String(pagina), '-l', String(pagina), pdf, uscita];
    const { stdout } = await promisify(execFile)(comando, argomenti, { encoding: 'latin1', maxBuffer: 16 * 1024 * 1024 });
    return stdout;
  } catch (errore) {
    if (errore.code === POPPLER_PAGINA_FUORI) throw new PaginaInesistente('Il PDF non ha questa pagina');
    // Fermato da un segnale: ha superato un limite di memoria, di CPU o di grandezza del file
    throw new PaginaNonLeggibile(errore.signal ? TROPPO_PESANTE : `${comando} non legge la pagina`, errore.stderr || errore.message);
  }
}

/** Con -nocrop la pagina è la MediaBox, come nelle miniature di Ghostscript e nelle misure di pdftotext. */
async function convertiInSvg(lavoro: Lavoro): Promise<string> {
  const file = path.join(lavoro.cartella, 'pagina.svg');
  await poppler('pdftocairo', lavoro, ['-svg', '-nocrop'], file);
  if (fs.statSync(file).size > SVG_MASSIMO) throw new PaginaNonLeggibile(TROPPO_PESANTE);
  // pdftocairo scrive in ASCII: in latin1 la stringa occupa un byte per carattere
  return fs.readFileSync(file, 'latin1');
}

const cercaCifre = async (lavoro: Lavoro): Promise<Lati[]> => paroleConCifre(await poppler('pdftotext', lavoro, ['-bbox'], '-'));

async function elencaElementi(lavoro: Lavoro): Promise<Buffer> {
  const [svg, cifre] = await Promise.all([convertiInSvg(lavoro), cercaCifre(lavoro)]);
  const pagina = leggiDisegni(svg);
  const rifilata = latiDellaRifilata(pagina, lavoro.proporzione);
  await coloraLeFotoDiFondo(pagina.disegni, rifilata);
  return Buffer.from(JSON.stringify(elementiDellaPagina(pagina, rifilata, cifre)));
}

async function estrai(lavoro: Lavoro, { elementi, larghezza }: Lavoro['estratto']): Promise<Buffer> {
  const svg = await convertiInSvg(lavoro);
  const pagina = leggiDisegni(svg);
  const rifilata = latiDellaRifilata(pagina, lavoro.proporzione);
  const scelti = elementi.map((n) => {
    const disegno = pagina.disegni[n];
    const lati = disegno && latiVisibili(disegno, rifilata);
    if (!lati) throw new PaginaNonLeggibile(`La pagina non ha l'elemento ${n}`);
    return { lati, posizioni: disegno.posizioni };
  });
  const lati = unioneDi(scelti.map((scelto) => scelto.lati));
  const misure = misureEstratto(lati, larghezza);
  return disegnaEstratto(filtraSvg(svg, new Set(scelti.flatMap((scelto) => scelto.posizioni)), lati, misure), misure);
}

async function esegui(lavoro: Lavoro): Promise<void> {
  // Prima chi guarda le foto, poi la veste
  os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
  configuraSharp();
  process.stdout.write(lavoro.estratto ? await estrai(lavoro, lavoro.estratto) : await elencaElementi(lavoro));
}

esegui(JSON.parse(process.argv[2])).catch((errore: Error) => {
  if (errore instanceof PaginaInesistente) process.exitCode = USCITA_PAGINA_INESISTENTE;
  else if (errore instanceof PaginaNonLeggibile) {
    process.exitCode = USCITA_NON_LEGGIBILE;
    console.error(errore.dettaglio);
  } else throw errore;
  // L'ultima riga è per chi ha chiesto la pagina
  console.error(errore.message);
});
