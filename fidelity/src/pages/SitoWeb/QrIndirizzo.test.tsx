// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

// Il QR di un indirizzo del sito: senza indirizzo pubblico confermato non c'è niente da scaricare.

vi.mock("@/context/NotificationContext", () => ({ useNotification: () => ({ showNotification: vi.fn(), notifica: {} }) }));

import QrIndirizzo from "./QrIndirizzo";

const URL_SITO = "https://offerte.esempio.it/offerte/superstore/valle-d-aosta";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("QrIndirizzo", () => {
  it("senza indirizzo pubblico confermato spiega cosa manca e non fa scaricare né copiare", () => {
    render(<QrIndirizzo url={null} nome="Superstore, Lazio" />);

    expect(screen.getByText("Il QR non si può ancora scaricare")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /QR di/ })).not.toBeInTheDocument();
  });

  it("scarica un'immagine con il nome dell'insegna e dell'area", async () => {
    // jsdom non carica immagini e non disegna: qui conta cosa si scarica, non i suoi punti
    vi.stubGlobal(
      "Image",
      class {
        onload?: () => void;
        set src(_indirizzo: string) {
          queueMicrotask(() => this.onload?.());
        }
      }
    );
    const contesto = { fillRect: vi.fn(), drawImage: vi.fn(), fillStyle: "" };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(contesto as unknown as null);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((ricevi) => ricevi(new Blob(["png"], { type: "image/png" })));
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:qr", revokeObjectURL: vi.fn() }));
    const scaricati: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      scaricati.push(`${this.download} ${this.href}`);
    });
    render(<QrIndirizzo url={URL_SITO} nome="Superstore, Valle d'Aosta" />);

    expect(screen.getByRole("img", { name: "QR di Superstore, Valle d'Aosta" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: URL_SITO })).toHaveAttribute("href", URL_SITO);
    await userEvent.click(screen.getByRole("button", { name: "Scarica il QR" }));

    await vi.waitFor(() => expect(scaricati).toEqual(["qr-superstore-valle-d-aosta.png blob:qr"]));
    expect(contesto.drawImage).toHaveBeenCalledOnce();
  });

  it("se il browser non riesce a disegnarlo lo dice", async () => {
    vi.stubGlobal(
      "Image",
      class {
        onerror?: () => void;
        set src(_indirizzo: string) {
          queueMicrotask(() => this.onerror?.());
        }
      }
    );
    render(<QrIndirizzo url={URL_SITO} nome="Superstore, Lazio" />);

    await userEvent.click(screen.getByRole("button", { name: "Scarica il QR" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Il QR non è stato scaricato. Riprova.");
  });
});
