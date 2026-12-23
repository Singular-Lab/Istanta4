/* -------------------------------------------------------------------------- */
/*  IMPORT                                                                    */
/* -------------------------------------------------------------------------- */
import forms from '@tailwindcss/forms';
import colors from 'tailwindcss/colors.js';
import plugin from 'tailwindcss/plugin';
/** Converte un colore HEX in spazio-separato RGB: es. "#ff00aa" → "255 0 170" */
const toRGB = (value) => {
    // Handle hex colors
    if (value.startsWith('#')) {
        const hex = value.replace('#', '');
        const r = parseInt(hex.substring(0, 2), 16);
        const g = parseInt(hex.substring(2, 4), 16);
        const b = parseInt(hex.substring(4, 6), 16);
        return `${r} ${g} ${b}`;
    }

    // Handle rgb/rgba colors
    if (value.startsWith('rgb')) {
        const matches = value.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
        if (matches) {
            return `${matches[1]} ${matches[2]} ${matches[3]}`;
        }
    }

    return null;
};

/* -------------------------------------------------------------------------- */
/*  TEMA CHIARO E SCURO                                                       */
/* -------------------------------------------------------------------------- */
// I colori che cambiano con il tema passano da variabili CSS: la classe "dark" su <html> le
// riassegna e ogni classe Tailwind (bg-white, text-slate-600, border-slate-200...) segue da sola,
// senza varianti dark: nei componenti. Nel tema chiaro i valori sono quelli di sempre.

/**
 * Scala slate: nel tema scuro si inverte per ruolo (gli sfondi chiari diventano scuri, i testi scuri
 * chiari). I grigi scuri sono neutri, non bluastri: il blu resta al marchio.
 */
export const NEUTRI = {
    chiaro: colors.slate,
    scuro: {
        50: '#202023', // tinta leggera su una card (righe al passaggio, sfondi secondari)
        100: '#26262a',
        200: '#323237', // bordi e separatori
        300: '#424248',
        400: '#6f6f78', // segnaposto, icone tenui
        500: '#9a9aa3', // testo secondario
        600: '#b4b4bc', // testo
        700: '#cdcdd3',
        800: '#e2e2e6', // titoli
        900: '#efeff1',
        950: '#f8f8f9',
    },
};

/** Fondo delle card e dei campi: bg-white, from-white, to-white. text-white resta bianco. */
export const SUPERFICIE = { chiaro: '#ffffff', scuro: '#1a1a1d' };

/** Fondo della pagina dietro le card, nel tema scuro (nel chiaro la sfumatura slate di sempre). */
export const FONDO_PAGINA_SCURO = { alto: '#121214', basso: '#0e0e10' };

/**
 * Colori di stato: lo sfondo (bg-primary con testo bianco) e il colore usato come testo, bordo o icona.
 * Nel tema scuro il testo deve staccarsi dal fondo scuro, lo sfondo deve reggere il testo bianco: servono due valori.
 */
export const STATI = {
    chiaro: {
        primary: { sfondo: '#03045e', testo: '#03045e' },
        success: { sfondo: colors.teal['600'], testo: colors.teal['600'] },
        info: { sfondo: colors.cyan['600'], testo: colors.cyan['600'] },
        warning: { sfondo: colors.yellow['600'], testo: colors.yellow['600'] },
        pending: { sfondo: colors.orange['700'], testo: colors.orange['700'] },
        danger: { sfondo: colors.red['700'], testo: colors.red['700'] },
        secondary: { sfondo: colors.slate['200'], testo: colors.slate['200'] },
        light: { sfondo: colors.slate['100'], testo: colors.slate['100'] },
    },
    scuro: {
        // Navy del marchio schiarito quanto basta: regge il testo bianco e si stacca dalla card, senza l'indaco acceso
        primary: { sfondo: '#26349a', testo: '#a9b6e4' },
        success: { sfondo: colors.teal['600'], testo: colors.teal['400'] },
        info: { sfondo: colors.cyan['600'], testo: colors.cyan['400'] },
        warning: { sfondo: colors.yellow['600'], testo: colors.yellow['400'] },
        pending: { sfondo: colors.orange['700'], testo: colors.orange['400'] },
        danger: { sfondo: colors.red['600'], testo: colors.red['400'] },
        secondary: { sfondo: '#323237', testo: '#323237' },
        light: { sfondo: '#26262a', testo: '#26262a' },
    },
};

/**
 * Il blu del marchio (theme-1) usato come sfondo pieno (barre, pastiglie) o come testo, bordo e icona.
 * --color-theme-1 resta il navy della fascia in alto in entrambi i temi.
 */
export const MARCHIO = {
    chiaro: { sfondo: '#03045e', testo: '#03045e' },
    scuro: { sfondo: '#26349a', testo: '#a9b6e4' },
};

/**
 * Badge (pastiglie di stato): uguali nei due temi, fondo pastello e testo scuro, come le convenzioni
 * dello stile E. Restano riconoscibili a colpo d'occhio anche sul fondo scuro.
 */
const TONI_BADGE = {
    'pastiglia-sfondo': '#e9edf7', 'pastiglia-testo': '#03045e',
    'info-sfondo': '#e0f2fe', 'info-testo': '#075985',
    'errore-sfondo': '#fee2e2', 'errore-testo': '#b42318',
    'attenzione-sfondo': '#fef3c7', 'attenzione-testo': '#92400e',
    'ok-sfondo': '#ccfbf1', 'ok-testo': '#115e59',
    // Bordi delle pastiglie (Badge): i -200 delle stesse tinte
    'info-bordo': '#bae6fd', 'errore-bordo': '#fecaca', 'attenzione-bordo': '#fde68a', 'ok-bordo': '#99f6e4',
};

/** Toni del menu laterale e dei badge (convenzioni dello stile E), come variabili --tono-*. */
export const TONI = {
    chiaro: {
        'bordo-tenue': '#e3e6eb',
        'bordo-tenue-forte': '#d5dae2',
        'testo-tenue': '#6b7280',
        'marchio': '#03045e',
        'marchio-tenue': '#e9edf7',
        ...TONI_BADGE,
    },
    scuro: {
        'bordo-tenue': '#2e2e33',
        'bordo-tenue-forte': '#3d3d44',
        'testo-tenue': '#9a9aa3',
        'marchio': '#c3cbef',
        'marchio-tenue': '#1c2147',
        ...TONI_BADGE,
    },
};

/**
 * Tinte delle tonalità (rosso, ambra, verde acqua...) nel tema scuro. Le classi chiare restano
 * com'erano; sotto .dark i fondi pastello diventano un velo della stessa tinta, i testi scuri si
 * schiariscono e i bordi pastello si scuriscono. Chiave: la classe di Tailwind; valore: la regola
 * nel tema scuro. Il plugin le aggiunge come utility con ".dark &": Tailwind le genera solo per le
 * classi usate nel codice, anche con le varianti (hover:, md:...), e un dark: esplicito scritto nel
 * componente viene dopo e vince. Il dark: però non deve ripetere una di queste classi: anche
 * dark:bg-red-100 prende il velo, con un selettore più forte. Per tenere il colore del tema chiaro
 * si usa un token che non cambia col tema, come i tono-* dei badge.
 */
const TONALITA = ['red', 'rose', 'orange', 'amber', 'yellow', 'lime', 'green', 'emerald', 'teal', 'cyan', 'sky', 'blue', 'indigo', 'violet', 'purple', 'fuchsia', 'pink'];
const VELO_FONDO = { 50: 0.1, 100: 0.16, 200: 0.24 };
const VELO_BORDO = { 100: 0.2, 200: 0.3, 300: 0.45 };
const TESTO_SCHIARITO = { 600: 300, 700: 300, 800: 200, 900: 200 };
export const TINTE_SCURE = Object.fromEntries(
    TONALITA.flatMap((t) => {
        const tinta = toRGB(colors[t][500]);
        return [
            ...Object.entries(VELO_FONDO).map(([g, a]) => [`bg-${t}-${g}`, { backgroundColor: `rgb(${tinta} / ${a})` }]),
            ...Object.entries(VELO_BORDO).map(([g, a]) => [`border-${t}-${g}`, { borderColor: `rgb(${tinta} / ${a})` }]),
            ...Object.entries(TESTO_SCHIARITO).map(([g, chiaro]) => [`text-${t}-${g}`, { color: colors[t][chiaro] }]),
        ];
    })
);

const GRADI_NEUTRI = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
const variabileColore = (nome) => `rgb(var(--${nome}) / <alpha-value>)`;
const scalaNeutra = Object.fromEntries(GRADI_NEUTRI.map((g) => [g, variabileColore(`neutro-${g}`)]));
const coloriTestoStati = {
    ...Object.fromEntries(Object.keys(STATI.chiaro).map((s) => [s, variabileColore(`color-${s}-testo`)])),
    theme: { 1: variabileColore('color-theme-1-testo'), 2: variabileColore('color-theme-2') },
};

/** Variabili CSS di un tema, per :root (chiaro) e .dark (scuro). */
const variabiliTema = (tema) => ({
    ...Object.fromEntries(GRADI_NEUTRI.map((g) => [`--neutro-${g}`, toRGB(NEUTRI[tema][g])])),
    '--superficie': toRGB(SUPERFICIE[tema]),
    '--color-theme-1-sfondo': toRGB(MARCHIO[tema].sfondo),
    '--color-theme-1-testo': toRGB(MARCHIO[tema].testo),
    ...Object.fromEntries(Object.entries(STATI[tema]).flatMap(([s, { sfondo, testo }]) => [
        [`--color-${s}`, toRGB(sfondo)],
        [`--color-${s}-testo`, toRGB(testo)],
    ])),
    ...Object.fromEntries(Object.entries(TONI[tema]).map(([nome, valore]) => [`--tono-${nome}`, toRGB(valore)])),
});

/** Variabili del tema scuro, senza quelle uguali al chiaro (i badge): valgono già quelle di :root. */
const variabiliScure = () => {
    const chiare = variabiliTema('chiaro');
    return Object.fromEntries(Object.entries(variabiliTema('scuro')).filter(([nome, valore]) => chiare[nome] !== valore));
};

/* -------------------------------------------------------------------------- */
/*  CONFIG                                                                    */
/* -------------------------------------------------------------------------- */
export default /** @type {import('tailwindcss').Config} */({
    content: [
        './index.html',
        './src/**/*.{ts,tsx}',
        '!./src/**/node_modules/**/*',
        // Le classi scritte solo nei test non vanno nel CSS dell'app
        '!./src/**/*.test.{ts,tsx}',
        '!./src/**/__tests__/**/*',
    ],
    darkMode: 'class',

    /* ------------------------------  THEME  --------------------------------- */
    theme: {
        container: { screens: { '2xl': '1320px' } },

        extend: {
            /* ---------- ANIMAZIONI & KEYFRAMES ---------- */
            keyframes: {
                shimmer: {
                    '0%': { backgroundPosition: '-1000px 0' },
                    '100%': { backgroundPosition: '1000px 0' }
                },

                dialogOpen: {
                    '0%': { opacity: '0', transform: 'rotateX(-10deg) translateY(-20px)' },
                    '100%': { opacity: '1', transform: 'rotateX(0) translateY(0)' }
                },

                fadeInRight: {
                    '0%': { opacity: '0', transform: 'translateX(-10px)' },
                    '100%': { opacity: '1', transform: 'translateX(0)' }
                },

                fadeInUp: {
                    '0%': { opacity: '0', transform: 'translateY(10px)' },
                    '100%': { opacity: '1', transform: 'translateY(0)' }
                },

                gradientBg: {
                    '0%': { backgroundPosition: '0% 50%' },
                    '50%': { backgroundPosition: '100% 50%' },
                    '100%': { backgroundPosition: '0% 50%' }
                },
            },

            animation: {
                shimmer: 'shimmer 2s infinite linear',
                shimmer_slow: 'shimmer 10s infinite linear',
                'dialog-open': 'dialogOpen 0.4s ease-out forwards',
                'fade-in-right': 'fadeInRight 0.3s ease-out forwards',
                'fade-in-up': 'fadeInUp 0.3s ease-out forwards',
                'gradient-bg': 'gradientBg 3s ease infinite',
                'enter-fast': 'fadeInUp 0.2s ease-out forwards',
                'enter-base': 'fadeInUp 0.3s ease-out forwards',
                'enter-dialog': 'dialogOpen 0.4s ease-out forwards',
            },

            /* -------------------  BREAKPOINTS  ------------------- */
            screens: {
                '3xl': '1600px',
                xs: '320px',
            },

            /* -----------------------  COLORI  -------------------- */
            colors: {
                // Neutro dell'interfaccia: segue il tema (vedi NEUTRI). neutral e' un alias di slate.
                slate: scalaNeutra,
                neutral: scalaNeutra,
                // La scala slate originale, uguale nei due temi: per gli elementi sempre scuri
                // (suggerimenti, fasce scure) che nel tema scuro non devono schiarirsi.
                ardesia: colors.slate,
                // Bianco che resta bianco anche come sfondo: velature su fasce colorate e immagini (bg-bianco/10)
                bianco: '#ffffff',
                superficie: variabileColore('superficie'),
                tono: Object.fromEntries(Object.keys(TONI.chiaro).map((nome) => [nome, variabileColore(`tono-${nome}`)])),
                // Il blu del marchio come tinta di barre, pallini e veli: navy nel chiaro, blu chiaro smorzato nello scuro
                'tinta-marchio': variabileColore('color-theme-1-testo'),
                pagina: {
                    'scuro-alto': FONDO_PAGINA_SCURO.alto,
                    'scuro-basso': FONDO_PAGINA_SCURO.basso,
                },
                'sb-track': '#ffffff',
                'sb-thumb': "#626b96",
                theme: {
                    1: "rgb(var(--color-theme-1) / <alpha-value>)",
                    2: "rgb(var(--color-theme-2) / <alpha-value>)",
                },
                primary: "rgb(var(--color-primary) / <alpha-value>)",
                secondary: "rgb(var(--color-secondary) / <alpha-value>)",
                success: "rgb(var(--color-success) / <alpha-value>)",
                info: "rgb(var(--color-info) / <alpha-value>)",
                warning: "rgb(var(--color-warning) / <alpha-value>)",
                pending: "rgb(var(--color-pending) / <alpha-value>)",
                danger: "rgb(var(--color-danger) / <alpha-value>)",
                light: "rgb(var(--color-light) / <alpha-value>)",
                dark: "rgb(var(--color-dark) / <alpha-value>)",
            },

            /* -----------------------  FONT  ---------------------- */
            fontFamily: {
                'urbanist': ['Urbanist', 'system-ui', '-apple-system', 'sans-serif'],
                'space-grotesk': ['Space Grotesk', 'sans-serif'],
                'allura': ['Allura', 'cursive'],
            },
            fontWeight: {
                urbanist: '600', // Urbanist leggermente più grosso
            },

            /* ---------------  BACKGROUND-IMAGES  ----------------- */
            backgroundImage: {
                "texture-black":
                    "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='2346.899' height='1200.894' viewBox='0 0 2346.899 1200.894'%3E%3Cg id='Group_369' data-name='Group 369' transform='translate(-33.74 508.575)'%3E%3Cg id='Group_366' data-name='Group 366' transform='translate(33.74 -458.541)'%3E%3Crect id='Rectangle_492' data-name='Rectangle 492' width='745.289' height='650.113' transform='matrix(0.978, 0.208, -0.208, 0.978, 296.729, 261.648)' fill='rgba(30,41,59,0.01)'/%3E%3Crect id='Rectangle_491' data-name='Rectangle 491' width='1335.276' height='650.113' transform='translate(0 543.106) rotate(-24)' fill='rgba(30,41,59,0.01)'/%3E%3C/g%3E%3Cg id='Group_367' data-name='Group 367' transform='translate(1647.456 1026.688) rotate(-128)'%3E%3Crect id='Rectangle_492-2' data-name='Rectangle 492' width='745.289' height='650.113' transform='matrix(0.978, 0.208, -0.208, 0.978, 296.729, 261.648)' fill='rgba(30,41,59,0.01)'/%3E%3Crect id='Rectangle_491-2' data-name='Rectangle 491' width='1335.276' height='650.113' transform='translate(0 543.106) rotate(-24)' fill='rgba(30,41,59,0.01)'/%3E%3C/g%3E%3Cg id='Group_368' data-name='Group 368' transform='matrix(-0.656, -0.755, 0.755, -0.656, 1017.824, 1042.94)'%3E%3Crect id='Rectangle_492-3' data-name='Rectangle 492' width='745.289' height='650.113' transform='matrix(0.978, 0.208, -0.208, 0.978, 296.729, 261.648)' fill='rgba(30,41,59,0.01)'/%3E%3Crect id='Rectangle_491-3' data-name='Rectangle 491' width='1335.276' height='650.113' transform='translate(0 543.106) rotate(-24)' fill='rgba(30,41,59,0.01)'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E%0A\")",
                "texture-white":
                    "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='2346.899' height='1200.894' viewBox='0 0 2346.899 1200.894'%3E%3Cg id='Group_369' data-name='Group 369' transform='translate(-33.74 508.575)'%3E%3Cg id='Group_366' data-name='Group 366' transform='translate(33.74 -458.541)'%3E%3Crect id='Rectangle_492' data-name='Rectangle 492' width='745.289' height='650.113' transform='translate(296.729 261.648) rotate(12.007)' fill='rgba(255,255,255,0.014)'/%3E%3Crect id='Rectangle_491' data-name='Rectangle 491' width='1335.276' height='650.113' transform='translate(0 543.106) rotate(-24)' fill='rgba(255,255,255,0.014)'/%3E%3C/g%3E%3Cg id='Group_367' data-name='Group 367' transform='translate(1647.456 1026.688) rotate(-128)'%3E%3Crect id='Rectangle_492-2' data-name='Rectangle 492' width='745.289' height='650.113' transform='translate(296.729 261.648) rotate(12.007)' fill='rgba(255,255,255,0.014)'/%3E%3Crect id='Rectangle_491-2' data-name='Rectangle 491' width='1335.276' height='650.113' transform='translate(0 543.106) rotate(-24)' fill='rgba(255,255,255,0.014)'/%3E%3C/g%3E%3Cg id='Group_368' data-name='Group 368' transform='matrix(-0.656, -0.755, 0.755, -0.656, 1017.824, 1042.94)'%3E%3Crect id='Rectangle_492-3' data-name='Rectangle 492' width='745.289' height='650.113' transform='translate(296.729 261.648) rotate(12.007)' fill='rgba(255,255,255,0.014)'/%3E%3Crect id='Rectangle_491-3' data-name='Rectangle 491' width='1335.276' height='650.113' transform='translate(0 543.106) rotate(-24)' fill='rgba(255,255,255,0.014)'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E%0A\")",
                "chevron-white":
                    "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none' stroke='%23ffffff95' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E\")",
                "chevron-black":
                    "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none' stroke='%2300000095' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E\")",
            },
            /* -----------------------  TIPOGRAFIA  ---------------- */
            // Scala: 3xs 10 · 2xs 11 · xs 12 · sm 14 · base 16 · lg 18 · xl 20 · 2xl 24 · 3xl 30.
            // Da usare al posto di text-[10px], text-[11px] e simili.
            fontSize: {
                '3xs': ['0.625rem', { lineHeight: '0.875rem' }], // 10px
                '2xs': ['0.6875rem', { lineHeight: '1rem' }], // 11px
            },

            /* -----------------  RAGGI E OMBRE  ------------------- */
            // Nomi propri, per non alterare rounded-*/shadow-* di Tailwind gia in uso
            borderRadius: {
                control: '0.5rem', // campi, pulsanti, voci di menu
                card: '0.6rem', // .box e card
            },
            boxShadow: {
                card: '0 3px 5px #0000000b', // .box
                overlay: '0 10px 38px -10px rgb(15 23 42 / 0.35), 0 10px 20px -15px rgb(15 23 42 / 0.2)', // menu, popover, finestre
            },

            /* ----------------  COLORI PER USO  ------------------- */
            // bg-white e le sfumature da/verso white sono la superficie delle card: nel tema scuro
            // diventano scure. text-white, border-white e ring-white restano bianchi.
            backgroundColor: {
                white: variabileColore('superficie'),
                theme: { 1: variabileColore('color-theme-1-sfondo'), 2: variabileColore('color-theme-2') },
            },
            gradientColorStops: { white: variabileColore('superficie') },
            // I colori di stato usati come testo, bordo o icona hanno un valore proprio nel tema scuro
            textColor: coloriTestoStati,
            borderColor: coloriTestoStati,
            divideColor: coloriTestoStati,
            ringColor: coloriTestoStati,
            outlineColor: coloriTestoStati,
            fill: coloriTestoStati,
            stroke: coloriTestoStati,
            placeholderColor: coloriTestoStati,
            caretColor: coloriTestoStati,
            accentColor: coloriTestoStati,
            textDecorationColor: coloriTestoStati,

            /* -------------------  CONTAINER  --------------------- */
            container: { center: true },
        },
    },

    /* --------------------  PLUGINS  -------------------------- */
    plugins: [
        forms,
        // touch: schermi a tocco (dito, non mouse). Lì i controlli piccoli crescono fino ai 24 px
        // che servono per toccarli (WCAG 2.5.8); col mouse restano come sono
        plugin(function ({ addVariant }) {
            addVariant('touch', '@media (pointer: coarse)');
        }),
        plugin(function ({ addBase, matchUtilities, addUtilities }) {
            // Tinte delle tonalità nel tema scuro (TINTE_SCURE): generate solo per le classi usate
            addUtilities(Object.fromEntries(
                Object.entries(TINTE_SCURE).map(([classe, regola]) => [`.${classe}`, { '.dark &': regola }])
            ));
            addBase({
                // ... il tuo codice esistente ...

                // Migliora focus states
                '*:focus-visible': {
                    outline: '2px solid rgb(var(--color-primary-testo) / 0.5)',
                    outlineOffset: '2px',
                    borderRadius: '4px',
                },
            }),
                addBase({
                    // Default colors
                    ":root": {
                        "--color-theme-1": toRGB("#03045e"),
                        "--color-theme-2": toRGB("#0c4a6e"),
                        "--color-dark": toRGB(colors.slate["800"]),
                        ...variabiliTema('chiaro'),
                    },
                    // Fondo delle pagine senza un fondo proprio (accesso, hub) e dietro le pagine scorse oltre il fondo
                    ".dark body": { backgroundColor: FONDO_PAGINA_SCURO.basso },
                    // Tema scuro: la classe "dark" su <html> la mettono public/tema.js e avviaTema (src/themes/tema.ts)
                    ".dark": {
                        ...variabiliScure(),
                        colorScheme: 'dark',
                    },
                    // Isola che resta nel tema chiaro anche dentro una pagina scura: il sito WebPliant nel suo editor e
                    // nelle anteprime ha i colori che vedono i clienti
                    ".sempre-chiaro": {
                        ...variabiliTema('chiaro'),
                        colorScheme: 'light',
                        color: colors.slate["800"],
                    },
                    // Theme 1 colors
                    ".theme-1": {
                        "--color-theme-1": toRGB(colors.violet["900"]),
                        "--color-theme-2": toRGB(colors.rose["800"]),
                        "--color-primary": toRGB(colors.violet["900"]),
                        "--color-secondary": toRGB(colors.slate["200"]),
                        "--color-success": toRGB(colors.teal["600"]),
                        "--color-info": toRGB(colors.cyan["600"]),
                        "--color-warning": toRGB(colors.yellow["600"]),
                        "--color-pending": toRGB(colors.orange["700"]),
                        "--color-danger": toRGB(colors.red["700"]),
                        "--color-light": toRGB(colors.slate["100"]),
                        "--color-dark": toRGB(colors.slate["800"]),
                        "&.dark": {
                            "--color-primary": toRGB(colors.sky["800"]),
                        },
                    },
                    // Theme 2 colors
                    ".theme-2": {
                        "--color-theme-1": toRGB(colors.purple["900"]),
                        "--color-theme-2": toRGB(colors.cyan["700"]),
                        "--color-primary": toRGB(colors.purple["900"]),
                        "--color-secondary": toRGB(colors.slate["200"]),
                        "--color-success": toRGB(colors.teal["600"]),
                        "--color-info": toRGB(colors.cyan["600"]),
                        "--color-warning": toRGB(colors.yellow["600"]),
                        "--color-pending": toRGB(colors.orange["700"]),
                        "--color-danger": toRGB(colors.red["700"]),
                        "--color-light": toRGB(colors.slate["100"]),
                        "--color-dark": toRGB(colors.slate["800"]),
                        "&.dark": {
                            "--color-primary": toRGB(colors.sky["800"]),
                        },
                    },
                    // Theme 3 colors
                    ".theme-3": {
                        "--color-theme-1": toRGB(colors.cyan["700"]),
                        "--color-theme-2": toRGB(colors.violet["800"]),
                        "--color-primary": toRGB(colors.cyan["700"]),
                        "--color-secondary": toRGB(colors.slate["200"]),
                        "--color-success": toRGB(colors.teal["600"]),
                        "--color-info": toRGB(colors.cyan["600"]),
                        "--color-warning": toRGB(colors.yellow["600"]),
                        "--color-pending": toRGB(colors.orange["700"]),
                        "--color-danger": toRGB(colors.red["700"]),
                        "--color-light": toRGB(colors.slate["100"]),
                        "--color-dark": toRGB(colors.slate["800"]),
                        "&.dark": {
                            "--color-primary": toRGB(colors.sky["800"]),
                        },
                    },
                    // Theme 4 colors
                    ".theme-4": {
                        "--color-theme-1": toRGB(colors.sky["700"]),
                        "--color-theme-2": toRGB(colors.rose["800"]),
                        "--color-primary": toRGB(colors.sky["700"]),
                        "--color-secondary": toRGB(colors.slate["200"]),
                        "--color-success": toRGB(colors.teal["600"]),
                        "--color-info": toRGB(colors.cyan["600"]),
                        "--color-warning": toRGB(colors.yellow["600"]),
                        "--color-pending": toRGB(colors.orange["700"]),
                        "--color-danger": toRGB(colors.red["700"]),
                        "--color-light": toRGB(colors.slate["100"]),
                        "--color-dark": toRGB(colors.slate["800"]),
                        "&.dark": {
                            "--color-primary": toRGB(colors.sky["800"]),
                        },
                    },
                    // Theme 5 colors
                    ".theme-5": {
                        "--color-theme-1": toRGB(colors.sky["800"]),
                        "--color-theme-2": toRGB(colors.emerald["800"]),
                        "--color-primary": toRGB(colors.sky["800"]),
                        "--color-secondary": toRGB(colors.slate["200"]),
                        "--color-success": toRGB(colors.teal["600"]),
                        "--color-info": toRGB(colors.cyan["600"]),
                        "--color-warning": toRGB(colors.yellow["600"]),
                        "--color-pending": toRGB(colors.orange["700"]),
                        "--color-danger": toRGB(colors.red["700"]),
                        "--color-light": toRGB(colors.slate["100"]),
                        "--color-dark": toRGB(colors.slate["800"]),
                        "&.dark": {
                            "--color-primary": toRGB(colors.sky["800"]),
                        },
                    },
                    // Theme 6 colors
                    ".theme-6": {
                        "--color-theme-1": toRGB("#247ba0"),
                        "--color-theme-2": toRGB("#0a2463"),
                        "--color-primary": toRGB("#247ba0"),
                        "--color-secondary": toRGB(colors.slate["200"]),
                        "--color-success": toRGB(colors.teal["600"]),
                        "--color-info": toRGB(colors.cyan["600"]),
                        "--color-warning": toRGB(colors.yellow["600"]),
                        "--color-pending": toRGB(colors.orange["700"]),
                        "--color-danger": toRGB(colors.red["700"]),
                        "--color-light": toRGB(colors.slate["100"]),
                        "--color-dark": toRGB(colors.slate["800"]),
                        "&.dark": {
                            "--color-primary": toRGB(colors.sky["800"]),
                        },
                    },
                    // Theme 7 colors
                    ".theme-7": {
                        "--color-theme-1": toRGB(colors.lime["950"]),
                        "--color-theme-2": toRGB(colors.teal["900"]),
                        "--color-primary": toRGB(colors.lime["950"]),
                        "--color-secondary": toRGB(colors.slate["200"]),
                        "--color-success": toRGB(colors.teal["600"]),
                        "--color-info": toRGB(colors.cyan["600"]),
                        "--color-warning": toRGB(colors.yellow["600"]),
                        "--color-pending": toRGB(colors.orange["700"]),
                        "--color-danger": toRGB(colors.red["700"]),
                        "--color-light": toRGB(colors.slate["100"]),
                        "--color-dark": toRGB(colors.slate["800"]),
                        "&.dark": {
                            "--color-primary": toRGB(colors.sky["800"]),
                        },
                    },
                    // Theme 8 colors
                    ".theme-8": {
                        "--color-theme-1": toRGB("#357266"),
                        "--color-theme-2": toRGB("#0E3B43"),
                        "--color-primary": toRGB("#357266"),
                        "--color-secondary": toRGB(colors.slate["200"]),
                        "--color-success": toRGB(colors.teal["600"]),
                        "--color-info": toRGB(colors.cyan["600"]),
                        "--color-warning": toRGB(colors.yellow["600"]),
                        "--color-pending": toRGB(colors.orange["700"]),
                        "--color-danger": toRGB(colors.red["700"]),
                        "--color-light": toRGB(colors.slate["100"]),
                        "--color-dark": toRGB(colors.slate["800"]),
                        "&.dark": {
                            "--color-primary": toRGB(colors.sky["800"]),
                        },
                    },
                    // Theme 9 colors
                    ".theme-9": {
                        "--color-theme-1": toRGB("#6C6C60"),
                        "--color-theme-2": toRGB("#4D4D42"),
                        "--color-primary": toRGB("#6C6C60"),
                        "--color-secondary": toRGB(colors.slate["200"]),
                        "--color-success": toRGB(colors.teal["600"]),
                        "--color-info": toRGB(colors.cyan["600"]),
                        "--color-warning": toRGB(colors.yellow["600"]),
                        "--color-pending": toRGB(colors.orange["700"]),
                        "--color-danger": toRGB(colors.red["700"]),
                        "--color-light": toRGB(colors.slate["100"]),
                        "--color-dark": toRGB(colors.slate["800"]),
                        "&.dark": {
                            "--color-primary": toRGB(colors.sky["800"]),
                        },
                    },
                    // Theme 10 colors
                    ".theme-10": {
                        "--color-theme-1": toRGB(colors.indigo["800"]),
                        "--color-theme-2": toRGB(colors.blue["900"]),
                        "--color-primary": toRGB(colors.indigo["800"]),
                        "--color-secondary": toRGB(colors.slate["200"]),
                        "--color-success": toRGB(colors.teal["600"]),
                        "--color-info": toRGB(colors.cyan["600"]),
                        "--color-warning": toRGB(colors.yellow["600"]),
                        "--color-pending": toRGB(colors.orange["700"]),
                        "--color-danger": toRGB(colors.red["700"]),
                        "--color-light": toRGB(colors.slate["100"]),
                        "--color-dark": toRGB(colors.slate["800"]),
                        "&.dark": {
                            "--color-primary": toRGB(colors.sky["800"]),
                        },
                    },
                    // Theme 11 colors
                    ".theme-11": {
                        "--color-theme-1": toRGB("#2f3e46"),
                        "--color-theme-2": toRGB("#52796f"),
                        "--color-primary": toRGB("#2f3e46"),
                        "--color-secondary": toRGB(colors.slate["200"]),
                        "--color-success": toRGB(colors.teal["600"]),
                        "--color-info": toRGB(colors.cyan["600"]),
                        "--color-warning": toRGB(colors.yellow["600"]),
                        "--color-pending": toRGB(colors.orange["700"]),
                        "--color-danger": toRGB(colors.red["700"]),
                        "--color-light": toRGB(colors.slate["100"]),
                        "--color-dark": toRGB(colors.slate["800"]),
                        "&.dark": {
                            "--color-primary": toRGB(colors.sky["800"]),
                        },
                    },
                    // Theme 12 colors
                    ".theme-12": {
                        "--color-theme-1": toRGB("#5e503f"),
                        "--color-theme-2": toRGB("#22333b"),
                        "--color-primary": toRGB("#5e503f"),
                        "--color-secondary": toRGB(colors.slate["200"]),
                        "--color-success": toRGB(colors.teal["600"]),
                        "--color-info": toRGB(colors.cyan["600"]),
                        "--color-warning": toRGB(colors.yellow["600"]),
                        "--color-pending": toRGB(colors.orange["700"]),
                        "--color-danger": toRGB(colors.red["700"]),
                        "--color-light": toRGB(colors.slate["100"]),
                        "--color-dark": toRGB(colors.slate["800"]),
                        "&.dark": {
                            "--color-primary": toRGB(colors.sky["800"]),
                        },
                    },
                    // Theme 13 colors
                    ".theme-13": {
                        "--color-theme-1": toRGB("#5e548e"),
                        "--color-theme-2": toRGB("#231942"),
                        "--color-primary": toRGB("#5e548e"),
                        "--color-secondary": toRGB(colors.slate["200"]),
                        "--color-success": toRGB(colors.teal["600"]),
                        "--color-info": toRGB(colors.cyan["600"]),
                        "--color-warning": toRGB(colors.yellow["600"]),
                        "--color-pending": toRGB(colors.orange["700"]),
                        "--color-danger": toRGB(colors.red["700"]),
                        "--color-light": toRGB(colors.slate["100"]),
                        "--color-dark": toRGB(colors.slate["800"]),
                        "&.dark": {
                            "--color-primary": toRGB(colors.sky["800"]),
                        },
                    },
                    // Theme 14 colors
                    ".theme-14": {
                        "--color-theme-1": toRGB("#02292f"),
                        "--color-theme-2": toRGB("#767522"),
                        "--color-primary": toRGB("#02292f"),
                        "--color-secondary": toRGB(colors.slate["200"]),
                        "--color-success": toRGB(colors.teal["600"]),
                        "--color-info": toRGB(colors.cyan["600"]),
                        "--color-warning": toRGB(colors.yellow["600"]),
                        "--color-pending": toRGB(colors.orange["700"]),
                        "--color-danger": toRGB(colors.red["700"]),
                        "--color-light": toRGB(colors.slate["100"]),
                        "--color-dark": toRGB(colors.slate["800"]),
                        "&.dark": {
                            "--color-primary": toRGB(colors.sky["800"]),
                        },
                    },
                    // Theme 15 colors
                    ".theme-15": {
                        "--color-theme-1": toRGB("#4c956c"),
                        "--color-theme-2": toRGB("#006466"),
                        "--color-primary": toRGB("#4c956c"),
                        "--color-secondary": toRGB(colors.slate["200"]),
                        "--color-success": toRGB(colors.teal["600"]),
                        "--color-info": toRGB(colors.cyan["600"]),
                        "--color-warning": toRGB(colors.yellow["600"]),
                        "--color-pending": toRGB(colors.orange["700"]),
                        "--color-danger": toRGB(colors.red["700"]),
                        "--color-light": toRGB(colors.slate["100"]),
                        "--color-dark": toRGB(colors.slate["800"]),
                        "&.dark": {
                            "--color-primary": toRGB(colors.sky["800"]),
                        },
                    },
                    // Theme 16 colors
                    ".theme-16": {
                        "--color-theme-1": toRGB(colors.sky["900"]),
                        "--color-theme-2": toRGB(colors.blue["950"]),
                        "--color-primary": toRGB(colors.sky["900"]),
                        "--color-secondary": toRGB(colors.slate["200"]),
                        "--color-success": toRGB(colors.teal["600"]),
                        "--color-info": toRGB(colors.cyan["600"]),
                        "--color-warning": toRGB(colors.yellow["600"]),
                        "--color-pending": toRGB(colors.orange["700"]),
                        "--color-danger": toRGB(colors.red["700"]),
                        "--color-light": toRGB(colors.slate["100"]),
                        "--color-dark": toRGB(colors.slate["800"]),
                        "&.dark": {
                            "--color-primary": toRGB(colors.sky["800"]),
                        },
                    },
                    // Theme 17 colors
                    ".theme-17": {
                        "--color-theme-1": toRGB(colors.slate["900"]),
                        "--color-theme-2": toRGB(colors.slate["800"]),
                        "--color-primary": toRGB(colors.slate["900"]),
                        "--color-secondary": toRGB(colors.slate["200"]),
                        "--color-success": toRGB(colors.teal["600"]),
                        "--color-info": toRGB(colors.cyan["600"]),
                        "--color-warning": toRGB(colors.yellow["600"]),
                        "--color-pending": toRGB(colors.orange["700"]),
                        "--color-danger": toRGB(colors.red["700"]),
                        "--color-light": toRGB(colors.slate["100"]),
                        "--color-dark": toRGB(colors.slate["800"]),
                        "&.dark": {
                            "--color-primary": toRGB(colors.sky["800"]),
                        },
                    },
                });

            addUtilities({
                // Scrollbar base
                ".scrollbar": {
                    overflowY: 'auto',
                    scrollBehavior: 'smooth',
                    scrollbarWidth: 'thin',
                    scrollbarColor: 'var(--color-secondary) transparent',
                },
                '.scrollbar::-webkit-scrollbar': {
                    width: '6px',
                    height: '6px',
                },

                // Track (background)
                '.scrollbar::-webkit-scrollbar-track': {
                    background: 'transparent',
                },

                // Thumb (sliding part)
                '.scrollbar::-webkit-scrollbar-thumb': {
                    backgroundColor: 'var(--secondary-color)',
                    borderRadius: '3px',
                },

                // Nasconde i bottoni standard
                '.scrollbar::-webkit-scrollbar-button': {
                    display: 'none',
                },

                // Corner where vertical and horizontal scrollbars meet
                '.scrollbar::-webkit-scrollbar-corner': {
                    background: 'transparent',
                }
            });

        }),
    ],
});
