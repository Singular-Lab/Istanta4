// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { HubNewsDTO } from "../../../../lib/types";
import NewsCard from "./NewsCard";

const apri = (contenuto: string) =>
  render(
    <NewsCard
      index={0}
      news={{ id: "n1", titolo: "Novità", contenuto, tipo: "info", data_pubblicazione: "2026-12-23T10:00:00Z" } as unknown as HubNewsDTO}
    />
  );

describe("NewsCard", () => {
  it("mostra la formattazione scritta nell'editor su un fondo chiaro", () => {
    apri('<p style="text-align: center;"><span style="color: rgb(255, 0, 0);">rosso</span> <s>barrato</s></p>');
    const rosso = screen.getByText("rosso");
    expect(rosso).toHaveStyle({ color: "rgb(255, 0, 0)" });
    expect(rosso.closest("p")).toHaveStyle({ textAlign: "center" });
    expect(screen.getByText("barrato").tagName).toBe("S");
    expect(rosso.closest(".testo-formattato")).toHaveClass("sempre-chiaro");
  });

  it("segue il tema quando il testo non ha colori propri", () => {
    apri("<ul><li>voce</li></ul>");
    expect(screen.getByText("voce").closest(".testo-formattato")).not.toHaveClass("sempre-chiaro");
  });
});
