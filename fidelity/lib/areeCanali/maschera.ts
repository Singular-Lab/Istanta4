import { STATO_LAVORAZIONE_KIT_RUNTIME } from '../enums';
import { chiaveCoppia, type ProxyNoti } from './proxy';

/**
 * Kit maschera (TASK-2a519749): un design su un canale o un'area proxy (la "maschera", voce con due o
 * piu' membri: lib/areeCanali/proxy.ts) non si divide piu' in pezzi. Si avvia dal plugin di
 * produzione scegliendo i membri: FP crea un runtime reale per ogni combinazione canale x area scelta
 * (i figli), sceglie il pilota fra i figli e tiene il kit maschera, il puntatore che Istanta conosce
 * come lavorazione. Il kit maschera non riceve mai materiale: lo smista sui figli.
 *
 * Asse non maschera: se il canale del design non e' una maschera, l'insieme dei canali e' il canale
 * del design (idem per l'area).
 *
 * Regole pure, senza database: le usano il server (getKitByPromo, invio del materiale) e i test.
 */

export interface CoppiaMaschera {
  guidCanale: string;
  guidArea: string;
}

/** Una combinazione del prodotto canali x aree della maschera. */
export interface CombinazioneMaschera extends CoppiaMaschera {
  /** Esiste in combinazione_canale_area con stato ATTIVO. */
  disponibile: boolean;
}

/** I membri scelti all'avvio, nell'ordine di FP. */
export interface SceltaMaschera {
  canali: string[];
  aree: string[];
}

/** La selezione che arriva da Istanta (selezioneMaschera di getKitByPromo). */
export interface SelezioneMaschera extends SceltaMaschera {
  pilotaCanale: string;
  pilotaArea: string;
}

export interface FiglioMaschera extends CoppiaMaschera {
  guidIdRuntime: string;
}

/** Oggetto `maschera` (contratto §2): stesso JSON in FP, Istanta (FicoRuntimeKit.maschera) e plugin. */
export interface Maschera {
  guidIdKitMaschera: string | null;
  guidCanaleMaschera: string;
  guidAreaMaschera: string;
  titolo: string;
  canali: string[];
  aree: string[];
  combinazioni: CombinazioneMaschera[];
  scelta?: SceltaMaschera;
  pilota?: FiglioMaschera;
  figli?: FiglioMaschera[];
  tipiDiExportInKit?: unknown[];
}

/** Assi della maschera: i membri per l'asse maschera, la voce del design per l'altro. */
export interface AssiMaschera {
  guidCanale: string;
  guidArea: string;
  canali: string[];
  aree: string[];
}

type DesignSuVoci = { guidCanale?: string | null; guidArea?: string | null };

/** Il design (o la richiesta) sta su un canale o un'area maschera? */
export const eSuMaschera = (design: DesignSuVoci, proxy: ProxyNoti): boolean =>
  proxy.canali.has(design.guidCanale ?? '') || proxy.aree.has(design.guidArea ?? '');

export function assiMaschera(design: DesignSuVoci, proxy: ProxyNoti): AssiMaschera {
  const guidCanale = design.guidCanale ?? '';
  const guidArea = design.guidArea ?? '';
  const membriCanale = proxy.canali.get(guidCanale);
  const membriArea = proxy.aree.get(guidArea);
  return {
    guidCanale,
    guidArea,
    canali: membriCanale && membriCanale.length > 0 ? [...membriCanale] : [guidCanale],
    aree: membriArea && membriArea.length > 0 ? [...membriArea] : [guidArea],
  };
}

/** Il prodotto canali x aree, prima per canale. */
export const prodotto = (canali: readonly string[], aree: readonly string[]): CoppiaMaschera[] =>
  canali.flatMap(guidCanale => aree.map(guidArea => ({ guidCanale, guidArea })));

/** Il prodotto completo della maschera, con la disponibilita' (`attive`: chiavi di chiaveCoppia). */
export const combinazioniMaschera = (assi: Pick<AssiMaschera, 'canali' | 'aree'>, attive: ReadonlySet<string>): CombinazioneMaschera[] =>
  prodotto(assi.canali, assi.aree).map(c => ({ ...c, disponibile: attive.has(chiaveCoppia(c.guidCanale, c.guidArea)) }));

export type EsitoSelezione =
  | { ok: true; scelta: SceltaMaschera; pilota: CoppiaMaschera; combinazioni: CoppiaMaschera[] }
  | { ok: false; error: string; combinazioniMancanti?: CoppiaMaschera[] };

const elencoDiTesti = (valore: unknown): string[] | null =>
  Array.isArray(valore) && valore.every(v => typeof v === 'string') ? (valore as string[]).map(v => v.trim()) : null;

/** La selezione ha la forma del contratto? Null se no. */
export function selezioneDaRichiesta(valore: unknown): SelezioneMaschera | null {
  if (!valore || typeof valore !== 'object') return null;
  const v = valore as Record<string, unknown>;
  const canali = elencoDiTesti(v.canali);
  const aree = elencoDiTesti(v.aree);
  if (!canali || !aree || typeof v.pilotaCanale !== 'string' || typeof v.pilotaArea !== 'string') return null;
  return { canali, aree, pilotaCanale: v.pilotaCanale.trim(), pilotaArea: v.pilotaArea.trim() };
}

/** I valori scelti nell'ordine dei membri di FP, senza doppioni. */
const nellOrdine = (membri: readonly string[], scelti: readonly string[]): string[] =>
  membri.filter(m => scelti.includes(m));

/**
 * La selezione di un avvio (contratto §4): canali e aree non vuoti e fra quelli della maschera, il
 * pilota fra quelli scelti, ogni combinazione del prodotto disponibile. Scelta e combinazioni escono
 * nell'ordine di FP.
 */
export function validaSelezione(assi: AssiMaschera, selezione: SelezioneMaschera, attive: ReadonlySet<string>): EsitoSelezione {
  if (selezione.canali.length === 0 || selezione.aree.length === 0)
    return { ok: false, error: 'Scegli almeno un canale e almeno un\'area del kit maschera.' };
  const canaliEstranei = selezione.canali.filter(c => !assi.canali.includes(c));
  const areeEstranee = selezione.aree.filter(a => !assi.aree.includes(a));
  if (canaliEstranei.length > 0 || areeEstranee.length > 0)
    return { ok: false, error: 'La scelta contiene canali o aree che non fanno parte del kit maschera.' };
  if (!selezione.canali.includes(selezione.pilotaCanale) || !selezione.aree.includes(selezione.pilotaArea))
    return { ok: false, error: 'Il pilota deve essere una delle combinazioni scelte.' };

  const scelta: SceltaMaschera = { canali: nellOrdine(assi.canali, selezione.canali), aree: nellOrdine(assi.aree, selezione.aree) };
  const combinazioni = prodotto(scelta.canali, scelta.aree);
  const combinazioniMancanti = combinazioni.filter(c => !attive.has(chiaveCoppia(c.guidCanale, c.guidArea)));
  if (combinazioniMancanti.length > 0)
    return {
      ok: false,
      error: 'Alcune combinazioni scelte non sono attive in Fidelity: attivale o rivedi le liste caricate.',
      combinazioniMancanti,
    };
  return { ok: true, scelta, pilota: { guidCanale: selezione.pilotaCanale, guidArea: selezione.pilotaArea }, combinazioni };
}

const stessiElementi = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every(x => b.includes(x));

/** Stessa scelta e stesso pilota di un kit maschera gia' avviato (l'ordine non conta). */
export const stessaScelta = (esistente: SelezioneMaschera, nuova: SelezioneMaschera): boolean =>
  stessiElementi(esistente.canali, nuova.canali)
  && stessiElementi(esistente.aree, nuova.aree)
  && esistente.pilotaCanale === nuova.pilotaCanale
  && esistente.pilotaArea === nuova.pilotaArea;

/** Il kit maschera come esce dal database, quanto basta alle regole. */
export interface KitMascheraDati {
  id: string;
  canaliScelti: string[];
  areeScelte: string[];
  idPilota: string;
  tipiDiExportInKit?: unknown[] | null;
  /** Tutti i figli, anche quelli eliminati, con il loro stato. */
  figli: Array<FiglioMaschera & { stato?: string | null }>;
}

export const figliVivi = <T extends { stato?: string | null }>(figli: readonly T[]): T[] =>
  figli.filter(f => f.stato !== STATO_LAVORAZIONE_KIT_RUNTIME.ELIMINATO);

/** La selezione che ha creato il kit: scelta e pilota (il pilota attuale). */
export function selezioneDelKit(kit: KitMascheraDati): SelezioneMaschera {
  const pilota = kit.figli.find(f => f.guidIdRuntime === kit.idPilota);
  return {
    canali: [...kit.canaliScelti],
    aree: [...kit.areeScelte],
    pilotaCanale: pilota?.guidCanale ?? '',
    pilotaArea: pilota?.guidArea ?? '',
  };
}

/**
 * L'oggetto `maschera` di un design: senza kit (non avviato) solo assi e combinazioni, con il kit
 * anche scelta, pilota, figli vivi e tipi di export del kit.
 */
export function costruisciMaschera(params: {
  assi: AssiMaschera;
  titolo: string;
  attive: ReadonlySet<string>;
  kit?: KitMascheraDati | null;
  /** Tipi di export del kit maschera, gia' nella forma di FicoRuntimeKit.tipiDiExportInKit. */
  tipiDiExportInKit?: unknown[];
}): Maschera {
  const { assi, titolo, attive, kit } = params;
  const base: Maschera = {
    guidIdKitMaschera: kit?.id ?? null,
    guidCanaleMaschera: assi.guidCanale,
    guidAreaMaschera: assi.guidArea,
    titolo,
    canali: [...assi.canali],
    aree: [...assi.aree],
    combinazioni: combinazioniMaschera(assi, attive),
  };
  if (!kit) return base;
  const vivi = figliVivi(kit.figli).map(({ guidIdRuntime, guidCanale, guidArea }) => ({ guidIdRuntime, guidCanale, guidArea }));
  const pilota = vivi.find(f => f.guidIdRuntime === kit.idPilota)
    ?? kit.figli.filter(f => f.guidIdRuntime === kit.idPilota).map(({ guidIdRuntime, guidCanale, guidArea }) => ({ guidIdRuntime, guidCanale, guidArea }))[0];
  return {
    ...base,
    scelta: { canali: [...kit.canaliScelti], aree: [...kit.areeScelte] },
    ...(pilota ? { pilota } : {}),
    figli: vivi,
    tipiDiExportInKit: params.tipiDiExportInKit ?? [],
  };
}

/** Un runtime normale che finirebbe su una combinazione riservata a un figlio di un kit maschera. */
export interface KitDaRiservare {
  titolo?: string | null;
  guidIdRaccoglitore?: string | null;
  guidFormato?: string | null;
  guidCanale?: string | null;
  guidArea?: string | null;
}

export interface FiglioRiservato {
  guidIdRuntime: string;
  titolo?: string | null;
  guidIdRaccoglitore: string;
  guidFormato: string;
  guidCanale: string;
  guidArea: string;
}

const chiaveRiserva = (k: { guidIdRaccoglitore?: string | null; guidFormato?: string | null; guidCanale?: string | null; guidArea?: string | null }) =>
  [k.guidIdRaccoglitore ?? '', k.guidFormato ?? '', k.guidCanale ?? '', k.guidArea ?? ''].join('|');

/**
 * Contratto §5: i kit normali che coincidono (raccoglitore, formato, canale, area) con un figlio vivo
 * di un kit maschera della stessa promo. Istanta li unirebbe nella stessa lavorazione.
 */
export function kitSuCombinazioniRiservate<K extends KitDaRiservare>(kit: readonly K[], figli: readonly FiglioRiservato[]): Array<[K, FiglioRiservato]> {
  if (figli.length === 0) return [];
  const perChiave = new Map(figli.map(f => [chiaveRiserva(f), f] as const));
  const coppie: Array<[K, FiglioRiservato]> = [];
  for (const k of kit) {
    const figlio = perChiave.get(chiaveRiserva(k));
    if (figlio) coppie.push([k, figlio]);
  }
  return coppie;
}

export function messaggioCombinazioneRiservata(coppie: ReadonlyArray<[KitDaRiservare, FiglioRiservato]>): string {
  const elenco = coppie.map(([k, f]) => `"${k.titolo || 'kit'}" e "${f.titolo || f.guidIdRuntime}"`).join('; ');
  return `Istanta unirebbe in una sola lavorazione ${elenco}: hanno lo stesso raccoglitore, formato, canale e area, `
    + 'e il secondo fa parte di un kit maschera già avviato nella promo.';
}

export type Propagazione = 'pilota' | 'tutti';

/** `pilota` o `tutti`; assente o sconosciuto vale `tutti` (contratto §7). */
export const propagazioneDa = (valore: unknown): Propagazione =>
  (typeof valore === 'string' && valore.trim().toLowerCase() === 'pilota' ? 'pilota' : 'tutti');

/**
 * I runtime che ricevono il materiale di un kit maschera: il pilota, o tutti i figli vivi (pilota per
 * primo). Il kit maschera non riceve nulla.
 */
export function destinatariPropagazione(kit: Pick<KitMascheraDati, 'idPilota' | 'figli'>, propagazione: Propagazione): string[] {
  const vivi = figliVivi(kit.figli).map(f => f.guidIdRuntime);
  const pilota = vivi.filter(id => id === kit.idPilota);
  if (propagazione === 'pilota') return pilota;
  return [...pilota, ...vivi.filter(id => id !== kit.idPilota)];
}

/** Il pilota letto dal plugin non e' piu' quello di FP: il materiale non si smista. */
export const pilotaCambiato = (atteso: unknown, attuale: string): boolean =>
  typeof atteso === 'string' && atteso.trim() !== '' && atteso.trim() !== attuale;

export const MESSAGGIO_PILOTA_CAMBIATO = 'pilota cambiato in Fidelity: riapri la lavorazione';

/** Il destinatario di una copia del materiale Correggo, con le sigle del suo canale e della sua area. */
export interface DestinatarioCorreggo {
  guidIdRuntime: string;
  siglaCanale: string;
  siglaArea: string;
}

/**
 * Il meta di un pacchetto Correggo (PacchettoCorreggoPerFP di Istanta) per un destinatario:
 * `promo.guidIdKitRuntime` e' il runtime del destinatario, e il titolo (promo_canale_area) prende le
 * sigle del suo canale e della sua area. `origine` sono le sigle con cui Istanta ha scritto il titolo
 * (quelle del pilota). Le altre chiavi restano com'erano; senza `promo` il meta non cambia.
 */
export function riscriviMetaCorreggo(meta: unknown, destinatario: DestinatarioCorreggo, origine?: { siglaCanale: string; siglaArea: string }): string {
  const testo = typeof meta === 'string' ? meta : JSON.stringify(meta ?? null);
  let pacchetto: unknown;
  try {
    pacchetto = JSON.parse(testo);
  } catch {
    return testo;
  }
  if (!pacchetto || typeof pacchetto !== 'object' || Array.isArray(pacchetto)) return testo;
  const promo = (pacchetto as Record<string, unknown>).promo;
  if (!promo || typeof promo !== 'object') return testo;
  const p = { ...(promo as Record<string, unknown>) };
  p.guidIdKitRuntime = destinatario.guidIdRuntime;
  const suffissoNuovo = `_${destinatario.siglaCanale}_${destinatario.siglaArea}`;
  const suffissoVecchio = origine ? `_${origine.siglaCanale}_${origine.siglaArea}` : null;
  if (typeof p.titolo === 'string') {
    if (suffissoVecchio && p.titolo.endsWith(suffissoVecchio)) {
      p.titolo = p.titolo.slice(0, p.titolo.length - suffissoVecchio.length) + suffissoNuovo;
    } else if (typeof p.classificatore === 'string' && p.classificatore !== '') {
      p.titolo = `${p.classificatore}${suffissoNuovo}`;
    }
  }
  // Chiavi presenti solo se il serializzatore le scrive: si aggiornano, non si aggiungono
  if ('canale' in p) p.canale = destinatario.siglaCanale;
  if ('area' in p) p.area = destinatario.siglaArea;
  return JSON.stringify({ ...(pacchetto as Record<string, unknown>), promo: p });
}

/** Un design maschera non si avvia senza la scelta dei membri, che fa il plugin di produzione. */
export const MESSAGGIO_SELEZIONE_SU_DESIGN_NORMALE =
  'La scelta dei membri vale solo per un kit maschera: questo design non sta su un canale o un\'area maschera.';
