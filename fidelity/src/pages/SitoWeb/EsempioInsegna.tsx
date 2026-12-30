import { PaginaSito } from "@/sito/PaginaSito";
import { useCallback, useMemo } from "react";
import { giornoDiRoma } from "../../../lib/pianificazione/lineaDelTempo";
import { percorsoFoto } from "../../../lib/sitoWeb/percorsi";
import { componiVeste } from "../../../lib/sitoWeb/regia/veste";
import type { DatiPagina, OffertaInPagina, StileConLogo } from "../../../lib/sitoWeb/tipi";
import { RiquadroAnteprima } from "./pagina/RiquadroAnteprima";

const BISCOTTI: OffertaInPagina = {
  id: "0000000000000001",
  nome: "Biscotti al cacao",
  marca: "Marca di esempio",
  tipo: null,
  formato: "500 g",
  condizioni: [],
  prezzo: 1.99,
  prezzoIncerto: false,
  barrato: 2.99,
  unita: "pezzo",
  prezzoAlKg: null,
  sconto: 33,
  punti: null,
  sottocosto: false,
  conCarta: true,
  etichettaMeccanica: null,
  reparto: "Dispensa",
  dal: null,
  al: null,
  posizioni: [],
  foto: [],
  haRitaglio: false,
  nota: null,
  evidenza: null,
  ancheIn: [],
};
const MELE: OffertaInPagina = {
  ...BISCOTTI,
  id: "0000000000000002",
  nome: "Mele rosse",
  marca: null,
  formato: null,
  prezzo: 1.49,
  barrato: null,
  unita: "kg",
  sconto: null,
  conCarta: false,
  reparto: "Ortofrutta",
};

const paginaDiEsempio = (stile: StileConLogo, nomeGdo: string): DatiPagina => {
  const oggi = giornoDiRoma(new Date());
  const offerte = [BISCOTTI, MELE];
  const id = offerte.map(offerta => offerta.id);
  const immagine = (caricata: StileConLogo["logo"]) => caricata && percorsoFoto(caricata.guid, 640);
  return {
    cornice: { nomeGdo, stile, logo: immagine(stile.logo), firma: immagine(stile.firma), ragioneSociale: nomeGdo, note: "" },
    anteprima: true,
    tipo: "volantino",
    indirizzo: { insegna: "Insegna", area: "Area", href: "#" },
    negozio: null,
    negozi: [],
    // Com'è la pagina quando dal volantino non si è letto niente: i colori sono quelli scelti qui
    veste: componiVeste({
      scelta: { titolo: null, fondo: null, forma: null },
      letta: null,
      grafiche: [],
      forma: "grande",
      stile,
      copertina: null,
      offerte: id,
      srcVeste: () => "",
    }),
    volantino: { nome: "Volantino di esempio", href: "#", dal: oggi, al: oggi, proporzioni: [], baseImmagini: "" },
    oggi,
    giorno: oggi,
    offerte,
    sezioni: [{ id: "esempio", titolo: "Le offerte", tipo: "capitolo", forma: "reparto", testata: null, fondo: null, testo: null, offerte: id }],
    altri: [],
  };
};

/** Una pagina del sito con l'aspetto scelto, da guardare e basta. */
export function EsempioInsegna({ stile, nomeGdo }: { stile: StileConLogo; nomeGdo: string }) {
  const dati = useMemo(() => paginaDiEsempio(stile, nomeGdo), [stile, nomeGdo]);
  // React 18 non conosce ancora l'attributo `inert`: lo si imposta sul nodo
  const rendiInerte = useCallback((nodo: HTMLDivElement | null) => nodo?.setAttribute("inert", ""), []);
  return (
    <RiquadroAnteprima larghezza="telefono" className="xl:h-[calc(100vh-16rem)] xl:min-h-[32rem]">
      <div ref={rendiInerte}>
        <PaginaSito dati={dati} />
      </div>
    </RiquadroAnteprima>
  );
}
