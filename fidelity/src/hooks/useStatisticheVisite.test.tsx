// @vitest-environment jsdom
import { act, cleanup, render, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCookieConsent, type CookiePreferences } from "./useCookieConsent";
import { CHIAVE_DISATTIVA_ANALYTICS, ID_GOOGLE_ANALYTICS, useStatisticheVisite } from "./useStatisticheVisite";

// Spec consenso-statistiche-webpliant, "Statistiche delle visite solo con il consenso": Google
// Analytics si carica solo con i cookie analitici accettati, parte senza ricaricare la pagina e
// smette di inviare dati quando il visitatore revoca il consenso. Prima partiva all'apertura.

const ga = vi.hoisted(() => {
  const analytics = { isInitialized: false, initialize: vi.fn(), set: vi.fn() };
  analytics.initialize.mockImplementation(() => {
    analytics.isInitialized = true;
  });
  return analytics;
});
vi.mock("react-ga4", () => ({ default: ga }));

const SOLO_NECESSARI: CookiePreferences = { necessary: true, analytics: false, marketing: false, preferences: false };
const TUTTI: CookiePreferences = { necessary: true, analytics: true, marketing: true, preferences: true };

const finestra = window as unknown as Record<string, unknown>;
const attendiImport = () => act(async () => {
  await new Promise((fine) => setTimeout(fine, 0));
});

/** La pagina del WebPliant: le statistiche e il banner, ciascuno con la sua istanza del consenso. */
function avvia() {
  let banner: ReturnType<typeof useCookieConsent> | undefined;
  function Banner() {
    banner = useCookieConsent();
    return null;
  }
  function Pagina() {
    useStatisticheVisite("area-1", "canale-1", true);
    return <Banner />;
  }
  render(<Pagina />);
  return {
    scegli: (preferenze: CookiePreferences) => act(async () => {
      banner!.updatePreferences(preferenze);
    }),
  };
}

beforeEach(() => {
  localStorage.clear();
  delete finestra[CHIAVE_DISATTIVA_ANALYTICS];
  ga.isInitialized = false;
  ga.initialize.mockClear();
  ga.set.mockClear();
});

afterEach(() => {
  cleanup();
});

describe("useStatisticheVisite", () => {
  it("alla prima visita, senza scelta, non carica Google Analytics", async () => {
    avvia();
    await attendiImport();

    expect(ga.initialize).not.toHaveBeenCalled();
    expect(ga.set).not.toHaveBeenCalled();
  });

  it("quando il visitatore accetta i cookie analitici dal banner parte subito, senza ricaricare", async () => {
    const { scegli } = avvia();
    await attendiImport();

    await scegli(TUTTI);
    await vi.waitFor(() => expect(ga.initialize).toHaveBeenCalledWith(ID_GOOGLE_ANALYTICS));

    expect(ga.set).toHaveBeenCalledWith(expect.objectContaining({ idArea: "area-1", idCanale: "canale-1" }));
    expect(finestra[CHIAVE_DISATTIVA_ANALYTICS]).toBe(false);
  });

  it("con i soli cookie necessari non carica Google Analytics", async () => {
    const { scegli } = avvia();

    await scegli(SOLO_NECESSARI);
    await attendiImport();

    expect(ga.initialize).not.toHaveBeenCalled();
  });

  it("con il consenso gia' dato parte all'apertura; revocato, non invia piu' dati", async () => {
    localStorage.setItem("cookie-consent", JSON.stringify(TUTTI));
    const { scegli } = avvia();
    await vi.waitFor(() => expect(ga.initialize).toHaveBeenCalledTimes(1));

    await scegli(SOLO_NECESSARI);

    expect(finestra[CHIAVE_DISATTIVA_ANALYTICS]).toBe(true);
  });

  it("riaccettato dopo la revoca riprende a inviare, senza inizializzare due volte", async () => {
    localStorage.setItem("cookie-consent", JSON.stringify(TUTTI));
    const { scegli } = avvia();
    await vi.waitFor(() => expect(ga.initialize).toHaveBeenCalledTimes(1));

    await scegli(SOLO_NECESSARI);
    await scegli(TUTTI);
    await attendiImport();

    expect(finestra[CHIAVE_DISATTIVA_ANALYTICS]).toBe(false);
    expect(ga.initialize).toHaveBeenCalledTimes(1);
  });

  it("fuori dalla produzione non parte nemmeno con il consenso", async () => {
    localStorage.setItem("cookie-consent", JSON.stringify(TUTTI));

    renderHook(() => useStatisticheVisite("area-1", "canale-1", false));
    await attendiImport();

    expect(ga.initialize).not.toHaveBeenCalled();
  });
});

describe("useCookieConsent", () => {
  it("due istanze nella stessa scheda restano allineate quando una salva la scelta", async () => {
    const prima = renderHook(() => useCookieConsent());
    const seconda = renderHook(() => useCookieConsent());
    expect(seconda.result.current.hasConsent).toBe(false);

    await act(async () => {
      prima.result.current.updatePreferences(TUTTI);
    });

    expect(seconda.result.current.hasConsent).toBe(true);
    expect(seconda.result.current.preferences).toEqual(TUTTI);

    await act(async () => {
      prima.result.current.clearConsent();
    });

    expect(seconda.result.current.hasConsent).toBe(false);
  });
});
