import { lazy, Suspense, type ComponentProps } from "react";
import type ClassicEditor from "../Ckeditor/ClassicEditor";
import Skeleton from "../Skeleton";

const Editor = lazy(() => import("../Ckeditor/ClassicEditor"));

type Props = Omit<ComponentProps<typeof ClassicEditor>, "versione" | "etichetta"> & { etichetta: string };

/**
 * Campo per note e istruzioni con grassetto, corsivo, elenchi e collegamenti. Restituisce testo
 * semplice finché non c'è formattazione, altrimenti HTML: si mostra con TestoFormattato.
 * L'editor si scarica solo quando serve, così le pagine che lo contengono non si appesantiscono.
 */
export default function EditorCompatto(props: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-[122px] rounded-control" />}>
      <Editor {...props} versione="compatta" />
    </Suspense>
  );
}
