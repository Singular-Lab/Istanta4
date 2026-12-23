import { useMemo } from "react";
import { sanitizeHtml } from "@/utils/sanitizeHtml";
import { twMerge } from "@/utils/twMerge";
import { eFormattato } from "../../../../lib/testo/testoFormattato";

/**
 * Mostra un testo scritto con EditorCompatto. I testi semplici, compresi quelli scritti prima
 * dell'editor, si vedono come testo con i loro "a capo"; gli HTML passano sempre da sanitizeHtml.
 */
export default function TestoFormattato({ testo, className }: { testo?: string | null; className?: string }) {
  const html = useMemo(() => (eFormattato(testo) ? sanitizeHtml(testo) : null), [testo]);
  if (!testo) return null;
  if (html === null) return <div className={twMerge("whitespace-pre-wrap break-words", className)}>{testo}</div>;
  return <div className={twMerge("testo-formattato", className)} dangerouslySetInnerHTML={{ __html: html }} />;
}
