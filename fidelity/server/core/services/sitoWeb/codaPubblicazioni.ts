/**
 * Il lavoro del sito dopo la pubblicazione di un kit, che nessuno aspetta: un kit alla volta, con un tempo
 * massimo, e finito prima che il server si spenga.
 */

/** Un volantino grande si legge in un paio di secondi: oltre, qualcosa non risponde piu'. */
export const TURNO_MASSIMO_MS = 60_000;

const inCorso = new Set<Promise<unknown>>();

let ferma: () => void = () => undefined;
const spegnimento = new Promise<void>(resolve => { ferma = resolve; });

// unref: un'attesa non tiene in vita un server che si sta fermando
const scade = async <T>(lavoro: Promise<T>): Promise<T> => {
  let timer: NodeJS.Timeout | undefined;
  const scadenza = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`Nessuna risposta in ${TURNO_MASSIMO_MS / 1000} secondi`)), TURNO_MASSIMO_MS).unref();
  });
  return Promise.race([lavoro, scadenza]).finally(() => clearTimeout(timer));
};

// Un kit maschera pubblica molti kit insieme: le loro edizioni non devono prendersi tutte le connessioni
let coda: Promise<unknown> = Promise.resolve();

/** Un lavoro che non risponde fallisce, e chi viene dopo prende il suo turno. */
export function unaAllaVolta<T>(lavoro: () => Promise<T>): Promise<T> {
  const turno = coda.then(() => scade(lavoro()));
  coda = turno.catch(() => undefined);
  return turno;
}

/** L'attesa prima di riprovare; durante lo spegnimento si riprova subito. */
export const attendi = (ms: number): Promise<void> =>
  Promise.race([spegnimento, new Promise<void>(resolve => { setTimeout(resolve, ms).unref(); })]);

/** Tiene il conto dei lavori che lo spegnimento deve aspettare. */
export function seguiPubblicazione<T>(lavoro: Promise<T>): Promise<T> {
  inCorso.add(lavoro);
  const finito = (): void => { inCorso.delete(lavoro); };
  lavoro.then(finito, finito);
  return lavoro;
}

/** Allo spegnimento: le pubblicazioni gia' confermate a chi le ha fatte finiscono, senza altre attese. */
export async function concludiPubblicazioni(): Promise<void> {
  ferma();
  await Promise.allSettled(inCorso);
}
