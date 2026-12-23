// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const finti = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock("../../../lib/server_call", () => ({ ServerCall: { get: finti.get } }));

import { idPromoDalPercorso } from "@/hooks/usePromoName";
import { CHIAVE_GDO_CORRENTE, opzioniPromo, type GdoCorrente } from "@/query/condivise";
import {
  useFetchPuntoVenditaConsultazione,
  useFetchPuntoVenditaGestione,
  useFetchReferenzaPuntoVendita,
} from "@/query/query";
import { useDettaglioPromozioneVolantini } from "@/query/consultazione";
import { chiaveVolantinoDaCorreggere, useVolantinoDaCorreggere } from "@/query/correzioneVolantino";
import type { VolantinoDaCorreggere } from "../../../lib/correzioneVolantino/tipi";
import type { PuntoVenditaResponseDTO } from "../../../server/core/dto";
import SmartBreadcrumb from "./SmartBreadcrumb";

const PROMO = "11111111-2222-4333-8444-555555555555";
const KIT = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

// La GDO dell'utente si legge una volta per sessione: già in cache (null = senza GDO, prima voce FP)
// i test delle altre voci contano solo le richieste della pagina. DAL_SERVER = da chiedere al server.
const DAL_SERVER = "dal-server" as const;
const nuovoClient = (gdo: GdoCorrente | null | typeof DAL_SERVER = null) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 5 * 60 * 1000 } } });
  if (gdo !== DAL_SERVER) client.setQueryData(CHIAVE_GDO_CORRENTE, gdo);
  return client;
};

// La pagina del dettaglio promo legge la stessa query del breadcrumb
const PaginaPromo = ({ idPromo }: { idPromo: string }) => {
  const promo = useQuery(opzioniPromo(idPromo));
  return <p>Pagina: {promo.data?.nome ?? "..."}</p>;
};

const apri = (percorso: string, conPagina = false) =>
  render(
    <QueryClientProvider client={nuovoClient()}>
      <MemoryRouter initialEntries={[percorso]}>
        <SmartBreadcrumb />
        {conPagina && <PaginaPromo idPromo={PROMO} />}
      </MemoryRouter>
    </QueryClientProvider>
  );

const chiamatePromo = () => finti.get.mock.calls.filter(([url]) => String(url).startsWith("/promo/"));

describe("SmartBreadcrumb", () => {
  beforeEach(() => {
    sessionStorage.clear();
    finti.get.mockReset();
    finti.get.mockImplementation(async (url: string) => {
      if (url === `/promo/${PROMO}`) return { id: PROMO, nome: "Promo di Natale" };
      throw Object.assign(new Error("Not found"), { httpStatus: 404 });
    });
  });

  it("nel percorso di un kit chiede solo la promo, una volta, e non l'id del kit", async () => {
    apri(`/promozioni/in-corso/dettagli/${PROMO}/kits/${KIT}`);

    expect(await screen.findByText("Promo di Natale")).toBeInTheDocument();
    expect(screen.getByText(`${KIT.substring(0, 8)}...`)).toBeInTheDocument();
    expect(chiamatePromo()).toEqual([[`/promo/${PROMO}`]]);
  });

  it("con la pagina del dettaglio aperta breadcrumb e pagina fanno una sola richiesta della promo", async () => {
    apri(`/promozioni/storico/dettagli/${PROMO}`, true);

    expect(await screen.findByText("Pagina: Promo di Natale")).toBeInTheDocument();
    expect(screen.getByText("Promo di Natale")).toBeInTheDocument();
    expect(chiamatePromo()).toHaveLength(1);
  });

  it("fuori dalle rotte della promo non chiede nulla, anche con UUID nel percorso", async () => {
    apri(`/punti-vendita/${KIT}`);

    expect(screen.getByText(`${KIT.substring(0, 8)}...`)).toBeInTheDocument();
    await waitFor(() => expect(finti.get).not.toHaveBeenCalled());
  });

  it("con il nome già in sessione non chiede nulla", () => {
    sessionStorage.setItem(`promo_${PROMO}`, "Promo salvata");

    apri(`/promozioni/in-corso/dettagli/${PROMO}/kits/${KIT}`);

    expect(screen.getByText("Promo salvata")).toBeInTheDocument();
    expect(finti.get).not.toHaveBeenCalled();
  });

  it("salva in sessione il nome letto, come prima", async () => {
    apri(`/promozioni/in-corso/dettagli/${PROMO}`);

    await screen.findByText("Promo di Natale");

    await waitFor(() => expect(sessionStorage.getItem(`promo_${PROMO}`)).toBe("Promo di Natale"));
  });
});

describe("SmartBreadcrumb, etichette dei segmenti", () => {
  it("le sigle restano in maiuscolo e i marchi con la loro grafia", () => {
    apri("/ordini-di-stampa/ods-in-corso");
    expect(screen.getByText("Ordini di stampa")).toBeInTheDocument();
    expect(screen.getByText("ODS in corso")).toBeInTheDocument();
  });

  it("il segmento pop diventa POP, non Pop", () => {
    apri("/pop/storico");
    expect(screen.getByText("POP")).toBeInTheDocument();
    expect(screen.queryByText("Pop")).not.toBeInTheDocument();
    expect(screen.getByText("Storico")).toBeInTheDocument();
  });
});

describe("idPromoDalPercorso", () => {
  it("riconosce l'id che segue promozioni/{in-corso|storico}/dettagli", () => {
    expect(idPromoDalPercorso(["promozioni", "in-corso", "dettagli", PROMO, "kits", KIT])).toBe(PROMO);
    expect(idPromoDalPercorso(["promozioni", "storico", "dettagli", PROMO, "anteprima-tracciato", KIT])).toBe(PROMO);
  });

  it("non considera promo gli UUID di altre rotte né un segmento che non è un UUID", () => {
    expect(idPromoDalPercorso(["punti-vendita", PROMO])).toBeNull();
    expect(idPromoDalPercorso(["promozioni", "altro", "dettagli", PROMO])).toBeNull();
    expect(idPromoDalPercorso(["promozioni", "in-corso", "dettagli", "nuova"])).toBeNull();
  });
});

describe("SmartBreadcrumb nelle pagine dei punti vendita", () => {
  const PV = "33333333-4444-4555-8666-777777777777";
  // La chiave di una referenza non è un UUID e nell'indirizzo è codificata
  const CHIAVE = "d-Y29uZGltZW50byBjb24gdG9ubm8=";

  // Le pagine chiedono i loro dati con le query di query/query.tsx: il breadcrumb legge le stesse
  const PaginaConsultazione = () => {
    useFetchPuntoVenditaConsultazione(PV);
    return null;
  };
  const PaginaReferenza = () => {
    useFetchPuntoVenditaConsultazione(PV);
    useFetchReferenzaPuntoVendita(PV, CHIAVE);
    return null;
  };
  const PaginaGestione = ({ nome }: { nome: string }) => {
    useFetchPuntoVenditaGestione({ id: PV, nome, nome_display: "" } as PuntoVenditaResponseDTO);
    return null;
  };

  const apriPv = (percorso: string, pagina: ReactNode) =>
    render(
      <QueryClientProvider client={nuovoClient()}>
        <MemoryRouter initialEntries={[percorso]}>
          <SmartBreadcrumb />
          {pagina}
        </MemoryRouter>
      </QueryClientProvider>
    );

  const voci = () => screen.getAllByRole("listitem").map(voce => voce.textContent);

  beforeEach(() => {
    finti.get.mockReset();
    finti.get.mockImplementation(async (url: string) => {
      if (url === `/punti-vendita/${PV}`) return { id: PV, nome: "BOLOGNA SANT'ISAIA 67/2" };
      if (url === `/punti-vendita/${PV}/referenze/${encodeURIComponent(CHIAVE)}`) return { chiave: CHIAVE, nome: "Condimento con tonno" };
      throw Object.assign(new Error("Not found"), { httpStatus: 404 });
    });
  });

  it("la scheda di consultazione mostra il nome del punto vendita, leggibile, con la sola richiesta della pagina", async () => {
    apriPv(`/punti-vendita/${PV}`, <PaginaConsultazione />);

    // Il nome arriva in maiuscolo dall'anagrafica: come il titolo della scheda si legge come parole
    expect(await screen.findByText("Bologna Sant'Isaia 67/2")).toBeInTheDocument();
    expect(screen.queryByText(`${PV.substring(0, 8)}...`)).not.toBeInTheDocument();
    expect(finti.get).toHaveBeenCalledTimes(1);
  });

  it("una referenza mostra il nome del prodotto al posto della chiave", async () => {
    apriPv(`/punti-vendita/${PV}/referenze/${encodeURIComponent(CHIAVE)}`, <PaginaReferenza />);

    expect(await screen.findByText("Condimento con tonno")).toBeInTheDocument();
    await waitFor(() => expect(voci()).toEqual(["FP", "Punti vendita", "Bologna Sant'Isaia 67/2", "Condimento con tonno"]));
  });

  it("su una riga sola: ogni voce si tronca con il nome intero nel title, l'ultima prende lo spazio che resta", async () => {
    apriPv(`/punti-vendita/${PV}/referenze/${encodeURIComponent(CHIAVE)}`, <PaginaReferenza />);

    await screen.findByText("Condimento con tonno");
    const [fp, ...segmenti] = screen.getAllByRole("listitem");
    // Da sm FP non si restringe; su telefono cede spazio fino a 2,5 rem, per lasciare posto all'avatar
    expect(fp).toHaveClass("sm:flex-none", "shrink", "min-w-[2.5rem]");
    const intermedie = segmenti.slice(0, -1);
    const ultima = segmenti[segmenti.length - 1];
    for (const voce of intermedie) {
      const testo = voce.querySelector("[title]")!;
      expect(testo).toHaveAttribute("title", testo.textContent);
      expect(testo).toHaveClass("truncate");
      // Una larghezza massima, cedono spazio prima dell'ultima; su mobile non ci sono
      expect(voce).toHaveClass("max-w-[11rem]", "shrink-[8]", "max-sm:hidden");
    }
    expect(screen.getByTitle("Bologna Sant'Isaia 67/2")).toHaveTextContent("Bologna Sant'Isaia 67/2");
    // L'ultima senza larghezza massima: una riga con i puntini, anche su telefono (mai una lettera per riga)
    expect(ultima).toHaveClass("min-w-0");
    expect(ultima).not.toHaveClass("max-w-[11rem]");
    expect(screen.getByTitle("Condimento con tonno")).toHaveClass("block", "truncate");
    expect(screen.getByTitle("Condimento con tonno")).not.toHaveClass("max-sm:line-clamp-2", "max-sm:[overflow-wrap:anywhere]");
  });

  it("la gestione mostra il nome del punto vendita del loader, senza richieste", async () => {
    apriPv(`/gestione-interna/punti-vendita/${PV}`, <PaginaGestione nome="CONAD FIRENZE" />);

    expect(await screen.findByText("CONAD FIRENZE")).toBeInTheDocument();
    expect(voci()).toEqual(["FP", "Gestione interna", "Punti vendita", "CONAD FIRENZE"]);
    expect(finti.get).not.toHaveBeenCalled();
  });

  it("senza i dati della pagina resta l'id abbreviato e il breadcrumb non chiede nulla", async () => {
    apriPv(`/punti-vendita/${PV}`, null);

    expect(screen.getByText(`${PV.substring(0, 8)}...`)).toBeInTheDocument();
    await waitFor(() => expect(finti.get).not.toHaveBeenCalled());
  });
});

describe("SmartBreadcrumb nel dettaglio di consultazione della promozione", () => {
  // L'id della promo e' testo, non sempre un UUID
  const ID = "P2622_VOL_05-11-26";

  const PaginaPromozione = () => {
    useDettaglioPromozioneVolantini(ID);
    return null;
  };

  const apriPromozione = (pagina: ReactNode) =>
    render(
      <QueryClientProvider client={nuovoClient()}>
        <MemoryRouter initialEntries={[`/volantini/promozioni/${encodeURIComponent(ID)}`]}>
          <SmartBreadcrumb />
          {pagina}
        </MemoryRouter>
      </QueryClientProvider>
    );

  const voci = () => screen.getAllByRole("listitem").map(voce => voce.textContent);

  beforeEach(() => {
    finti.get.mockReset();
    finti.get.mockImplementation(async (url: string) => {
      // Con o senza i filtri di insegna e area: nome e periodo sono della promo
      if (url.split("?")[0] === `/consultazione/volantini/promozioni/${encodeURIComponent(ID)}`) {
        return { promo: { id: ID, nome: "Volantino 5-18 novembre", validitaDal: "2026-11-05", validitaAl: "2026-11-18" }, periodo: "attivi" };
      }
      throw Object.assign(new Error("Not found"), { httpStatus: 404 });
    });
  });

  it("mostra la vista Volantini del periodo e il nome della promo, non Promozioni né l'id", async () => {
    apriPromozione(<PaginaPromozione />);

    await waitFor(() => expect(voci()).toEqual(["FP", "Volantini Attivi", "Volantino 5-18 novembre"]));
    expect(screen.getByRole("link", { name: "Volantini Attivi" })).toHaveAttribute("href", "/volantini/attivi");
    expect(finti.get).toHaveBeenCalledTimes(1);
  });

  it("con i filtri di insegna e area della pagina dice lo stesso nome e la stessa vista", async () => {
    const PaginaFiltrata = () => {
      useDettaglioPromozioneVolantini(ID, { idArea: "a1a1a1a1-0000-4000-8000-000000000001" });
      return null;
    };
    apriPromozione(<PaginaFiltrata />);

    await waitFor(() => expect(voci()).toEqual(["FP", "Volantini Attivi", "Volantino 5-18 novembre"]));
    expect(finti.get).toHaveBeenCalledWith(expect.stringContaining("idArea=a1a1a1a1-0000-4000-8000-000000000001"));
  });

  it("senza i dati della pagina porta a Volantini e non chiede nulla", async () => {
    apriPromozione(null);

    expect(voci()).toEqual(["FP", "Volantini", "Promozione"]);
    await waitFor(() => expect(finti.get).not.toHaveBeenCalled());
  });
});

describe("SmartBreadcrumb, nome della GDO come prima voce", () => {
  const GDO: GdoCorrente = { id: "99999999-8888-4777-8666-555555555555", nome: "CONAD CENTRALE" };

  const apriConGdo = (gdo: GdoCorrente | null | typeof DAL_SERVER, startPage?: string) =>
    render(
      <QueryClientProvider client={nuovoClient(gdo)}>
        <MemoryRouter initialEntries={["/volantini/storico"]}>
          <SmartBreadcrumb startPage={startPage} />
        </MemoryRouter>
      </QueryClientProvider>
    );

  const voci = () => screen.getAllByRole("listitem").map(voce => voce.textContent);

  beforeEach(() => {
    finti.get.mockReset();
  });

  it("al posto di FP c'è il nome della GDO, che porta alla pagina iniziale", () => {
    apriConGdo(GDO, "/storico-volantini");

    expect(voci()).toEqual(["CONAD CENTRALE", "Volantini", "Storico"]);
    expect(screen.queryByText("FP")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "CONAD CENTRALE" })).toHaveAttribute("href", "/storico-volantini");
  });

  it("il nome si chiede al server una volta e sostituisce FP quando arriva", async () => {
    finti.get.mockImplementation(async (url: string) => {
      if (url === "/gdo/corrente") return GDO;
      throw Object.assign(new Error("Not found"), { httpStatus: 404 });
    });
    apriConGdo(DAL_SERVER);

    expect(voci()[0]).toBe("FP");
    await waitFor(() => expect(voci()).toEqual(["CONAD CENTRALE", "Volantini", "Storico"]));
    expect(finti.get.mock.calls).toEqual([["/gdo/corrente"]]);
  });

  it("senza GDO la prima voce resta FP", async () => {
    finti.get.mockResolvedValue(null);
    apriConGdo(DAL_SERVER);

    await waitFor(() => expect(finti.get).toHaveBeenCalledWith("/gdo/corrente"));
    expect(voci()).toEqual(["FP", "Volantini", "Storico"]);
  });

  it("se la lettura della GDO non riesce la prima voce resta FP", async () => {
    finti.get.mockRejectedValue(Object.assign(new Error("Errore del server"), { httpStatus: 500 }));
    apriConGdo(DAL_SERVER);

    await waitFor(() => expect(finti.get).toHaveBeenCalledWith("/gdo/corrente"));
    expect(voci()).toEqual(["FP", "Volantini", "Storico"]);
  });

  it("un nome lungo si tronca con i puntini e ha il nome intero come suggerimento", () => {
    const nome = "CONAD CENTRO NORD SOCIETA COOPERATIVA DEI DETTAGLIANTI";
    apriConGdo({ ...GDO, nome });

    const [prima] = screen.getAllByRole("listitem");
    // Da sm non cede spazio alle altre voci ma ha una larghezza massima; su telefono si restringe
    expect(prima).toHaveClass("sm:flex-none", "max-w-[9rem]", "sm:max-w-[12rem]", "shrink");
    expect(screen.getByTitle(nome)).toHaveClass("block", "truncate");
    expect(screen.getByTitle(nome)).toHaveTextContent(nome);
  });
});

describe("SmartBreadcrumb nella correzione di un volantino", () => {
  const VOLANTINO: VolantinoDaCorreggere = {
    kit: {
      id: KIT,
      titolo: "VOLANTINO_SSCNCY_SSTO_VOL",
      nomePromo: "Promo di Natale",
      area: "Toscana",
      canale: "Superstore",
      data: "2026-11-20",
      storico: false,
      idGdo: null,
      pubblicato: true,
    },
    pdf: null,
    pdfPrecedente: null,
    pagine: 0,
    referenze: [],
    righePuntiVendita: [],
  };

  // La pagina chiede il volantino con la sua query: il breadcrumb legge la stessa
  const PaginaCorrezione = () => {
    useVolantinoDaCorreggere(KIT);
    return null;
  };

  const apriCorrezione = (client: QueryClient, pagina: ReactNode = null) =>
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[`/sistema/correzione-volantini/${KIT}`]}>
          <SmartBreadcrumb />
          {pagina}
        </MemoryRouter>
      </QueryClientProvider>
    );

  const voci = () => screen.getAllByRole("listitem").map(voce => voce.textContent);

  beforeEach(() => {
    finti.get.mockReset();
    finti.get.mockImplementation(async (url: string) => {
      if (url === `/correzione-volantini/${KIT}`) return VOLANTINO;
      throw Object.assign(new Error("Not found"), { httpStatus: 404 });
    });
  });

  it("con il volantino in cache mostra il suo nome, come il titolo della pagina, al posto dell'id", () => {
    const client = nuovoClient();
    client.setQueryData(chiaveVolantinoDaCorreggere(KIT), VOLANTINO);
    apriCorrezione(client);

    expect(voci()).toEqual(["FP", "Sistema", "Correzione volantini", "Superstore Toscana"]);
    expect(finti.get).not.toHaveBeenCalled();
  });

  it("senza insegna né area il nome è quello della promozione", () => {
    const client = nuovoClient();
    client.setQueryData(chiaveVolantinoDaCorreggere(KIT), { ...VOLANTINO, kit: { ...VOLANTINO.kit, canale: "", area: "" } });
    apriCorrezione(client);

    expect(voci()).toEqual(["FP", "Sistema", "Correzione volantini", "Promo di Natale"]);
  });

  it("con la pagina aperta il nome arriva con la sola richiesta della pagina", async () => {
    apriCorrezione(nuovoClient(), <PaginaCorrezione />);

    await waitFor(() => expect(voci()).toEqual(["FP", "Sistema", "Correzione volantini", "Superstore Toscana"]));
    expect(finti.get.mock.calls).toEqual([[`/correzione-volantini/${KIT}`]]);
  });

  it("senza i dati della pagina resta l'id abbreviato e il breadcrumb non chiede nulla", async () => {
    apriCorrezione(nuovoClient());

    expect(voci()).toEqual(["FP", "Sistema", "Correzione volantini", `${KIT.substring(0, 8)}...`]);
    await waitFor(() => expect(finti.get).not.toHaveBeenCalled());
  });
});
