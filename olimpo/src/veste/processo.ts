import { spawn } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Lavoro, SVG_MASSIMO, TROPPO_PESANTE, USCITA_NON_LEGGIBILE, USCITA_PAGINA_INESISTENTE } from './lavoro';

/*
 * Avvia il processo figlio della veste con i suoi limiti e ne raccoglie il risultato. Se il figlio li
 * supera si ferma tutto il suo gruppo, pdftocairo compreso, e la pagina risulta non leggibile.
 */

export interface Limiti {
  tempoMs: number;
  /** Per il figlio e per ogni strumento che lancia. */
  memoriaMb: number;
  /** Del risultato: l'elenco più lungo dei volantini veri fa 0,5 MB, un estratto meno di 1. */
  uscitaByte: number;
}

/**
 * Le pagine più pesanti dei volantini veri chiedono 13 s su una macchina carica e 160 MB. Il limite di
 * memoria è largo perché conta anche quella che Node e sharp chiedono e non usano: fino a 600 MB.
 */
export const LIMITI: Limiti = { tempoMs: 40_000, memoriaMb: 1024, uscitaByte: 20 * 1024 * 1024 };

const PRLIMIT = '/usr/bin/prlimit';

/** Compilato, il figlio è un .js accanto a questo file; nei test Jest sono tutti e due .ts. */
const FIGLIO = path.join(__dirname, `figlio${path.extname(__filename)}`);
const CON_TYPESCRIPT = FIGLIO.endsWith('.ts') ? ['-r', 'ts-node/register/transpile-only'] : [];

/**
 * Il comando del figlio. Su Linux passa da prlimit, che mette i limiti e poi diventa il comando: il limite
 * è sui dati (--data) e non sulla memoria virtuale, di cui Node riserva molti GB senza usarli.
 */
function comando(lavoro: Lavoro, { tempoMs, memoriaMb }: Limiti): string[] {
  const node = [process.execPath, `--max-old-space-size=${Math.floor(memoriaMb / 2)}`, ...CON_TYPESCRIPT, FIGLIO, JSON.stringify(lavoro)];
  if (!fs.existsSync(PRLIMIT)) return node;
  const secondi = Math.ceil(tempoMs / 1000) + 1;
  return [PRLIMIT, `--data=${memoriaMb * 1024 * 1024}`, `--cpu=${secondi}`, `--fsize=${SVG_MASSIMO + 1}`, '--core=0', '--', ...node];
}

export function eseguiNelFiglio(lavoro: Lavoro, limiti: Limiti = LIMITI): Promise<Buffer> {
  const [eseguibile, ...argomenti] = comando(lavoro, limiti);
  return new Promise((risolvi, rifiuta) => {
    const figlio = spawn(eseguibile, argomenti, {
      stdio: ['ignore', 'pipe', 'pipe'],
      // Un gruppo di processi suo, per poterlo fermare insieme agli strumenti che ha lanciato
      detached: true,
      windowsHide: true,
      // Ambiente minimo: niente segreti di Olimpo a chi apre file caricati
      env: { PATH: process.env.PATH, HOME: lavoro.cartella, LANG: 'C', ...(process.platform === 'win32' ? { SystemRoot: process.env.SystemRoot } : {}) },
    });
    const uscita: Buffer[] = [];
    let byte = 0;
    let errori = '';
    let fermato: string | null = null;

    const ferma = (motivo: string): void => {
      fermato ??= motivo;
      try {
        process.kill(-figlio.pid, 'SIGKILL');
      } catch {
        figlio.kill('SIGKILL');
      }
    };
    const sveglia = setTimeout(() => ferma('La pagina richiede troppo tempo'), limiti.tempoMs);

    figlio.stdout.on('data', (pezzo: Buffer) => {
      byte += pezzo.length;
      if (byte > limiti.uscitaByte) ferma(TROPPO_PESANTE);
      else uscita.push(pezzo);
    });
    figlio.stderr.on('data', (pezzo: Buffer) => {
      if (errori.length < 10_000) errori += pezzo.toString();
    });
    figlio.on('error', (errore) => {
      clearTimeout(sveglia);
      rifiuta(errore);
    });
    figlio.on('close', (codice, segnale) => {
      clearTimeout(sveglia);
      if (fermato) return rifiuta(new UnprocessableEntityException(fermato));
      if (codice === 0) return risolvi(Buffer.concat(uscita));
      const messaggio = errori.trim().split('\n').pop();
      if (codice === USCITA_PAGINA_INESISTENTE) return rifiuta(new NotFoundException(messaggio));
      console.error(`[veste] Pagina ${lavoro.pagina} di ${lavoro.pdf} non letta (${segnale ?? codice}): ${errori.slice(0, 2000)}`);
      // Con un altro codice è finita la memoria (Node si ferma da sé) o la CPU, o c'è un errore non previsto
      rifiuta(new UnprocessableEntityException(codice === USCITA_NON_LEGGIBILE ? messaggio : 'La lettura della pagina si è interrotta'));
    });
  });
}
