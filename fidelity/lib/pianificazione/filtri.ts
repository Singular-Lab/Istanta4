/*
 * Stato delle pagine con la linea del tempo, nell'indirizzo (filtri, ricerca, ricorrenze, note; la
 * posizione e lo zoom stanno in vistaContinua.ts), e i filtri sulle promozioni: canale, area e tipo
 * valgono sui kit della promozione, la ricerca sul suo nome.
 */

export type TipoMateriale = 'VOL' | 'POP';

export const ETICHETTA_TIPO_MATERIALE: Readonly<Record<TipoMateriale, string>> = { VOL: 'Volantino', POP: 'POP' };

const isTipoMateriale = (valore: unknown): valore is TipoMateriale => valore === 'VOL' || valore === 'POP';

export interface KitFiltrabile {
  tipo: TipoMateriale;
  canale: { id: string; nome: string };
  area: { id: string; nome: string };
}

export interface PromoFiltrabile {
  nome: string;
  nomeGdo?: string | null;
  kit: readonly KitFiltrabile[];
}

export interface FiltriLineaDelTempo {
  canale: string;
  area: string;
  tipo: TipoMateriale | '';
  cerca: string;
}

export const FILTRI_VUOTI: FiltriLineaDelTempo = { canale: '', area: '', tipo: '', cerca: '' };

export const conFiltri = (filtri: FiltriLineaDelTempo): boolean => Boolean(filtri.canale || filtri.area || filtri.tipo || filtri.cerca.trim());

/** Il testo per la ricerca: minuscolo e senza accenti. */
const normalizza = (testo: string): string => testo.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();

/**
 * Le promozioni che passano i filtri: il nome contiene la ricerca e, se c'è un filtro di canale,
 * area o tipo, almeno un kit li rispetta tutti insieme.
 */
export function filtraPromozioni<P extends PromoFiltrabile>(promozioni: readonly P[], filtri: FiltriLineaDelTempo): P[] {
  const cerca = normalizza(filtri.cerca);
  const suiKit = Boolean(filtri.canale || filtri.area || filtri.tipo);
  return promozioni.filter(promo => {
    if (cerca && !normalizza(promo.nome).includes(cerca)) return false;
    return !suiKit || kitFiltrati(promo.kit, filtri).length > 0;
  });
}

/** I kit che rispettano i filtri di canale, area e tipo: quelli da mostrare nella riga aperta. */
export function kitFiltrati<K extends KitFiltrabile>(kit: readonly K[], filtri: FiltriLineaDelTempo): K[] {
  return kit.filter(
    k => (!filtri.canale || k.canale.id === filtri.canale) && (!filtri.area || k.area.id === filtri.area) && (!filtri.tipo || k.tipo === filtri.tipo)
  );
}

export interface OpzioneFiltro {
  id: string;
  nome: string;
}

/**
 * Canali, aree e tipi presenti nei kit delle promozioni, per nome: i filtri offrono solo ciò che
 * la pagina contiene. Con più GDO il nome porta la GDO, perché canali e aree sono di ogni GDO.
 */
export function opzioniFiltri(promozioni: readonly PromoFiltrabile[]): { canali: OpzioneFiltro[]; aree: OpzioneFiltro[]; tipi: TipoMateriale[] } {
  const canali = new Map<string, string>();
  const aree = new Map<string, string>();
  const tipi = new Set<TipoMateriale>();
  for (const promo of promozioni) {
    const conGdo = (nome: string) => (promo.nomeGdo ? `${nome} (${promo.nomeGdo})` : nome);
    for (const kit of promo.kit) {
      if (kit.canale.id) canali.set(kit.canale.id, conGdo(kit.canale.nome || 'Senza canale'));
      if (kit.area.id) aree.set(kit.area.id, conGdo(kit.area.nome || 'Senza area'));
      tipi.add(kit.tipo);
    }
  }
  const ordina = (voci: Map<string, string>) =>
    [...voci].map(([id, nome]) => ({ id, nome })).sort((a, b) => a.nome.localeCompare(b.nome, 'it') || a.id.localeCompare(b.id));
  return { canali: ordina(canali), aree: ordina(aree), tipi: (['VOL', 'POP'] as const).filter(tipo => tipi.has(tipo)) };
}

/* ---------- Indirizzo della pagina ---------- */

export interface StatoLineaDelTempo {
  filtri: FiltriLineaDelTempo;
  /** Le ricorrenze si vedono, a meno che l'indirizzo dica ricorrenze=no. */
  ricorrenze: boolean;
  /** La fascia delle note si vede, a meno che l'indirizzo dica note=no. */
  note: boolean;
}

/** Filtri, ricorrenze e note dall'indirizzo; i valori sconosciuti dei filtri si ignorano. */
export function statoDaParametri(parametri: URLSearchParams): StatoLineaDelTempo {
  const tipo = parametri.get('tipo');
  return {
    filtri: {
      canale: parametri.get('canale') ?? '',
      area: parametri.get('area') ?? '',
      tipo: isTipoMateriale(tipo) ? tipo : '',
      cerca: parametri.get('cerca') ?? '',
    },
    ricorrenze: parametri.get('ricorrenze') !== 'no',
    note: parametri.get('note') !== 'no',
  };
}
