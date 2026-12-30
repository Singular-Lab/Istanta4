import type { AnteprimaRegia, ElementiCopertina, PromoInRegia, Regia, RegiaAperta } from '../../../lib/sitoWeb/regia/tipi';
import type { GraficaConosciuta } from '../../../lib/sitoWeb/veste/tipi';

/**
 * La regia dei volantini (pagina Sito web, scheda Regia). `idGdo` è la GDO di gdoDelSito, `idKit` un kit
 * qualsiasi fra le aree della regia. I corpi arrivano come sono e si controllano con
 * lib/sitoWeb/regia/validatori.ts: non validi sono BadRequestError; una versione superata è un 409; un kit
 * di un'altra GDO è un NotFoundError.
 */
export interface IRegiaService {
  elenco(idGdo: string): Promise<PromoInRegia[]>;
  apri(idGdo: string, idKit: string): Promise<RegiaAperta>;
  /** Un 409 anche quando si nasconde o si limita un capitolo che la lettura del volantino ha appena sostituito. */
  salvaBozza(idGdo: string, idKit: string, corpo: unknown, idUtente: string): Promise<RegiaAperta>;
  /**
   * In una transazione: regia, conferma delle grafiche usate e, solo con `fissi`, i blocchi di tutte le
   * promozioni. Senza `fissi` la loro bozza, che può essere di un'altra persona, resta com'è: qui e in `ripristina`.
   * Un blocco spostato fra una promozione e tutte si pubblica o si scarta solo dalla sua promozione e con `fissi`:
   * altrimenti è un 422, SITO_WEB_BLOCCO_SPOSTATO.
   */
  pubblica(idGdo: string, idKit: string, corpo: unknown, idUtente: string): Promise<RegiaAperta>;
  ripristina(idGdo: string, idKit: string, corpo: unknown, idUtente: string): Promise<RegiaAperta>;
  prova(idGdo: string, idKit: string, corpo: unknown): Promise<AnteprimaRegia>;
  elementi(idGdo: string, idKit: string): Promise<ElementiCopertina>;
  creaGrafica(idGdo: string, idKit: string, corpo: unknown, idUtente: string): Promise<GraficaConosciuta>;
  rileggi(idGdo: string, idKit: string): Promise<RegiaAperta>;
}

/** Una regia vale per tutte le aree di una promozione, un'insegna e un formato. */
export interface ChiaveRegia {
  idPromo: string;
  idCanale: string;
  idFormato: string;
}

/** Un punto vendita attivo la cui insegna e area hanno un indirizzo sul sito. */
export interface NegozioDelSito {
  id: string;
  nome: string;
  /** Via e località, come si leggono. */
  indirizzo: string;
  idCanale: string;
  idArea: string;
  insegna: string;
  area: string;
}

/*
 * Le letture usate da regia e sito, con il file che le esporta con quel nome.
 */

/** repositories/RegiaWebRepository.ts, `regiePubblicate`: nello stesso ordine; REGIA_VUOTA per chi non ha mai pubblicato. */
export type RegiePubblicate = (idGdo: string, chiavi: readonly ChiaveRegia[]) => Promise<Regia[]>;

/**
 * repositories/NegoziWebRepository.ts, `negoziDelSito`: tutti, quelli di un'insegna e un'area, o quello con
 * le prime cifre dell'id (cifreKit). In ordine di località e nome.
 */
export type NegoziDelSito = (
  idGdo: string,
  dove?: { idCanale: string; idArea: string } | { cifre: string }
) => Promise<NegozioDelSito[]>;
