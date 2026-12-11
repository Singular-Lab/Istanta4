import type { CSSProperties } from "react";
import { twMerge } from "@/utils/twMerge";

const PAROLE_VUOTE = new Set(["a", "al", "con", "da", "dal", "dei", "del", "della", "delle", "di", "e", "gli", "i", "il", "in", "la", "le", "lo", "per"]);

/**
 * Le iniziali di un nome, al massimo due: "Mario Rossi" → "MR", "Sapori & Dintorni" → "SD",
 * "Superstore" → "SU". Salta articoli e preposizioni ("Il Viaggiator Goloso" → "VG"), salvo
 * `saltaParoleVuote: false` per i nomi in cui contano ("Conad Per Me" → "CP"). Senza lettere usa
 * `sigla`, poi "?".
 */
export function iniziali(nome: string, sigla = "", { saltaParoleVuote = true }: { saltaParoleVuote?: boolean } = {}): string {
  const parole = nome
    .split(/[^\p{L}\p{N}]+/u)
    .filter((parola) => parola && !(saltaParoleVuote && PAROLE_VUOTE.has(parola.toLocaleLowerCase("it"))));
  if (parole.length >= 2) return (parole[0][0] + parole[1][0]).toLocaleUpperCase("it");
  if (parole.length === 1) return parole[0].slice(0, 2).toLocaleUpperCase("it");
  return sigla.slice(0, 2).toLocaleUpperCase("it") || "?";
}

/** Testo chiaro o scuro sopra un colore #rrggbb (o #rgb), perché le iniziali si leggano. */
export function testoSuColore(colore: string | null | undefined): "text-white" | "text-slate-900" | null {
  const esadecimale = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(colore?.trim() ?? "")?.[1];
  if (!esadecimale) return null;
  const pieno = esadecimale.length === 3 ? [...esadecimale].map((c) => c + c).join("") : esadecimale;
  const [r, g, b] = [0, 2, 4].map((i) => {
    const v = parseInt(pieno.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.36 ? "text-slate-900" : "text-white";
}

/** Colori degli avatar: la stessa chiave prende sempre lo stesso. */
export const COLORI_AVATAR = [
  "#3b82f6", "#ef4444", "#22c55e", "#f59e0b", "#8b5cf6",
  "#06b6d4", "#ec4899", "#f97316", "#84cc16", "#6366f1",
] as const;

/** Il colore stabile di una chiave (l'id dell'utente): stesso utente, stesso colore in tutta l'app. */
export function coloreDaChiave(chiave: string): string {
  let hash = 0;
  for (let i = 0; i < chiave.length; i++) hash = (hash * 31 + chiave.charCodeAt(i)) >>> 0;
  return COLORI_AVATAR[hash % COLORI_AVATAR.length];
}

const MISURE = {
  xs: "h-5 w-5 text-3xs",
  sm: "h-7 w-7 text-2xs",
  md: "h-9 w-9 text-xs",
  lg: "h-12 w-12 text-sm",
} as const;

interface AvatarProps {
  /** Nome della persona: le iniziali e il nome letto dai lettori di schermo. */
  nome: string;
  /** Chiave del colore, di solito l'id dell'utente; predefinita il nome. */
  chiave?: string;
  /** Foto: se c'è, al posto delle iniziali. */
  src?: string | null;
  misura?: keyof typeof MISURE;
  /** Accanto al nome scritto per intero: l'avatar non si legge una seconda volta. */
  decorativo?: boolean;
  title?: string;
  className?: string;
}

/** Cerchio con la foto o con le iniziali di una persona su un colore stabile. */
function Avatar({ nome, chiave, src, misura = "sm", decorativo = false, title, className }: AvatarProps) {
  const classi = twMerge("inline-flex flex-none items-center justify-center overflow-hidden rounded-full font-semibold", MISURE[misura], className);
  const accessibile = decorativo ? { "aria-hidden": true as const } : { role: "img", "aria-label": nome };

  if (src) {
    return (
      <span {...accessibile} title={title} className={classi}>
        <img src={src} alt="" className="h-full w-full object-cover" />
      </span>
    );
  }

  const colore = coloreDaChiave(chiave ?? nome);
  const stile: CSSProperties = { backgroundColor: colore };
  return (
    <span {...accessibile} title={title} className={twMerge(classi, testoSuColore(colore))} style={stile}>
      {iniziali(nome)}
    </span>
  );
}

export default Avatar;
