import SceltaFile from "@/components/Base/SceltaFile";
import { useNotification } from "@/context/NotificationContext";
import { useCaricaImmagineSito } from "@/query/sitoWeb";
import { PROPORZIONI_IMMAGINE } from "../../../../lib/sitoWeb/regia/validatori";
import type { ImmagineCaricata } from "../../../../lib/sitoWeb/tipi";

/** Larghezza divisa altezza; undefined se il browser non la legge o se e' una striscia. */
async function misura(file: File): Promise<number | undefined> {
  try {
    const { width, height } = await createImageBitmap(file);
    const proporzione = Math.round((width / height) * 1000) / 1000;
    return proporzione >= PROPORZIONI_IMMAGINE.minima && proporzione <= PROPORZIONI_IMMAGINE.massima ? proporzione : undefined;
  } catch {
    return undefined;
  }
}

/** Carica un'immagine della pagina: chi la riceve la mette nella sezione, che poi va salvata. */
export function CaricaImmagine({
  etichetta,
  icona,
  onCaricata,
}: {
  etichetta: string;
  icona: string;
  onCaricata: (immagine: ImmagineCaricata, proporzione: number | undefined) => void;
}) {
  const carica = useCaricaImmagineSito();
  const { showNotification } = useNotification();

  const invia = async (file: File) => {
    try {
      const [immagine, proporzione] = await Promise.all([carica.mutateAsync(file), misura(file)]);
      onCaricata(immagine, proporzione);
    } catch (errore) {
      showNotification({ titolo: "Immagine non caricata", dettaglio: (errore as Error).message }, { variant: "error" });
    }
  };

  return (
    <SceltaFile
      etichetta={etichetta}
      icona={icona}
      accept="image/jpeg,image/png,image/webp"
      size="sm"
      loading={carica.isPending}
      onScelta={([file]) => void invia(file)}
    />
  );
}
