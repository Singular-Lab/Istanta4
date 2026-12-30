import { useState } from "react";
import { testoPrezzo } from "../../lib/sitoWeb/offerte";
import { testoGiorno } from "../../lib/sitoWeb/percorsi";
import type { PaginaVolantino } from "../../lib/sitoWeb/tipi";
import { Finestra } from "./Finestra";
import { Icona } from "./Icona";
import { controllaLista, scriviLista, totaleLista, type VoceControllata, type VoceLista } from "./listaSpesa";
import { testoEuro, testoPerChi } from "./Prezzo";
import { nomeNellaFrase } from "./Quando";
import { CIFRE, COLLEGAMENTO, FUOCO, PULSANTE, PULSANTE_ICONA } from "./stile";
import { Titolo } from "./Titolo";
import { ancoraOfferta } from "./vista";

const AVVISO: Readonly<Record<VoceControllata["stato"], (voce: VoceControllata) => string | null>> = {
  valida: ({ prezzo, prezzoOggi, unita }) => {
    if (prezzoOggi === prezzo) return null;
    return `Il prezzo è cambiato: ${prezzoOggi === null ? "guarda il volantino" : `ora ${testoPrezzo(prezzoOggi, unita)}`}`;
  },
  terminata: ({ al }) => `Offerta terminata ${testoGiorno("il", al)}`,
  assente: () => "Non è più fra le offerte di questo volantino",
  altrove: () => null,
};

interface ListaSpesaProps {
  voci: readonly VoceLista[];
  pagina: Pick<PaginaVolantino, "offerte" | "volantino" | "oggi">;
  onApri: (id: string) => void;
  onChiudi: () => void;
}

/** La lista della spesa, sopra la pagina. */
export function ListaSpesa({ voci, pagina, onApri, onChiudi }: ListaSpesaProps) {
  const controllate = controllaLista(voci, pagina);
  const { totale, contate, conCarta } = totaleLista(controllate);
  // Un tocco di troppo si rimedia: la lista com'era prima dell'ultima cosa tolta
  const [tolto, setTolto] = useState<{ cosa: string; prima: readonly VoceLista[] } | null>(null);
  const togli = (cosa: string, restano: readonly VoceLista[]) => {
    setTolto({ cosa, prima: voci });
    scriviLista(restano);
  };
  const nellaPagina = new Set(pagina.offerte.map(({ id }) => id));

  return (
    <Finestra
      etichetta="Lista della spesa"
      onChiudi={onChiudi}
      className="inset-x-0 bottom-0 top-auto max-h-[92dvh] w-full sm:inset-y-0 sm:left-auto sm:right-0 sm:h-full sm:max-h-none sm:max-w-md"
    >
      <div className="flex min-h-full flex-col p-4 sm:p-6">
        <div className="flex items-center justify-between gap-4">
          <Titolo livello="h2" misura="sezione">
            Lista della spesa
          </Titolo>
          <button type="button" aria-label="Chiudi" onClick={onChiudi} className={PULSANTE_ICONA}>
            <Icona nome="chiudi" />
          </button>
        </div>
        {controllate.length === 0 ? (
          <p className="py-6">La lista è vuota. Tocca il più accanto a un'offerta per aggiungerla.</p>
        ) : (
          <ul className="mt-4 divide-y divide-stone-200 border-y border-stone-200">
            {controllate.map(voce => {
              const avviso = AVVISO[voce.stato](voce);
              return (
                <li key={voce.id} className="flex items-start gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    {nellaPagina.has(voce.id) && voce.stato !== "altrove" ? (
                      <button type="button" onClick={() => onApri(voce.id)} className={`break-words text-left font-semibold leading-tight hover:underline ${FUOCO}`}>
                        {voce.nome}
                      </button>
                    ) : (
                      <p className="break-words font-semibold leading-tight">{voce.nome}</p>
                    )}
                    {voce.dettagli && <p className="text-sm text-stone-600">{voce.dettagli}</p>}
                    <p className="text-sm">{voce.prezzo !== null ? testoPrezzo(voce.prezzo, voce.unita) + testoPerChi(voce) : "Prezzo nel volantino"}</p>
                    {avviso && <p className="text-sm font-semibold">{avviso}</p>}
                    {voce.stato === "altrove" && (
                      <p className="text-sm">
                        Nel volantino{" "}
                        <a href={`${voce.volantino.href}#${ancoraOfferta(voce.id)}`} className={COLLEGAMENTO}>
                          {nomeNellaFrase(voce.volantino.nome)}
                        </a>
                      </p>
                    )}
                  </div>
                  <button type="button" aria-label={`Togli ${voce.nome}`} onClick={() => togli(voce.nome, voci.filter(({ id }) => id !== voce.id))} className={PULSANTE_ICONA}>
                    <Icona nome="chiudi" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {controllate.length > 0 && (
          <div className="mt-4 flex flex-col gap-4">
            {contate > 0 && (
              <p className="flex items-baseline justify-between gap-4">
                <span>{contate === controllate.length ? "Totale" : `Totale di ${contate} su ${controllate.length}`}{conCarta && " con la carta"}, un pezzo per prodotto</span>
                <strong className={`flex-none text-4xl font-bold leading-none ${CIFRE}`}>{testoEuro(totale)}</strong>
              </p>
            )}
            {contate < controllate.length && (
              <p className="text-sm">
                {contate > 0 ? "Gli altri non sono contati" : "Il totale non si può calcolare"}: il prezzo è a peso, chiede i punti, è solo nel volantino o non vale più.
              </p>
            )}
            <button type="button" onClick={() => togli("la lista", [])} className={`self-start ${PULSANTE}`}>
              Svuota la lista
            </button>
          </div>
        )}
        {tolto && (
          <button
            type="button"
            onClick={() => {
              scriviLista(tolto.prima);
              setTolto(null);
            }}
            className={`mt-4 self-start text-left ${PULSANTE}`}
          >
            Rimetti {tolto.cosa}
          </button>
        )}
        <p className="mt-auto pt-6 text-sm text-stone-600">La lista resta in questo browser: la vedi solo tu.</p>
      </div>
    </Finestra>
  );
}
