// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import AnteprimaReferenze, {
    type AnteprimaReferenzeProps,
    type RecordPreviewItem,
    type SchedaAnteprima,
    type UnioneAnteprima,
} from "./AnteprimaReferenze";

// Pannello di anteprima del menabò su schermi piccoli (spec menabo-promo, proposte SGP-DEC28A67420B
// e SGP-A8F1252DC7CF): le referenze hanno tutto lo spazio del pannello e, per i clienti con l'unione
// dei gruppi, l'unione sta in una scheda a parte.

const referenza = (codice: string, descrizione: string): RecordPreviewItem => ({
    codice,
    descrizione,
    record: { "Referenza.Codice": codice },
});

const REFERENZE = [referenza("100200", "LATTE INTERO 1 L"), referenza("100201", "LATTE PARZIALMENTE SCREMATO 1 L")];

function unione(parziale: Partial<UnioneAnteprima> = {}): UnioneAnteprima {
    return {
        gruppiUniti: [],
        nessunAltroGruppo: false,
        gruppi: [
            { groupId: "g-vivi", label: "SPECIALE VIVIVERDE 25%", pagine: [5], giaUnito: false, spuntato: false },
            { groupId: "g-pane", label: "FRESCHI · PANE", pagine: [10], giaUnito: false, spuntato: false },
        ],
        scelti: 0,
        ricerca: "",
        onRicerca: vi.fn(),
        onAlterna: vi.fn(),
        onUnisci: vi.fn(),
        onSciogli: vi.fn(),
        ...parziale,
    };
}

function props(parziale: Partial<AnteprimaReferenzeProps> = {}): AnteprimaReferenzeProps {
    return {
        titolo: "PROMO SOCI ESCLUSIVO LATTE",
        colore: "#3b82f6",
        referenze: REFERENZE,
        pagine: "3 di 3-4",
        campiAnteprima: [],
        codiciCopiati: false,
        onCopiaCodici: vi.fn(),
        onChiudi: vi.fn(),
        scheda: "referenze",
        onScheda: vi.fn(),
        ...parziale,
    };
}

/** Il menabò tiene la scheda nel proprio stato: qui la tiene il contenitore del test. */
function ConScheda({ iniziale = "referenze", ...resto }: Partial<AnteprimaReferenzeProps> & { iniziale?: SchedaAnteprima }) {
    const [scheda, setScheda] = useState<SchedaAnteprima>(iniziale);
    return <AnteprimaReferenze {...props({ unione: unione(), ...resto })} scheda={scheda} onScheda={setScheda} />;
}

describe("menabò: pannello di anteprima delle referenze", () => {
    it("senza l'unione dei gruppi mostra solo le referenze, senza schede", () => {
        render(<AnteprimaReferenze {...props()} />);

        expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
        expect(screen.getByText("100200")).toBeVisible();
        expect(screen.getByText("LATTE PARZIALMENTE SCREMATO 1 L")).toBeVisible();
        expect(screen.queryByTestId("menabo-unione")).not.toBeInTheDocument();
    });

    it("riassume referenze e pagine in una riga sotto il titolo", () => {
        render(<AnteprimaReferenze {...props()} />);

        expect(screen.getByTestId("menabo-anteprima-riepilogo")).toHaveTextContent("2 referenze · pagina 3 di 3-4");
    });

    it("con una sola referenza usa il singolare", () => {
        render(<AnteprimaReferenze {...props({ referenze: [REFERENZE[0]], pagine: "2" })} />);

        expect(screen.getByTestId("menabo-anteprima-riepilogo")).toHaveTextContent("1 referenza · pagina 2");
    });

    it("con l'unione dei gruppi si apre sulla scheda Referenze, con le referenze e senza l'elenco dell'unione", () => {
        render(<ConScheda />);

        expect(screen.getByRole("radiogroup", { name: "Contenuto del pannello" })).toBeInTheDocument();
        expect(screen.getByRole("radio", { name: "Referenze 2" })).toHaveAttribute("aria-checked", "true");
        expect(screen.getByRole("radio", { name: "Unione di gruppi" })).toHaveAttribute("aria-checked", "false");
        expect(screen.getByText("LATTE INTERO 1 L")).toBeVisible();
        expect(screen.queryByTestId("menabo-unione-elenco")).not.toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Unisci" })).not.toBeInTheDocument();
    });

    it("la scheda Unione di gruppi mostra ricerca, elenco e «Unisci» al posto delle referenze", () => {
        render(<ConScheda />);

        fireEvent.click(screen.getByRole("radio", { name: "Unione di gruppi" }));

        expect(screen.getByRole("searchbox", { name: "Cerca fra i gruppi da unire" })).toBeVisible();
        const elenco = screen.getByTestId("menabo-unione-elenco");
        expect(within(elenco).getByLabelText(/SPECIALE VIVIVERDE 25%/)).not.toBeChecked();
        expect(within(elenco).getByLabelText(/FRESCHI · PANE/)).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Unisci" })).toBeDisabled();
        expect(screen.queryByText("LATTE INTERO 1 L")).not.toBeInTheDocument();
    });

    it("aperta da fuori, come fa il Ctrl+clic in pagina, la scheda dell'unione mostra il gruppo spuntato", () => {
        const onAlterna = vi.fn();
        const onUnisci = vi.fn();
        const gruppi = unione().gruppi.map(g => g.groupId === "g-pane" ? { ...g, spuntato: true } : g);
        render(<ConScheda iniziale="unione" unione={unione({ gruppi, scelti: 1, onAlterna, onUnisci })} />);

        const elenco = screen.getByTestId("menabo-unione-elenco");
        expect(within(elenco).getByLabelText(/FRESCHI · PANE/)).toBeChecked();
        fireEvent.click(screen.getByRole("button", { name: "Unisci" }));
        expect(onUnisci).toHaveBeenCalledTimes(1);

        fireEvent.click(within(elenco).getByLabelText(/SPECIALE VIVIVERDE 25%/));
        expect(onAlterna).toHaveBeenCalledWith("g-vivi");
    });

    it("la scheda scelta resta aperta quando si seleziona un altro gruppo", () => {
        const { rerender } = render(<ConScheda />);
        fireEvent.click(screen.getByRole("radio", { name: "Unione di gruppi" }));

        rerender(<ConScheda titolo="FRESCHI · PANE" referenze={[REFERENZE[1]]} />);

        expect(screen.getByRole("heading", { name: "FRESCHI · PANE" })).toBeInTheDocument();
        expect(screen.getByRole("radio", { name: "Unione di gruppi" })).toHaveAttribute("aria-checked", "true");
        expect(screen.getByTestId("menabo-unione-elenco")).toBeInTheDocument();
    });

    it("per un gruppo già unito mostra l'unione, i suoi gruppi e i comandi per scioglierla o allargarla", () => {
        const onSciogli = vi.fn();
        const gruppi = unione().gruppi.map(g => g.groupId === "g-vivi" ? { ...g, giaUnito: true, spuntato: true } : g);
        render(
            <ConScheda
                iniziale="unione"
                unione={unione({
                    numero: 2,
                    gruppiUniti: [
                        { groupId: "g-latte", label: "PROMO SOCI ESCLUSIVO LATTE", pagine: [3, 4] },
                        { groupId: "g-vivi", label: "SPECIALE VIVIVERDE 25%", pagine: [] },
                    ],
                    gruppi,
                    onSciogli,
                })}
            />,
        );

        expect(screen.getByText(/Unione 2: le referenze di questi gruppi/)).toBeVisible();
        const pagine = screen.getByTestId("menabo-unione-pagine");
        expect(pagine).toHaveTextContent("PROMO SOCI ESCLUSIVO LATTE· pag. 3, 4");
        expect(pagine).toHaveTextContent("SPECIALE VIVIVERDE 25%· non collocato");
        const giaUnito = within(screen.getByTestId("menabo-unione-elenco")).getByLabelText(/SPECIALE VIVIVERDE 25%/);
        expect(giaUnito).toBeChecked();
        expect(giaUnito).toBeDisabled();
        expect(screen.getByRole("button", { name: "Aggiungi all'unione" })).toBeDisabled();

        fireEvent.click(screen.getByRole("button", { name: "Sciogli unione" }));
        expect(onSciogli).toHaveBeenCalledTimes(1);
    });

    it("con nessun altro gruppo nel menabò lo dice nell'elenco", () => {
        render(<ConScheda iniziale="unione" unione={unione({ nessunAltroGruppo: true, gruppi: [] })} />);

        expect(screen.getByTestId("menabo-unione-elenco")).toHaveTextContent("Nessun altro gruppo nel menabò.");
    });

    // jsdom non calcola il layout: qui si controlla che gli elenchi si restringano e scorrano dentro il
    // pannello invece di avere un'altezza fissa. L'altezza vera si verifica nel browser.
    it("referenze ed elenco dell'unione scorrono dentro il pannello, che non lascia uscire niente", () => {
        const { unmount } = render(<ConScheda />);
        expect(screen.getByRole("complementary", { name: "Anteprima referenze" })).toHaveClass("overflow-hidden");
        expect(screen.getByTestId("menabo-anteprima-referenze")).toHaveClass("min-h-0", "flex-1", "overflow-y-auto");
        unmount();

        render(<ConScheda iniziale="unione" />);
        const elenco = screen.getByTestId("menabo-unione-elenco");
        expect(elenco).toHaveClass("min-h-0", "flex-1", "overflow-y-auto");
        expect(elenco.className).not.toMatch(/max-h-|min-h-40/);
    });
});
