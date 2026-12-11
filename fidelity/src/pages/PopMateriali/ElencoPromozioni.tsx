import CampoRicerca from "@/components/Base/CampoRicerca";
import { FormSelect } from "@/components/Base/Form";
import { NavLaterale, VoceNavLaterale } from "@/components/Base/NavLaterale";
import Sezione from "@/components/Base/Sezione";
import TestoTroncato from "@/components/Base/TestoTroncato";
import EmptyState from "@/components/EmptyState";
import { formatNumero } from "@/utils/format";
import { testoValidita } from "@/utils/materiali";
import { twMerge } from "@/utils/twMerge";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { PromoPopConsultazione } from "../../../lib/consultazione/tipi";

interface ElencoPromozioniProps {
  promozioni: PromoPopConsultazione[];
  /** Promo mostrata a destra. */
  idSelezionata: string;
  className?: string;
}

// Senza accenti: "caffe" trova "Caffè"
const normalizza = (testo: string) => testo.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// Cambiando promo si riparte dal suo primo formato, senza i filtri dei file
const percorsoPromo = (idPromo: string) => `?promo=${encodeURIComponent(idPromo)}`;

/**
 * Colonna delle promozioni del periodo: si cerca per nome e se ne sceglie una. Da desktop resta
 * ferma accanto al dettaglio e scorre per conto suo; sotto lg diventa una tendina, perché l'elenco
 * starebbe sopra il dettaglio e lo spingerebbe in fondo alla pagina.
 */
function ElencoPromozioni({ promozioni, idSelezionata, className }: ElencoPromozioniProps) {
  const navigate = useNavigate();
  const [ricerca, setRicerca] = useState("");

  const visibili = useMemo(() => {
    const cercato = normalizza(ricerca.trim());
    return cercato ? promozioni.filter((promo) => normalizza(promo.nome).includes(cercato)) : promozioni;
  }, [promozioni, ricerca]);
  const selezionataInElenco = promozioni.some((promo) => promo.id === idSelezionata);

  return (
    // Lo sticky sta sul contenitore, non sul riquadro: su un elemento sticky (che fa da contesto di
    // impilamento) il secondo foglio di si disegnerebbe sopra il fondo, come un
    // riquadro interno spostato, invece di spuntare sotto
    <div className={twMerge("lg:sticky lg:top-24", className)}>
      <Sezione
        as="aside"
        compatta
        aria-label="Promozioni"
        titolo={
          <>
            Promozioni <span className="font-normal tabular-nums text-slate-500">{formatNumero(promozioni.length)}</span>
          </>
        }
      >
        <FormSelect
          formSelectSize="sm"
          aria-label="Promozione"
          className="lg:hidden"
          value={selezionataInElenco ? idSelezionata : ""}
          onChange={(evento) => {
            if (evento.target.value) navigate(percorsoPromo(evento.target.value));
          }}
        >
          {!selezionataInElenco && (
            <option value="" disabled>
              Scegli una promozione
            </option>
          )}
          {promozioni.map((promo) => (
            <option key={promo.id} value={promo.id}>
              {promo.nome}, {formatNumero(promo.numeroFile)} file
            </option>
          ))}
        </FormSelect>
        <div className="hidden lg:block">
          <CampoRicerca
            etichetta="Cerca promozione"
            placeholder="Cerca promozione..."
            value={ricerca}
            onChange={setRicerca}
            className="sm:w-full"
          />
          {visibili.length === 0 ? (
            <EmptyState compatta icon="SearchX" title="Nessuna promozione corrisponde alla ricerca" description="" />
          ) : (
            // Un pannello solo: le voci restano dentro il padding del riquadro, la barra di
            // scorrimento ha il suo spazio e non copre il numero dei file
            <NavLaterale
              etichetta="Promozioni del periodo"
              className="mt-3 max-h-[60vh] overflow-y-auto [scrollbar-gutter:stable]"
            >
              {visibili.map((promo) => {
                const validita = testoValidita(promo.validitaDal, promo.validitaAl);
                return (
                  <VoceNavLaterale
                    key={promo.id}
                    to={percorsoPromo(promo.id)}
                    corrente={promo.id === idSelezionata}
                    tipoCorrente="true"
                    // Il numero dei file sta sulla riga del nome, non a metà delle due righe
                    className="items-baseline px-2.5"
                    fine={
                      <span className="whitespace-nowrap text-xs tabular-nums text-slate-500">
                        {formatNumero(promo.numeroFile)}
                        <span className="sr-only"> file POP</span>
                      </span>
                    }
                  >
                    <TestoTroncato testo={promo.nome} className="font-medium" />
                    <TestoTroncato
                      testo={[validita, `${formatNumero(promo.numeroFormati)} ${promo.numeroFormati === 1 ? "formato" : "formati"}`]
                        .filter(Boolean)
                        .join(", ")}
                      className="mt-0.5 text-xs font-normal text-slate-500"
                    />
                  </VoceNavLaterale>
                );
              })}
            </NavLaterale>
          )}
        </div>
      </Sezione>
    </div>
  );
}

export default ElencoPromozioni;
