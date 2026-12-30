import { container, hasBinding } from '../../../di/container';
import { TYPES } from '../../../di/types';
import type { IVesteService } from '../../../interfaces/IVesteService';
import { log } from '../../../logger';
import { giornoDiRoma } from '../../../utils/visibilitaWebpliant';

/**
 * Il lavoro periodico della veste, nel solo worker 1 (startup.ts): legge un volantino per volta e una volta
 * al giorno fa pulizia. Il passo dopo si programma quando questo e' finito, cosi' non ce ne sono mai due
 * insieme. Con il sito spento ogni passo guarda solo i volantini aperti nella regia. A che punto e' un
 * volantino lo dice vesti_web.stato, che la pagina della regia mostra.
 */

export const ATTESA_FRA_PASSI_MS = 20_000;

let fermata: AbortController | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let inCorso: Promise<void> = Promise.resolve();
let ultimaPulizia = '';

async function passo(ferma: AbortSignal): Promise<void> {
  // La libreria agenzia si carica per ultima: finche' manca, il servizio non si puo' creare
  if (!hasBinding(TYPES.AgenziaLib)) return;
  const veste = container.get<IVesteService>(TYPES.VesteService);
  await veste.leggiProssimo(ferma);
  const oggi = giornoDiRoma(new Date());
  if (ferma.aborted || ultimaPulizia === oggi) return;
  // Segnata prima: una pulizia non riuscita si riprova domani, non ogni 20 secondi
  ultimaPulizia = oggi;
  await veste.pulisci();
}

export function avviaLetturaVesti(): void {
  if (fermata) return;
  const { signal } = fermata = new AbortController();
  const programma = (): void => {
    timer = setTimeout(() => {
      inCorso = passo(signal)
        .catch(errore => log.error('Veste del sito: passo non riuscito', errore))
        .then(() => { if (!signal.aborted) programma(); });
    }, ATTESA_FRA_PASSI_MS);
  };
  programma();
  log.info('   -> Lettura dei volantini per il sito web avviata (un volantino ogni 20 secondi; con il sito spento solo quelli aperti nella regia)');
}

/** Interrompe la lettura in corso, che torna da leggere: si risolve quando il volantino e' stato lasciato. */
export async function fermaLetturaVesti(): Promise<void> {
  fermata?.abort();
  clearTimeout(timer);
  fermata = null;
  await inCorso;
}
