import { type Campi, campi, uno } from '../validatori';
import {
  BLOCCHI_PREDEFINITI,
  POSIZIONI_BLOCCO,
  VISIBILE_A_TUTTI,
  type Blocco,
  type BloccoFisso,
  type LeggiBlocchiFissi,
  type RegolaOfferte,
  type Ricorrenza,
  type Visibilita,
} from './tipi';
import { problemaBlocco } from './validatori';

// ─── Solo i campi del tipo ──────────────────────────────────────────

const soloRegola = ({ reparto, meccanica, scontoMinimo, prezzoMassimo }: RegolaOfferte): RegolaOfferte => ({ reparto, meccanica, scontoMinimo, prezzoMassimo });

const soloRicorrenza = (ricorrenza: Ricorrenza): Ricorrenza =>
  (ricorrenza.tipo === 'anno'
    ? { tipo: 'anno', dal: ricorrenza.dal, al: ricorrenza.al }
    : { tipo: ricorrenza.tipo, giorni: [...ricorrenza.giorni] });

export const soloVisibilita = ({ dal, al, ricorrenza, insegne, aree, puntiVendita, seOfferte }: Visibilita): Visibilita => ({
  dal,
  al,
  ricorrenza: ricorrenza && soloRicorrenza(ricorrenza),
  insegne: [...insegne],
  aree: [...aree],
  puntiVendita: [...puntiVendita],
  seOfferte: seOfferte && soloRegola(seOfferte),
});

/** Un blocco accettato da problemaBlocco, senza i campi che non sono del suo tipo. */
export function soloBlocco(blocco: Blocco): Blocco {
  const base = { id: blocco.id, titolo: blocco.titolo, visibilita: soloVisibilita(blocco.visibilita) };
  switch (blocco.tipo) {
    case 'offerte':
      return { ...base, tipo: 'offerte', regola: soloRegola(blocco.regola), ordine: blocco.ordine, quantita: blocco.quantita };
    case 'testo':
      return { ...base, tipo: 'testo', testo: blocco.testo };
    case 'immagine': {
      const { immagine: { id, guid }, proporzione, descrizione, collegamento } = blocco;
      return { ...base, tipo: 'immagine', immagine: { id, guid }, ...(proporzione !== undefined && { proporzione }), descrizione, collegamento };
    }
    case 'buono':
      return { ...base, tipo: 'buono', valore: blocco.valore, testo: blocco.testo, condizione: blocco.condizione };
    default:
      return { ...base, tipo: blocco.tipo };
  }
}

// ─── Lettura di quelli salvati ──────────────────────────────────────

const comeFisso = (voce: unknown): BloccoFisso[] => {
  const { blocco, posizione } = campi(voce) ?? {};
  return problemaBlocco(blocco) === null && uno(POSIZIONI_BLOCCO, posizione)
    ? [{ blocco: soloBlocco(blocco as Blocco), posizione: posizione as BloccoFisso['posizione'] }]
    : [];
};

/** Un testo o un'immagine del formato vecchio, con le date e i destinatari di allora. */
const daSezione = ({ tipo, titolo, testo, descrizione, immagine, dal, al, insegne, aree }: Campi, id: string): unknown => ({
  id, tipo, titolo, testo, descrizione, immagine, collegamento: null, visibilita: { ...VISIBILE_A_TUTTI, dal, al, insegne, aree },
});

/**
 * Le composizioni vecchie sono un elenco di sezioni: testi e immagini restano sopra o sotto le offerte, dove
 * erano, e si aggiungono i blocchi predefiniti. Una voce rovinata si perde da sola, senza fermare la pagina.
 */
function dalFormatoVecchio(sezioni: readonly unknown[]): BloccoFisso[] {
  const reparti = sezioni.findIndex(sezione => campi(sezione)?.tipo === 'reparti');
  const prima: BloccoFisso[] = [];
  const dopo: BloccoFisso[] = [];
  sezioni.forEach((voce, indice) => {
    const sezione = campi(voce);
    if (sezione?.tipo !== 'testo' && sezione?.tipo !== 'immagine') return;
    const inizio = indice < reparti;
    (inizio ? prima : dopo).push(...comeFisso({ blocco: daSezione(sezione, `b-sezione-${indice + 1}`), posizione: inizio ? 'inizio' : 'fine' }));
  });
  return [...prima, ...BLOCCHI_PREDEFINITI.blocchi, ...dopo];
}

export const leggiBlocchiFissi: LeggiBlocchiFissi = (salvata) => {
  if (Array.isArray(salvata)) return { formato: 2, blocchi: dalFormatoVecchio(salvata) };
  const composizione = campi(salvata);
  if (composizione?.formato !== 2 || !Array.isArray(composizione.blocchi)) return BLOCCHI_PREDEFINITI;
  const blocchi: BloccoFisso[] = [];
  composizione.blocchi.forEach(voce => blocchi.push(...comeFisso(voce)));
  return { formato: 2, blocchi };
};
