import { controllaUscite, richiesta, validaCampi, type CampoUscita } from './apiQuery';
import { validaCampiCalcolati, type CampoCalcolato } from './campiCalcolatiApi';
import type { CampoCatalogo, DatoApi } from './catalogoDatiApi';

/** La parte della richiesta che dice cosa esce e in che ordine: campi, calcolati, ordine. Vale per un dato e per un dato collegato. */
export interface FormaGrezza {
  campi?: unknown;
  calcolati?: unknown;
  ordina_per?: unknown;
  ordine?: unknown;
}

export interface FormaRichiesta {
  campi: CampoUscita[];
  /** Escono anche tutti i campi dell'installazione della riga: la richiesta non indica campi e il dato ne ha (campiLiberi). */
  liberi: boolean;
  calcolati: CampoCalcolato[];
  ordina_per: string | null;
  ordine: 'asc' | 'desc';
}

/** I campi del catalogo dentro un percorso: il campo stesso, o tutti quelli dell'oggetto che il percorso indica. */
const campiSotto = (dato: DatoApi, percorso: string): CampoCatalogo[] =>
  dato.campi.filter(c => c.campo === percorso || c.campo.startsWith(`${percorso}.`));

/**
 * Un campo dell'installazione (sezione, combinazione_assegnata): il dato ne ha e il primo nome del percorso non
 * è di un campo del catalogo, perché a parità di nome vince il campo del dato.
 */
const campoLibero = (dato: DatoApi, percorso: string): boolean => {
  const primo = percorso.split('.')[0];
  return dato.campiLiberi && !dato.campi.some(c => c.campo.split('.')[0] === primo);
};

/** Un campo di un oggetto con i suoi campi descritti (private_labels.quota_spazio), o un oggetto dentro di lui. */
const dentroUnOggetto = (dato: DatoApi, percorso: string): boolean =>
  dato.campi.some(c => {
    if (c.tipo !== 'oggetto' || !Array.isArray(c.voci) || !percorso.startsWith(`${c.campo}.`)) return false;
    const resto = percorso.slice(c.campo.length + 1);
    return (c.voci as readonly CampoCatalogo[]).some(v => v.campo === resto || v.campo.startsWith(`${resto}.`));
  });

/** I nomi al primo livello della riga in uscita: un calcolato o un dato collegato non può ripeterli. */
export const nomiDiPrimoLivello = (forma: Pick<FormaRichiesta, 'campi' | 'calcolati'>): string[] =>
  [...new Set([...forma.campi.map(c => c.destinazione[0]), ...forma.calcolati.map(c => c.come)])];

/**
 * Controlla campi, calcolati e ordine contro il dato. Senza `campi` escono tutti quelli del catalogo tranne
 * quelli a richiesta, nella struttura annidata del dato, e dopo di loro i campi dell'installazione. Un campo
 * indicato esce nella sua posizione annidata; un percorso che indica un oggetto lo restituisce intero; un
 * campo con `come` esce piatto con quel nome; un campo dell'installazione si chiede con il suo nome.
 */
export const validaForma = (grezza: FormaGrezza, dato: DatoApi, dove = ''): FormaRichiesta => {
  const errore = (messaggio: string, codice?: string, parametro?: string): never => richiesta(`${dove}${messaggio}`, codice, parametro);
  let campi: CampoUscita[];
  const liberi = (grezza.campi === undefined || grezza.campi === null) && dato.campiLiberi;
  if (grezza.campi === undefined || grezza.campi === null) {
    campi = dato.campi.filter(c => !c.suRichiesta).map(c => ({ sorgente: c.campo, destinazione: c.campo.split('.') }));
  } else {
    if (!Array.isArray(grezza.campi)) return errore('campi deve essere un elenco');
    const voci = grezza.campi.map(v => (typeof v === 'string' ? { campo: v } : v));
    const chiesti = voci.length > 0 ? validaCampi(voci) : [];
    campi = chiesti.flatMap(({ campo, come }): CampoUscita[] => {
      const sotto = campiSotto(dato, campo);
      if (sotto.length === 0) {
        if (dentroUnOggetto(dato, campo)) return [{ sorgente: campo, destinazione: come ? [come] : campo.split('.') }];
        if (campoLibero(dato, campo)) return [{ sorgente: campo, destinazione: come ? [come] : campo.split('.'), libero: true }];
        const disponibili = dato.campi.map(c => c.campo).join(', ');
        return errore(`Il campo ${campo} non c'è in questo dato. Campi disponibili: ${disponibili}`, 'CAMPO_NON_VALIDO', campo);
      }
      // Un oggetto chiesto intero esce con i suoi campi del catalogo, mai altro della sorgente
      return sotto.map(c => {
        const resto = c.campo.slice(campo.length).split('.').filter(Boolean);
        return { sorgente: c.campo, destinazione: come ? [come, ...resto] : [...campo.split('.'), ...resto] };
      });
    });
    try {
      controllaUscite(campi);
    } catch (e) {
      const err = e as { message?: string; details?: { codice?: string } };
      return errore(err.message ?? 'campi non validi', err.details?.codice);
    }
  }
  const calcolati = validaCampiCalcolati(grezza.calcolati, nomiDiPrimoLivello({ campi, calcolati: [] }));
  if (campi.length + calcolati.length === 0) return errore('Chiedi almeno un campo: l\'API manda solo i campi richiesti');

  const uscita = [...campi.map(f => f.destinazione.join('.')), ...calcolati.map(f => f.come)];
  const ordina_per = typeof grezza.ordina_per === 'string' && grezza.ordina_per.trim() ? grezza.ordina_per.trim() : null;
  // Senza campi escono anche quelli dell'installazione: si può ordinare per uno di loro
  const fraILiberi = liberi && ordina_per !== null && !ordina_per.includes('.') && campoLibero(dato, ordina_per);
  if (ordina_per && !uscita.includes(ordina_per) && !fraILiberi) return errore('L\'ordinamento deve usare uno dei nomi dei campi restituiti');
  // Un campo calcolato solo per le righe della pagina non c'è ancora quando si ordina
  const daOrdinare = campi.find(f => f.destinazione.join('.') === ordina_per);
  if (daOrdinare && dato.campi.some(c => c.dopoLaPagina && c.campo === daOrdinare.sorgente)) {
    return errore(`Il campo ${daOrdinare.sorgente} si calcola solo per le righe della pagina: non si può usare per ordinare`, 'CAMPO_NON_VALIDO', 'ordina_per');
  }
  return { campi, liberi, calcolati, ordina_per, ordine: grezza.ordine === 'desc' ? 'desc' : 'asc' };
};

/**
 * Il dato legge un campo (o un suo sotto-campo) per questa forma? Contano i campi restituiti e gli argomenti
 * dei calcolati: un campo a richiesta che nessuno usa non si legge.
 */
export const campoChiesto = (forma: Pick<FormaRichiesta, 'campi' | 'calcolati'>) => {
  const percorsi = [
    ...forma.campi.map(c => c.sorgente),
    ...forma.calcolati.flatMap(c => c.argomenti.flatMap(a => ('campo' in a ? [a.campo] : []))),
  ];
  return (campo: string): boolean => percorsi.some(p => p === campo || p.startsWith(`${campo}.`) || campo.startsWith(`${p}.`));
};
