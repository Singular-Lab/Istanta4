// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import Dialog from ".";

function Finestra({ onClose }: { onClose: () => void }) {
  return (
    <Dialog open onClose={onClose}>
      <Dialog.Panel>
        <Dialog.Title onChiudi={onClose}>Nuovo formato</Dialog.Title>
        <Dialog.Description>Contenuto</Dialog.Description>
      </Dialog.Panel>
    </Dialog>
  );
}

describe("Dialog", () => {
  it("con onChiudi il titolo ha il pulsante per chiudere, che non entra nel nome della finestra", async () => {
    const onClose = vi.fn();
    render(<Finestra onClose={onClose} />);

    expect(await screen.findByRole("dialog", { name: "Nuovo formato" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Chiudi" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("il velo è neutro: niente gradiente colorato né sfocatura", async () => {
    render(<Finestra onClose={vi.fn()} />);
    await screen.findByRole("dialog");

    expect(document.querySelector(".bg-gradient-to-b")).toBeNull();
    expect(document.querySelector(".backdrop-blur-sm")).toBeNull();
    expect(document.querySelector(".bg-ardesia-900\\/40")).not.toBeNull();
  });
});
