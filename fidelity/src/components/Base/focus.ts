/**
 * Anello di focus unico dei comandi di Fidelity: compare solo con la tastiera (focus-visible),
 * pieno abbastanza da vedersi su bianco e sulla fascia blu dell'intestazione.
 */
export const ANELLO_FOCUS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-darkmode-700";

/**
 * Focus dei campi di testo: compare anche con il mouse, perché dice dove si sta scrivendo.
 * Bordo pieno nel colore primario più un alone leggero.
 */
export const FOCUS_CAMPO =
  "focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 dark:focus:border-slate-400 dark:focus:ring-slate-500/30";

/** Bordo dei campi a riposo e al passaggio del mouse. */
export const BORDO_CAMPO = "border-slate-300 hover:border-slate-400 dark:border-darkmode-400";
