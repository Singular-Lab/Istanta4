/**
 * Tetto alle conversioni di foto che un processo di Olimpo esegue nello stesso momento.
 *
 * Ogni conversione lancia ImageMagick, Python o sharp: un pacchetto con molti PSD, senza tetto,
 * le faceva partire tutte insieme e Olimpo prendeva tutta la CPU e la RAM del container.
 */

export const VARIABILE_CONVERSIONI = 'OLIMPO_CONVERSIONI';
export const CONVERSIONI_PREDEFINITE = 2;

/** Quante conversioni insieme: OLIMPO_CONVERSIONI se e' un intero positivo, altrimenti 2. */
export const numeroConversioni = (ambiente: Record<string, string | undefined> = process.env): number => {
  const configurate = Number.parseInt(ambiente[VARIABILE_CONVERSIONI] ?? '', 10);
  return Number.isFinite(configurate) && configurate > 0 ? configurate : CONVERSIONI_PREDEFINITE;
};

export class LimitatoreConversioni {
  private inCorso = 0;
  private readonly attese: Array<() => void> = [];

  constructor(private readonly massimo: number = numeroConversioni()) {}

  /** Esegue `lavoro` appena c'e' un posto libero, nell'ordine di arrivo. Rilascia il posto anche se fallisce. */
  async esegui<T>(lavoro: () => Promise<T>): Promise<T> {
    if (this.inCorso >= this.massimo) {
      await new Promise<void>((riprendi) => this.attese.push(riprendi));
    } else {
      this.inCorso++;
    }
    try {
      return await lavoro();
    } finally {
      const prossimo = this.attese.shift();
      if (prossimo) prossimo(); // il posto passa direttamente al successivo
      else this.inCorso--;
    }
  }
}

/** Il limitatore condiviso da tutte le conversioni di foto del processo. */
export const conversioniFoto = new LimitatoreConversioni();
