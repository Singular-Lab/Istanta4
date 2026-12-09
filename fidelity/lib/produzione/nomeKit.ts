import { TIPO_KIT_DESIGN } from '../enums';
import { nomeVolantino } from '../insightVolantino/nome';

/**
 * Il nome leggibile di un kit di lavorazione (spec interfaccia-operatore, "Nome leggibile del kit di
 * lavorazione"): il formato, poi insegna e area separate da uno spazio, con le parti separate da una
 * virgola ("Volantino, Superstore Emilia"). Si compone dai nomi attuali, cosi' vale anche per i kit
 * creati prima. Il titolo tecnico del kit ("VOLANTINO_SSCNCY_SSEM_VOL_SSCNCY") resta il codice e il
 * nome dei file: qui non entra mai. Il punto vendita non c'e': design e runtime non lo salvano, sta
 * solo nel titolo tecnico.
 */
export interface PartiNomeKit {
  formato?: string | null;
  /** Il nome del canale, cioe' l'insegna. */
  insegna?: string | null;
  area?: string | null;
}

const pulito = (testo?: string | null): string | null => testo?.trim() || null;

/** Null quando mancano formato, insegna e area: chi lo mostra usa allora il titolo tecnico. */
export const nomeKit = ({ formato, insegna, area }: PartiNomeKit): string | null =>
  [pulito(formato), nomeVolantino({ insegna, area })].filter(Boolean).join(', ') || null;

/**
 * Il nome del kit fuori dalla sua promozione (ordini di stampa, notifiche): preceduto dal nome della
 * promozione. Senza formato, insegna e area la promozione e il titolo tecnico.
 */
export const nomeKitConPromo = (parti: PartiNomeKit & { promo?: string | null; titolo?: string | null }): string | null =>
  nomeGiaComposto({ nome: nomeKit(parti), promo: parti.promo }, parti.titolo);

/**
 * Come nomeKitConPromo, per un kit il cui nome e' gia' composto (per esempio quello delle notifiche):
 * la promozione, poi il nome, o il titolo tecnico se il nome non c'e'.
 */
export const nomeGiaComposto = (kit: { nome?: string | null; promo?: string | null } | null | undefined, titolo?: string | null): string | null =>
  [pulito(kit?.promo), pulito(kit?.nome) ?? pulito(titolo)].filter(Boolean).join(', ') || null;

/** Il nome da mostrare: quello leggibile, altrimenti il titolo tecnico, altrimenti il predefinito. */
export const nomeKitOTitolo = (parti: PartiNomeKit & { titolo?: string | null }, predefinito = 'Kit'): string =>
  nomeKit(parti) ?? pulito(parti.titolo) ?? predefinito;

/** Il tipo del kit scritto in parole, come nel pannello delle combinazioni di produzione. */
export const ETICHETTA_TIPO_KIT: Readonly<Record<TIPO_KIT_DESIGN, string>> = {
  [TIPO_KIT_DESIGN.AUTOMATICO]: 'Automatico',
  [TIPO_KIT_DESIGN.SEMI_AUTOMATICO]: 'Semi-automatico',
  [TIPO_KIT_DESIGN.MANUALE]: 'Manuale',
};

/** L'etichetta del tipo; un valore sconosciuto resta com'e', senza tipo null. */
export const etichettaTipoKit = (tipo: unknown): string | null =>
  typeof tipo === 'string' && tipo.trim() ? ETICHETTA_TIPO_KIT[tipo as TIPO_KIT_DESIGN] ?? tipo : null;
