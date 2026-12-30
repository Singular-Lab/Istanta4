import type { ReactNode } from "react";

const MISURE = {
  /** Il titolo della pagina quando non c'e' quello disegnato. */
  apertura: "text-[length:calc(2.5rem*var(--sito-scala-titoli))] sm:text-[length:calc(3.25rem*var(--sito-scala-titoli))] lg:text-[length:calc(4rem*var(--sito-scala-titoli))]",
  /** Lo stesso titolo sopra quello disegnato. */
  riga: "text-[length:calc(1.125rem*var(--sito-scala-titoli))] sm:text-[length:calc(1.375rem*var(--sito-scala-titoli))]",
  capitolo: "text-[length:calc(2rem*var(--sito-scala-titoli))] sm:text-[length:calc(3rem*var(--sito-scala-titoli))]",
  sezione: "text-[length:calc(1.5rem*var(--sito-scala-titoli))] sm:text-[length:calc(1.875rem*var(--sito-scala-titoli))]",
  gruppo: "text-[length:calc(1.25rem*var(--sito-scala-titoli))]",
} as const;

interface TitoloProps {
  livello: "h1" | "h2" | "h3";
  misura: keyof typeof MISURE;
  children: ReactNode;
}

/** Un titolo con il font della GDO. Font, peso e spaziatura sono espliciti: nell'app h1, h2 e h3 ne hanno altri. */
export function Titolo({ livello: Livello, misura, children }: TitoloProps) {
  return (
    <Livello
      className={`text-balance break-words leading-[1.02] tracking-normal [font-family:var(--sito-titoli)] [font-weight:var(--sito-peso-titoli)] [text-transform:var(--sito-lettere-titoli)] ${MISURE[misura]}`}
    >
      {children}
    </Livello>
  );
}
