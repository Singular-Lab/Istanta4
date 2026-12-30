/** Le sole icone del sito (tracciati di Lucide, licenza ISC): <Lucide> porterebbe tutte quelle dell'app. */
const TRACCIATI = {
  aggiungi: "M5 12h14 M12 5v14",
  avanti: "m9 18 6-6-6-6",
  cerca: "m21 21-4.3-4.3 M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0",
  chiudi: "M18 6 6 18 M6 6l12 12",
  filtri: "M3 6h18 M7 12h10 M10 18h4",
  indietro: "m15 18-6-6 6-6",
  ingrandisci: "m21 21-4.3-4.3 M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0 M11 8v6 M8 11h6",
  lista:
    "m15 11-1 9 M19 11l-4-7 M2 11h20 M3.5 11l1.6 7.4a2 2 0 0 0 2 1.6h9.8a2 2 0 0 0 2-1.6l1.7-7.4 M4.5 15.5h15 M5 11l4-7 M9 11l1 9",
  riduci: "m21 21-4.3-4.3 M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0 M8 11h6",
  spunta: "M20 6 9 17l-5-5",
  volantino:
    "M12 7v14 M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z",
} as const;

export function Icona({ nome }: { nome: keyof typeof TRACCIATI }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={20}
      height={20}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className="flex-none"
    >
      <path d={TRACCIATI[nome]} />
    </svg>
  );
}
