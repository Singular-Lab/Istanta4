import type { ReferenzaDaCorreggere, RiquadroPagina } from "../../../lib/correzioneVolantino/tipi";

/**
 * I box del volantino da correggere: le righe della tabella referenze raggruppate per pagina e
 * codice del box, come le legge Fidelity. Una riga senza codice del box è un box da sola. Funzioni pure.
 */

export interface BoxDaCorreggere {
  /** Identifica il box nella pagina: pagina e codice, o la riga per i box senza codice. */
  chiave: string;
  pagina: number | null;
  codiceBox: string;
  /** Le righe del box (la pilota e i prodotti del gruppo), nell'ordine in cui arrivano. */
  righe: ReferenzaDaCorreggere[];
  /** La riga che porta la posizione del box: la prima con il riquadro, altrimenti la prima. */
  riga: ReferenzaDaCorreggere;
  riquadro: RiquadroPagina | null;
}

const codiceDi = (riga: Pick<ReferenzaDaCorreggere, "codiceBox">): string => (riga.codiceBox ?? "").trim();

export const chiaveBox = (riga: Pick<ReferenzaDaCorreggere, "id" | "pagina" | "codiceBox">): string => {
  const codice = codiceDi(riga);
  return codice ? `${riga.pagina ?? "-"}|${codice}` : `riga|${riga.id}`;
};

/** I box nell'ordine di lettura: per pagina (quelli senza pagina in fondo), poi dall'alto e da sinistra. */
export function boxDelVolantino(referenze: readonly ReferenzaDaCorreggere[]): BoxDaCorreggere[] {
  const perChiave = new Map<string, ReferenzaDaCorreggere[]>();
  for (const riga of referenze) {
    const chiave = chiaveBox(riga);
    const righe = perChiave.get(chiave);
    if (righe) righe.push(riga);
    else perChiave.set(chiave, [riga]);
  }
  const box = [...perChiave].map(([chiave, righe]): BoxDaCorreggere => {
    const riga = righe.find(voce => voce.riquadro) ?? righe[0];
    return { chiave, pagina: riga.pagina, codiceBox: codiceDi(riga), righe, riga, riquadro: riga.riquadro };
  });
  const pagina = (voce: BoxDaCorreggere) => voce.pagina ?? Number.MAX_SAFE_INTEGER;
  return box.sort(
    (a, b) =>
      pagina(a) - pagina(b) ||
      Number(a.riquadro === null) - Number(b.riquadro === null) ||
      (a.riquadro && b.riquadro ? a.riquadro.y - b.riquadro.y || a.riquadro.x - b.riquadro.x : 0) ||
      a.codiceBox.localeCompare(b.codiceBox, "it", { numeric: true })
  );
}

const testo = (valore: unknown): string => (typeof valore === "string" ? valore.trim() : typeof valore === "number" ? String(valore) : "");

/** Il nome del box: il nome letto della prima riga che ne ha uno, altrimenti il codice. */
export function nomeBox(box: Pick<BoxDaCorreggere, "righe" | "codiceBox">): string {
  for (const riga of box.righe) {
    const nome = testo(riga.lettura?.nome?.valore);
    if (nome) return nome;
  }
  return box.codiceBox ? `Box ${box.codiceBox}` : "Box senza nome";
}

/** Il nome di una riga del box, per sceglierla fra le altre. */
export function nomeRiga(riga: ReferenzaDaCorreggere, posto: number): string {
  const nome = testo(riga.lettura?.nome?.valore);
  const codice = testo(riga.lettura?.codice?.valore) || testo(riga.lettura?.ean?.valore);
  const base = nome || `Riga ${posto + 1}`;
  return codice ? `${base} (${codice})` : base;
}

/** I box disegnabili di una pagina: quelli con un riquadro. */
export const boxDellaPagina = (box: readonly BoxDaCorreggere[], pagina: number): BoxDaCorreggere[] =>
  box.filter(voce => voce.pagina === pagina && voce.riquadro !== null);

/** I box che non si vedono sulle pagine: senza pagina o senza riquadro. */
export const boxSenzaPosizione = (box: readonly BoxDaCorreggere[]): BoxDaCorreggere[] =>
  box.filter(voce => voce.pagina === null || voce.riquadro === null);

/** Cosa si elimina: il box intero o la sola referenza della riga scelta. */
export interface EliminazioneBox {
  /** Solo la referenza della riga: il box resta con le altre righe. */
  soloRiga: boolean;
  /** La riga passata al server: la sua versione protegge l'eliminazione dai dati cambiati nel frattempo. */
  riga: ReferenzaDaCorreggere;
  pagina: number | null;
  codiceBox: string;
  /** I prodotti che si tolgono, con nome e codice, da mostrare nella conferma. */
  prodotti: string[];
  /** Le righe che restano nel box. */
  restano: number;
}

/**
 * L'eliminazione del box `box` (soloRiga false) o della sola referenza `riga` (soloRiga true). In un
 * box con una riga sola togliere la referenza è togliere il box.
 */
export function eliminazioneDelBox(box: Pick<BoxDaCorreggere, "righe" | "pagina" | "codiceBox">, riga: ReferenzaDaCorreggere, soloRiga: boolean): EliminazioneBox {
  const sola = soloRiga && box.righe.length > 1;
  const tolte = sola ? [riga] : box.righe;
  return {
    soloRiga: sola,
    riga,
    pagina: box.pagina,
    codiceBox: box.codiceBox,
    prodotti: tolte.map(tolta => nomeRiga(tolta, Math.max(0, box.righe.indexOf(tolta)))),
    restano: box.righe.length - tolte.length,
  };
}
