import type { HTMLAttributes } from "react";

/**
 * Contenuto che si guarda soltanto: link, video e pulsanti non rispondono e non prendono il focus.
 * React 18 non conosce inert come booleano: passa come attributo.
 */
export const INERTE = { inert: "" } as unknown as HTMLAttributes<HTMLDivElement>;
