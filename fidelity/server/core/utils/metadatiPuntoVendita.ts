export const CHIAVE_RETTIFICHE_VOLANTINI = '__fidelity_rettifiche_volantini';

/** I metadati del cliente, distinti dalle rettifiche riservate al Superadmin. */
export function metadatiAnagrafici(meta?: Record<string, unknown> | null): Record<string, unknown> | undefined {
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return undefined;
  if (!Object.prototype.hasOwnProperty.call(meta, CHIAVE_RETTIFICHE_VOLANTINI)) return meta;
  const dati = { ...meta };
  delete dati[CHIAVE_RETTIFICHE_VOLANTINI];
  return dati;
}

export function kitRettificati(meta?: Record<string, unknown> | null): ReadonlySet<string> {
  const mappa = meta?.[CHIAVE_RETTIFICHE_VOLANTINI];
  return new Set(mappa && typeof mappa === 'object' && !Array.isArray(mappa) ? Object.keys(mappa) : []);
}

/** Mappa JSON indicizzata per UUID del kit. La colonna è scelta dal repository, mai dalla richiesta. */
export function rettificheVolantiniSql(colonna: string): string {
  const valore = `${colonna} -> '${CHIAVE_RETTIFICHE_VOLANTINI}'`;
  return `(CASE WHEN jsonb_typeof(${valore}) = 'object' THEN ${valore} ELSE '{}'::jsonb END)`;
}
