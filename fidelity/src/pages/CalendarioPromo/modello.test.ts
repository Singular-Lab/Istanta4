import { describe, expect, it } from "vitest";
import type { PromoCalendario } from "../../../lib/consultazione/calendarioPromo";
import { eventiDelGiornoCalendario, rigaCalendario, sottotitoloCalendario, testoVolantini } from "./modello";

const promo = (id: string, volantiniPubblicati: number, altro: Partial<PromoCalendario> = {}): PromoCalendario => ({
  id,
  nome: `Promo ${id}`,
  dal: "2027-03-01",
  al: "2027-03-14",
  idGdo: "gdo",
  nomeGdo: null,
  volantiniPubblicati,
  kit: [],
  ...altro,
});

describe("modello del Calendario promo", () => {
  it("dice quanti volantini sono pubblicati, anche nessuno", () => {
    expect(testoVolantini(0)).toBe("Volantini non ancora pubblicati");
    expect(testoVolantini(1)).toBe("1 volantino pubblicato");
    expect(testoVolantini(3)).toBe("3 volantini pubblicati");
  });

  it("mette sotto il nome la GDO solo quando c'è, poi le date e i volantini", () => {
    expect(sottotitoloCalendario(promo("a", 1))).toBe("1 mar - 14 mar 2027, 1 volantino pubblicato");
    expect(sottotitoloCalendario(promo("a", 0, { nomeGdo: "Conad" }))).toBe("Conad, 1 mar - 14 mar 2027, Volantini non ancora pubblicati");
  });

  it("disegna solo la validità: piena con volantini pubblicati, grigia senza, e niente punti", () => {
    const piena = rigaCalendario(promo("a", 2));
    expect(piena.fasi).toEqual([{ tipo: "validita", dal: "2027-03-01", al: "2027-03-14", etichetta: "Valida" }]);
    expect(piena.punti).toBeUndefined();
    expect(rigaCalendario(promo("b", 0)).fasi[0].tipo).toBe("validita-neutra");
    expect(rigaCalendario(promo("c", 0, { nome: "" })).titolo).toBe("Promozione senza nome");
  });

  it("in un giorno elenca le promozioni valide, estremi compresi", () => {
    const promozioni = [promo("a", 1), promo("b", 0, { dal: "2027-03-15", al: "2027-03-30" })];
    expect(eventiDelGiornoCalendario(promozioni, "2027-03-14")).toEqual([{ id: "a", nome: "Promo a", cosa: "Valida" }]);
    expect(eventiDelGiornoCalendario(promozioni, "2027-03-15").map(evento => evento.id)).toEqual(["b"]);
    expect(eventiDelGiornoCalendario(promozioni, "2027-04-01")).toEqual([]);
  });
});
