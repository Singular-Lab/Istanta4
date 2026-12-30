// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// jsdom non implementa ResizeObserver, usato da Headless UI all'apertura di Dialog e Popover
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const finti = vi.hoisted(() => ({
  attivita: { isLoading: false, isError: false, error: null as unknown, data: [] as unknown[], refetch: vi.fn() },
}));

vi.mock("@/query/query", () => ({
  useFetchAttivita: () => finti.attivita,
  useFetchAttivitaCount: () => ({ data: { totale: 0, per_categoria: {} } }),
}));
vi.mock("../../../lib/server_call", () => ({ ServerCall: { put: vi.fn() } }));

import NotificationPanel from ".";

const apri = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NotificationPanel notificationsPanel setNotificationsPanel={vi.fn()} />
    </QueryClientProvider>
  );

describe("NotificationsPanel", () => {
  beforeEach(() => {
    finti.attivita = { isLoading: false, isError: false, error: null, data: [], refetch: vi.fn() };
  });

  it("ha il titolo con la classe comune e la vista si sceglie con un gruppo di opzioni", async () => {
    apri();

    expect(await screen.findByRole("heading", { name: "Notifiche" })).toHaveClass("title-section");
    expect(screen.getByRole("radiogroup", { name: "Visualizzazione" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tutte" })).toHaveAttribute("aria-pressed", "true");
  });

  it("senza notifiche mostra lo stato vuoto invece di una lista bianca", async () => {
    apri();

    expect(await screen.findByRole("heading", { name: "Nessuna notifica" })).toBeInTheDocument();
  });

  it("con un filtro senza risultati lo dice e permette di tornare a tutte", async () => {
    apri();

    fireEvent.click(await screen.findByRole("button", { name: "Account" }));

    expect(screen.getByRole("heading", { name: "Nessuna notifica in questa categoria" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Mostra tutte" }));
    expect(screen.getByRole("button", { name: "Tutte" })).toHaveAttribute("aria-pressed", "true");
  });

  it("se il caricamento fallisce mostra l'errore con Riprova, non una lista vuota", async () => {
    finti.attivita = { isLoading: false, isError: true, error: new Error("Servizio non raggiungibile"), data: [], refetch: vi.fn() };
    apri();

    expect(await screen.findByRole("alert")).toHaveTextContent("Servizio non raggiungibile");
    fireEvent.click(screen.getByRole("button", { name: "Riprova" }));
    expect(finti.attivita.refetch).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("heading", { name: "Nessuna notifica" })).not.toBeInTheDocument();
  });

  // Spec interfaccia-operatore "Nome leggibile del kit di lavorazione"
  const TITOLO = "VOLANTINO_SSCNCY_SSEM_VOL_SSCNCY";
  const notificaKit = (meta: Record<string, unknown>, kit_leggibile?: { nome: string | null; promo: string | null }) => ({
    id: "a1",
    data_creazione: new Date(),
    assegnato_a_id: "u1",
    nome_assegnato: "Mario",
    cognome_assegnato: "Rossi",
    tipo: "CREAZIONE_RUNTIME_KIT_AUTOMATICO",
    categoria: "PRODUZIONE",
    meta,
    photo: "",
    photo_privacy: "tutti",
    is_read: true,
    ...(kit_leggibile ? { kit_leggibile } : {}),
  });

  it("il kit creato si chiama con promozione, formato, insegna e area; il titolo tecnico resta come codice", async () => {
    finti.attivita = {
      ...finti.attivita,
      data: [notificaKit({ titolo: TITOLO, tipo: "AUTOMATICO", quantita: 1 }, { nome: "Volantino, Superstore Emilia", promo: "P2620 Natale" })],
    };
    apri();

    expect(await screen.findByText("Kit di lavorazione creato")).toBeInTheDocument();
    expect(screen.getByText("P2620 Natale, Volantino, Superstore Emilia")).toBeInTheDocument();
    expect(screen.getByText(TITOLO)).toHaveClass("text-slate-400");
    expect(screen.getByText("Automatico")).toBeInTheDocument();
    expect(screen.getByText("1 copia")).toBeInTheDocument();
    expect(screen.queryByText("Kit automatico creato")).not.toBeInTheDocument();
    expect(screen.queryByText("AUTOMATICO")).not.toBeInTheDocument();
  });

  it("un kit manuale avviato dallo stesso percorso non si dichiara automatico", async () => {
    finti.attivita = {
      ...finti.attivita,
      data: [notificaKit({ titolo: TITOLO, tipo: "MANUALE", quantita: 2 }, { nome: "Volantino, Superstore Emilia", promo: "P2620 Natale" })],
    };
    apri();

    expect(await screen.findByText("Kit di lavorazione creato")).toBeInTheDocument();
    expect(screen.getByText("Manuale")).toBeInTheDocument();
    expect(screen.queryByText("Automatico")).not.toBeInTheDocument();
  });

  it("senza nomi del kit mostra il titolo tecnico come nome, senza ripeterlo come codice", async () => {
    finti.attivita = { ...finti.attivita, data: [notificaKit({ titolo: TITOLO, tipo: "AUTOMATICO" })] };
    apri();

    expect(await screen.findByText(TITOLO)).toBeInTheDocument();
    expect(screen.getAllByText(TITOLO)).toHaveLength(1);
    expect(screen.queryByText("Codice:")).not.toBeInTheDocument();
  });

  it("un kit riesportato dopo essere andato sul sito dice quale e che cosa manca", async () => {
    finti.attivita = {
      ...finti.attivita,
      data: [{ ...notificaKit({ idKit: "k1", nome: "Promo Prova, Volantino, Superstore Emilia" }), tipo: "RICHIESTA_WEBPLIANT", categoria: "PUBBLICAZIONE" }],
    };
    apri();

    expect(await screen.findByText("Sito web da aggiornare")).toBeInTheDocument();
    expect(screen.getByText("Promo Prova, Volantino, Superstore Emilia")).toBeInTheDocument();
    expect(screen.getByText("Ha dati nuovi, non ancora sul sito.")).toBeInTheDocument();
  });

  it("durante il caricamento mostra lo spinner comune", async () => {
    finti.attivita = { isLoading: true, isError: false, error: null, data: [], refetch: vi.fn() };
    apri();

    expect(await screen.findByRole("status")).toHaveTextContent("Caricamento notifiche");
  });
});
