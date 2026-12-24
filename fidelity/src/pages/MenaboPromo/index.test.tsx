// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import MenaboPromo from "./index";

// Lista sostituita con il menabò aperto (spec menabo-promo, proposta SGP-C9003FCB8746).

const finti = vi.hoisted(() => ({ dato: {} as Record<string, unknown>, smontato: vi.fn() }));

vi.mock("@/components/SessionChecker", () => ({ default: (pagina: unknown) => pagina }));
vi.mock("@/components/Base/SoloDaComputer", () => ({ soloDaComputer: (pagina: unknown) => pagina }));
vi.mock("@/hooks/useSocket", () => ({ SocketProvider: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("@/context/UserContext", () => ({ useUser: () => ({ user: { id: 1 } }) }));
vi.mock("@/context/NotificationContext", () => ({ useNotification: () => ({ notifica: {} }) }));
vi.mock("./useMenaboPresence", () => {
    const presenza = { allPresences: {}, isKicked: false, kickedInfo: null, joinDivision() {}, leaveDivision() {}, kickEditor() {}, clearKicked() {} };
    return { useMenaboPresence: () => presenza };
});
vi.mock("@/query/query", () => ({
    useFetchDatoPerMenabo: () => finti.dato,
    useFetchRegoleMenabo: () => ({ data: undefined }),
    useFetchMenaboLayout: () => ({ data: null }),
    useSaveMenaboLayout: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("./MenaboCanvas", async () => {
    const { useEffect } = await import("react");
    return {
        default: function CanvasFinto() {
            useEffect(() => () => { finti.smontato(); }, []);
            return <div data-testid="canvas" />;
        },
    };
});

const risultato = { tipoDivisione: "canale", risultati: [] };
const errore = { isLoading: false, isError: true, error: new Error("Risultati non trovati"), refetch: vi.fn() };

const pagina = () => (
    <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/menabo/P1"]}>
            <Routes><Route path="/menabo/:idPromo" element={<MenaboPromo />} /></Routes>
        </MemoryRouter>
    </QueryClientProvider>
);

beforeEach(() => { finti.smontato.mockClear(); });

describe("menabò senza il risultato dell'analisi", () => {
    it("resta aperto se il risultato viene tolto mentre ci si lavora", () => {
        finti.dato = { data: risultato, isLoading: false, isError: false };
        const { rerender } = render(pagina());

        finti.dato = { ...errore, data: risultato };
        rerender(pagina());

        expect(screen.getByTestId("canvas")).toBeInTheDocument();
        expect(finti.smontato).not.toHaveBeenCalled();
        expect(screen.queryByText("Menabò non disponibile")).not.toBeInTheDocument();
    });

    it("mostra l'errore se non ci sono dati caricati", () => {
        finti.dato = { ...errore, data: undefined };
        render(pagina());

        expect(screen.getByText("Menabò non disponibile")).toBeInTheDocument();
        expect(screen.queryByTestId("canvas")).not.toBeInTheDocument();
    });
});
