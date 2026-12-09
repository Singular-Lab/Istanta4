// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { EVENTO_APRI_PREFERENZE_COOKIE } from "@/hooks/useCookieConsent";
import CookieConsent from "./CookieConsent";

// Spec consenso-statistiche-webpliant: il visitatore riapre le preferenze dei cookie dal piè di pagina
// anche dopo aver scelto, vede la scelta salvata e può revocare il consenso ai cookie analitici.
// Prima il banner compariva solo finché il visitatore non aveva scelto.

const TUTTI = { necessary: true, analytics: true, marketing: true, preferences: true };
const salvate = () => JSON.parse(localStorage.getItem("cookie-consent") ?? "null");

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
});

describe("CookieConsent", () => {
  it("dopo la scelta si riapre su richiesta, con la scelta salvata, e permette di revocare i cookie analitici", async () => {
    localStorage.setItem("cookie-consent", JSON.stringify(TUTTI));
    render(<CookieConsent />);
    expect(screen.queryByText("Gestione Cookie")).toBeNull();

    await act(async () => {
      window.dispatchEvent(new Event(EVENTO_APRI_PREFERENZE_COOKIE));
    });

    const analitici = screen.getByLabelText("Cookie analitici") as HTMLInputElement;
    expect(screen.getByText("Gestione Cookie")).toBeTruthy();
    expect(analitici.checked).toBe(true);

    fireEvent.click(analitici);
    fireEvent.click(screen.getByText("Salva Preferenze"));

    expect(salvate()).toMatchObject({ necessary: true, analytics: false });
    expect(screen.queryByText("Gestione Cookie")).toBeNull();
  });
});
