// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import RiscontroSpostamento from "./RiscontroSpostamento";

// Riscontro dello spostamento di un gruppo nel menabò (spec menabo-promo, proposta SGP-32FA06D4CA57).

const striscia = () => screen.getByRole("status", { name: "Spostamento del gruppo" });

describe("RiscontroSpostamento", () => {
    it("senza messaggio resta vuota, pronta ad annunciarlo", () => {
        render(<RiscontroSpostamento riscontro={null} />);
        expect(striscia()).toBeEmptyDOMElement();
    });

    it("mostra titolo e dettaglio, senza comandi durante il trascinamento", () => {
        render(<RiscontroSpostamento riscontro={{ tono: "attenzione", titolo: "Pagina 7 piena", dettaglio: "Andrà altrove" }} />);
        expect(striscia()).toHaveTextContent("Pagina 7 piena");
        expect(striscia()).toHaveTextContent("Andrà altrove");
        expect(within(striscia()).queryByRole("button")).toBeNull();
    });

    it("lascia passare il puntatore, tranne che sui comandi", () => {
        render(<RiscontroSpostamento riscontro={{ tono: "info", titolo: "Spostato" }} onAnnulla={vi.fn()} onChiudi={vi.fn()} />);
        expect(striscia()).toHaveClass("pointer-events-none");
        for (const comando of within(striscia()).getAllByRole("button")) expect(comando).toHaveClass("pointer-events-auto");
    });

    it("a spostamento fatto offre Annulla e la chiusura", () => {
        const onAnnulla = vi.fn();
        const onChiudi = vi.fn();
        render(<RiscontroSpostamento riscontro={{ tono: "info", titolo: "Spostato" }} onAnnulla={onAnnulla} onChiudi={onChiudi} />);
        fireEvent.click(screen.getByRole("button", { name: "Annulla" }));
        fireEvent.click(screen.getByRole("button", { name: "Chiudi il messaggio" }));
        expect(onAnnulla).toHaveBeenCalledTimes(1);
        expect(onChiudi).toHaveBeenCalledTimes(1);
    });
});
