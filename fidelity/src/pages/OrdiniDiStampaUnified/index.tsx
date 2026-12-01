import Pagina from "@/components/Base/Pagina";
import { PermissionGate } from "@/components/PermissionGate";
import { PERMISSIONS } from "@/constants/permissions";
import { useNotification } from "@/context/NotificationContext";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { useLoaderData, useNavigate } from "react-router-dom";
import { STATO_ORDINI_STAMPA } from "../../../lib/enums";
import { ServerCall } from "../../../lib/server_call";
import type { OrdiniDiStampaAttributes } from "../../../lib/types";
import { PromoResponseDTO, type OrdiniDiStampaResponseDTO } from "../../../server/core/dto";
import withSessionCheck from "../../components/SessionChecker";
import AzioniVisteODS from "./components/AzioniVisteODS";
import CreateOrderDialog from "./components/CreateOrderDialog";
import NuovoODSSection from "./components/NuovoODSSection";
import ODSCompletatiSection from "./components/ODSCompletatiSection";
import ODSInCorsoSection from "./components/ODSInCorsoSection";

type OrdineWithPromo = OrdiniDiStampaResponseDTO & { nomePromo: string };

export interface OrdiniDiStampaLoaderData {
  title: string;
  description: string;
  filterType: 'nuovo' | 'in-corso' | 'completati';
  data: {
    promo: PromoResponseDTO[];
    ordini: OrdineWithPromo[];
  };
}

function OrdiniDiStampaUnified() {
  const loaderData = useLoaderData() as OrdiniDiStampaLoaderData;
  const { filterType, title, description, data } = loaderData;

  const [searchQuery, setSearchQuery] = useState("");
  const [openDialogAvviaLavorazione, setOpenDialogAvviaLavorazione] = useState(false);
  const [selectedPromo, setSelectedPromo] = useState<PromoResponseDTO | null>(null);

  const navigate = useNavigate();
  const { showNotification } = useNotification();

  const creaOrdineDiStampa = useMutation({
    mutationKey: ["creaOrdineDiStampa"],
    mutationFn: async (dataToSend: { idPromo: string }) => {
      return ServerCall.put<OrdiniDiStampaAttributes & { ordineGiaPresente?: boolean }>("/creaOrdineDiStampa", dataToSend);
    },
    onSuccess: (ordine) => {
      setSelectedPromo(null);
      setOpenDialogAvviaLavorazione(false);
      if (ordine.ordineGiaPresente) {
        showNotification("La promozione ha già un ordine di stampa. Apro l'ordine esistente.", { variant: 'info' });
      }
      const percorso = ordine.stato_ordinistampa === STATO_ORDINI_STAMPA.FINITO
        ? '/ods-completati/dettagli'
        : '/ods-in-corso/revisione';
      navigate(ordine.id_ordinistampa ? `${percorso}?id=${encodeURIComponent(ordine.id_ordinistampa)}` : '/ods-in-corso');
    },
    onError: (error: Error) => {
      showNotification(error?.message || "Errore durante la creazione dell'ordine di stampa", { variant: 'error' });
    }
  });

  const handleCreateOrder = (promo: PromoResponseDTO) => {
    setSelectedPromo(promo);
    setOpenDialogAvviaLavorazione(true);
  };

  const handleConfirmCreateOrder = () => {
    if (selectedPromo?.id) {
      creaOrdineDiStampa.mutate({ idPromo: selectedPromo.id });
    }
  };

  const handleRevisioneClick = (ordineId: string) => {
    navigate(`/ods-in-corso/revisione?id=${ordineId}`);
  };

  const handleViewDetails = (ordineId: string) => {
    navigate(`/ods-completati/dettagli?id=${ordineId}`);
  };

  return (
    <>
      <Pagina
        titolo={title}
        descrizione={description}
        azioni={<AzioniVisteODS vista={filterType} onNaviga={navigate} />}
      >
        {filterType === 'nuovo' && (
          <NuovoODSSection
            promo={data.promo}
            searchQuery={searchQuery}
            onSearchQueryChange={setSearchQuery}
            onCreateOrder={handleCreateOrder}
          />
        )}

        {filterType === 'in-corso' && (
          <ODSInCorsoSection
            ordini={data.ordini}
            searchQuery={searchQuery}
            onSearchQueryChange={setSearchQuery}
            onRevisioneClick={handleRevisioneClick}
          />
        )}

        {filterType === 'completati' && (
          <ODSCompletatiSection
            ordini={data.ordini}
            searchQuery={searchQuery}
            onSearchQueryChange={setSearchQuery}
            onViewDetails={handleViewDetails}
          />
        )}
      </Pagina>

      {filterType === 'nuovo' && (
        <PermissionGate permission={PERMISSIONS.ORDINI_STAMPA.CREA}>
          <CreateOrderDialog
            open={openDialogAvviaLavorazione}
            selectedPromo={selectedPromo}
            onClose={() => setOpenDialogAvviaLavorazione(false)}
            onConfirm={handleConfirmCreateOrder}
            isPending={creaOrdineDiStampa.isPending}
          />
        </PermissionGate>
      )}
    </>
  );
}

export default withSessionCheck(OrdiniDiStampaUnified);
