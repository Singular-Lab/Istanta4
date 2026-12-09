import { Menu } from "@/components/Base/Headless";
import IconButton, { type NomeIcona } from "@/components/Base/IconButton";
import Lucide from "@/components/Base/Lucide";
import { useAppDispatch, useAppSelector } from "@/stores/hooks";
import { selectPreferenzaTema, setPreferenzaTema } from "@/stores/temaSlice";
import { PREFERENZA_TEMA_PREDEFINITA, type PreferenzaTema } from "@/themes/tema";

export const VOCI_TEMA: ReadonlyArray<{ valore: PreferenzaTema; etichetta: string; icona: NomeIcona }> = [
  { valore: "chiaro", etichetta: "Chiaro", icona: "Sun" },
  { valore: "scuro", etichetta: "Scuro", icona: "Moon" },
  { valore: "sistema", etichetta: "Sistema", icona: "Monitor" },
];

/**
 * Scelta del tema nella barra in alto: Chiaro, Scuro o Sistema (segue il sistema operativo).
 * Il pulsante mostra l'icona della scelta attuale e la dice nel suo nome; nel menu la scelta ha la spunta.
 */
export default function SelettoreTema() {
  const dispatch = useAppDispatch();
  const preferenza = useAppSelector(selectPreferenzaTema);
  const corrente =
    VOCI_TEMA.find((voce) => voce.valore === preferenza) ??
    VOCI_TEMA.find((voce) => voce.valore === PREFERENZA_TEMA_PREDEFINITA) ??
    VOCI_TEMA[0];

  return (
    <Menu>
      <Menu.Button
        as={IconButton}
        icona={corrente.icona}
        etichetta={`Tema: ${corrente.etichetta}`}
        misura="lg"
        suggerimento="bottom"
        variante="su-scuro"
        className="rounded-full"
      />
      <Menu.Items className="w-44 text-sm text-slate-700">
        {VOCI_TEMA.map((voce) => {
          const scelta = voce.valore === preferenza;
          return (
            <Menu.Item key={voce.valore} onClick={() => dispatch(setPreferenzaTema(voce.valore))}>
              <Lucide icon={voce.icona} aria-hidden="true" className="w-4 h-4 mr-2" />
              <span className="flex-1">{voce.etichetta}</span>
              {scelta && (
                <>
                  <Lucide icon="Check" aria-hidden="true" className="w-4 h-4 ml-2 text-primary" />
                  <span className="sr-only">, scelto</span>
                </>
              )}
            </Menu.Item>
          );
        })}
      </Menu.Items>
    </Menu>
  );
}
