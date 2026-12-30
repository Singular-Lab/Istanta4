// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MessaggioPronto } from "../../../../lib/sitoWeb/regia/tipi";
import { paginaDiProva } from "../../../sito/datiDiProva";
import { promoDiProva } from "./datiDiProva";
import { PannelloMessaggi } from "./PannelloMessaggi";

// I messaggi pronti: si copiano e si scaricano, da qui non parte niente.

const finti = vi.hoisted(() => ({ permessi: new Set<string>(), componi: vi.fn(), scarica: vi.fn() }));
vi.mock("@/context/PermissionContext", () => ({ usePermission: (codice: string) => finti.permessi.has(codice) }));
vi.mock("@/context/NotificationContext", () => ({ useNotification: () => ({ showNotification: vi.fn(), notifica: {} }) }));
vi.mock("./immagineMessaggio", () => ({ componiImmagine: finti.componi }));
vi.mock("../immagini", () => ({ scaricaPng: finti.scarica }));

const PNG = new Blob(["png"], { type: "image/png" });
const MESSAGGI: MessaggioPronto[] = [
  { tipo: "anticipazione", giorno: "2027-01-14", testo: "Domani arrivano le offerte." },
  { tipo: "partenza", giorno: "2027-01-15", testo: "Da oggi le offerte." },
  { tipo: "ultimi-giorni", giorno: "2027-01-27", testo: "Ultimi due giorni." },
];
const apri = (daPubblicare = false) =>
  render(
    <MemoryRouter>
      <PannelloMessaggi promo={promoDiProva("k1")} messaggi={MESSAGGI} oggi="2027-01-15" pagina={paginaDiProva({}, true)} daPubblicare={daPubblicare} />
    </MemoryRouter>
  );

beforeEach(() => {
  vi.clearAllMocks();
  finti.permessi = new Set();
  finti.componi.mockResolvedValue(PNG);
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:immagine", revokeObjectURL: vi.fn() }));
});

describe("PannelloMessaggi", () => {
  it("dice che non parte niente, e quando mandare ognuno", () => {
    apri();
    expect(screen.getByText("Da qui non parte nessun messaggio")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem").map(voce => voce.textContent)).toEqual([
      expect.stringMatching(/^Anticipazione.*Era per giovedì 14 gennaio/),
      expect.stringMatching(/^Partenza.*Da mandare oggi/),
      expect.stringMatching(/^Ultimi giorni.*Per mercoledì 27 gennaio/),
    ]);
    expect(screen.queryByText(/Pubblica prima di mandarli/)).not.toBeInTheDocument();
  });

  it("copia il testo di un messaggio", async () => {
    const utente = userEvent.setup();
    apri();
    await utente.click(within(screen.getAllByRole("listitem")[1]).getByRole("button", { name: /Copia il testo/ }));
    expect(await navigator.clipboard.readText()).toBe("Da oggi le offerte.");
  });

  it("scarica l'immagine composta, con un nome che si riconosce", async () => {
    apri();
    expect(await screen.findByRole("img", { name: /^Promo k1, Superprova, / })).toHaveAttribute("src", "blob:immagine");
    await userEvent.click(screen.getByRole("button", { name: "Scarica l'immagine" }));
    expect(finti.scarica).toHaveBeenCalledWith(PNG, "superprova-promo-k1");
  });

  it("se l'immagine non si compone lo dice, e i testi restano", async () => {
    finti.componi.mockRejectedValue(new Error("Immagine non leggibile"));
    apri();
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("L'immagine non si può comporre"));
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
  });

  it("con scelte non ancora sul sito avvisa di pubblicare prima", () => {
    apri(true);
    expect(screen.getByText(/Pubblica prima di mandarli/)).toBeInTheDocument();
  });

  it("il collegamento alle campagne c'è solo per chi le può aprire", () => {
    const { unmount } = apri();
    expect(screen.queryByRole("link", { name: "Vai alle campagne WhatsApp" })).not.toBeInTheDocument();
    unmount();
    finti.permessi = new Set(["whatsapp.visualizza_campagne"]);
    apri();
    expect(screen.getByRole("link", { name: "Vai alle campagne WhatsApp" })).toHaveAttribute("href", "/whatsapp/campagne-whatsapp");
  });
});
