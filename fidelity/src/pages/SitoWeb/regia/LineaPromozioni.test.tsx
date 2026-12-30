// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { createEvent, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { promoDiProva } from "./datiDiProva";
import { LineaPromozioni } from "./LineaPromozioni";

// La linea del tempo: un volantino si apre toccandolo, il giorno si sposta trascinando la testina o con la tastiera.

const OGGI = "2027-01-20";
const DI_OGGI = promoDiProva("k1");
const PROSSIMA = promoDiProva("k2", { dal: "2027-01-29", al: "2027-02-10", modificata: true, copertina: "/copertina.avif" });
const DA_VEDERE = promoDiProva("k3", { insegna: { id: "i2", nome: "Miniprova" }, aree: [{ ...DI_OGGI.aree[0], idKit: "k3", veste: "da-confermare" }] });

const onGiorno = vi.fn();
const onApri = vi.fn();
const onAltreInsegne = vi.fn();
const apri = (giorno = OGGI, { aperta = DI_OGGI, altreInsegne = false } = {}) =>
  render(
    <LineaPromozioni
      elenco={[DI_OGGI, PROSSIMA, DA_VEDERE]}
      aperta={aperta}
      oggi={OGGI}
      giorno={giorno}
      onGiorno={onGiorno}
      onApri={onApri}
      altreInsegne={altreInsegne}
      onAltreInsegne={onAltreInsegne}
    />
  );
const testina = () => screen.getByRole("slider", { name: "Giorno in cui guardare la pagina" });

beforeEach(() => vi.clearAllMocks());

describe("LineaPromozioni", () => {
  it("di suo solo la riga dell'insegna aperta; le altre a richiesta", async () => {
    const { unmount } = apri();
    expect(screen.getAllByRole("list").map(riga => riga.getAttribute("aria-label"))).toEqual(["Superprova"]);
    const altre = screen.getByRole("button", { name: "Altre insegne" });
    expect(altre).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(altre);
    expect(onAltreInsegne).toHaveBeenCalledWith(true);
    unmount();

    apri(OGGI, { altreInsegne: true });
    await userEvent.click(screen.getByRole("button", { name: "Altre insegne" }));
    expect(onAltreInsegne).toHaveBeenLastCalledWith(false);
  });

  it("se l'insegna aperta non ha più volantini mostra le altre: da lì si riparte", () => {
    apri(OGGI, { aperta: promoDiProva("ritirata", { insegna: { id: "i9", nome: "Sparita" } }) });
    expect(screen.getAllByRole("list")).toHaveLength(2);
  });

  it("una riga per insegna, con quello aperto e quello che manca a ognuno", async () => {
    apri(OGGI, { altreInsegne: true });
    const superprova = within(screen.getByRole("list", { name: "Superprova" })).getAllByRole("button");
    expect(superprova[0]).toHaveAttribute("aria-current", "true");
    expect(superprova[1]).toHaveAccessibleName(/^Promo k2, .*Modifiche da pubblicare$/);
    expect(superprova[1]).not.toHaveAttribute("aria-current");
    const mini = within(screen.getByRole("list", { name: "Miniprova" })).getByRole("button");
    expect(mini).toHaveAccessibleName(/^Promo k3, Miniprova, /);

    await userEvent.click(mini);
    expect(onApri).toHaveBeenCalledWith(DA_VEDERE);
  });

  it("se la copertina non si trova l'avviso non copre il nome", () => {
    const { container } = apri();
    const [, prossima] = container.querySelectorAll("li button");
    const avviso = () => prossima.querySelector("span[aria-hidden=true]");
    expect(avviso()).toHaveClass("absolute");
    fireEvent.error(prossima.querySelector("img")!);
    expect(prossima.querySelector("img")).toBeNull();
    expect(avviso()).not.toHaveClass("absolute");
  });

  it("dice se si guarda com'era, com'è o come sarà, e riporta a oggi", async () => {
    const { unmount } = apri();
    expect(screen.getByText("Com'è oggi")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Vai a oggi" })).toBeDisabled();
    unmount();

    apri("2027-01-16");
    expect(screen.getByText("Com'era")).toBeInTheDocument();
    expect(testina()).toHaveAttribute("aria-valuetext", "sabato 16 gennaio");
    await userEvent.click(screen.getByRole("button", { name: "Vai a oggi" }));
    expect(onGiorno).toHaveBeenCalledWith(OGGI);
  });

  it("il nome del mese non resta coperto a metà dalla data sulla testina", () => {
    const { unmount } = apri();
    expect(screen.getByText("febbraio 2027")).toBeInTheDocument();
    unmount();

    apri("2027-01-30");
    expect(screen.queryByText("febbraio 2027")).not.toBeInTheDocument();
    expect(screen.getByText("gennaio 2027")).toBeInTheDocument();
  });

  it("con la tastiera: un giorno, una settimana, oggi; mai fuori dalla linea", async () => {
    // La linea va dal 12 gennaio al 13 febbraio: tre giorni oltre le promozioni
    apri("2027-02-12");
    expect(screen.getByText("Come sarà")).toBeInTheDocument();
    testina().focus();
    await userEvent.keyboard("{ArrowLeft}{PageDown}{PageUp}{Home}");
    expect(onGiorno.mock.calls.map(([giorno]) => giorno)).toEqual(["2027-02-11", "2027-02-05", "2027-02-13", OGGI]);
  });

  it("trascinando il volantino si apre solo quando la testina si ferma", () => {
    apri();
    const mesi = screen.getByText("febbraio 2027").parentElement!;
    vi.spyOn(mesi, "getBoundingClientRect").mockReturnValue({ left: 0, width: 330 } as DOMRect);
    const muovi = (tipo: "pointerDown" | "pointerMove" | "pointerUp", clientX: number) => {
      const evento = createEvent[tipo](mesi, { button: 0 });
      // jsdom non ha PointerEvent: la posizione si aggiunge a mano
      Object.defineProperties(evento, { clientX: { value: clientX }, button: { value: 0 } });
      fireEvent(mesi, evento);
    };
    muovi("pointerDown", 85);
    muovi("pointerMove", 175);
    expect(screen.getByText("Come sarà")).toBeInTheDocument();
    expect(onGiorno).not.toHaveBeenCalled();
    muovi("pointerUp", 175);
    expect(onGiorno).toHaveBeenCalledExactlyOnceWith("2027-01-29");
  });
});
