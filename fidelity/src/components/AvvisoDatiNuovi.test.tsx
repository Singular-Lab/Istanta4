// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StatoSitoKit } from "../../lib/sitoWeb/tipi";

// L'avviso compare solo quando i dati del volantino non sono più quelli che il sito mostra

// jsdom non implementa ResizeObserver, usato da Headless UI nelle finestre
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const finti = vi.hoisted(() => ({ get: vi.fn(), puoPubblicare: true }));
vi.mock("../../lib/server_call", () => ({ ServerCall: { get: finti.get } }));
vi.mock("@/context/NotificationContext", () => ({ useNotification: () => ({ notifica: {} }) }));
vi.mock("@/context/PermissionContext", () => ({ usePermission: () => finti.puoPubblicare }));

import AvvisoDatiNuovi from "./AvvisoDatiNuovi";

const conStato = (stato: Exclude<StatoSitoKit["stato"], "non-configurato">, nonAmmesso: string | null = null): StatoSitoKit => ({
  stato,
  apreIl: null,
  nonAmmesso,
  semaforo: { colore: "verde" },
  edizione: { versione: 1, creataIl: "2027-03-03T09:20:00.000Z" },
  href: null,
});

const mostra = (risposta: StatoSitoKit) => {
  finti.get.mockResolvedValue(risposta);
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AvvisoDatiNuovi idKit="k1" />
    </QueryClientProvider>
  );
};

beforeEach(() => {
  finti.get.mockReset();
  finti.puoPubblicare = true;
});

describe("AvvisoDatiNuovi", () => {
  it("con dati nuovi lo dice e apre il confronto", async () => {
    mostra(conStato("dati-nuovi"));

    expect(await screen.findByRole("alert")).toHaveTextContent("Dati nuovi, non ancora sul sito");
    expect(finti.get).toHaveBeenCalledExactlyOnceWith("/edizioni-web/kit/k1");
    finti.get.mockReturnValue(new Promise(() => undefined));
    fireEvent.click(screen.getByRole("button", { name: "Aggiorna il sito" }));

    expect(await screen.findByRole("dialog", { name: "Cosa cambia sul sito" })).toBeInTheDocument();
    expect(finti.get).toHaveBeenLastCalledWith("/edizioni-web/kit/k1/confronto");
  });

  it("senza il permesso di pubblicare resta l'avviso, senza comando", async () => {
    finti.puoPubblicare = false;
    mostra(conStato("dati-nuovi"));

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it.each<[string, StatoSitoKit]>([
    ["sito non configurato", { stato: "non-configurato" }],
    ["mai andato sul sito", conStato("non-sul-sito")],
    ["dati uguali a quelli del sito", conStato("online")],
    ["tolto dal sito", conStato("ritirato")],
    ["promozione finita", conStato("dati-nuovi", "La promozione è finita.")],
  ])("%s: nessun avviso", async (_nome, risposta) => {
    const { container } = mostra(risposta);

    await waitFor(() => expect(finti.get).toHaveBeenCalledOnce());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(container).toBeEmptyDOMElement();
  });
});
