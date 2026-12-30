import { useState } from "react";
import { validitaOfferta } from "../../lib/sitoWeb/offerte";
import { percorsoFoto, percorsoRitaglio, testoGiorno, testoPeriodo } from "../../lib/sitoWeb/percorsi";
import type { OffertaInPagina, PaginaVolantino } from "../../lib/sitoWeb/tipi";
import { Finestra } from "./Finestra";
import { Icona } from "./Icona";
import { Barrato, Prezzo, Sconto, testoDettagli, testoSconto, testoSenzaPrezzo, testoValidita } from "./Prezzo";
import { volantiniNellaFrase } from "./Quando";
import { CIFRE, COLLEGAMENTO, FONDO_MARCHIO, FUOCO, PULSANTE, PULSANTE_ICONA, PULSANTE_MARCHIO, TESTO_PREZZO } from "./stile";
import { ancoraOfferta } from "./vista";

interface SchedaOffertaProps {
  offerta: OffertaInPagina;
  volantino: PaginaVolantino["volantino"];
  giorno: string;
  inLista: boolean;
  onLista: (offerta: OffertaInPagina) => void;
  /** Apre lo sfogliabile alla pagina dell'offerta; null se non serve. */
  onVedi: ((pagina: number) => void) | null;
  onChiudi: () => void;
}

/** Quando vale: dallo sfogliabile si aprono anche le offerte fuori dalle loro date. */
function testoQuando(offerta: OffertaInPagina, { dal, al }: PaginaVolantino["volantino"], giorno: string): string {
  switch (validitaOfferta(offerta, giorno)) {
    case "futura":
      return `Valida ${testoGiorno("dal", offerta.dal ?? dal)}`;
    case "terminata":
      return `Terminata ${testoGiorno("il", offerta.al ?? al)}`;
    default:
      return testoValidita(offerta) ?? `Valida ${testoPeriodo(dal, al)}`;
  }
}

/** Il foglio di condivisione del telefono; chi lo chiude senza scegliere non ha sbagliato niente. */
const condividi = (nome: string, href: string): void =>
  void navigator.share({ title: nome, url: new URL(href, window.location.href).href }).catch(() => undefined);

const LARGHEZZA_RITAGLIO = 800;

/** Il box com'e' stampato: la prova di prezzo e condizioni, sempre presente quando si puo' ritagliare. */
function BoxStampato({ offerta, volantino }: Pick<SchedaOffertaProps, "offerta" | "volantino">) {
  const posizione = offerta.posizioni.find(({ riquadro }) => riquadro !== null);
  if (!offerta.haRitaglio || !posizione?.riquadro) return null;
  const { w, h } = posizione.riquadro;
  // Lo spazio giusto prima che l'immagine arrivi
  const altezza = Math.round((LARGHEZZA_RITAGLIO * h) / (w * (volantino.proporzioni[posizione.pagina - 1] ?? 1)));
  return (
    <figure>
      <img
        src={percorsoRitaglio(volantino.baseImmagini, offerta.id, "grande")}
        alt={`${offerta.nome}, com'è stampato nel volantino`}
        width={LARGHEZZA_RITAGLIO}
        height={altezza}
        decoding="async"
        className="mx-auto h-auto max-h-96 w-auto max-w-full border border-stone-200"
      />
      <figcaption className="mt-2 text-sm text-stone-600">Nel volantino, pagina {posizione.pagina}</figcaption>
    </figure>
  );
}

function Foto({ foto, nome }: Pick<OffertaInPagina, "foto" | "nome">) {
  const [scelta, setScelta] = useState(0);
  return (
    <div>
      <img src={percorsoFoto(foto[scelta], 640)} alt={nome} width={640} height={640} decoding="async" className="mx-auto aspect-square max-h-64 w-full object-contain sm:max-h-80" />
      {foto.length > 1 && (
        <div role="group" aria-label="Altre foto" className="mt-2 flex flex-wrap justify-center gap-2">
          {foto.map((guid, indice) => (
            <button
              key={guid}
              type="button"
              aria-label={`Foto ${indice + 1}`}
              aria-pressed={indice === scelta}
              onClick={() => setScelta(indice)}
              className={`border-2 bg-white p-1 rounded-lg ${indice === scelta ? "border-stone-900" : "border-stone-200"} ${FUOCO}`}
            >
              <img src={percorsoFoto(guid, 320)} alt="" width={48} height={48} loading="lazy" className="h-12 w-12 object-contain" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** La scheda di un'offerta, sopra la pagina. */
export function SchedaOfferta({ offerta, volantino, giorno, inLista, onLista, onVedi, onChiudi }: SchedaOffertaProps) {
  const { nome, foto, prezzo, prezzoIncerto, unita, barrato, prezzoAlKg, sconto, punti, conCarta, sottocosto, etichettaMeccanica, condizioni, nota, posizioni, ancheIn } = offerta;
  const senzaPrezzo = testoSenzaPrezzo(offerta);
  const percentuale = testoSconto(sconto);
  const dettagli = testoDettagli(offerta);
  const ritaglio = <BoxStampato offerta={offerta} volantino={volantino} />;
  const immagini = foto.length > 0 ? <Foto foto={foto} nome={nome} /> : null;
  // Con un prezzo che non si puo' scrivere il box stampato viene prima della foto
  const conBoxPrima = offerta.haRitaglio && (prezzoIncerto || !immagini);
  const conImmagini = conBoxPrima || immagini !== null;

  return (
    <Finestra
      etichetta={nome}
      onChiudi={onChiudi}
      className="inset-x-0 bottom-0 top-auto max-h-[92dvh] w-full sm:inset-0 sm:m-auto sm:h-fit sm:max-w-4xl sm:[border-radius:var(--sito-raggio-scheda)]"
    >
      {/* Resta in vista anche scorrendo la scheda, senza occupare una riga */}
      <div className="sticky top-0 z-10 h-0">
        <button type="button" aria-label="Chiudi" onClick={onChiudi} className={`absolute right-4 top-4 ${PULSANTE_ICONA}`}>
          <Icona nome="chiudi" />
        </button>
      </div>
      <div className={`grid gap-6 p-4 sm:gap-8 sm:p-8 ${conImmagini ? "sm:grid-cols-2" : ""}`}>
        {conImmagini && (
          // Sul telefono il pulsante per chiudere non copre l'angolo del box stampato
          <div className={`flex flex-col justify-center ${conBoxPrima ? "pt-14 sm:pt-0" : ""}`}>{conBoxPrima ? ritaglio : immagini}</div>
        )}
        <div className="flex flex-col gap-4">
          <div className={`flex flex-col gap-1 pr-14 ${CIFRE}`}>
            <h2 className={`text-balance break-words text-3xl font-bold uppercase leading-none tracking-normal sm:text-4xl sm:leading-none ${CIFRE}`}>{nome}</h2>
            {dettagli && <p className="text-lg font-medium leading-tight">{dettagli}</p>}
            {prezzoAlKg && <p className="text-lg font-medium leading-tight text-stone-600">{prezzoAlKg}</p>}
          </div>
          {nota && <p className="font-semibold">{nota}</p>}
          <div className="flex flex-col gap-3">
            {(conCarta || sottocosto || punti !== null || (etichettaMeccanica !== null && !prezzoIncerto)) && (
              <p className={`flex flex-wrap gap-1.5 text-lg font-bold uppercase leading-none ${CIFRE}`}>
                {conCarta && <span className={`px-2.5 pb-1 pt-1.5 ${FONDO_MARCHIO}`}>Con la carta</span>}
                {sottocosto && <span className="bg-stone-900 px-2.5 pb-1 pt-1.5 text-white">Sottocosto</span>}
                {punti !== null && <span className="bg-stone-900 px-2.5 pb-1 pt-1.5 text-white">Punti: {punti}</span>}
                {etichettaMeccanica !== null && !prezzoIncerto && <span className="border-2 border-stone-900 px-2 pb-0.5 pt-1">{etichettaMeccanica}</span>}
              </p>
            )}
            <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
              {prezzo !== null ? (
                <Prezzo prezzo={prezzo} unita={unita} className={`text-8xl ${barrato !== null || sconto !== null || sottocosto ? TESTO_PREZZO : ""}`} />
              ) : (
                senzaPrezzo && <p className={`text-4xl font-bold leading-none ${CIFRE}`}>{senzaPrezzo}</p>
              )}
              <div className="flex flex-col gap-2">
                {barrato !== null && <Barrato barrato={barrato} unita={unita} className="text-2xl text-stone-600" />}
                {percentuale !== null && <Sconto testo={percentuale} className={`text-5xl ${TESTO_PREZZO}`} />}
              </div>
            </div>
            {condizioni.map(condizione => (
              <p key={condizione}>{condizione}</p>
            ))}
            <p>{testoQuando(offerta, volantino, giorno)}</p>
          </div>
          {ancheIn.length > 0 && (
            <p>
              Anche
              {volantiniNellaFrase(ancheIn).map(({ prima, nome: altro, href }) => (
                <span key={href}>
                  {prima}
                  <a href={href} className={COLLEGAMENTO}>
                    {altro}
                  </a>
                </span>
              ))}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => onLista(offerta)} className={inLista ? PULSANTE : PULSANTE_MARCHIO}>
              <Icona nome={inLista ? "spunta" : "aggiungi"} />
              {inLista ? "Togli dalla lista" : "Metti in lista"}
            </button>
            {onVedi && posizioni.length > 0 && (
              <button type="button" onClick={() => onVedi(posizioni[0].pagina)} className={PULSANTE}>
                <Icona nome="volantino" />
                Vedi a pagina {posizioni[0].pagina}
              </button>
            )}
            {"share" in navigator && (
              <button type="button" onClick={() => condividi(nome, `${volantino.href}#${ancoraOfferta(offerta.id)}`)} className={PULSANTE}>
                Condividi
              </button>
            )}
          </div>
          {conBoxPrima ? immagini : ritaglio}
        </div>
      </div>
    </Finestra>
  );
}
