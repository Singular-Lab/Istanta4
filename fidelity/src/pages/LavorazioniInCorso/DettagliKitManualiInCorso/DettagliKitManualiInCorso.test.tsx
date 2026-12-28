// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const finti = vi.hoisted(() => ({ superadmin: false }));

vi.mock("@/components/SessionChecker", () => ({ default: (Componente: unknown) => Componente }));
vi.mock("@/context/PermissionContext", () => ({ usePermissionContext: () => ({ superadmin: finti.superadmin }) }));

import DettagliKitManualiInCorso from ".";

const PROMO = "11111111-2222-4333-8444-555555555555";
const KIT = "99999999-8888-4777-8666-555555555555";

const KIT_SC = { guidId: KIT, titolo: "Volantino SC", tipo: "MANUALE", nomeArea: "Toscana", nomeCanale: "SC", lavorazioneStarted: false };

const apri = (stato: string, lavorazioniManuali: Record<string, unknown>[] = [KIT_SC]) => {
  const router = createMemoryRouter(
    [
      {
        path: "/promozioni/:sezione/dettagli/:idPromo/kits",
        Component: DettagliKitManualiInCorso,
        loader: () => ({
          datiLavorazione: { id: PROMO, nome: "Promo di Pasqua", stato },
          lavorazioniManuali,
        }),
      },
    ],
    { initialEntries: [`/promozioni/storico/dettagli/${PROMO}/kits`] }
  );
  return render(<RouterProvider router={router} />);
};

describe("Kit della promozione chiusa", () => {
  beforeEach(() => {
    finti.superadmin = false;
  });

  it("il Superadmin apre il kit di una promo archiviata restando nello storico", async () => {
    finti.superadmin = true;
    apri("ARCHIVIATA");

    const apriKit = await screen.findByRole("link", { name: "Apri il kit Volantino SC" });
    expect(apriKit).toHaveAttribute("href", `/promozioni/storico/dettagli/${PROMO}/kits/${KIT}`);
    expect(screen.queryByRole("button", { name: "Promozione chiusa: il kit non si modifica" })).not.toBeInTheDocument();
  });

  it("per gli altri utenti il kit di una promo archiviata resta bloccato", async () => {
    apri("ARCHIVIATA");

    expect(await screen.findByRole("button", { name: "Promozione chiusa: il kit non si modifica" })).toBeDisabled();
    expect(screen.queryByRole("link", { name: "Apri il kit Volantino SC" })).not.toBeInTheDocument();
  });

  it("per gli altri utenti il kit di una promo in lavorazione si apre", async () => {
    apri("IN_LAVORAZIONE");

    expect(await screen.findByRole("link", { name: "Apri il kit Volantino SC" })).toBeInTheDocument();
  });
});

// Spec interfaccia-operatore "Nome leggibile del kit di lavorazione"
describe("Nome leggibile dei kit della promozione", () => {
  it("il kit si chiama con formato, insegna e area; il titolo tecnico resta sotto come codice", async () => {
    apri("IN_LAVORAZIONE", [{ ...KIT_SC, titolo: "VOLANTINO_SSCNCY_SSEM_VOL_SSCNCY", nome: "Volantino, Superstore Emilia", tipo: "AUTOMATICO" }]);

    expect(await screen.findByText("Volantino, Superstore Emilia")).toBeInTheDocument();
    expect(screen.getByText("Codice: VOLANTINO_SSCNCY_SSEM_VOL_SSCNCY")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Apri il kit Volantino, Superstore Emilia" })).toBeInTheDocument();
  });

  it("senza nome leggibile resta il titolo, con area e insegna sotto", async () => {
    apri("IN_LAVORAZIONE");

    expect(await screen.findByText("Volantino SC")).toBeInTheDocument();
    expect(screen.getByText("Toscana - SC")).toBeInTheDocument();
    expect(screen.queryByText(/^Codice:/)).not.toBeInTheDocument();
  });
});

// TASK-2a519749: i figli di un kit maschera si riconoscono nella lista dei kit della promo
describe("Kit maschera nella lista dei kit", () => {
  it("il pilota e gli altri figli hanno il loro badge; un kit normale nessuno", async () => {
    apri("IN_LAVORAZIONE", [
      { ...KIT_SC, guidId: "rt-pilota", titolo: "RIL CN LA", lavorazioneStarted: true, stato_lavorazione: "IN_LAVORAZIONE", kitMaschera: { id: "km-1", pilota: true } },
      { ...KIT_SC, guidId: "rt-figlio", titolo: "RIL SS LA", lavorazioneStarted: true, stato_lavorazione: "IN_LAVORAZIONE", kitMaschera: { id: "km-1", pilota: false } },
      { ...KIT_SC, guidId: "rt-normale", titolo: "VOL CY LA" },
    ]);

    expect(await screen.findByText("Pilota")).toBeInTheDocument();
    expect(screen.getAllByText("Figlio maschera")).toHaveLength(1);
  });

  it("senza kit maschera nessun badge", async () => {
    apri("IN_LAVORAZIONE");

    expect(await screen.findByText("Volantino SC")).toBeInTheDocument();
    expect(screen.queryByText("Pilota")).not.toBeInTheDocument();
    expect(screen.queryByText("Figlio maschera")).not.toBeInTheDocument();
  });
});
