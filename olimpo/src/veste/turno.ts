import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { ServiceUnavailableException } from '@nestjs/common';
import { prendiLock } from '../materiali/pagine-pdf';
import { LimitatoreConversioni } from '../worker/limitatore-conversioni';
import { LIMITI } from './processo';

/** Le letture che un processo di Olimpo tiene insieme: una in corso e le altre in attesa. */
export const POSTI = 4;
/** Fra quanto riprovare quando i posti sono finiti. */
export const RIPROVA_FRA_SECONDI = 10;
/** Quanto si aspetta un altro processo di Olimpo che sta leggendo una pagina. */
const ATTESA_LOCK_MS = 20_000;
const PAUSA_LOCK_MS = 100;

/** I posti sono finiti: si riprova più tardi, senza aspettare qui. */
export class TurnoPieno extends ServiceUnavailableException {
  readonly riprovaFraSecondi = RIPROVA_FRA_SECONDI;
  constructor() {
    super('Olimpo sta già leggendo altre pagine');
  }
}

/**
 * Le letture della veste, una alla volta fra tutti i processi di Olimpo: una pagina pesante occupa una CPU
 * per molti secondi, e le rotte sono pubbliche. È una coda separata da quella delle pagine a 300 dpi.
 */
export class Turno {
  private readonly unaAllaVolta = new LimitatoreConversioni(1);
  private presenti = 0;

  constructor(private readonly attesaLockMs = ATTESA_LOCK_MS) {}

  /** Il lavoro riceve una cartella vuota, che sparisce quando finisce. */
  async esegui<T>(lavoro: (cartella: string) => Promise<T>): Promise<T> {
    if (this.presenti >= POSTI) throw new TurnoPieno();
    this.presenti++;
    try {
      return await this.unaAllaVolta.esegui(() => this.conLaCartella(lavoro));
    } finally {
      this.presenti--;
    }
  }

  /**
   * La cartella è una sola per tutti i processi, protetta dal lock: se Olimpo si ferma a metà di una
   * lettura, ciò che resta lo toglie la lettura dopo.
   */
  private async conLaCartella<T>(lavoro: (cartella: string) => Promise<T>): Promise<T> {
    const cartella = path.join(os.tmpdir(), 'olimpo-veste');
    const rilascia = await this.prendiTurno(cartella);
    try {
      await fs.promises.rm(cartella, { recursive: true, force: true });
      await fs.promises.mkdir(cartella, { mode: 0o700 });
      return await lavoro(cartella);
    } finally {
      await fs.promises.rm(cartella, { recursive: true, force: true });
      await rilascia();
    }
  }

  private async prendiTurno(cartella: string): Promise<() => Promise<void>> {
    const scadenza = Date.now() + this.attesaLockMs;
    for (;;) {
      // Un lock più vecchio della lettura più lunga è di un processo morto
      const rilascia = await prendiLock(cartella, LIMITI.tempoMs + 10_000);
      if (rilascia) return rilascia;
      if (Date.now() > scadenza) throw new TurnoPieno();
      await new Promise((riprendi) => setTimeout(riprendi, PAUSA_LOCK_MS));
    }
  }
}
