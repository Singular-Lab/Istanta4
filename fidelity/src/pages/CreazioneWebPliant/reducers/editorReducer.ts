import type { PageLayoutItem, PaginaWebPliant, SitemapType } from "../../../../lib/types";

/** Ciò che si salva: le pagine con i loro blocchi e la sitemap. */
export interface Contenuto {
  pagine: PaginaWebPliant[];
  sitemaps: SitemapType[];
}

export interface EditorState extends Contenuto {
  indicePagina: number;
  idBlocco: string | null;
  passato: Contenuto[];
  futuro: Contenuto[];
  /** Il contenuto che c'è sul server: se è un altro, ci sono modifiche non salvate. */
  salvato: Contenuto;
  /** Cresce a ogni Annulla e Ripeti: i form con uno stato proprio ripartono dal contenuto ripristinato. */
  versione: number;
  ultimaModifica: { chiave: string; quando: number } | null;
}

export type AzioneEditor =
  | { type: "CARICA"; contenuto: Contenuto }
  | { type: "SEGNA_SALVATO"; contenuto: Contenuto }
  | { type: "ANNULLA" }
  | { type: "RIPETI" }
  | { type: "SELEZIONA_PAGINA"; indice: number }
  | { type: "SELEZIONA_BLOCCO"; id: string | null }
  | { type: "AGGIUNGI_PAGINA"; pagina: PaginaWebPliant }
  | { type: "AGGIORNA_PAGINA"; id: string; modifiche: Partial<Pick<PaginaWebPliant, "nome" | "settings">> }
  | { type: "INSERISCI_BLOCCO"; blocco: PageLayoutItem; idContenitore: string; indice?: number }
  | { type: "ELIMINA_BLOCCO"; id: string }
  | { type: "AGGIORNA_BLOCCO"; id: string; blocco: PageLayoutItem }
  | { type: "AGGIORNA_CONTENUTO"; id: string; contenuto: PageLayoutItem["content"] }
  | { type: "SPOSTA_BLOCCO"; id: string; idVicino: string }
  | { type: "SPOSTA_NEL_CONTENITORE"; id: string; idContenitore: string; indice: number }
  | { type: "AGGIORNA_SITEMAP"; sitemaps: SitemapType[] | ((attuali: SitemapType[]) => SitemapType[]) };

/** Modifiche dello stesso tipo sullo stesso elemento entro questo tempo sono un solo passo di Annulla. */
const FINESTRA_STESSO_PASSO = 800;
const PASSI_MASSIMI = 100;

export const statoIniziale = (contenuto: Contenuto = { pagine: [], sitemaps: [] }): EditorState => ({
  ...contenuto,
  indicePagina: 0,
  idBlocco: null,
  passato: [],
  futuro: [],
  salvato: contenuto,
  versione: 0,
  ultimaModifica: null,
});

export const haModificheNonSalvate = (stato: EditorState) =>
  stato.pagine !== stato.salvato.pagine || stato.sitemaps !== stato.salvato.sitemaps;

export const trovaBlocco = (blocchi: PageLayoutItem[], id: string): PageLayoutItem | null => {
  for (const blocco of blocchi) {
    if (blocco.id === id) return blocco;
    const trovato = blocco.children ? trovaBlocco(blocco.children, id) : null;
    if (trovato) return trovato;
  }
  return null;
};

/** Cambia un blocco ovunque si trovi; se non cambia nulla torna lo stesso elenco. */
const cambiaBlocco = (
  blocchi: PageLayoutItem[],
  id: string,
  cambia: (blocco: PageLayoutItem) => PageLayoutItem
): PageLayoutItem[] => {
  let cambiato = false;
  const nuovi = blocchi.map((blocco) => {
    if (blocco.id === id) {
      const nuovo = cambia(blocco);
      if (nuovo !== blocco) cambiato = true;
      return nuovo;
    }
    if (!blocco.children) return blocco;
    const figli = cambiaBlocco(blocco.children, id, cambia);
    if (figli === blocco.children) return blocco;
    cambiato = true;
    return { ...blocco, children: figli };
  });
  return cambiato ? nuovi : blocchi;
};

const togliBlocco = (blocchi: PageLayoutItem[], id: string): PageLayoutItem[] => {
  if (blocchi.some((blocco) => blocco.id === id)) return blocchi.filter((blocco) => blocco.id !== id);
  let cambiato = false;
  const nuovi = blocchi.map((blocco) => {
    if (!blocco.children) return blocco;
    const figli = togliBlocco(blocco.children, id);
    if (figli === blocco.children) return blocco;
    cambiato = true;
    return { ...blocco, children: figli };
  });
  return cambiato ? nuovi : blocchi;
};

const inserito = <T>(elenco: T[], voce: T, indice = elenco.length) => [
  ...elenco.slice(0, indice),
  voce,
  ...elenco.slice(indice),
];

const inserisciBlocco = (blocchi: PageLayoutItem[], blocco: PageLayoutItem, idContenitore: string, indice?: number) =>
  idContenitore === ""
    ? inserito(blocchi, blocco, indice)
    : cambiaBlocco(blocchi, idContenitore, (contenitore) => ({
        ...contenitore,
        children: inserito(contenitore.children ?? [], blocco, indice),
      }) as PageLayoutItem);

/** L'elenco di fratelli in cui sta un blocco, con l'id del contenitore ("" per la pagina). */
const fratelliDi = (
  blocchi: PageLayoutItem[],
  id: string,
  idContenitore = ""
): { fratelli: PageLayoutItem[]; idContenitore: string } | null => {
  if (blocchi.some((blocco) => blocco.id === id)) return { fratelli: blocchi, idContenitore };
  for (const blocco of blocchi) {
    const trovati = blocco.children ? fratelliDi(blocco.children, id, blocco.id) : null;
    if (trovati) return trovati;
  }
  return null;
};

const posizione = (blocchi: PageLayoutItem[], id: string) => blocchi.findIndex((blocco) => blocco.id === id);

/** Mette il blocco al posto del vicino: dopo, se fra i fratelli gli stava prima; altrimenti prima. */
const spostaVicino = (blocchi: PageLayoutItem[], id: string, idVicino: string): PageLayoutItem[] => {
  const blocco = trovaBlocco(blocchi, id);
  // Un contenitore non entra in se stesso
  if (!blocco || id === idVicino || trovaBlocco(blocco.children ?? [], idVicino)) return blocchi;
  const destinazione = fratelliDi(blocchi, idVicino);
  if (!destinazione) return blocchi;
  const partenza = posizione(destinazione.fratelli, id);
  const versoIlBasso = partenza !== -1 && partenza < posizione(destinazione.fratelli, idVicino);
  const senza = togliBlocco(blocchi, id);
  const arrivo = fratelliDi(senza, idVicino);
  if (!arrivo) return blocchi;
  const indice = posizione(arrivo.fratelli, idVicino) + (versoIlBasso ? 1 : 0);
  return inserisciBlocco(senza, { ...blocco, parentId: arrivo.idContenitore } as PageLayoutItem, arrivo.idContenitore, indice);
};

const spostaNelContenitore = (blocchi: PageLayoutItem[], id: string, idContenitore: string, indice: number) => {
  const blocco = trovaBlocco(blocchi, id);
  if (!blocco || id === idContenitore || trovaBlocco(blocco.children ?? [], idContenitore)) return blocchi;
  // Già lì: l'ordine lo ha dato il passaggio sugli altri blocchi
  if (fratelliDi(blocchi, id)?.idContenitore === idContenitore) return blocchi;
  return inserisciBlocco(togliBlocco(blocchi, id), { ...blocco, parentId: idContenitore } as PageLayoutItem, idContenitore, indice);
};

/** I form dei blocchi rimandano il contenuto anche appena aperti: se è uguale non è una modifica. */
const uguali = (a: unknown, b: unknown) => a === b || JSON.stringify(a ?? {}) === JSON.stringify(b ?? {});

const conBlocchi = (stato: EditorState, cambia: (blocchi: PageLayoutItem[]) => PageLayoutItem[]): EditorState => {
  const pagina = stato.pagine[stato.indicePagina];
  if (!pagina) return stato;
  const struttura = cambia(pagina.struttura);
  if (struttura === pagina.struttura) return stato;
  return { ...stato, pagine: stato.pagine.map((p) => (p === pagina ? { ...p, struttura } : p)) };
};

const modifica = (stato: EditorState, azione: AzioneEditor): EditorState => {
  switch (azione.type) {
    case "SELEZIONA_PAGINA":
      return { ...stato, indicePagina: azione.indice, idBlocco: null };
    case "SELEZIONA_BLOCCO":
      return stato.idBlocco === azione.id ? stato : { ...stato, idBlocco: azione.id };
    case "AGGIUNGI_PAGINA":
      return { ...stato, pagine: [...stato.pagine, azione.pagina], indicePagina: stato.pagine.length, idBlocco: null };
    case "AGGIORNA_PAGINA": {
      const { nome } = azione.modifiche;
      return {
        ...stato,
        pagine: stato.pagine.map((p) => (p.id === azione.id ? { ...p, ...azione.modifiche } : p)),
        // La sitemap ripete il nome della pagina collegata
        sitemaps:
          nome === undefined
            ? stato.sitemaps
            : stato.sitemaps.map((sitemap) =>
                sitemap.pagine_collegate.some((p) => p.id === azione.id)
                  ? {
                      ...sitemap,
                      pagine_collegate: sitemap.pagine_collegate.map((p) => (p.id === azione.id ? { ...p, titolo: nome } : p)),
                    }
                  : sitemap
              ),
      };
    }
    case "INSERISCI_BLOCCO": {
      const nuovo = conBlocchi(stato, (blocchi) =>
        inserisciBlocco(blocchi, azione.blocco, azione.idContenitore, azione.indice)
      );
      return nuovo === stato ? stato : { ...nuovo, idBlocco: azione.blocco.id };
    }
    case "ELIMINA_BLOCCO": {
      const nuovo = conBlocchi(stato, (blocchi) => togliBlocco(blocchi, azione.id));
      const selezionato = stato.idBlocco && trovaBlocco(nuovo.pagine[nuovo.indicePagina]?.struttura ?? [], stato.idBlocco);
      return selezionato ? nuovo : { ...nuovo, idBlocco: null };
    }
    case "AGGIORNA_BLOCCO":
      return conBlocchi(stato, (blocchi) =>
        cambiaBlocco(blocchi, azione.id, (blocco) => (uguali(blocco, azione.blocco) ? blocco : azione.blocco))
      );
    case "AGGIORNA_CONTENUTO":
      return conBlocchi(stato, (blocchi) =>
        cambiaBlocco(blocchi, azione.id, (blocco) =>
          uguali(blocco.content, azione.contenuto) ? blocco : ({ ...blocco, content: azione.contenuto } as PageLayoutItem)
        )
      );
    case "SPOSTA_BLOCCO":
      return conBlocchi(stato, (blocchi) => spostaVicino(blocchi, azione.id, azione.idVicino));
    case "SPOSTA_NEL_CONTENITORE":
      return conBlocchi(stato, (blocchi) => spostaNelContenitore(blocchi, azione.id, azione.idContenitore, azione.indice));
    case "AGGIORNA_SITEMAP":
      return {
        ...stato,
        sitemaps: typeof azione.sitemaps === "function" ? azione.sitemaps(stato.sitemaps) : azione.sitemaps,
      };
    default:
      return stato;
  }
};

const contenutoDi = ({ pagine, sitemaps }: Contenuto): Contenuto => ({ pagine, sitemaps });

const ripristina = (stato: EditorState, contenuto: Contenuto): EditorState => ({
  ...stato,
  ...contenuto,
  indicePagina: Math.min(stato.indicePagina, Math.max(contenuto.pagine.length - 1, 0)),
  versione: stato.versione + 1,
  ultimaModifica: null,
});

/** Lo stato dell'editor con la cronologia: ogni modifica di pagine o sitemap diventa un passo di Annulla. */
export const editorReducer = (stato: EditorState, azione: AzioneEditor & { quando?: number }): EditorState => {
  switch (azione.type) {
    case "CARICA":
      return statoIniziale(azione.contenuto);
    case "SEGNA_SALVATO":
      return { ...stato, salvato: azione.contenuto, ultimaModifica: null };
    case "ANNULLA": {
      const precedente = stato.passato.at(-1);
      if (!precedente) return stato;
      return {
        ...ripristina(stato, precedente),
        passato: stato.passato.slice(0, -1),
        futuro: [contenutoDi(stato), ...stato.futuro],
      };
    }
    case "RIPETI": {
      const [successivo, ...futuro] = stato.futuro;
      if (!successivo) return stato;
      return { ...ripristina(stato, successivo), passato: [...stato.passato, contenutoDi(stato)], futuro };
    }
  }

  const nuovo = modifica(stato, azione);
  if (nuovo.pagine === stato.pagine && nuovo.sitemaps === stato.sitemaps) return nuovo;

  const quando = azione.quando ?? 0;
  const chiave = `${azione.type}:${"id" in azione ? azione.id : ""}`;
  const stessoPasso =
    stato.ultimaModifica?.chiave === chiave && quando - stato.ultimaModifica.quando < FINESTRA_STESSO_PASSO;
  return {
    ...nuovo,
    passato: stessoPasso ? stato.passato : [...stato.passato, contenutoDi(stato)].slice(-PASSI_MASSIMI),
    futuro: [],
    ultimaModifica: { chiave, quando },
  };
};
