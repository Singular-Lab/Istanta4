import {
  byteRicevuti,
  intervalloDellaParte,
  numeroParti,
  partiMancanti,
  secondiRestanti,
  velocita,
} from "../../../lib/correzioneVolantino/caricamento";
import type { StatoCaricamentoPdf } from "../../../lib/correzioneVolantino/tipi";

/**
 * Invio del PDF a parti (spec correzione-volantino, "Caricamento a parti del PDF del volantino"),
 * senza React: le parti mancanti una alla volta, in ordine, con l'avanzamento in byte, la velocità
 * sugli ultimi secondi e il tempo che manca; pausa, ripresa e annullamento; una parte non riuscita
 * si ritenta da sola qualche volta, con attese crescenti, poi l'invio si ferma in errore e si
 * riprende a mano. Chi lo usa passa chi manda la parte (in pagina un XMLHttpRequest, nei test una
 * funzione finta) e l'orologio.
 */

/** Manda una parte del file; `onProgresso` riceve i byte della parte già partiti. Risponde con lo stato del server, se lo dà. */
export type InviaParte = (
  id: string,
  indice: number,
  parte: Blob,
  onProgresso: (byteInviati: number) => void,
  segnale: AbortSignal
) => Promise<Pick<StatoCaricamentoPdf, "ricevute"> | null | void>;

export interface Orologio {
  adesso(): number;
  /** Aspetta `ms`; si interrompe (rifiutando) quando il segnale si interrompe. */
  attendi(ms: number, segnale: AbortSignal): Promise<void>;
}

/** L'errore di un invio interrotto da pausa o annullamento. */
export const erroreInterruzione = (): Error => Object.assign(new Error("Invio interrotto"), { name: "AbortError" });

export const orologioDiSistema: Orologio = {
  adesso: () => Date.now(),
  attendi: (ms, segnale) =>
    new Promise<void>((risolvi, rifiuta) => {
      if (segnale.aborted) {
        rifiuta(erroreInterruzione());
        return;
      }
      const interrompi = () => {
        clearTimeout(timer);
        rifiuta(erroreInterruzione());
      };
      const timer = setTimeout(() => {
        segnale.removeEventListener("abort", interrompi);
        risolvi();
      }, ms);
      segnale.addEventListener("abort", interrompi, { once: true });
    }),
};

/** pronto: non ancora partito; pausa e errore si riprendono; completato e annullato sono finali. */
export type FaseInvio = "pronto" | "invio" | "pausa" | "errore" | "completato" | "annullato";

export interface AvanzamentoInvio {
  fase: FaseInvio;
  dimensione: number;
  parti: number;
  /** Parti arrivate al server. */
  ricevute: number[];
  /** Byte arrivati al server più quelli già partiti della parte in volo. */
  byteInviati: number;
  /** Da 0 a 100. */
  percentuale: number;
  byteAlSecondo: number | null;
  secondiRestanti: number | null;
  /** La parte in invio (da 0); null a invio fermo. */
  parte: number | null;
  /** Il nuovo tentativo della parte in corso (da 1); 0 al primo invio. */
  tentativo: number;
  /** L'ultimo errore: in fase errore il motivo dell'arresto, durante i nuovi tentativi quello che li ha causati. */
  errore: string | null;
}

/** Nuovi tentativi automatici di una parte non riuscita, prima di fermarsi in errore. */
export const TENTATIVI_PARTE = 3;
/** Attesa prima del nuovo tentativo n (da 1): 1 s, 2 s, 4 s... */
export const attesaTentativo = (tentativo: number): number => 1000 * 2 ** Math.max(0, tentativo - 1);
/** La velocità è la media degli ultimi secondi: segue i cambi della rete senza saltare a ogni campione. */
export const FINESTRA_VELOCITA_MS = 10_000;

export interface OpzioniInvio {
  id: string;
  file: Blob;
  /** Byte del file; predefinito file.size. */
  dimensione?: number;
  dimensioneParte: number;
  /** Parti del file; predefinito quelle che servono per la dimensione. */
  parti?: number;
  /** Parti già arrivate al server (ripresa dopo una pausa o una ricarica della pagina). */
  ricevute?: readonly number[];
  inviaParte: InviaParte;
  orologio?: Orologio;
  tentativi?: number;
  attesa?: (tentativo: number) => number;
  finestraVelocita?: number;
  onAvanzamento?: (avanzamento: AvanzamentoInvio) => void;
}

const messaggioDi = (errore: unknown): string =>
  errore instanceof Error && errore.message ? errore.message : "Invio della parte non riuscito";

/** Un errore del client (4xx: richiesta rifiutata, caricamento scaduto) non passa ritentando; un errore di rete o del server sì. */
export function daRitentare(errore: unknown): boolean {
  const stato = (errore as { httpStatus?: unknown } | null)?.httpStatus;
  return !(typeof stato === "number" && stato >= 400 && stato < 500 && stato !== 408 && stato !== 429);
}

export class InvioAParti {
  private readonly id: string;
  private readonly file: Blob;
  private readonly dimensione: number;
  private readonly dimensioneParte: number;
  private readonly parti: number;
  private readonly ricevute: Set<number>;
  private readonly inviaParte: InviaParte;
  private readonly orologio: Orologio;
  private readonly tentativi: number;
  private readonly attesa: (tentativo: number) => number;
  private readonly finestra: number;
  private readonly onAvanzamento?: (avanzamento: AvanzamentoInvio) => void;

  /** Byte della parte in volo già partiti. */
  private inVolo = 0;
  private campioni: Array<{ il: number; byte: number }> = [];
  private controllore: AbortController | null = null;
  private motivoArresto: "pausa" | "annullato" | null = null;
  private corsa: Promise<FaseInvio> | null = null;
  private stato: AvanzamentoInvio;

  constructor(opzioni: OpzioniInvio) {
    this.id = opzioni.id;
    this.file = opzioni.file;
    this.dimensione = opzioni.dimensione ?? opzioni.file.size;
    this.dimensioneParte = opzioni.dimensioneParte;
    this.parti = opzioni.parti ?? numeroParti(this.dimensione, this.dimensioneParte);
    this.ricevute = new Set((opzioni.ricevute ?? []).filter(indice => Number.isInteger(indice) && indice >= 0 && indice < this.parti));
    this.inviaParte = opzioni.inviaParte;
    this.orologio = opzioni.orologio ?? orologioDiSistema;
    this.tentativi = opzioni.tentativi ?? TENTATIVI_PARTE;
    this.attesa = opzioni.attesa ?? attesaTentativo;
    this.finestra = opzioni.finestraVelocita ?? FINESTRA_VELOCITA_MS;
    this.onAvanzamento = opzioni.onAvanzamento;
    this.stato = this.calcola({
      fase: "pronto",
      dimensione: this.dimensione,
      parti: this.parti,
      ricevute: [],
      byteInviati: 0,
      percentuale: 0,
      byteAlSecondo: null,
      secondiRestanti: null,
      parte: null,
      tentativo: 0,
      errore: null,
    });
  }

  get avanzamento(): AvanzamentoInvio {
    return this.stato;
  }

  /** Il caricamento sul server a cui vanno le parti. */
  get idCaricamento(): string {
    return this.id;
  }

  /**
   * Manda le parti mancanti, dalla prima; risolve con la fase in cui l'invio si ferma (completato,
   * pausa, errore, annullato). Chiamato di nuovo dopo una pausa o un errore riprende da dove era
   * arrivato; mentre l'invio è in corso restituisce lo stesso invio.
   */
  avvia(): Promise<FaseInvio> {
    if (this.stato.fase === "annullato" || this.stato.fase === "completato") return Promise.resolve(this.stato.fase);
    if (!this.corsa) {
      this.corsa = this.corri().finally(() => {
        this.corsa = null;
      });
    }
    return this.corsa;
  }

  /** Ferma l'invio: la parte in volo si perde e si rimanda alla ripresa. */
  pausa(): void {
    if (!this.controllore) return;
    this.motivoArresto = "pausa";
    this.controllore.abort();
  }

  /** Ferma l'invio per sempre. Le parti già al server le cancella chi annulla il caricamento sul server. */
  annulla(): void {
    this.motivoArresto = "annullato";
    if (this.controllore) this.controllore.abort();
    else if (this.stato.fase !== "completato") this.aggiorna({ fase: "annullato", parte: null, tentativo: 0 });
  }

  private async corri(): Promise<FaseInvio> {
    const controllore = new AbortController();
    this.controllore = controllore;
    this.motivoArresto = null;
    this.campioni = [];
    this.aggiorna({ fase: "invio", errore: null, tentativo: 0 });
    try {
      for (const indice of partiMancanti(this.parti, [...this.ricevute])) {
        // Il server può dire di avere già una parte successiva (inviata da un'altra scheda)
        if (this.ricevute.has(indice)) continue;
        await this.inviaConTentativi(indice, controllore.signal);
      }
      this.aggiorna({ fase: "completato", parte: null, tentativo: 0, errore: null });
    } catch (errore) {
      this.inVolo = 0;
      if (controllore.signal.aborted) this.aggiorna({ fase: this.motivoArresto ?? "pausa", parte: null, tentativo: 0 });
      else this.aggiorna({ fase: "errore", parte: null, errore: messaggioDi(errore) });
    } finally {
      this.controllore = null;
    }
    return this.stato.fase;
  }

  private async inviaConTentativi(indice: number, segnale: AbortSignal): Promise<void> {
    const { da, a } = intervalloDellaParte(indice, this.dimensione, this.dimensioneParte);
    const parte = this.file.slice(da, a);
    for (let tentativo = 0; ; tentativo += 1) {
      this.inVolo = 0;
      this.aggiorna({ parte: indice, tentativo });
      try {
        const risposta = await this.inviaParte(
          this.id,
          indice,
          parte,
          byte => {
            if (segnale.aborted) return;
            this.inVolo = Math.max(0, Math.min(byte, a - da));
            this.campiona();
            this.aggiorna({});
          },
          segnale
        );
        if (segnale.aborted) throw erroreInterruzione();
        this.ricevute.add(indice);
        const dalServer = (risposta as Pick<StatoCaricamentoPdf, "ricevute"> | null | undefined)?.ricevute;
        for (const ricevuta of Array.isArray(dalServer) ? dalServer : []) {
          if (Number.isInteger(ricevuta) && ricevuta >= 0 && ricevuta < this.parti) this.ricevute.add(ricevuta);
        }
        this.inVolo = 0;
        this.campiona();
        this.aggiorna({ parte: null, tentativo: 0, errore: null });
        return;
      } catch (errore) {
        if (segnale.aborted || tentativo >= this.tentativi || !daRitentare(errore)) throw errore;
        // La parte riparte da capo: la velocità si ricalcola da qui
        this.inVolo = 0;
        this.campioni = [];
        this.aggiorna({ tentativo: tentativo + 1, errore: messaggioDi(errore) });
        await this.orologio.attendi(this.attesa(tentativo + 1), segnale);
      }
    }
  }

  private byteInviati(): number {
    return byteRicevuti([...this.ricevute], this.dimensione, this.dimensioneParte) + this.inVolo;
  }

  private campiona(): void {
    const ora = this.orologio.adesso();
    this.campioni.push({ il: ora, byte: this.byteInviati() });
    while (this.campioni.length > 2 && this.campioni[0].il < ora - this.finestra) this.campioni.shift();
  }

  private calcola(stato: AvanzamentoInvio): AvanzamentoInvio {
    const byteInviati = this.byteInviati();
    const byteAlSecondo = stato.fase === "invio" ? velocita(this.campioni) : null;
    return {
      ...stato,
      ricevute: [...this.ricevute].sort((a, b) => a - b),
      byteInviati,
      percentuale: this.dimensione > 0 ? Math.min(100, (byteInviati / this.dimensione) * 100) : 100,
      byteAlSecondo,
      secondiRestanti: secondiRestanti(Math.max(0, this.dimensione - byteInviati), byteAlSecondo),
    };
  }

  private aggiorna(parziale: Partial<AvanzamentoInvio>): void {
    this.stato = this.calcola({ ...this.stato, ...parziale });
    this.onAvanzamento?.(this.stato);
  }
}
