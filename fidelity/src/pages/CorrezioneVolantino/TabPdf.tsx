import Alert from "@/components/Base/Alert";
import Button from "@/components/Base/Button";
import IconButton from "@/components/Base/IconButton";
import Lucide from "@/components/Base/Lucide";
import Progress from "@/components/Base/Progress";
import SceltaFile from "@/components/Base/SceltaFile";
import Sezione from "@/components/Base/Sezione";
import Spinner from "@/components/Base/Spinner";
import ConfirmDialog from "@/components/ConfirmDialog";
import { useRipristinaPdf, useSostituisciPdf } from "@/query/correzioneVolantino";
import { formatDataOra, formatNumero } from "@/utils/format";
import { useMemo, useState } from "react";
import { byteRicevuti, DIMENSIONE_MASSIMA_PDF, dimensioneLeggibile, durataLeggibile } from "../../../lib/correzioneVolantino/caricamento";
import type { StatoCaricamentoPdf, VolantinoDaCorreggere } from "../../../lib/correzioneVolantino/tipi";
import { boxDelVolantino, nomeBox } from "./box";
import { TENTATIVI_PARTE, type AvanzamentoInvio } from "./caricamentoAParti";
import { PaginaVolantino, type RiquadroDaDisegnare } from "./PaginaVolantino";
import { immagineDellaPagina, pagineDaSfogliare, proporzioneDellaPagina } from "./pagine";
import { useCaricamentoPdf } from "./useCaricamentoPdf";
import { useEsito } from "./useEsito";

const ACCETTA_PDF = ".pdf,application/pdf";
const AIUTO_FILE = `Un file PDF fino a ${dimensioneLeggibile(DIMENSIONE_MASSIMA_PDF)}, anche grande: si manda a parti e si riprende se si interrompe. Il PDF di oggi resta finché non confermi.`;

/** Larghezza in px CSS delle miniature delle pagine. */
const LARGHEZZA_MINIATURA = 120;

const percentuale = (parte: number, totale: number): number => (totale > 0 ? Math.min(100, Math.max(0, (parte / totale) * 100)) : 0);

/**
 * La scheda PDF (spec correzione-volantino): il PDF del volantino con le sue pagine, la sostituzione con
 * un PDF nuovo caricato a parti (si guarda accanto a quello di oggi prima di confermarla) e il ritorno
 * al PDF di prima dell'ultima sostituzione. La scheda resta montata anche quando non si vede, così il
 * caricamento continua cambiando scheda. In sola lettura (volantino non pubblicato) il PDF si guarda
 * soltanto: niente caricamento, sostituzione o ripristino.
 */
export function TabPdf({ idKit, volantino, solaLettura = false }: { idKit: string; volantino: VolantinoDaCorreggere; solaLettura?: boolean }) {
  const esito = useEsito();
  const caricamento = useCaricamentoPdf(idKit);
  const sostituisci = useSostituisciPdf(idKit);
  const ripristina = useRipristinaPdf(idKit);
  const [confermaRipristino, setConfermaRipristino] = useState(false);

  const { pdf, pdfPrecedente } = volantino;
  const stato = caricamento.caricamento;

  const scegli = (file: File[]) => {
    if (file[0]) void caricamento.scegliFile(file[0]);
  };

  const confermaSostituzione = (idCaricamento: string) =>
    sostituisci.mutate(idCaricamento, {
      onSuccess: () => {
        caricamento.chiudi();
        esito.riuscito("PDF sostituito", "Insight e consultazione mostrano le pagine nuove.");
      },
      onError: errore => esito.fallito("PDF non sostituito", errore),
    });

  const ripristinaPdf = () =>
    ripristina.mutate(undefined, {
      onSuccess: () => {
        setConfermaRipristino(false);
        esito.riuscito("PDF precedente ripristinato");
      },
      onError: errore => {
        setConfermaRipristino(false);
        esito.fallito("PDF precedente non ripristinato", errore);
      },
    });

  return (
    <div className="flex flex-col gap-6">
      <Sezione
        compatta
        titolo="PDF del volantino"
        descrizione={pdf ? [pdf.nome ?? "PDF senza nome", pdf.pagine > 0 ? (pdf.pagine === 1 ? "1 pagina" : `${formatNumero(pdf.pagine)} pagine`) : null].filter(Boolean).join(", ") : "Il volantino non ha un PDF."}
      >
        {pdfPrecedente && !solaLettura && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-control border border-slate-200 px-3 py-2 text-sm dark:border-darkmode-400">
            <span className="text-slate-600 dark:text-slate-300">
              Il PDF è stato sostituito da questa pagina il {formatDataOra(pdfPrecedente.sostituitoIl)}. Quello di prima
              {pdfPrecedente.pagine > 0 ? ` (${pdfPrecedente.pagine === 1 ? "1 pagina" : `${formatNumero(pdfPrecedente.pagine)} pagine`})` : ""} si può ancora rimettere.
            </span>
            <Button size="sm" variant="outline-secondary" onClick={() => setConfermaRipristino(true)}>
              <Lucide icon="RotateCcw" aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
              Ripristina il PDF precedente
            </Button>
          </div>
        )}
        {pdf && <MiniaturePdf idOlimpo={pdf.idOlimpo} pagine={pagineDaSfogliare(pdf.pagine, volantino.referenze)} volantino={volantino} />}
      </Sezione>

      {!solaLettura && (
        <Sezione compatta titolo={pdf ? "Sostituisci il PDF" : "Carica il PDF"}>
          <div className="flex flex-col gap-4">
            {caricamento.errore && (
              <Alert variant="soft-danger" icona="TriangleAlert" className="px-3 py-2 text-sm">
                {caricamento.errore}
              </Alert>
            )}

            {caricamento.invio ? (
              <InvioInCorso
                nomeFile={stato?.nomeFile ?? "PDF"}
                invio={caricamento.invio}
                occupato={caricamento.occupato}
                onPausa={caricamento.pausa}
                onRiprendi={caricamento.riprendi}
                onAnnulla={() => void caricamento.annulla()}
              />
            ) : caricamento.occupato ? (
              <div className="flex items-center gap-2 text-sm text-slate-500">
                <Spinner size="sm" etichetta="Preparazione del caricamento" />
                Un momento...
              </div>
            ) : stato?.fase === "caricamento" ? (
              <CaricamentoAMeta stato={stato} onScelta={scegli} onAnnulla={() => void caricamento.annulla()} />
            ) : stato?.fase === "invio" ? (
              <InvioAOlimpo stato={stato} />
            ) : stato?.fase === "errore" ? (
              <div className="flex flex-col gap-3">
                <Alert variant="soft-danger" icona="TriangleAlert" className="px-3 py-2 text-sm">
                  Il PDF {stato.nomeFile} non è stato preparato{stato.errore ? `: ${stato.errore}` : "."}
                </Alert>
                <div className="flex justify-end">
                  <Button size="sm" variant="outline-secondary" onClick={() => void caricamento.annulla()}>
                    Scarta il caricamento
                  </Button>
                </div>
              </div>
            ) : stato?.fase === "pronto" && stato.nuovoPdf ? (
              <ConfrontoPdf
                volantino={volantino}
                stato={stato}
                nuovoPdf={stato.nuovoPdf}
                confermaInCorso={sostituisci.isPending}
                onConferma={() => confermaSostituzione(stato.id)}
                onScarta={() => void caricamento.annulla()}
              />
            ) : (
              <SceltaFile
                etichetta={pdf ? "Sostituisci il PDF" : "Carica il PDF"}
                icona="Upload"
                accept={ACCETTA_PDF}
                variant="outline-secondary"
                size="sm"
                aiuto={AIUTO_FILE}
                onScelta={scegli}
              />
            )}
          </div>
        </Sezione>
      )}

      <ConfirmDialog
        open={confermaRipristino}
        title="Ripristina il PDF precedente"
        subtitle="Torna il PDF di prima della sostituzione"
        description="Il volantino torna al PDF che aveva prima dell'ultima sostituzione fatta da questa pagina. Box e righe dei punti vendita non cambiano."
        confirmLabel="Ripristina il PDF"
        confirmVariant="primary"
        loading={ripristina.isPending}
        onClose={() => {
          if (!ripristina.isPending) setConfermaRipristino(false);
        }}
        onConfirm={ripristinaPdf}
      />
    </div>
  );
}

function MiniaturePdf({ idOlimpo, pagine, volantino }: { idOlimpo: string; pagine: number; volantino: VolantinoDaCorreggere }) {
  return (
    <ul className="flex flex-wrap gap-3" aria-label="Pagine del PDF">
      {Array.from({ length: pagine }, (_, posto) => {
        const numero = posto + 1;
        const proporzione = proporzioneDellaPagina(volantino.referenze, numero);
        const url = immagineDellaPagina({ idOlimpo, pagine }, numero, { larghezza: LARGHEZZA_MINIATURA * 2, altezza: (LARGHEZZA_MINIATURA * 2) / proporzione });
        return (
          <li key={numero} className="flex flex-col items-center gap-1" style={{ width: LARGHEZZA_MINIATURA }}>
            <div className="w-full overflow-hidden rounded-sm border border-slate-200 bg-slate-100 dark:border-darkmode-400" style={{ aspectRatio: String(proporzione) }}>
              {url && <img src={url} alt={`Pagina ${numero}`} loading="lazy" className="h-full w-full object-contain" />}
            </div>
            <span className="text-2xs tabular-nums text-slate-500">{numero}</span>
          </li>
        );
      })}
    </ul>
  );
}

interface InvioInCorsoProps {
  nomeFile: string;
  invio: AvanzamentoInvio;
  occupato: boolean;
  onPausa: () => void;
  onRiprendi: () => void;
  onAnnulla: () => void;
}

/** Le parti partono dal browser: avanzamento, velocità, tempo che manca e i comandi. */
function InvioInCorso({ nomeFile, invio, occupato, onPausa, onRiprendi, onAnnulla }: InvioInCorsoProps) {
  const dettagli = [
    `${dimensioneLeggibile(invio.byteInviati)} di ${dimensioneLeggibile(invio.dimensione)}`,
    invio.fase === "invio" && invio.byteAlSecondo ? `${dimensioneLeggibile(invio.byteAlSecondo)}/s` : null,
    invio.fase === "invio" && invio.secondiRestanti !== null ? `mancano ${durataLeggibile(invio.secondiRestanti)}` : null,
  ].filter(Boolean);
  const stato =
    invio.fase === "pausa"
      ? "In pausa"
      : invio.fase === "errore"
        ? "Invio fermo"
        : invio.fase === "completato"
          ? "Parti arrivate, preparazione del PDF..."
          : invio.parte !== null
            ? `Parte ${formatNumero(invio.parte + 1)} di ${formatNumero(invio.parti)}`
            : "In partenza";
  return (
    <div className="flex flex-col gap-3" aria-live="polite">
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
        <span className="min-w-0 truncate font-medium text-slate-700 dark:text-slate-200">{nomeFile}</span>
        <span className="tabular-nums text-slate-500">{formatNumero(Math.floor(invio.percentuale))}%</span>
      </div>
      <Progress
        progress={invio.percentuale}
        showText={false}
        role="progressbar"
        aria-label={`Caricamento di ${nomeFile}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.floor(invio.percentuale)}
      />
      <div className="flex flex-wrap justify-between gap-2 text-xs text-slate-500">
        <span>{stato}</span>
        <span className="tabular-nums">{dettagli.join(", ")}</span>
      </div>
      {invio.fase === "invio" && invio.tentativo > 0 && (
        <p className="text-xs text-amber-700">
          Nuovo tentativo {invio.tentativo} di {TENTATIVI_PARTE}
          {invio.errore ? ` (${invio.errore})` : ""}
        </p>
      )}
      {invio.fase === "errore" && (
        <Alert variant="soft-danger" icona="TriangleAlert" className="px-3 py-2 text-sm">
          L'invio si è fermato dopo {TENTATIVI_PARTE} tentativi{invio.errore ? `: ${invio.errore}` : "."} Le parti arrivate restano: riprova da dove si era fermato.
        </Alert>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button size="sm" variant="outline-secondary" disabled={occupato || invio.fase === "completato"} onClick={onAnnulla}>
          <Lucide icon="X" aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
          Annulla il caricamento
        </Button>
        {invio.fase === "invio" && (
          <Button size="sm" variant="outline-secondary" onClick={onPausa}>
            <Lucide icon="Pause" aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
            Pausa
          </Button>
        )}
        {(invio.fase === "pausa" || invio.fase === "pronto") && (
          <Button size="sm" variant="primary" onClick={onRiprendi}>
            <Lucide icon="Play" aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
            Riprendi
          </Button>
        )}
        {invio.fase === "errore" && (
          <Button size="sm" variant="primary" onClick={onRiprendi}>
            <Lucide icon="RotateCcw" aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
            Riprova
          </Button>
        )}
      </div>
    </div>
  );
}

/** Un caricamento rimasto a metà (la pagina è stata chiusa o ricaricata): si riprende scegliendo lo stesso file. */
function CaricamentoAMeta({ stato, onScelta, onAnnulla }: { stato: StatoCaricamentoPdf; onScelta: (file: File[]) => void; onAnnulla: () => void }) {
  const arrivati = byteRicevuti(stato.ricevute, stato.dimensione, stato.dimensioneParte);
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-slate-600 dark:text-slate-300">
        Il caricamento di <strong>{stato.nomeFile}</strong> è rimasto a metà: arrivati {dimensioneLeggibile(arrivati)} di {dimensioneLeggibile(stato.dimensione)}. Scegli di
        nuovo lo stesso file per riprenderlo da lì, o un altro file per ricominciare.
      </p>
      <Progress progress={percentuale(arrivati, stato.dimensione)} showText={false} aria-hidden="true" />
      <div className="flex flex-wrap items-start justify-end gap-2">
        <Button size="sm" variant="outline-secondary" onClick={onAnnulla}>
          Annulla il caricamento
        </Button>
        <SceltaFile etichetta="Scegli il file" icona="Upload" accept={ACCETTA_PDF} variant="primary" size="sm" onScelta={onScelta} />
      </div>
    </div>
  );
}

/** Tutte le parti sono arrivate: il server manda il file a Olimpo, che ne prepara le pagine. */
function InvioAOlimpo({ stato }: { stato: StatoCaricamentoPdf }) {
  const valore = percentuale(stato.inviati, stato.dimensione);
  return (
    <div className="flex flex-col gap-2" aria-live="polite">
      <div className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
        <Spinner size="sm" etichetta="Invio a Olimpo" />
        {stato.inviati < stato.dimensione ? `Il PDF ${stato.nomeFile} va a Olimpo...` : `Olimpo prepara le pagine di ${stato.nomeFile}...`}
      </div>
      <Progress
        progress={valore}
        showText={false}
        role="progressbar"
        aria-label="Invio a Olimpo"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.floor(valore)}
      />
      <p className="text-xs tabular-nums text-slate-500">
        {dimensioneLeggibile(stato.inviati)} di {dimensioneLeggibile(stato.dimensione)}. Si può lasciare la pagina: il PDF pronto si ritrova qui.
      </p>
    </div>
  );
}

interface ConfrontoPdfProps {
  volantino: VolantinoDaCorreggere;
  stato: StatoCaricamentoPdf;
  nuovoPdf: NonNullable<StatoCaricamentoPdf["nuovoPdf"]>;
  confermaInCorso: boolean;
  onConferma: () => void;
  onScarta: () => void;
}

/** Il PDF nuovo è pronto: le sue pagine accanto a quelle di oggi, con i box di oggi sopra, prima di confermare. */
function ConfrontoPdf({ volantino, stato, nuovoPdf, confermaInCorso, onConferma, onScarta }: ConfrontoPdfProps) {
  const [pagina, setPagina] = useState(1);
  const [conferma, setConferma] = useState(false);
  const box = useMemo(() => boxDelVolantino(volantino.referenze), [volantino.referenze]);

  const pagineOggi = volantino.pdf?.pagine ?? 0;
  const totale = Math.max(pagineDaSfogliare(volantino.pagine, volantino.referenze), nuovoPdf.pagine);
  const paginaCorrente = Math.min(Math.max(1, pagina), totale);
  const proporzione = proporzioneDellaPagina(volantino.referenze, paginaCorrente);
  const riquadri: RiquadroDaDisegnare[] = box.flatMap(voce =>
    voce.pagina === paginaCorrente && voce.riquadro ? [{ chiave: voce.chiave, nome: nomeBox(voce), riquadro: voce.riquadro }] : []
  );
  const boxOltre = nuovoPdf.pagine > 0 ? box.filter(voce => voce.pagina !== null && voce.pagina > nuovoPdf.pagine).length : 0;
  const pagineDiverse = pagineOggi > 0 && nuovoPdf.pagine > 0 && pagineOggi !== nuovoPdf.pagine;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-slate-600 dark:text-slate-300">
        Il PDF <strong>{stato.nomeFile}</strong> è pronto{nuovoPdf.pagine > 0 ? `, ${nuovoPdf.pagine === 1 ? "1 pagina" : `${formatNumero(nuovoPdf.pagine)} pagine`}` : ""}. Controlla le
        pagine accanto a quelle di oggi, con i box di oggi sopra, poi conferma la sostituzione.
      </p>
      {nuovoPdf.stessoDelVolantino && (
        <Alert variant="soft-secondary" icona="Info" className="px-3 py-2 text-sm">
          È lo stesso file del PDF di oggi: la sostituzione non cambia le pagine.
        </Alert>
      )}
      {(pagineDiverse || boxOltre > 0) && (
        <Alert variant="soft-warning" icona="TriangleAlert" className="px-3 py-2 text-sm">
          {pagineDiverse && `Il PDF nuovo ha ${formatNumero(nuovoPdf.pagine)} pagine, quello di oggi ${formatNumero(pagineOggi)}.`}
          {boxOltre > 0 && ` ${boxOltre === 1 ? "1 box sta" : `${formatNumero(boxOltre)} box stanno`} in pagine che il PDF nuovo non ha: resterebbero senza immagine.`}
        </Alert>
      )}

      <div className="flex items-center gap-1">
        <IconButton icona="ChevronLeft" etichetta="Pagina precedente" variante="outline" disabled={paginaCorrente <= 1} onClick={() => setPagina(paginaCorrente - 1)} />
        <span className="px-2 text-sm tabular-nums text-slate-600 dark:text-slate-300">
          Pagina {paginaCorrente} di {totale}
        </span>
        <IconButton icona="ChevronRight" etichetta="Pagina successiva" variante="outline" disabled={paginaCorrente >= totale} onClick={() => setPagina(paginaCorrente + 1)} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <figure className="flex min-w-0 flex-col gap-2">
          <figcaption className="text-xs font-medium text-slate-500">Oggi</figcaption>
          <PaginaVolantino
            numero={paginaCorrente}
            proporzione={proporzione}
            immagine={immagineDellaPagina(volantino.pdf, paginaCorrente)}
            box={[]}
            altezzaMassima="60vh"
            etichetta={`Pagina ${paginaCorrente} del PDF di oggi`}
          />
        </figure>
        <figure className="flex min-w-0 flex-col gap-2">
          <figcaption className="text-xs font-medium text-slate-500">Nuovo, con i box di oggi</figcaption>
          <PaginaVolantino
            numero={paginaCorrente}
            proporzione={proporzione}
            immagine={immagineDellaPagina({ idOlimpo: nuovoPdf.idOlimpo, pagine: nuovoPdf.pagine }, paginaCorrente)}
            immagineIntera
            box={riquadri}
            altezzaMassima="60vh"
            etichetta={`Pagina ${paginaCorrente} del PDF nuovo`}
          />
        </figure>
      </div>

      <div className="flex flex-wrap justify-end gap-2">
        <Button size="sm" variant="outline-secondary" disabled={confermaInCorso} onClick={onScarta}>
          Scarta il PDF nuovo
        </Button>
        <Button size="sm" variant="primary" disabled={confermaInCorso} onClick={() => setConferma(true)}>
          <Lucide icon="Check" aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
          Conferma la sostituzione
        </Button>
      </div>

      <ConfirmDialog
        open={conferma}
        title="Sostituisci il PDF"
        subtitle="Si torna indietro con Ripristina il PDF precedente"
        description="Il volantino userà il PDF nuovo: insight e consultazione mostrano le sue pagine. Box e righe dei punti vendita non cambiano."
        confirmLabel="Sostituisci il PDF"
        confirmVariant="primary"
        loading={confermaInCorso}
        onClose={() => {
          if (!confermaInCorso) setConferma(false);
        }}
        onConfirm={() => {
          setConferma(false);
          onConferma();
        }}
      />
    </div>
  );
}
