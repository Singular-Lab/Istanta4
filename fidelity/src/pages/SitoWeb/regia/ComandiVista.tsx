import { FormSelect } from "@/components/Base/Form";
import IconButton from "@/components/Base/IconButton";
import Segmenti from "@/components/Base/Segmenti";
import type { NegozioWeb, PromoInRegia } from "../../../../lib/sitoWeb/regia/tipi";
import type { Larghezza } from "../pagina/RiquadroAnteprima";

const LARGHEZZE: Array<{ valore: Larghezza; etichetta: string }> = [
  { valore: "schermo", etichetta: "Computer" },
  { valore: "telefono", etichetta: "Telefono" },
];

interface ComandiVistaProps {
  promo: PromoInRegia;
  /** Il kit dell'area guardata. */
  idKit: string;
  onArea: (idKit: string) => void;
  /** I punti vendita dell'insegna e dell'area guardate. */
  negozi: readonly NegozioWeb[];
  idPuntoVendita: string | null;
  onPuntoVendita: (id: string | null) => void;
  larghezza: Larghezza;
  onLarghezza: (larghezza: Larghezza) => void;
  strumenti: boolean;
  onStrumenti: (aperti: boolean) => void;
}

/** Da dove si guarda la pagina: l'area, il punto vendita, lo schermo, e quanto posto lasciarle. */
export const ComandiVista = ({ promo, idKit, onArea, negozi, idPuntoVendita, onPuntoVendita, larghezza, onLarghezza, strumenti, onStrumenti }: ComandiVistaProps) => (
  <>
    {promo.aree.length > 1 && (
      <FormSelect aria-label="Area da guardare" formSelectSize="sm" className="w-32" value={idKit} onChange={({ target }) => onArea(target.value)}>
        {promo.aree.map(voce => (
          <option key={voce.idKit} value={voce.idKit}>
            {voce.area.nome}
          </option>
        ))}
      </FormSelect>
    )}
    {negozi.length > 0 && (
      <FormSelect
        aria-label="Punto vendita da cui guardare"
        formSelectSize="sm"
        className="w-40"
        value={idPuntoVendita ?? ""}
        onChange={({ target }) => onPuntoVendita(target.value || null)}
      >
        <option value="">Nessun punto vendita</option>
        {negozi.map(({ id, nome }) => (
          <option key={id} value={id}>
            {nome}
          </option>
        ))}
      </FormSelect>
    )}
    <Segmenti<Larghezza> etichetta="Guarda la pagina su" valore={larghezza} onChange={onLarghezza} opzioni={LARGHEZZE} />
    <IconButton
      icona={strumenti ? "PanelRightClose" : "PanelRightOpen"}
      etichetta={strumenti ? "Nascondi gli strumenti" : "Mostra gli strumenti"}
      misura="lg"
      suggerimento="bottom"
      onClick={() => onStrumenti(!strumenti)}
    />
  </>
);
