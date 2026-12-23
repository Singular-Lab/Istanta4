// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import TestoFormattato from ".";

describe("TestoFormattato", () => {
  it("mostra la formattazione", () => {
    render(<TestoFormattato testo="<p>Consegna <strong>domani</strong></p><ul><li>logo</li></ul>" />);
    expect(screen.getByText("domani").tagName).toBe("STRONG");
    expect(screen.getByRole("listitem")).toHaveTextContent("logo");
  });

  it("un testo semplice resta testo, con i suoi a capo e i suoi simboli", () => {
    const { container } = render(<TestoFormattato testo={"sconto < 10%\n<b>non è grassetto</b>"} />);
    expect(container.textContent).toBe("sconto < 10%\n<b>non è grassetto</b>");
    expect(container.firstElementChild).toHaveClass("whitespace-pre-wrap");
    expect(container.querySelector("b")).toBeNull();
  });

  it("toglie il codice pericoloso", () => {
    const { container } = render(
      <TestoFormattato testo={'<p onclick="x()">a<img src=x onerror="x()"><script>x()</script><a href="javascript:x()">b</a></p>'} />
    );
    expect(container.querySelector("img, script, [onclick], [onerror], [href]")).toBeNull();
  });

  it("senza testo non mostra niente", () => {
    const { container } = render(<TestoFormattato testo="" />);
    expect(container).toBeEmptyDOMElement();
  });
});
