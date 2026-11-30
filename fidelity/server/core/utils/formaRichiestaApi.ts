import { nomeUscitaDi, richiesta, validaCampi } from './apiQuery';
import { validaCampiCalcolati, type CampoCalcolato } from './campiCalcolatiApi';
import type { DatoApi } from './catalogoDatiApi';
import type { CampoApiDato } from '../models/api_gdo';

/** La parte della richiesta che dice cosa esce e in che ordine: campi, calcolati, ordine. Vale per un dato e per un dato collegato. */
export interface FormaGrezza {
  campi?: unknown;
  calcolati?: unknown;
  ordina_per?: unknown;
  ordine?: unknown;
}

export interface FormaRichiesta {
  campi: Required<CampoApiDato>[];
  calcolati: CampoCalcolato[];
  ordina_per: string | null;
  ordine: 'asc' | 'desc';
}

/** Controlla campi (anche rinominati), calcolati e ordine contro il dato. Senza `campi` escono tutti quelli del catalogo. */
export const validaForma = (grezza: FormaGrezza, dato: DatoApi, dove = ''): FormaRichiesta => {
  const errore = (messaggio: string, codice?: string, parametro?: string): never => richiesta(`${dove}${messaggio}`, codice, parametro);
  let campi: Required<CampoApiDato>[];
  if (grezza.campi === undefined || grezza.campi === null) {
    campi = dato.campi.map(c => ({ campo: c.campo, come: nomeUscitaDi(c.campo) }));
  } else {
    if (!Array.isArray(grezza.campi)) return errore('campi deve essere un elenco');
    const voci = grezza.campi.map(v => (typeof v === 'string' ? { campo: v } : v));
    campi = voci.length > 0 ? validaCampi(voci) : [];
    if (!dato.campiLiberi) {
      const ammessi = new Set(dato.campi.map(f => f.campo));
      const fuori = campi.find(f => !ammessi.has(f.campo));
      if (fuori) return errore(`Il campo ${fuori.campo} non c'è in questo dato. Campi disponibili: ${[...ammessi].join(', ')}`, 'CAMPO_NON_VALIDO', fuori.campo);
    }
  }
  const calcolati = validaCampiCalcolati(grezza.calcolati, campi.map(f => f.come));
  if (campi.length + calcolati.length === 0) return errore('Chiedi almeno un campo: l\'API manda solo i campi richiesti');

  const uscita = [...campi.map(f => f.come), ...calcolati.map(f => f.come)];
  const ordina_per = typeof grezza.ordina_per === 'string' && grezza.ordina_per.trim() ? grezza.ordina_per.trim() : null;
  if (ordina_per && !uscita.includes(ordina_per)) return errore('L\'ordinamento deve usare uno dei nomi dei campi restituiti');
  return { campi, calcolati, ordina_per, ordine: grezza.ordine === 'desc' ? 'desc' : 'asc' };
};
