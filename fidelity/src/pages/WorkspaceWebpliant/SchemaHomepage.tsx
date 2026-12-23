import { twMerge } from "@/utils/twMerge";

/** Altezza e tinta di ogni tipo di blocco, in proporzione a quanto spazio prende nella pagina vera. */
const FORME: Record<string, string> = {
  video: "h-12 bg-slate-300",
  banner: "h-8 bg-slate-300",
  image: "h-8 bg-slate-300",
  pdf_volantino: "h-10 bg-slate-300",
  html: "h-3 bg-slate-200",
  text: "h-2 w-3/4 bg-slate-200",
  space: "h-1 bg-transparent",
};

/** Blocchi che affiancano più schede: quante se ne disegnano. */
const SCHEDE: Record<string, number> = { carousel: 4, griglia_referenze: 4, row: 2, ricetta_ai: 3 };

/** Miniatura schematica di una homepage, disegnata dai tipi dei suoi blocchi. È solo decorativa. */
function SchemaHomepage({ blocchi, className }: { blocchi: string[]; className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={twMerge(
        "flex flex-col gap-1 overflow-hidden rounded-t-md border border-b-0 border-slate-200 bg-white p-2",
        className
      )}
    >
      {blocchi.map((tipo, indice) =>
        SCHEDE[tipo] ? (
          <div key={indice} className="flex flex-none gap-1">
            {Array.from({ length: SCHEDE[tipo] }, (_, i) => (
              <span key={i} className="h-7 flex-1 rounded-sm border border-slate-200 bg-slate-100" />
            ))}
          </div>
        ) : (
          <span key={indice} className={twMerge("block flex-none rounded-sm", FORME[tipo] ?? "h-5 bg-slate-200")} />
        )
      )}
    </div>
  );
}

export default SchemaHomepage;
