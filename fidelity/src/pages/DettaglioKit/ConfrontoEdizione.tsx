import Button from "@/components/Base/Button";
import ElencoDati from "@/components/Base/ElencoDati";
import { IntestazioneEspandibile, useEspandibile } from "@/components/Base/Espandibile";
import { Dialog } from "@/components/Base/Headless";
import Alert from "@/components/Base/Alert";
import Lucide from "@/components/Base/Lucide";
import MostraTutte from "@/components/Base/MostraTutte";
import PageError from "@/components/Base/PageError";
import Skeleton from "@/components/Base/Skeleton";
import { useNotification } from "@/context/NotificationContext";
import { useAggiornaSito, useAggiornaSitoPiuKit, useConfrontoKit } from "@/query/kitWeb";
import { testoEuro, testoPrezzoOfferta } from "@/sito/Prezzo";
import { formatNumero } from "@/utils/format";
import { twMerge } from "@/utils/twMerge";
import { useState, type ReactNode } from "react";
import { testoPeriodo } from "../../../lib/sitoWeb/percorsi";
import {
  ETICHETTA_IMPEDIMENTO,
  ETICHETTA_SEGNALE,
  type Confronto,
  type ConfrontoKit,
  type EsitoKit,
  type KitDaAggiornare,
  type OffertaPubblica,
  type Ritocco,
  type Semaforo,
} from "../../../lib/sitoWeb/tipi";

/* ---------- Controlli ---------- */

/** Il semaforo a parole: cosa ferma il volantino, cosa conviene guardare, o che è tutto a posto. */
export function ControlliDelKit({ semaforo }: { semaforo: Semaforo }) {
  if (semaforo.colore === "verde") {
    return (
      <p className="flex items-center gap-2 text-sm text-slate-600">
        <Lucide icon="CircleCheck" aria-hidden="true" className="h-4 w-4 flex-none text-success" />
        Controlli a posto: nessun problema trovato.
      </p>
    );
  }
  const rosso = semaforo.colore === "rosso";
  const voci = rosso
    ? semaforo.impedimenti.map((tipo) => ETICHETTA_IMPEDIMENTO[tipo])
    : semaforo.segnali.map(({ tipo, quanti, esempi }) => {
        const quante = quanti === 1 ? "1 offerta" : `${formatNumero(quanti)} offerte`;
        return `${ETICHETTA_SEGNALE[tipo]} (${quante}): ${esempi.join(", ")}${quanti > esempi.length ? " e altre" : ""}`;
      });
  return (
    <div className="flex items-start gap-2 text-sm text-slate-600">
      <Lucide icon={rosso ? "CircleX" : "TriangleAlert"} aria-hidden="true" className={`mt-0.5 h-4 w-4 flex-none ${rosso ? "text-danger" : "text-warning"}`} />
      <div className="min-w-0">
        <p className="font-medium text-slate-800">{rosso ? "Non può andare sul sito finché non si sistema:" : "Può andare sul sito, ma conviene controllare:"}</p>
        <ul className="list-disc pl-5">
          {voci.map((voce) => (
            <li key={voce}>{voce}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/* ---------- Offerte ---------- */

const siNo = (valore: boolean) => (valore ? "sì" : "no");

/** Le differenze da leggere: più campi della stessa cosa stanno in una voce sola; senza `testo` si dice solo che è cambiata. */
const VOCI: Array<{ etichetta: string; campi: Array<keyof OffertaPubblica>; testo?: (offerta: OffertaPubblica) => string | null }> = [
  { etichetta: "Nome", campi: ["nome"], testo: ({ nome }) => nome },
  { etichetta: "Marca", campi: ["marca"], testo: ({ marca }) => marca },
  { etichetta: "Tipo", campi: ["tipo"], testo: ({ tipo }) => tipo },
  { etichetta: "Formato", campi: ["formato"], testo: ({ formato }) => formato },
  { etichetta: "Prezzo", campi: ["prezzo", "prezzoIncerto", "unita"], testo: testoPrezzoOfferta },
  { etichetta: "Prezzo barrato", campi: ["barrato"], testo: ({ barrato }) => (barrato === null ? null : testoEuro(barrato)) },
  { etichetta: "Prezzo al kg", campi: ["prezzoAlKg"], testo: ({ prezzoAlKg }) => prezzoAlKg },
  { etichetta: "Sconto", campi: ["sconto"], testo: ({ sconto }) => (sconto === null ? null : `${formatNumero(sconto)}%`) },
  { etichetta: "Punti", campi: ["punti"], testo: ({ punti }) => punti },
  { etichetta: "Promozione", campi: ["etichettaMeccanica"], testo: ({ etichettaMeccanica }) => etichettaMeccanica },
  { etichetta: "Sottocosto", campi: ["sottocosto"], testo: ({ sottocosto }) => siNo(sottocosto) },
  { etichetta: "Solo con la carta", campi: ["conCarta"], testo: ({ conCarta }) => siNo(conCarta) },
  { etichetta: "Condizioni", campi: ["condizioni"], testo: ({ condizioni }) => condizioni.join(", ") },
  { etichetta: "Reparto", campi: ["reparto"], testo: ({ reparto }) => reparto },
  { etichetta: "Validità", campi: ["dal", "al"], testo: ({ dal, al }) => (dal && al ? testoPeriodo(dal, al) : "come il volantino") },
  { etichetta: "Posizione nella pagina", campi: ["posizioni", "haRitaglio"] },
  { etichetta: "Foto", campi: ["foto"] },
];

const Offerta = ({ offerta, children }: { offerta: OffertaPubblica; children?: ReactNode }) => (
  <li className="py-2">
    <p className="text-sm">
      <span className="font-medium text-slate-800">{offerta.nome}</span>{" "}
      <span className="text-slate-500">{[offerta.marca, offerta.formato, testoPrezzoOfferta(offerta)].filter(Boolean).join(", ")}</span>
    </p>
    {children}
  </li>
);

const Cambiata = ({ prima, dopo, campi }: Confronto["cambiate"][number]) => (
  <Offerta offerta={dopo}>
    <ElencoDati
      compatta
      className="mt-1"
      voci={VOCI.filter((voce) => voce.campi.some((campo) => campi.includes(campo))).map(({ etichetta, testo }) => ({
        etichetta,
        valore: testo ? `prima ${testo(prima) || "non c'era"}, ora ${testo(dopo) || "non c'è"}` : "è cambiata",
      }))}
    />
  </Offerta>
);

const OFFERTE_INIZIALI = 20;

/** Un gruppo di offerte, chiuso: in un volantino possono essere centinaia. */
function GruppoOfferte<V>({ titolo, voci, riga }: { titolo: string; voci: V[]; riga: (voce: V) => ReactNode }) {
  const { aperto, setAperto, idContenuto } = useEspandibile();
  const [tutte, setTutte] = useState(false);
  if (voci.length === 0) return null;
  return (
    <section className="border-t border-slate-100 pt-3">
      <h3>
        <IntestazioneEspandibile aperto={aperto} onCambia={setAperto} controlla={idContenuto}>
          {titolo}: {formatNumero(voci.length)}
        </IntestazioneEspandibile>
      </h3>
      {aperto && (
        <div id={idContenuto} className="pl-5">
          <ul className="divide-y divide-slate-100">{(tutte ? voci : voci.slice(0, OFFERTE_INIZIALI)).map(riga)}</ul>
          <MostraTutte totale={voci.length} iniziali={OFFERTE_INIZIALI} aperto={tutte} onCambia={setTutte} />
        </div>
      )}
    </section>
  );
}

const quantePagine = (numero: number) => (numero === 1 ? "1 pagina" : `${formatNumero(numero)} pagine`);

function Differenze({ confronto }: { confronto: Confronto }) {
  const { paginePrima, pagineDopo, pdfCambiato, aggiunte, tolte, cambiate } = confronto;
  const riga = (offerta: OffertaPubblica) => <Offerta key={offerta.id} offerta={offerta} />;
  const offerteUguali = aggiunte.length + tolte.length + cambiate.length === 0;
  return (
    <div className="space-y-3">
      <div className="space-y-1 text-sm text-slate-600">
        {paginePrima === null && <p>Questo volantino va sul sito per la prima volta, con {quantePagine(pagineDopo)}.</p>}
        {offerteUguali && <p>Le offerte sono uguali a quelle già sul sito.</p>}
        {pdfCambiato && <p>Il PDF è cambiato: sul sito si aggiornano anche le pagine da sfogliare.</p>}
        {paginePrima !== null && paginePrima !== pagineDopo && (
          <p>
            Prima c'erano {quantePagine(paginePrima)}, ora {quantePagine(pagineDopo)}.
          </p>
        )}
      </div>
      <GruppoOfferte titolo={paginePrima === null ? "Offerte" : "Offerte nuove"} voci={aggiunte} riga={riga} />
      <GruppoOfferte titolo="Offerte cambiate" voci={cambiate} riga={(voce) => <Cambiata key={voce.dopo.id} {...voce} />} />
      <GruppoOfferte titolo="Offerte che spariscono dal sito" voci={tolte} riga={riga} />
    </div>
  );
}

const haNascosti = (orfani: Ritocco[]) => orfani.some(({ tipo }) => tipo === "nascondi");

/** I ritocchi fatti per il sito il cui prodotto non è più nel volantino. */
function RitocchiPersi({ orfani }: { orfani: Ritocco[] }) {
  if (orfani.length === 0) return null;
  return (
    <Alert
      variant="soft-warning"
      icona="TriangleAlert"
      titolo={orfani.length === 1 ? "Un ritocco non trova più il suo prodotto" : `${formatNumero(orfani.length)} ritocchi non trovano più il loro prodotto`}
      className="px-4 py-3 text-sm"
    >
      {haNascosti(orfani)
        ? "Un prodotto che avevi nascosto potrebbe tornare sul sito. Controllalo nella pagina Sito web, fra i ritocchi del volantino."
        : "Si controllano nella pagina Sito web, fra i ritocchi del volantino."}
    </Alert>
  );
}

/* ---------- Finestra ---------- */

/** Com'è andata per ogni volantino. */
export const Esiti = ({ esiti, className }: { esiti: EsitoKit[]; className?: string }) => (
  <ul role="status" aria-label="Com'è andata" className={twMerge("space-y-2", className)}>
    {esiti.map(({ idKit, nome, esito, messaggio }) => {
      const riuscito = esito === "aggiornato";
      return (
        <li key={idKit} className="flex items-start gap-2 text-sm text-slate-600">
          <Lucide icon={riuscito ? "CircleCheck" : "TriangleAlert"} aria-hidden="true" className={`mt-0.5 h-4 w-4 flex-none ${riuscito ? "text-success" : "text-warning"}`} />
          <span className="min-w-0">
            <span className="font-medium text-slate-800">{nome}</span>: {messaggio ?? "sul sito"}
          </span>
        </li>
      );
    })}
  </ul>
);

const nomeDelComando = ({ confronto }: ConfrontoKit) => (confronto?.paginePrima === null ? "Metti online" : "Aggiorna il sito");

function Contenuto({ idKit, onChiudi }: { idKit: string; onChiudi: () => void }) {
  const { notifica } = useNotification();
  // Gli altri kit dello stesso kit maschera si guardano da qui, senza cambiare pagina
  const [idMostrato, setIdMostrato] = useState(idKit);
  const [esiti, setEsiti] = useState<EsitoKit[]>([]);
  const { data, error, isFetching, refetch } = useConfrontoKit(idMostrato);
  const uno = useAggiornaSito();
  const insieme = useAggiornaSitoPiuKit();
  const inCorso = uno.isPending || insieme.isPending;

  const esitoDi = (id: string) => esiti.find((voce) => voce.idKit === id)?.esito;
  const daAggiornare = (kit: KitDaAggiornare) => esitoDi(kit.idKit) !== "aggiornato";
  // Un "nascondi" rimasto senza prodotto va confermato guardandolo: quel volantino si aggiorna da solo
  const uguali = data && !haNascosti(data.orfani) ? data.gruppo.filter(({ idKit: id, uguale }) => uguale && esitoDi(id) !== "nascosti-orfani") : [];
  const daGuardare = (data?.gruppo ?? []).filter((kit) => !uguali.includes(kit));
  const compagni = uguali.filter(daAggiornare);
  const daFare = data && !data.nonAmmesso && data.confronto ? [data, ...uguali].filter(daAggiornare).map(({ idKit: id, impronta }) => ({ idKit: id, impronta })) : [];

  const aggiorna = async (visto: ConfrontoKit) => {
    try {
      const nuovi = daFare.length > 1 ? await insieme.mutateAsync(daFare) : [await uno.mutateAsync(daFare[0])];
      const riusciti = nuovi.filter(({ esito }) => esito === "aggiornato").length;
      if (riusciti < nuovi.length) notifica.avviso(`Aggiornati ${formatNumero(riusciti)} su ${formatNumero(nuovi.length)} volantini`);
      else notifica.successo("Il sito è aggiornato");
      if (visto.gruppo.length === 0) onChiudi();
      else setEsiti((prima) => [...prima.filter((voce) => !nuovi.some((nuovo) => nuovo.idKit === voce.idKit)), ...nuovi]);
    } catch (errore) {
      notifica.errore("Sito non aggiornato", errore instanceof Error ? errore.message : undefined);
    }
  };

  return (
    <>
      <Dialog.Title onChiudi={onChiudi}>Cosa cambia sul sito</Dialog.Title>
      <div className="space-y-4 p-5">
        {esiti.length > 0 && <Esiti esiti={esiti} className="rounded-control border border-slate-200 px-4 py-3" />}
        {data ? (
          <>
            <p className="font-medium text-slate-800">{data.nome}</p>
            {data.nonAmmesso && <p className="text-sm text-slate-600">{data.nonAmmesso}</p>}
            <ControlliDelKit semaforo={data.semaforo} />
            <RitocchiPersi orfani={data.orfani} />
            {data.confronto && <Differenze confronto={data.confronto} />}
            {compagni.length > 0 && (
              <div className="border-t border-slate-100 pt-3 text-sm text-slate-600">
                <p>Hanno le stesse offerte e si aggiornano insieme a questo:</p>
                <ul className="list-disc pl-5">
                  {compagni.map((kit) => (
                    <li key={kit.idKit}>{kit.nome}</li>
                  ))}
                </ul>
              </div>
            )}
            {daGuardare.length > 0 && (
              <div className="border-t border-slate-100 pt-3 text-sm text-slate-600">
                <p>Sono dello stesso kit maschera, ma vanno guardati a parte:</p>
                <ul className="divide-y divide-slate-100">
                  {daGuardare.map((kit) => (
                    <li key={kit.idKit} className="flex items-center justify-between gap-3 py-2">
                      <span className="min-w-0">{kit.nome}</span>
                      <Button
                        type="button"
                        variant="outline-secondary"
                        size="sm"
                        className="flex-none"
                        disabled={inCorso}
                        aria-label={`Guarda ${kit.nome}`}
                        onClick={() => setIdMostrato(kit.idKit)}
                      >
                        Guarda
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        ) : error ? (
          <PageError compatta titolo="Confronto non caricato" motivo={error.message} onRiprova={() => void refetch()} />
        ) : (
          <div role="status" className="space-y-3">
            <span className="sr-only">Caricamento del confronto...</span>
            <Skeleton className="h-6 w-2/3" />
            <Skeleton className="h-24" />
          </div>
        )}
      </div>
      <Dialog.Footer>
        <Button type="button" variant="outline-secondary" onClick={onChiudi}>
          Chiudi
        </Button>
        {data && daFare.length > 0 && (
          <Button type="button" variant="primary" loading={inCorso} disabled={inCorso || isFetching} onClick={() => void aggiorna(data)}>
            {nomeDelComando(data)}
            {daFare.length > 1 && `: ${formatNumero(daFare.length)} volantini`}
          </Button>
        )}
      </Dialog.Footer>
    </>
  );
}

/** Le differenze fra il sito e i dati di adesso, da guardare prima di portarle sul sito. */
function ConfrontoEdizione({ idKit, aperto, onChiudi }: { idKit: string; aperto: boolean; onChiudi: () => void }) {
  return (
    <Dialog open={aperto} onClose={onChiudi} size="lg">
      <Dialog.Panel>
        <Contenuto idKit={idKit} onChiudi={onChiudi} />
      </Dialog.Panel>
    </Dialog>
  );
}

export default ConfrontoEdizione;
