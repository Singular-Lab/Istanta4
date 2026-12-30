import typescriptEslint from "@typescript-eslint/eslint-plugin";
import globals from "globals";
import tsParser from "@typescript-eslint/parser";
import path from "node:path";
import { fileURLToPath } from "node:url";
import js from "@eslint/js";
import { FlatCompat } from "@eslint/eslintrc";
import reactHooks from "eslint-plugin-react-hooks";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const compat = new FlatCompat({
  baseDirectory: __dirname,
  recommendedConfig: js.configs.recommended,
  allConfig: js.configs.all,
});

// Polyfill per structuredClone se non disponibile
if (typeof structuredClone === 'undefined') {
  global.structuredClone = (obj) => JSON.parse(JSON.stringify(obj));
}

const browserGlobals = Object.fromEntries(
  Object.entries(globals.browser).map(([key, value]) => [key.trim(), value])
);

// Testi senza caratteri tipografici (spec interfaccia-operatore, "Testi senza caratteri tipografici"):
// stringhe, template e testo JSX non contengono punto centrale, puntini in un carattere, lineette,
// virgolette e apostrofi tipografici, pallini, frecce, simboli ed emoji. Restano €, ° e le lettere
// accentate. Chi riconosce questi caratteri nei dati in entrata lo dichiara con eslint-disable-next-line.
const CARATTERI_TIPOGRAFICI = "/[·…—–«»“”‘’•→←↔↑↓×−÷≥≤≠²₂⌘▼©±]|[\\u{1F000}-\\u{1FAFF}\\u{2600}-\\u{27BF}]/u";
const MESSAGGIO_CARATTERI =
  "Carattere tipografico nel testo: usa ' ' fra insegna e area, ', ' fra le altre parti, '-' per lineette e intervalli, '...' per i puntini, virgolette e apostrofi della tastiera, parole al posto di frecce e simboli.";
const regoleCaratteri = [
  { selector: `Literal[value=${CARATTERI_TIPOGRAFICI}]`, message: MESSAGGIO_CARATTERI },
  { selector: `TemplateElement[value.raw=${CARATTERI_TIPOGRAFICI}]`, message: MESSAGGIO_CARATTERI },
  { selector: `JSXText[value=${CARATTERI_TIPOGRAFICI}]`, message: MESSAGGIO_CARATTERI },
];

// Stile unificato: niente misure, raggi e spaziature arbitrarie, colori esadecimali o gray nelle classi
const regoleStile = [
  {
    selector: "JSXAttribute[name.name='className'] Literal[value=/(^|[\\s:])text-\\[\\d+(\\.\\d+)?(px|rem|em)\\]/]",
    message: "Usa text-3xs, text-2xs, text-xs, text-sm… invece di text-[N].",
  },
  {
    selector: "JSXAttribute[name.name='className'] TemplateElement[value.raw=/(^|[\\s:])text-\\[\\d+(\\.\\d+)?(px|rem|em)\\]/]",
    message: "Usa text-3xs, text-2xs, text-xs, text-sm… invece di text-[N].",
  },
  {
    selector: "JSXAttribute[name.name='className'] Literal[value=/(^|[\\s:])(rounded(-[a-z]{1,2})?|tracking)-\\[/]",
    message: "Niente raggi o spaziature arbitrarie: usa rounded-card, rounded-control, rounded-full, title-eyebrow o tracking-*.",
  },
  {
    selector: "JSXAttribute[name.name='className'] TemplateElement[value.raw=/(^|[\\s:])(rounded(-[a-z]{1,2})?|tracking)-\\[/]",
    message: "Niente raggi o spaziature arbitrarie: usa rounded-card, rounded-control, rounded-full, title-eyebrow o tracking-*.",
  },
  {
    selector: "JSXAttribute[name.name='className'] Literal[value=/(^|[\\s:])[a-z-]+-gray-\\d/]",
    message: "Usa la scala slate-* invece di gray-*.",
  },
  {
    selector: "JSXAttribute[name.name='className'] TemplateElement[value.raw=/(^|[\\s:])[a-z-]+-gray-\\d/]",
    message: "Usa la scala slate-* invece di gray-*.",
  },
  {
    selector: "JSXAttribute[name.name='className'] Literal[value=/#[0-9a-fA-F]{3,8}\\b/]",
    message: "Niente colori esadecimali in className: usa i token del tema (primary, slate-*, …).",
  },
  {
    selector: "JSXAttribute[name.name='className'] TemplateElement[value.raw=/#[0-9a-fA-F]{3,8}\\b/]",
    message: "Niente colori esadecimali in className: usa i token del tema (primary, slate-*, …).",
  },
];

// Date e ore: solo i campi di src/components/Base/Data (CampoData, CampoIntervalloDate, CampoOra,
// CampoDataOra), mai i campi nativi del browser né datepicker esterni. Vale ovunque, anche in Base.
const regoleDateNative = [
  {
    selector: "JSXAttribute[name.name='type'] Literal[value=/^(date|datetime-local|time|month|week)$/]",
    message: "Niente campi data o ora nativi: usa CampoData, CampoIntervalloDate, CampoOra o CampoDataOra di components/Base/Data.",
  },
];

// Comandi e campi passano dai componenti di src/components/Base (focus visibile, nome accessibile,
// stati coerenti): un elemento grezzo fuori da Base va motivato con un eslint-disable.
const regoleElementiGrezzi = [
  {
    selector: "JSXOpeningElement[name.name='button']",
    message: "Usa Button, IconButton, Chip, CardAzione o un altro componente di components/Base invece di <button>.",
  },
  {
    selector: "JSXOpeningElement[name.name='input']",
    message: "Usa FormInput, FormCheck, FormSwitch o SceltaFile di components/Base invece di <input>.",
  },
  {
    selector: "JSXOpeningElement[name.name='select']",
    message: "Usa FormSelect di components/Base invece di <select>.",
  },
  {
    selector: "JSXOpeningElement[name.name='textarea']",
    message: "Usa FormTextarea di components/Base invece di <textarea>.",
  },
];

// Le violazioni già presenti stanno in eslint-suppressions.json (bulk suppressions di
// ESLint): ogni violazione nuova fa fallire il lint, e quando se ne corregge una il
// file va ripulito con `yarn lint:prune`, così il conteggio può solo scendere.
export default [
  // Ignora le cartelle dist e node_modules
  {
    ignores: ["node_modules/**", "dist/**", "coverage/**", ".github/**"],
  },

  js.configs.recommended,
  ...typescriptEslint.configs["flat/recommended"],

  // Configurazione per tutti i file JavaScript/TypeScript
  {
    files: ["**/*.{js,ts,tsx}"],
    plugins: {
      "react-hooks": reactHooks,
    },

    languageOptions: {
      globals: {
        ...browserGlobals,
      },
      parser: tsParser,
      ecmaVersion: 12,
      sourceType: "module",
      parserOptions: {
        ecmaFeatures: {
          jsx: true
        }
      }
    },

    rules: {
      // Regole base semplificate
      "no-console": "error",
      "no-debugger": "error",
      "no-alert": "error",
      "no-eval": "error",
      
      // TypeScript
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-var-requires": "error",
      "@typescript-eslint/no-unused-vars": ["error", {
        argsIgnorePattern: "^_",
        varsIgnorePattern: "^_",
        caughtErrorsIgnorePattern: "^_",
        destructuredArrayIgnorePattern: "^_",
        ignoreRestSiblings: true,
      }],
      
      // React Hooks
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "error",
      
      // Sicurezza
      "no-implied-eval": "error",
      "no-new-func": "error",
      "no-script-url": "error",
      
      // Qualità codice
      "prefer-const": "error",
      "no-var": "error",
      "object-shorthand": "error",
      "prefer-template": "error",
    },
  },

  // Server e lib girano (anche) in Node
  {
    files: ["server/**/*.ts", "lib/**/*.ts"],
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
  },

  // Promesse né attese né gestite: sul server un rifiuto perso termina il worker o
  // sparisce senza log. Regole che leggono i tipi, per questo solo sul server.
  {
    files: ["server/**/*.ts"],
    languageOptions: {
      parserOptions: {
        project: "./server/tsconfig.test.json",
        tsconfigRootDir: __dirname,
      },
    },
    rules: {
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-misused-promises": "error",
    },
  },

  // Comandi da terminale e logger: la console è il loro output
  {
    files: [
      "server/core/scripts/**/*.ts",
      "server/core/db/migrazioni/{cli,generaBaseline,scriptDati}.ts",
      "server/core/logger/**/*.ts",
    ],
    rules: {
      "no-console": "off",
    },
  },
  
  // Configurazione specifica per file React/TSX
  {
    files: ["src/**/*.{tsx,ts}"],
    languageOptions: {
      parserOptions: {
        ecmaFeatures: {
          jsx: true
        },
        project: "./src/tsconfig.json",
        tsconfigRootDir: __dirname
      }
    },
    rules: {
      // Regole specifiche per React
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "error",
      
      // TypeScript specifico per React
      "@typescript-eslint/no-explicit-any": "error",

      // Stile unificato: niente misure, raggi e spaziature arbitrarie, colori esadecimali o gray nelle classi;
      // testi senza caratteri tipografici
      "no-restricted-syntax": ["error", ...regoleStile, ...regoleDateNative, ...regoleCaratteri],
    }
  },

  // Pagine dell'applicazione: niente comandi e campi grezzi. Restano fuori i componenti Base, che li
  // costruiscono, il sito pubblico WebPliant con il suo tema, il sito delle offerte (Base porterebbe con
  // se' tutte le icone dell'app) e i documenti PDF.
  {
    files: ["src/**/*.tsx"],
    ignores: [
      "src/components/Base/**",
      "src/**/*.test.tsx",
      "src/**/*PdfDocument.tsx",
      "src/pages/WebpliantLayout/**",
      "src/pages/WebPliant/**",
      "src/pages/WishlistWebpliant/**",
      "src/pages/WebpliantRicerca/**",
      "src/pages/BarCodeReader/**",
      "src/pages/DisplayPage/**",
      "src/components/CookieConsent/**",
      "src/sito/**",
    ],
    rules: {
      "no-restricted-syntax": ["error", ...regoleStile, ...regoleElementiGrezzi, ...regoleDateNative, ...regoleCaratteri],
    },
  },

  // Server e lib (anche i documenti PDF in .tsx): testi senza caratteri tipografici
  {
    files: ["server/**/*.{ts,tsx}", "lib/**/*.{ts,tsx}"],
    ignores: ["**/__tests__/**", "**/*.test.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": ["error", ...regoleCaratteri],
    },
  },

  // Test: possono dare in pasto ai parser i caratteri tipografici dei dati in entrata
  {
    files: ["src/**/*.test.{ts,tsx}", "src/**/__tests__/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": ["error", ...regoleStile, ...regoleDateNative],
    },
  }
];
