/** Colori pronti, con il nome letto dai lettori di schermo. */
export const COLORI_PRONTI = [
  { nome: "Nero", valore: "#000000" },
  { nome: "Grigio scuro", valore: "#333333" },
  { nome: "Grigio", valore: "#666666" },
  { nome: "Grigio chiaro", valore: "#cccccc" },
  { nome: "Bianco", valore: "#ffffff" },
  { nome: "Rosso", valore: "#ff0000" },
  { nome: "Arancione", valore: "#ff6600" },
  { nome: "Giallo oro", valore: "#ffcc00" },
  { nome: "Giallo", valore: "#ffff00" },
  { nome: "Verde", valore: "#00a651" },
  { nome: "Verde acceso", valore: "#00ff00" },
  { nome: "Azzurro", valore: "#00ffff" },
  { nome: "Blu", valore: "#0066ff" },
  { nome: "Viola", valore: "#6600ff" },
  { nome: "Magenta", valore: "#ff00ff" },
  { nome: "Rosa", valore: "#ff0066" },
] as const;

export const ESADECIMALE = /^#[0-9a-f]{6}$/i;

/** Porta "rgb(255, 0, 0)" a "#ff0000"; lascia com'è ogni altra forma, per esempio "red". */
export function aEsadecimale(colore: string): string {
  const parti = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/.exec(colore);
  if (!parti) return colore;
  return `#${parti
    .slice(1, 4)
    .map((parte) => Number(parte).toString(16).padStart(2, "0"))
    .join("")}`;
}
