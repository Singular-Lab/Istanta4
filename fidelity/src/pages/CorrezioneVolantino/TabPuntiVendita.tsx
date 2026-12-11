import BarraFiltri from "@/components/Base/BarraFiltri";
import Button from "@/components/Base/Button";
import CampoRicerca from "@/components/Base/CampoRicerca";
import { FormInput } from "@/components/Base/Form";
import IconButton from "@/components/Base/IconButton";
import Lucide from "@/components/Base/Lucide";
import Segmenti from "@/components/Base/Segmenti";
import Sezione from "@/components/Base/Sezione";
import Table from "@/components/Base/Table";
import ConfirmDialog from "@/components/ConfirmDialog";
import { TestoVuoto } from "@/components/EmptyState";
import { useEliminaRigaPuntoVendita, useNuovaRigaPuntoVendita, useSalvaRigaPuntoVendita } from "@/query/correzioneVolantino";
import { VALORE_ASSENTE } from "@/utils/format";
import { useState } from "react";
import { Link } from "react-router-dom";
import {
  CAMPI_RIGA_PUNTO_VENDITA,
  type CampoRigaPuntoVendita,
  type RigaPuntoVenditaDaCorreggere,
  type ValoriRigaPuntoVendita,
} from "../../../lib/correzioneVolantino/tipi";
import { ETICHETTA_ABBINAMENTO } from "../PuntiVenditaConsultazione/analisi";
import { conteggiRighe, filtraRighe, riepilogoRighe, type FiltroCollegamento } from "./righePuntiVendita";
import { useEsito } from "./useEsito";

const ETICHETTA_CAMPO: Readonly<Record<CampoRigaPuntoVendita, string>> = {
  localita: "Località",
  indirizzo: "Indirizzo",
  telefono: "Telefono",
  provincia: "Provincia",
  regione: "Regione",
  gruppo: "Gruppo",
};

type Testi = Record<CampoRigaPuntoVendita, string>;

const TESTI_VUOTI: Testi = { localita: "", indirizzo: "", telefono: "", provincia: "", regione: "", gruppo: "" };

const testiDellaRiga = (riga: RigaPuntoVenditaDaCorreggere): Testi =>
  Object.fromEntries(CAMPI_RIGA_PUNTO_VENDITA.map(campo => [campo, riga[campo] ?? ""])) as Testi;

/** Un campo lasciato vuoto si salva vuoto (null). */
const valoreDelTesto = (testo: string): string | null => (testo.trim() === "" ? null : testo.trim());

/**
 * I valori da mandare: prima quelli che la pagina mostrava (se nel frattempo cambiano, 409), dopo solo i
 * campi cambiati. Null se non è cambiato niente.
 */
export function modificaDellaRiga(riga: RigaPuntoVenditaDaCorreggere, testi: Testi): { prima: ValoriRigaPuntoVendita; dopo: ValoriRigaPuntoVendita } | null {
  const prima: ValoriRigaPuntoVendita = {};
  const dopo: ValoriRigaPuntoVendita = {};
  for (const campo of CAMPI_RIGA_PUNTO_VENDITA) {
    prima[campo] = riga[campo] ?? null;
    const nuovo = valoreDelTesto(testi[campo]);
    if (nuovo !== (riga[campo] ?? null)) dopo[campo] = nuovo;
  }
  return Object.keys(dopo).length > 0 ? { prima, dopo } : null;
}

const etichettaAbbinamento = (abbinamento: string | null): string | null =>
  abbinamento ? ((ETICHETTA_ABBINAMENTO as Readonly<Record<string, string>>)[abbinamento] ?? abbinamento) : null;

/** Colonne della tabella: N., testo stampato, i campi letti, punto vendita e, se si corregge, le azioni. */
const COLONNE_FISSE = 3 + CAMPI_RIGA_PUNTO_VENDITA.length;

/**
 * La scheda Punti vendita (spec correzione-volantino): le righe della lista dei punti vendita stampata
 * nel volantino. Si correggono i campi letti dal testo (il testo stampato no), si tolgono righe e se ne
 * aggiungono; ogni salvataggio tocca solo la riga e i campi cambiati. Dopo una correzione dei campi
 * dell'abbinamento il server ricollega la riga ai punti vendita da solo. In sola lettura (volantino
 * non pubblicato) le righe si vedono soltanto.
 * Le righe si filtrano per collegamento e per testo; il numero resta la posizione nella lista
 * stampata, anche con un filtro.
 */
export function TabPuntiVendita({ idKit, righe, solaLettura = false }: { idKit: string; righe: RigaPuntoVenditaDaCorreggere[]; solaLettura?: boolean }) {
  const esito = useEsito();
  const salva = useSalvaRigaPuntoVendita(idKit);
  const elimina = useEliminaRigaPuntoVendita(idKit);
  const aggiungi = useNuovaRigaPuntoVendita(idKit);

  const [inModifica, setInModifica] = useState<{ riga: RigaPuntoVenditaDaCorreggere; testi: Testi } | null>(null);
  const [daEliminare, setDaEliminare] = useState<RigaPuntoVenditaDaCorreggere | null>(null);
  const [nuova, setNuova] = useState<{ riga: string; testi: Testi } | null>(null);
  const [filtro, setFiltro] = useState<FiltroCollegamento>("tutte");
  const [ricerca, setRicerca] = useState("");

  const ordinate = [...righe].sort((a, b) => a.posizione - b.posizione);
  // I numeri accanto ai filtri contano le righe che il testo cercato lascia
  const conteggi = conteggiRighe(filtraRighe(ordinate, "tutte", ricerca));
  const visibili = filtraRighe(ordinate, filtro, ricerca);
  const modifica = inModifica ? modificaDellaRiga(inModifica.riga, inModifica.testi) : null;

  const salvaRiga = () => {
    if (!inModifica || !modifica) return;
    salva.mutate(
      { idRiga: inModifica.riga.id, ...modifica },
      {
        onSuccess: () => {
          setInModifica(null);
          esito.riuscito("Riga salvata");
        },
        onError: errore => esito.fallito("Riga non salvata", errore),
      }
    );
  };

  const confermaEliminazione = () => {
    const riga = daEliminare;
    if (!riga) return;
    elimina.mutate(riga.id, {
      onSuccess: () => {
        setDaEliminare(null);
        if (inModifica?.riga.id === riga.id) setInModifica(null);
        esito.riuscito("Riga eliminata");
      },
      onError: errore => {
        setDaEliminare(null);
        esito.fallito("Riga non eliminata", errore);
      },
    });
  };

  const aggiungiRiga = () => {
    if (!nuova || nuova.riga.trim() === "") return;
    const valori: ValoriRigaPuntoVendita = {};
    for (const campo of CAMPI_RIGA_PUNTO_VENDITA) {
      const valore = valoreDelTesto(nuova.testi[campo]);
      if (valore !== null) valori[campo] = valore;
    }
    aggiungi.mutate(
      { riga: nuova.riga.trim(), ...valori },
      {
        onSuccess: () => {
          setNuova(null);
          esito.riuscito("Riga aggiunta");
        },
        onError: errore => esito.fallito("Riga non aggiunta", errore),
      }
    );
  };

  return (
    <Sezione
      compatta
      titolo="Lista dei punti vendita"
      descrizione={
        (ordinate.length > 0 || !solaLettura) && (
          <>
            {ordinate.length > 0 && <p className="tabular-nums">{riepilogoRighe(ordinate)}</p>}
            {!solaLettura && <p className="text-xs">Correggendo località, indirizzo, telefono o provincia la riga si ricollega ai punti vendita</p>}
          </>
        )
      }
      azioni={
        !nuova &&
        !solaLettura && (
          <Button size="sm" variant="outline-secondary" onClick={() => setNuova({ riga: "", testi: TESTI_VUOTI })}>
            <Lucide icon="Plus" aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
            Aggiungi una riga
          </Button>
        )
      }
    >
      {nuova && !solaLettura && (
        <form
          aria-label="Riga nuova"
          className="mb-4 flex flex-col gap-3 rounded-control border border-slate-200 p-3"
          onSubmit={evento => {
            evento.preventDefault();
            aggiungiRiga();
          }}
        >
          <label className="flex flex-col gap-1 text-xs text-slate-500">
            Testo stampato
            <FormInput formInputSize="sm" required value={nuova.riga} onChange={evento => setNuova({ ...nuova, riga: evento.target.value })} />
          </label>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            {CAMPI_RIGA_PUNTO_VENDITA.map(campo => (
              <label key={campo} className="flex flex-col gap-1 text-xs text-slate-500">
                {ETICHETTA_CAMPO[campo]}
                <FormInput
                  formInputSize="sm"
                  value={nuova.testi[campo]}
                  onChange={evento => setNuova({ ...nuova, testi: { ...nuova.testi, [campo]: evento.target.value } })}
                />
              </label>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="outline-secondary" disabled={aggiungi.isPending} onClick={() => setNuova(null)}>
              Annulla
            </Button>
            <Button type="submit" size="sm" variant="primary" loading={aggiungi.isPending} disabled={aggiungi.isPending || nuova.riga.trim() === ""}>
              Aggiungi la riga
            </Button>
          </div>
        </form>
      )}

      {ordinate.length === 0 ? (
        <p className="text-sm text-slate-500">Il volantino non ha una lista di punti vendita.</p>
      ) : (
        <>
          <BarraFiltri variante="libera" className="mb-3">
            <Segmenti<FiltroCollegamento>
              etichetta="Righe da mostrare"
              valore={filtro}
              onChange={setFiltro}
              opzioni={[
                { valore: "tutte", etichetta: "Tutte", conteggio: conteggi.tutte },
                { valore: "da-collegare", etichetta: "Da collegare", conteggio: conteggi["da-collegare"] },
                { valore: "collegate", etichetta: "Collegate", conteggio: conteggi.collegate },
              ]}
            />
            <CampoRicerca etichetta="Cerca nella lista dei punti vendita" placeholder="Cerca nella lista" value={ricerca} onChange={setRicerca} />
          </BarraFiltri>
          <div className="overflow-x-auto">
            <Table densita="compatta">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th className="w-10 text-right">N.</Table.Th>
                  <Table.Th className="min-w-[14rem]">Come era stampato</Table.Th>
                  {CAMPI_RIGA_PUNTO_VENDITA.map(campo => (
                    <Table.Th key={campo} className="min-w-[7rem]">
                      {ETICHETTA_CAMPO[campo]}
                    </Table.Th>
                  ))}
                  <Table.Th className="min-w-[10rem]">Punto vendita</Table.Th>
                  {!solaLettura && (
                    <Table.Th className="w-24">
                      <span className="sr-only">Azioni</span>
                    </Table.Th>
                  )}
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {visibili.length === 0 && (
                  <Table.Tr>
                    <Table.Td colSpan={COLONNE_FISSE + (solaLettura ? 0 : 1)} className="py-6 text-center">
                      <TestoVuoto as="div">Nessuna riga con questo filtro</TestoVuoto>
                    </Table.Td>
                  </Table.Tr>
                )}
                {visibili.map(riga => {
                  const testi = inModifica?.riga.id === riga.id ? inModifica.testi : null;
                  const abbinamento = etichettaAbbinamento(riga.abbinamento);
                  return (
                    <Table.Tr key={riga.id}>
                      <Table.Td className="text-right tabular-nums text-slate-500">{riga.posizione}</Table.Td>
                      <Table.Td className="[overflow-wrap:anywhere]">{riga.riga}</Table.Td>
                      {CAMPI_RIGA_PUNTO_VENDITA.map(campo => (
                        <Table.Td key={campo}>
                          {testi ? (
                            <FormInput
                              formInputSize="sm"
                              aria-label={`${ETICHETTA_CAMPO[campo]} della riga ${riga.posizione}`}
                              value={testi[campo]}
                              onChange={evento => setInModifica({ riga, testi: { ...testi, [campo]: evento.target.value } })}
                              onKeyDown={evento => {
                                if (evento.key === "Enter") salvaRiga();
                                if (evento.key === "Escape") setInModifica(null);
                              }}
                            />
                          ) : (
                            <span className={riga[campo] ? undefined : "text-slate-400"}>{riga[campo] ?? VALORE_ASSENTE}</span>
                          )}
                        </Table.Td>
                      ))}
                      <Table.Td>
                        {riga.idPuntoVendita ? (
                          <>
                            <Link
                              className="text-slate-800 transition-colors hover:text-primary hover:underline"
                              to={`/punti-vendita/${encodeURIComponent(riga.idPuntoVendita)}`}
                            >
                              {riga.nomePuntoVendita ?? "Punto vendita"}
                            </Link>
                            {abbinamento && <span className="block text-2xs text-slate-500">{abbinamento}</span>}
                          </>
                        ) : (
                          // Il punto ambra: la riga è da sistemare
                          <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-slate-600">
                            <span aria-hidden="true" className="inline-block h-1.5 w-1.5 flex-none rounded-full bg-amber-500" />
                            Da collegare
                          </span>
                        )}
                      </Table.Td>
                      {!solaLettura && (
                        <Table.Td>
                          <div className="flex justify-end gap-1">
                            {testi ? (
                              <>
                                <IconButton icona="X" etichetta="Annulla" misura="sm" disabled={salva.isPending} onClick={() => setInModifica(null)} />
                                <IconButton
                                  icona="Check"
                                  etichetta={modifica ? "Salva la riga" : "Nessuna modifica da salvare"}
                                  variante="primary"
                                  misura="sm"
                                  loading={salva.isPending}
                                  disabled={!modifica || salva.isPending}
                                  onClick={salvaRiga}
                                />
                              </>
                            ) : (
                              <>
                                <IconButton
                                  icona="PencilLine"
                                  etichetta={`Correggi la riga ${riga.posizione}`}
                                  misura="sm"
                                  disabled={salva.isPending}
                                  onClick={() => setInModifica({ riga, testi: testiDellaRiga(riga) })}
                                />
                                <IconButton icona="Trash2" etichetta={`Elimina la riga ${riga.posizione}`} variante="danger" misura="sm" onClick={() => setDaEliminare(riga)} />
                              </>
                            )}
                          </div>
                        </Table.Td>
                      )}
                    </Table.Tr>
                  );
                })}
              </Table.Tbody>
            </Table>
          </div>
        </>
      )}
      {ordinate.some(riga => !riga.idPuntoVendita) && (
        <p className="mt-3 text-xs text-slate-500">
          Una riga che non si ricollega da sola si collega a mano dai{" "}
          <Link className="text-primary hover:underline" to="/gestione-interna/punti-vendita">
            punti vendita
          </Link>
          .
        </p>
      )}

      <ConfirmDialog
        open={daEliminare !== null}
        title="Elimina la riga"
        description={
          daEliminare && (
            <>
              La riga <strong>{daEliminare.riga}</strong> si toglie dalla lista dei punti vendita del volantino. Le altre righe non cambiano.
              <span className="mt-2 block">L'eliminazione non si può annullare da questa pagina.</span>
            </>
          )
        }
        confirmLabel="Elimina la riga"
        loading={elimina.isPending}
        onClose={() => {
          if (!elimina.isPending) setDaEliminare(null);
        }}
        onConfirm={confermaEliminazione}
      />
    </Sezione>
  );
}
