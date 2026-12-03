import Spinner from "@/components/Base/Spinner";
import { useEffect, useState } from "react";
import { useLocation, useNavigation } from "react-router-dom";

const RITARDO_MS = 200;

export default function IndicatoreNavigazione() {
  const { pathname } = useLocation();
  const { state } = useNavigation();
  const inCaricamento = state !== "idle" && !pathname.startsWith("/webpliant");
  const [visibile, setVisibile] = useState(false);

  useEffect(() => {
    if (!inCaricamento) {
      setVisibile(false);
      return;
    }

    const timer = window.setTimeout(() => setVisibile(true), RITARDO_MS);
    return () => window.clearTimeout(timer);
  }, [inCaricamento]);

  return (
    <div
      role="status"
      className="pointer-events-none fixed bottom-4 right-4 z-20 sm:right-6 xl:right-8"
    >
      {inCaricamento && visibile && (
        <span className="inline-flex items-center gap-2 rounded-control border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 shadow-sm dark:border-darkmode-400 dark:bg-darkmode-600 dark:text-slate-100">
          <Spinner decorativo size="sm" className="motion-reduce:animate-none" />
          Caricamento pagina...
        </span>
      )}
    </div>
  );
}
