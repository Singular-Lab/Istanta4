// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import EsempiChiamata from "./EsempiChiamata";
import { esempioChiamata, LINGUAGGI, linguaggioSalvato, salvaLinguaggio, type RichiestaEsempio } from "./esempiChiamata";

// Esempi di chiamata in più linguaggi: la richiesta costruita, pronta da incollare, senza mai la chiave.

const ORIGINE = "https://fidelity.example.com/";
const GET: RichiestaEsempio = { metodo: "GET", indirizzo: "/api/v1/q/volantini?valida_dal=oggi&campi=id%2Ccodice", json: null };
const JSON_POST = JSON.stringify({ campi: [{ campo: "codice", come: "nome" }], calcolati: [{ come: "t", funzione: "concat", argomenti: [{ valore: `l'apice "doppio" \\ e \` ` }, { campo: "codice" }] }] }, null, 2);
const POST: RichiestaEsempio = { metodo: "POST", indirizzo: "/api/v1/q/volantini", json: JSON_POST };

const lingue = LINGUAGGI.map((l) => l.valore);

describe("esempioChiamata", () => {
  it.each(lingue)("%s: la GET ha l'indirizzo completo, la chiave letta fuori dal codice e nessun corpo", (l) => {
    const e = esempioChiamata(l, GET, ORIGINE);
    expect(e).toContain("https://fidelity.example.com/api/v1/q/volantini?valida_dal=oggi&campi=id%2Ccodice");
    expect(e).not.toContain("//api/q");
    expect(e).toMatch(l === "curl" ? /x-api-key: LA_TUA_API_KEY/ : /FIDELITY_API_KEY/);
    expect(e).not.toContain("Content-Type");
    expect(e).not.toMatch(/fid_[0-9a-f]{20}/);
  });

  it.each(lingue)("%s: la POST porta l'indirizzo, il tipo del contenuto e il corpo JSON", (l) => {
    const e = esempioChiamata(l, POST, ORIGINE);
    expect(e).toContain("https://fidelity.example.com/api/v1/q/volantini");
    expect(e).toContain("application/json");
    // In C# la stringa è verbatim: le virgolette del JSON si raddoppiano
    expect(e).toContain(l === "csharp" ? '""funzione"": ""concat""' : '"funzione": "concat"');
    expect(e).toMatch(/POST|Post|post/);
  });

  it("il corpo con apici, virgolette, backslash e backtick non rompe i linguaggi che lo proteggono", () => {
    expect(esempioChiamata("curl", POST, ORIGINE)).toContain("l'\\''apice");
    expect(esempioChiamata("go", POST, ORIGINE)).toContain("` + \"`\" + `");
    expect(esempioChiamata("csharp", POST, ORIGINE)).toContain('@"');
    expect(esempioChiamata("csharp", POST, ORIGINE)).toContain('\\""doppio\\""');
    expect(esempioChiamata("java", POST, ORIGINE)).toContain('"""');
    expect(esempioChiamata("python", POST, ORIGINE)).toContain("'''");
    expect(esempioChiamata("php", POST, ORIGINE)).toContain("<<<'JSON'");
    expect(esempioChiamata("ruby", POST, ORIGINE)).toContain("<<~'JSON'");
  });

  it("il corpo JavaScript è un'espressione valida", () => {
    const e = esempioChiamata("javascript", POST, ORIGINE);
    expect(e).toContain(`JSON.stringify(${JSON_POST})`);
  });

  it("senza barra finale nell'origine l'indirizzo è lo stesso", () => {
    expect(esempioChiamata("curl", GET, "https://a.test")).toBe(esempioChiamata("curl", GET, "https://a.test/"));
  });
});

describe("EsempiChiamata", () => {
  beforeEach(() => window.localStorage.clear());

  it("parte da cURL e cambia esempio con la scelta, ricordandola", async () => {
    const utente = userEvent.setup();
    const { unmount } = render(<EsempiChiamata richiesta={GET} />);
    expect(document.body.textContent).toContain("curl -H");

    await utente.click(screen.getByRole("radio", { name: "Python" }));
    expect(document.body.textContent).toContain("requests.get");
    expect(document.body.textContent).not.toContain("curl -H");

    unmount();
    render(<EsempiChiamata richiesta={GET} />);
    expect(document.body.textContent).toContain("requests.get");
  });

  it("se il browser non permette di ricordare, funziona lo stesso", () => {
    const originale = Storage.prototype.getItem;
    Storage.prototype.getItem = () => { throw new Error("bloccato"); };
    try {
      expect(linguaggioSalvato()).toBe("curl");
      expect(() => salvaLinguaggio("go")).not.toThrow();
    } finally {
      Storage.prototype.getItem = originale;
    }
  });

  it("un valore salvato che non è un linguaggio vale cURL", () => {
    window.localStorage.setItem("fidelity.api.linguaggio", "cobol");
    expect(linguaggioSalvato()).toBe("curl");
  });
});
