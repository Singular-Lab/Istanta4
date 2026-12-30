import Alert from "@/components/Base/Alert";
import Button from "@/components/Base/Button";

/** Due persone sulla stessa pagina: chi ha modifiche non salvate sceglie che cosa tenere. */
export const AvvisoConflitto = ({ onUniscile, onUsaLeSue }: { onUniscile: () => void; onUsaLeSue: () => void }) => (
  <Alert variant="soft-warning" icona="TriangleAlert" titolo="Un'altra persona ha cambiato questa pagina" className="px-4 py-3 text-sm">
    <p className="text-slate-700">
      Se tieni le tue modifiche, restano anche le sue: dove avete cambiato la stessa cosa vale la tua, ma quello che ha nascosto o eliminato non torna. Controlla l'anteprima prima di pubblicare.
    </p>
    <div className="mt-3 flex flex-wrap gap-2">
      <Button type="button" variant="primary" size="sm" onClick={onUniscile}>
        Tieni le mie modifiche
      </Button>
      <Button type="button" variant="outline-secondary" size="sm" onClick={onUsaLeSue}>
        Usa i dati nuovi
      </Button>
    </div>
  </Alert>
);
