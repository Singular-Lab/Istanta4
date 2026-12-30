/**
 * Le ultime cose lette, per chiave: dal database una volta sola, anche con piu' richieste insieme. Quando sono
 * troppe esce quella usata meno di recente, e una lettura fallita non resta.
 *
 * Con `durataMs` una voce vale quel tempo da quando la lettura e' partita, anche se e' ancora in corso: chi
 * chiede dopo non riceve mai qualcosa di piu' vecchio.
 */
export function memoriaDiLetture<T>(massimo: number, durataMs = Infinity): (chiave: string, leggi: () => Promise<T>) => Promise<T> {
  const voci = new Map<string, { letta: Promise<T>; scade: number }>();
  return (chiave, leggi) => {
    // Non Date.now: se l'orologio della macchina torna indietro, la voce durerebbe di piu'
    const adesso = performance.now();
    const inMemoria = voci.get(chiave);
    const voce = inMemoria && inMemoria.scade > adesso ? inMemoria : { letta: leggi(), scade: adesso + durataMs };
    // La piu' recente in fondo
    voci.delete(chiave);
    voci.set(chiave, voce);
    if (voci.size > massimo) voci.delete([...voci.keys()][0]);
    if (voce !== inMemoria) {
      voce.letta.catch(() => {
        if (voci.get(chiave) === voce) voci.delete(chiave);
      });
    }
    return voce.letta;
  };
}
