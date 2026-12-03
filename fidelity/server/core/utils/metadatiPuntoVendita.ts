/** Kit in cui il Superadmin ha indicato che il PV non c'era, anche se la lista lo stampa. */
export const CHIAVE_RETTIFICHE_VOLANTINI = '__fidelity_rettifiche_volantini';
/** Kit in cui il Superadmin ha indicato che il PV c'era, anche se la lista non lo stampa. */
export const CHIAVE_PRESENZE_VOLANTINI = '__fidelity_presenze_volantini';

/** Le chiavi dei meta riservate al Superadmin: mai mostrate, cercate o sovrascritte dall'anagrafica. */
export const CHIAVI_RISERVATE_META: readonly string[] = [CHIAVE_RETTIFICHE_VOLANTINI, CHIAVE_PRESENZE_VOLANTINI];

/** Le chiavi riservate come array SQL, per togliere tutte insieme dai meta (`meta - ARRAY[...]`). */
export const CHIAVI_RISERVATE_SQL = `ARRAY[${CHIAVI_RISERVATE_META.map(chiave => `'${chiave}'`).join(', ')}]::text[]`;

/** I metadati del cliente, distinti dalle rettifiche riservate al Superadmin. */
export function metadatiAnagrafici(meta?: Record<string, unknown> | null): Record<string, unknown> | undefined {
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return undefined;
  if (!CHIAVI_RISERVATE_META.some(chiave => Object.prototype.hasOwnProperty.call(meta, chiave))) return meta;
  const dati = { ...meta };
  for (const chiave of CHIAVI_RISERVATE_META) delete dati[chiave];
  return dati;
}

export function kitRettificati(meta?: Record<string, unknown> | null): ReadonlySet<string> {
  const mappa = meta?.[CHIAVE_RETTIFICHE_VOLANTINI];
  return new Set(mappa && typeof mappa === 'object' && !Array.isArray(mappa) ? Object.keys(mappa) : []);
}

const mappaSql = (colonna: string, chiave: string): string => {
  const valore = `${colonna} -> '${chiave}'`;
  return `(CASE WHEN jsonb_typeof(${valore}) = 'object' THEN ${valore} ELSE '{}'::jsonb END)`;
};

/** Mappa JSON delle assenze rettificate, indicizzata per UUID del kit. La colonna è scelta dal repository, mai dalla richiesta. */
export function rettificheVolantiniSql(colonna: string): string {
  return mappaSql(colonna, CHIAVE_RETTIFICHE_VOLANTINI);
}

/** Mappa JSON delle presenze rettificate, indicizzata per UUID del kit. La colonna è scelta dal repository, mai dalla richiesta. */
export function presenzeVolantiniSql(colonna: string): string {
  return mappaSql(colonna, CHIAVE_PRESENZE_VOLANTINI);
}
