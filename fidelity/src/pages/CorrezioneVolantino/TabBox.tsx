import Button from "@/components/Base/Button";
import { FormInput, FormSelect } from "@/components/Base/Form";
import IconButton from "@/components/Base/IconButton";
import Lucide from "@/components/Base/Lucide";
import Sezione from "@/components/Base/Sezione";
import ConfirmDialog from "@/components/ConfirmDialog";
import { eConflitto, useEliminaBox, useNuovoBox, useSalvaGeometria } from "@/query/correzioneVolantino";
import { formatNumero } from "@/utils/format";
import { useMemo, useState } from "react";
import type { ReferenzaDaCorreggere, RiquadroPagina, VolantinoDaCorreggere } from "../../../lib/correzioneVolantino/tipi";
import { boxDelVolantino, boxSenzaPosizione, chiaveBox, eliminazioneDelBox, nomeBox, nomeRiga, type BoxDaCorreggere, type EliminazioneBox } from "./box";
import { EditorCampi } from "./EditorCampi";
import { RIQUADRO_PREDEFINITO, stessoRiquadro } from "./editorRiquadro";
import { PaginaVolantino, type RiquadroDaDisegnare } from "./PaginaVolantino";
import { immagineDellaPagina, kitSenzaMisure, pagineDaSfogliare, proporzioneDellaPagina } from "./pagine";
import { PosizioneBox } from "./PosizioneBox";
import { PuntoDaSalvare } from "./PuntoDaSalvare";
import { useEsito } from "./useEsito";

/** Una posizione spostata e non ancora salvata; la pagina serve per i box che non l'hanno. */
interface BozzaPosizione {
  pagina: number;
  riquadro: RiquadroPagina;
}

const CHIAVE_NUOVO = "nuovo-box";

/** La pagina sta intera nella finestra, sotto la barra in alto e gli strumenti della pagina. */
const ALTEZZA_PAGINA = "calc(100vh - 16rem)";

const nessunaAzione = () => undefined;

/**
 * La scheda Box (spec correzione-volantino): la pagina del volantino con i box, per spostarli,
 * ridimensionarli, disegnarne di nuovi ed eliminarli, e accanto il box scelto con la posizione e i
 * campi delle sue righe. Le posizioni spostate restano in bozza finché non si salvano, anche
 * cambiando box o pagina. In sola lettura (volantino non pubblicato) i box si scelgono e si
 * guardano, ma non si spostano, non si disegnano e non si eliminano.
 */
export function TabBox({ idKit, volantino, solaLettura = false }: { idKit: string; volantino: VolantinoDaCorreggere; solaLettura?: boolean }) {
  const esito = useEsito();
  const salvaGeometria = useSalvaGeometria(idKit);
  const nuovoBox = useNuovoBox(idKit);
  const eliminaBox = useEliminaBox(idKit);

  const box = useMemo(() => boxDelVolantino(volantino.referenze), [volantino.referenze]);
  const totale = pagineDaSfogliare(volantino.pagine, volantino.referenze);
  const senzaMisure = kitSenzaMisure(volantino.referenze);

  const [pagina, setPagina] = useState(1);
  const [scelto, setScelto] = useState<string | null>(null);
  const [rigaScelta, setRigaScelta] = useState<Record<string, string>>({});
  const [bozze, setBozze] = useState<Record<string, BozzaPosizione>>({});
  const [disegno, setDisegno] = useState(false);
  const [nuovo, setNuovo] = useState<{ pagina: number; riquadro: RiquadroPagina } | null>(null);
  const [codiceNuovo, setCodiceNuovo] = useState("");
  const [daEliminare, setDaEliminare] = useState<{ chiave: string; eliminazione: EliminazioneBox } | null>(null);
  // Proporzioni delle immagini delle pagine: in un kit senza misure sono quelle delle pagine
  const [misurate, setMisurate] = useState<Record<number, number>>({});

  const paginaCorrente = Math.min(Math.max(1, pagina), totale);
  const proporzione = proporzioneDellaPagina(volantino.referenze, paginaCorrente, misurate[paginaCorrente]);
  const boxScelto = scelto ? (box.find(voce => voce.chiave === scelto) ?? null) : null;

  const posizioneDi = (voce: BoxDaCorreggere): BozzaPosizione | null => {
    const bozza = bozze[voce.chiave];
    if (bozza) return bozza;
    return voce.pagina !== null && voce.riquadro ? { pagina: voce.pagina, riquadro: voce.riquadro } : null;
  };

  const riquadri: RiquadroDaDisegnare[] = box.flatMap(voce => {
    const posizione = posizioneDi(voce);
    if (!posizione || posizione.pagina !== paginaCorrente) return [];
    return [{ chiave: voce.chiave, nome: nomeBox(voce), riquadro: posizione.riquadro, modificato: Boolean(bozze[voce.chiave]) }];
  });
  if (nuovo && nuovo.pagina === paginaCorrente) riquadri.push({ chiave: CHIAVE_NUOVO, nome: "Box nuovo", riquadro: nuovo.riquadro, modificato: true });
  const perPagina = useMemo(() => {
    const conteggi = new Map<number, number>();
    for (const voce of box) if (voce.pagina !== null && voce.riquadro) conteggi.set(voce.pagina, (conteggi.get(voce.pagina) ?? 0) + 1);
    return conteggi;
  }, [box]);
  const senzaPosizione = boxSenzaPosizione(box);
  const bozzeAperte = Object.keys(bozze).length;

  const vaiAllaPagina = (numero: number) => setPagina(Math.min(Math.max(1, numero), totale));

  const scegli = (chiave: string) => {
    if (chiave === CHIAVE_NUOVO) return;
    setScelto(chiave);
  };

  const scegliDalPannello = (voce: BoxDaCorreggere) => {
    setScelto(voce.chiave);
    const posizione = posizioneDi(voce);
    if (posizione) vaiAllaPagina(posizione.pagina);
  };

  const cambiaRiquadro = (chiave: string, riquadro: RiquadroPagina) => {
    if (chiave === CHIAVE_NUOVO) {
      setNuovo(attuale => (attuale ? { ...attuale, riquadro } : attuale));
      return;
    }
    const voce = box.find(altro => altro.chiave === chiave);
    if (!voce) return;
    const paginaBox = bozze[chiave]?.pagina ?? voce.pagina ?? paginaCorrente;
    setBozze(attuali => {
      const resto = { ...attuali };
      // Tornato dov'era, il box non ha più niente da salvare
      if (voce.riquadro && voce.pagina === paginaBox && stessoRiquadro(voce.riquadro, riquadro)) delete resto[chiave];
      else resto[chiave] = { pagina: paginaBox, riquadro };
      return resto;
    });
  };

  const togliBozza = (chiave: string) =>
    setBozze(attuali => {
      const resto = { ...attuali };
      delete resto[chiave];
      return resto;
    });

  const salvaPosizione = (voce: BoxDaCorreggere) => {
    const bozza = bozze[voce.chiave];
    if (!bozza) return;
    salvaGeometria.mutate(
      {
        idRiga: voce.riga.id,
        versione: voce.riga.versione,
        riquadro: bozza.riquadro,
        // Solo un box senza pagina dice dove metterlo
        ...(voce.pagina === null ? { pagina: bozza.pagina } : {}),
      },
      {
        onSuccess: righe => {
          togliBozza(voce.chiave);
          // La chiave del box cambia se il box ha avuto la pagina
          if (righe[0]) setScelto(chiaveBox(righe[0]));
          esito.riuscito("Posizione salvata");
        },
        onError: errore => {
          // Dati cambiati nel frattempo: la bozza era su una posizione che non c'è più
          if (eConflitto(errore)) togliBozza(voce.chiave);
          esito.fallito("Posizione non salvata", errore);
        },
      }
    );
  };

  const confermaNuovo = () => {
    if (!nuovo) return;
    const codice = codiceNuovo.trim();
    const misurata = misurate[nuovo.pagina];
    nuovoBox.mutate(
      {
        pagina: nuovo.pagina,
        riquadro: nuovo.riquadro,
        ...(codice ? { codiceBox: codice } : {}),
        ...(senzaMisure && misurata ? { proporzionePagina: misurata } : {}),
      },
      {
        onSuccess: riga => {
          setNuovo(null);
          setCodiceNuovo("");
          setDisegno(false);
          setScelto(chiaveBox(riga));
          esito.riuscito("Box aggiunto");
        },
        onError: errore => esito.fallito("Box non aggiunto", errore),
      }
    );
  };

  const chiediEliminazione = (voce: BoxDaCorreggere, riga: ReferenzaDaCorreggere, soloRiga: boolean) =>
    setDaEliminare({ chiave: voce.chiave, eliminazione: eliminazioneDelBox(voce, riga, soloRiga) });

  const confermaEliminazione = () => {
    if (!daEliminare) return;
    const { chiave, eliminazione } = daEliminare;
    // La versione è quella della riga passata: se nel frattempo è cambiata, 409
    eliminaBox.mutate(
      { idRiga: eliminazione.riga.id, versione: eliminazione.riga.versione, soloRiga: eliminazione.soloRiga },
      {
        onSuccess: risposta => {
          setDaEliminare(null);
          if (eliminazione.soloRiga) {
            // Il box resta: si torna alla sua prima riga
            setRigaScelta(attuali => {
              const resto = { ...attuali };
              delete resto[chiave];
              return resto;
            });
            esito.riuscito("Referenza eliminata");
            return;
          }
          togliBozza(chiave);
          if (scelto === chiave) setScelto(null);
          esito.riuscito("Box eliminato", risposta.eliminate === 1 ? "1 riga tolta" : `${formatNumero(risposta.eliminate)} righe tolte`);
        },
        onError: errore => {
          setDaEliminare(null);
          esito.fallito(eliminazione.soloRiga ? "Referenza non eliminata" : "Box non eliminato", errore);
        },
      }
    );
  };

  const opzioniPagine = Array.from({ length: totale }, (_, posto) => posto + 1);

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_28rem]">
      {/* La pagina resta in vista mentre il pannello del box scorre */}
      <Sezione compatta className="min-w-0 xl:sticky xl:top-24 xl:self-start">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1">
            <IconButton icona="ChevronLeft" etichetta="Pagina precedente" variante="outline" disabled={paginaCorrente <= 1} onClick={() => vaiAllaPagina(paginaCorrente - 1)} />
            <FormSelect
              formSelectSize="sm"
              aria-label="Pagina"
              className="w-auto"
              value={paginaCorrente}
              onChange={evento => vaiAllaPagina(Number(evento.target.value))}
            >
              {opzioniPagine.map(numero => (
                <option key={numero} value={numero}>
                  Pagina {numero} di {totale}
                  {perPagina.get(numero) ? `, ${perPagina.get(numero)} box` : ""}
                </option>
              ))}
            </FormSelect>
            <IconButton icona="ChevronRight" etichetta="Pagina successiva" variante="outline" disabled={paginaCorrente >= totale} onClick={() => vaiAllaPagina(paginaCorrente + 1)} />
          </div>
          {!solaLettura && (
            <div className="flex flex-wrap items-center gap-2">
              {bozzeAperte > 0 && (
                <span className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <PuntoDaSalvare etichetta="" />
                  {bozzeAperte === 1 ? "1 posizione da salvare" : `${bozzeAperte} posizioni da salvare`}
                </span>
              )}
              <Button
                size="sm"
                variant={disegno ? "primary" : "outline-secondary"}
                aria-pressed={disegno}
                onClick={() => {
                  setDisegno(attuale => !attuale);
                  setNuovo(null);
                }}
              >
                <Lucide icon="SquareDashed" aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
                Disegna un box
              </Button>
            </div>
          )}
        </div>
        {disegno && !nuovo && <p className="mb-3 text-xs text-slate-500">Trascina sulla pagina per disegnare il box nuovo.</p>}
        {!volantino.pdf && <p className="mb-3 text-xs text-slate-500">Il volantino non ha il PDF: le pagine sono bianche, con i box al loro posto.</p>}
        <PaginaVolantino
          numero={paginaCorrente}
          proporzione={proporzione}
          immagine={immagineDellaPagina(volantino.pdf, paginaCorrente)}
          immagineIntera={senzaMisure}
          altezzaMassima={ALTEZZA_PAGINA}
          box={riquadri}
          selezionato={scelto}
          onProporzioneImmagine={valore => setMisurate(attuali => (attuali[paginaCorrente] === valore ? attuali : { ...attuali, [paginaCorrente]: valore }))}
          modifica={
            solaLettura
              ? { onSeleziona: scegli, onRiquadro: nessunaAzione, disegno: false, onDisegnato: nessunaAzione, bloccata: true }
              : {
                  onSeleziona: scegli,
                  onRiquadro: cambiaRiquadro,
                  disegno,
                  onDisegnato: riquadro => setNuovo({ pagina: paginaCorrente, riquadro }),
                }
          }
        />
      </Sezione>

      <div className="flex min-w-0 flex-col gap-4">
        {nuovo && !solaLettura && (
          <Sezione compatta titolo={`Box nuovo a pagina ${nuovo.pagina}`}>
            <div className="flex flex-col gap-3">
              <label className="flex flex-col gap-1 text-xs text-slate-500">
                Codice del box (facoltativo)
                <FormInput formInputSize="sm" value={codiceNuovo} onChange={evento => setCodiceNuovo(evento.target.value)} />
              </label>
              <p className="text-xs text-slate-500">Il box nasce vuoto: dopo averlo aggiunto ne scrivi i campi.</p>
              <div className="flex justify-end gap-2">
                <Button size="sm" variant="outline-secondary" disabled={nuovoBox.isPending} onClick={() => setNuovo(null)}>
                  Annulla
                </Button>
                <Button size="sm" variant="primary" loading={nuovoBox.isPending} disabled={nuovoBox.isPending} onClick={confermaNuovo}>
                  <Lucide icon="Plus" aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
                  Aggiungi il box
                </Button>
              </div>
            </div>
          </Sezione>
        )}

        {boxScelto ? (
          <PannelloBox
            key={boxScelto.chiave}
            idKit={idKit}
            voce={boxScelto}
            bozza={bozze[boxScelto.chiave] ?? null}
            paginaCorrente={paginaCorrente}
            idRiga={rigaScelta[boxScelto.chiave] ?? boxScelto.righe[0].id}
            salvataggio={salvaGeometria.isPending}
            solaLettura={solaLettura}
            onRiga={idRiga => setRigaScelta(attuali => ({ ...attuali, [boxScelto.chiave]: idRiga }))}
            onChiudi={() => setScelto(null)}
            onRiquadro={riquadro => cambiaRiquadro(boxScelto.chiave, riquadro)}
            onPosiziona={() => {
              const paginaBox = boxScelto.pagina ?? paginaCorrente;
              setBozze(attuali => ({ ...attuali, [boxScelto.chiave]: { pagina: paginaBox, riquadro: RIQUADRO_PREDEFINITO } }));
              vaiAllaPagina(paginaBox);
            }}
            onSalva={() => salvaPosizione(boxScelto)}
            onAnnulla={() => togliBozza(boxScelto.chiave)}
            onElimina={(riga, soloRiga) => chiediEliminazione(boxScelto, riga, soloRiga)}
          />
        ) : (
          <Sezione
            compatta
            titolo="Box"
            descrizione={
              solaLettura ? "Scegli un box sulla pagina per vederne la posizione e i campi." : "Scegli un box sulla pagina per correggerne la posizione e i campi, o disegnane uno nuovo."
            }
          >
            <ElencoBox
              titolo={`Pagina ${paginaCorrente}`}
              box={box.filter(voce => posizioneDi(voce)?.pagina === paginaCorrente)}
              daSalvare={bozze}
              vuoto="Nessun box in questa pagina"
              onScegli={scegliDalPannello}
            />
            {senzaPosizione.length > 0 && (
              <div className="mt-4">
                <ElencoBox titolo="Senza posizione" box={senzaPosizione} daSalvare={bozze} vuoto="" onScegli={scegliDalPannello} />
              </div>
            )}
          </Sezione>
        )}
      </div>

      <ConfirmDialog
        open={daEliminare !== null}
        title={daEliminare?.eliminazione.soloRiga ? "Elimina la referenza" : "Elimina il box"}
        description={daEliminare && <DettaglioEliminazione eliminazione={daEliminare.eliminazione} />}
        confirmLabel={daEliminare?.eliminazione.soloRiga ? "Elimina la referenza" : "Elimina il box"}
        loading={eliminaBox.isPending}
        onClose={() => {
          if (!eliminaBox.isPending) setDaEliminare(null);
        }}
        onConfirm={confermaEliminazione}
      />
    </div>
  );
}

/** Cosa si toglie: pagina, codice del box e i prodotti, prima di confermare. */
function DettaglioEliminazione({ eliminazione }: { eliminazione: EliminazioneBox }) {
  const { soloRiga, pagina, codiceBox, prodotti, restano } = eliminazione;
  return (
    <div className="flex flex-col gap-3">
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
        <dt className="text-slate-500">Pagina</dt>
        <dd>{pagina ?? "senza pagina"}</dd>
        <dt className="text-slate-500">Codice del box</dt>
        <dd className="[overflow-wrap:anywhere]">{codiceBox || "senza codice"}</dd>
      </dl>
      <div>
        <p>{prodotti.length === 1 ? "Si toglie questo prodotto:" : `Si tolgono questi ${formatNumero(prodotti.length)} prodotti:`}</p>
        <ul className="mt-1 list-disc pl-5" aria-label="Prodotti che si tolgono">
          {prodotti.map((prodotto, posto) => (
            <li key={posto} className="[overflow-wrap:anywhere]">
              {prodotto}
            </li>
          ))}
        </ul>
      </div>
      <p>
        {soloRiga
          ? `Il box resta con ${restano === 1 ? "l'altra riga" : `le altre ${formatNumero(restano)} righe`}.`
          : "Il box si toglie dal volantino con tutte le sue righe. Gli altri box non cambiano."}
      </p>
      <p className="font-medium">L'eliminazione non si può annullare da questa pagina.</p>
    </div>
  );
}

function ElencoBox({
  titolo,
  box,
  daSalvare,
  vuoto,
  onScegli,
}: {
  titolo: string;
  box: BoxDaCorreggere[];
  /** I box con una posizione spostata e non salvata. */
  daSalvare: Readonly<Record<string, unknown>>;
  vuoto: string;
  onScegli: (voce: BoxDaCorreggere) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <h3 className="text-xs font-medium text-slate-500">{titolo}</h3>
      {box.length === 0 ? (
        <p className="text-xs text-slate-500">{vuoto}</p>
      ) : (
        <ul className="flex max-h-96 flex-col gap-1 overflow-y-auto" aria-label={`Box: ${titolo}`}>
          {box.map(voce => (
            <li key={voce.chiave}>
              <Button size="sm" variant="link" className="w-full justify-start text-left" onClick={() => onScegli(voce)}>
                <span className="min-w-0 flex-1 truncate">{nomeBox(voce)}</span>
                {daSalvare[voce.chiave] !== undefined && <PuntoDaSalvare etichetta="posizione da salvare" className="ml-2" />}
                {voce.codiceBox && <span className="ml-2 flex-none font-mono text-2xs text-slate-500">{voce.codiceBox}</span>}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

interface PannelloBoxProps {
  idKit: string;
  voce: BoxDaCorreggere;
  bozza: BozzaPosizione | null;
  paginaCorrente: number;
  idRiga: string;
  salvataggio: boolean;
  solaLettura: boolean;
  onRiga: (idRiga: string) => void;
  onChiudi: () => void;
  onRiquadro: (riquadro: RiquadroPagina) => void;
  onPosiziona: () => void;
  onSalva: () => void;
  onAnnulla: () => void;
  /** Elimina il box intero, o con soloRiga la sola referenza della riga scelta. */
  onElimina: (riga: ReferenzaDaCorreggere, soloRiga: boolean) => void;
}

function PannelloBox({
  idKit,
  voce,
  bozza,
  paginaCorrente,
  idRiga,
  salvataggio,
  solaLettura,
  onRiga,
  onChiudi,
  onRiquadro,
  onPosiziona,
  onSalva,
  onAnnulla,
  onElimina,
}: PannelloBoxProps) {
  const riga = voce.righe.find(altra => altra.id === idRiga) ?? voce.righe[0];
  const riquadro = bozza?.riquadro ?? voce.riquadro;
  const paginaBox = bozza?.pagina ?? voce.pagina;
  const dettagli = [voce.codiceBox ? `Codice ${voce.codiceBox}` : null, paginaBox !== null ? `pagina ${paginaBox}` : "senza pagina", voce.righe.length === 1 ? "1 riga" : `${formatNumero(voce.righe.length)} righe`]
    .filter(Boolean)
    .join(", ");

  const posizione = (
    <Sezione
      compatta
      titolo={
        <span className="flex items-center gap-2">
          Posizione
          {bozza && <PuntoDaSalvare etichetta="spostata, da salvare" />}
        </span>
      }
      descrizione={paginaBox !== null && paginaBox !== paginaCorrente ? `Il box è a pagina ${paginaBox}` : undefined}
    >
      {riquadro ? (
        <PosizioneBox
          riquadro={riquadro}
          modificata={bozza !== null}
          salvataggio={salvataggio}
          solaLettura={solaLettura}
          onCambia={onRiquadro}
          onSalva={onSalva}
          onAnnulla={onAnnulla}
        />
      ) : (
        <div className="flex flex-col items-start gap-2 text-sm text-slate-600 dark:text-slate-300">
          <p>Il box non ha una posizione nella pagina.</p>
          {!solaLettura && (
            <Button size="sm" variant="outline-secondary" onClick={onPosiziona}>
              {voce.pagina !== null ? `Mettilo a pagina ${voce.pagina}` : `Mettilo a pagina ${paginaCorrente}`}
            </Button>
          )}
        </div>
      )}
    </Sezione>
  );

  // La riga scelta governa i campi e l'eliminazione della sola referenza
  const sceltaRiga =
    voce.righe.length > 1 ? (
      <label className="flex flex-col gap-1 text-xs text-slate-500">
        Riga del box
        <FormSelect formSelectSize="sm" value={riga.id} onChange={evento => onRiga(evento.target.value)}>
          {voce.righe.map((altra, posto) => (
            <option key={altra.id} value={altra.id}>
              {nomeRiga(altra, posto)}
            </option>
          ))}
        </FormSelect>
      </label>
    ) : undefined;

  // Le eliminazioni stanno in fondo, lontane dai salvataggi
  const eliminazioni = solaLettura ? undefined : (
    <div className="flex flex-wrap justify-end gap-2">
      {voce.righe.length > 1 && (
        <Button size="sm" variant="outline-danger" onClick={() => onElimina(riga, true)}>
          <Lucide icon="Trash2" aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
          Elimina questa referenza
        </Button>
      )}
      <Button size="sm" variant="outline-danger" onClick={() => onElimina(riga, false)}>
        <Lucide icon="Trash2" aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
        Elimina il box
      </Button>
    </div>
  );

  return (
    <EditorCampi
      key={riga.id}
      idKit={idKit}
      riga={riga}
      solaLettura={solaLettura}
      titolo={nomeBox(voce)}
      descrizione={dettagli}
      azioni={<IconButton icona="X" etichetta="Chiudi il box" onClick={onChiudi} />}
      sceltaRiga={sceltaRiga}
      posizione={posizione}
      eliminazioni={eliminazioni}
    />
  );
}
