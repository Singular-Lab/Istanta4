// CSS del sito delle offerte (src/sito/sito.css): la configurazione dell'app con meno file da leggere.
// Nessun token qui: nell'anteprima interna gli stessi componenti prendono le classi da
// tailwind.config.js, e un token solo del sito li' non avrebbe regole.
import app from './tailwind.config.js';

export default /** @type {import('tailwindcss').Config} */({
    presets: [app],
    content: [
        './src/sito/**/*.{ts,tsx}',
        './src/components/Sfogliabile/**/*.{ts,tsx}',
        '!./src/**/*.test.{ts,tsx}',
    ],
});
