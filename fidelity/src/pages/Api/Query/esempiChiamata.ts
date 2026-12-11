/**
 * Esempi di chiamata ai dati delle API in più linguaggi (spec fidelity/api-per-gdo, costruttore di
 * chiamate): dalla richiesta costruita escono un esempio per ogni linguaggio, pronto da incollare. La chiave
 * non compare mai: cURL ha un segnaposto, gli altri la leggono da FIDELITY_API_KEY.
 */

export interface RichiestaEsempio {
  metodo: "GET" | "POST";
  /** Percorso con la query string, come /api/v1/q/volantini?valida_dal=oggi. */
  indirizzo: string;
  /** Corpo JSON della POST; null per una GET. */
  json: string | null;
}

export type Linguaggio = "curl" | "javascript" | "python" | "php" | "csharp" | "java" | "go" | "ruby";

export const LINGUAGGI: readonly { valore: Linguaggio; etichetta: string }[] = [
  { valore: "curl", etichetta: "cURL" },
  { valore: "javascript", etichetta: "JavaScript" },
  { valore: "python", etichetta: "Python" },
  { valore: "php", etichetta: "PHP" },
  { valore: "csharp", etichetta: "C#" },
  { valore: "java", etichetta: "Java" },
  { valore: "go", etichetta: "Go" },
  { valore: "ruby", etichetta: "Ruby" },
];

export const LINGUAGGIO_PREDEFINITO: Linguaggio = "curl";

const VARIABILE_CHIAVE = "FIDELITY_API_KEY";

const comeUrl = (r: RichiestaEsempio, origine: string): string => `${origine.replace(/\/+$/, "")}${r.indirizzo}`;

// ─── Quoting: ogni linguaggio ha il suo modo di scrivere un testo su più righe senza rompersi ──────────────

/** Testo fra apici singoli per la shell: ogni ' diventa '\''. */
const shell = (s: string): string => `'${s.replace(/'/g, `'\\''`)}'`;
/** Testo fra triple virgolette singole di Python. */
const python = (s: string): string => `'''${s.replace(/\\/g, "\\\\").replace(/'''/g, "\\'\\'\\'")}'''`;
/** Stringa letterale C# (verbatim): le virgolette si raddoppiano. */
const csharp = (s: string): string => `@"${s.replace(/"/g, '""')}"`;
/** Blocco di testo Java: backslash e triple virgolette si proteggono. */
const java = (s: string): string => `"""\n${s.replace(/\\/g, "\\\\").replace(/"""/g, '\\"""')}\n"""`;
/** Testo grezzo di Go fra backtick: un backtick si scrive staccandolo. */
const go = (s: string): string => `\`${s.replace(/`/g, '` + "`" + `')}\``;
/** Stringa di Go o C# o Java a una riga: solo per indirizzi e nomi. */
const riga = (s: string): string => JSON.stringify(s);

// ─── Un esempio per linguaggio ───────────────────────────────────────────────────────────────────────────────

const esempi: Record<Linguaggio, (r: RichiestaEsempio, url: string) => string> = {
  curl: (r, url) =>
    r.metodo === "GET"
      ? `curl -H "x-api-key: LA_TUA_API_KEY" \\\n  "${url}"`
      : `curl -X POST "${url}" \\\n  -H "x-api-key: LA_TUA_API_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d ${shell(r.json ?? "")}`,

  javascript: (r, url) => {
    const opzioni =
      r.metodo === "GET"
        ? `{ headers: { "x-api-key": process.env.${VARIABILE_CHIAVE} } }`
        : `{\n  method: "POST",\n  headers: { "x-api-key": process.env.${VARIABILE_CHIAVE}, "Content-Type": "application/json" },\n  body: JSON.stringify(${r.json}),\n}`;
    return `const risposta = await fetch(${riga(url)}, ${opzioni});\nconst { dati, totale_pagine } = await risposta.json();`;
  },

  python: (r, url) =>
    r.metodo === "GET"
      ? `import os\nimport requests\n\nrisposta = requests.get(\n    ${riga(url)},\n    headers={"x-api-key": os.environ["${VARIABILE_CHIAVE}"]},\n)\nrisposta.raise_for_status()\ndati = risposta.json()["dati"]`
      : `import os\nimport requests\n\ncorpo = ${python(r.json ?? "")}\n\nrisposta = requests.post(\n    ${riga(url)},\n    headers={"x-api-key": os.environ["${VARIABILE_CHIAVE}"], "Content-Type": "application/json"},\n    data=corpo.encode("utf-8"),\n)\nrisposta.raise_for_status()\ndati = risposta.json()["dati"]`,

  php: (r, url) => {
    const comune = `$ch = curl_init(${riga(url)});\ncurl_setopt($ch, CURLOPT_RETURNTRANSFER, true);\n`;
    const chiusura = `$risposta = json_decode(curl_exec($ch), true);\ncurl_close($ch);\n$dati = $risposta['dati'];`;
    return r.metodo === "GET"
      ? `<?php\n${comune}curl_setopt($ch, CURLOPT_HTTPHEADER, ['x-api-key: ' . getenv('${VARIABILE_CHIAVE}')]);\n${chiusura}`
      : `<?php\n$corpo = <<<'JSON'\n${r.json}\nJSON;\n\n${comune}curl_setopt($ch, CURLOPT_POST, true);\ncurl_setopt($ch, CURLOPT_POSTFIELDS, $corpo);\ncurl_setopt($ch, CURLOPT_HTTPHEADER, ['x-api-key: ' . getenv('${VARIABILE_CHIAVE}'), 'Content-Type: application/json']);\n${chiusura}`;
  },

  csharp: (r, url) => {
    const intestazione = `using var client = new HttpClient();\nclient.DefaultRequestHeaders.Add("x-api-key", Environment.GetEnvironmentVariable("${VARIABILE_CHIAVE}"));\n`;
    return r.metodo === "GET"
      ? `${intestazione}var risposta = await client.GetAsync(${riga(url)});\nrisposta.EnsureSuccessStatusCode();\nvar json = await risposta.Content.ReadAsStringAsync();\n// json contiene "dati" e "totale_pagine"`
      : `${intestazione}var corpo = ${csharp(r.json ?? "")};\n\nvar risposta = await client.PostAsync(\n    ${riga(url)},\n    new StringContent(corpo, System.Text.Encoding.UTF8, "application/json"));\nrisposta.EnsureSuccessStatusCode();\nvar json = await risposta.Content.ReadAsStringAsync();\n// json contiene "dati" e "totale_pagine"`;
  },

  java: (r, url) => {
    const costruzione =
      r.metodo === "GET"
        ? `HttpRequest richiesta = HttpRequest.newBuilder(URI.create(${riga(url)}))\n    .header("x-api-key", System.getenv("${VARIABILE_CHIAVE}"))\n    .GET()\n    .build();`
        : `String corpo = ${java(r.json ?? "")};\n\nHttpRequest richiesta = HttpRequest.newBuilder(URI.create(${riga(url)}))\n    .header("x-api-key", System.getenv("${VARIABILE_CHIAVE}"))\n    .header("Content-Type", "application/json")\n    .POST(HttpRequest.BodyPublishers.ofString(corpo))\n    .build();`;
    return `import java.net.URI;\nimport java.net.http.HttpClient;\nimport java.net.http.HttpRequest;\nimport java.net.http.HttpResponse;\n\n${costruzione}\n\nHttpResponse<String> risposta = HttpClient.newHttpClient().send(richiesta, HttpResponse.BodyHandlers.ofString());\nString json = risposta.body(); // contiene "dati" e "totale_pagine"`;
  },

  go: (r, url) => {
    const base = r.metodo === "GET"
      ? `richiesta, _ := http.NewRequest("GET", ${riga(url)}, nil)\n`
      : `corpo := ${go(r.json ?? "")}\n\nrichiesta, _ := http.NewRequest("POST", ${riga(url)}, strings.NewReader(corpo))\nrichiesta.Header.Set("Content-Type", "application/json")\n`;
    const importazioni = r.metodo === "GET" ? `"io"\n\t"net/http"\n\t"os"` : `"io"\n\t"net/http"\n\t"os"\n\t"strings"`;
    return `import (\n\t${importazioni}\n)\n\n${base}richiesta.Header.Set("x-api-key", os.Getenv("${VARIABILE_CHIAVE}"))\n\nrisposta, err := http.DefaultClient.Do(richiesta)\nif err != nil {\n\tpanic(err)\n}\ndefer risposta.Body.Close()\njson, _ := io.ReadAll(risposta.Body) // contiene "dati" e "totale_pagine"`;
  },

  ruby: (r, url) => {
    const base = `require "net/http"\nrequire "json"\n\nuri = URI(${riga(url)})\n`;
    return r.metodo === "GET"
      ? `${base}richiesta = Net::HTTP::Get.new(uri)\nrichiesta["x-api-key"] = ENV["${VARIABILE_CHIAVE}"]\n\nrisposta = Net::HTTP.start(uri.hostname, uri.port, use_ssl: uri.scheme == "https") { |http| http.request(richiesta) }\ndati = JSON.parse(risposta.body)["dati"]`
      : `${base}corpo = <<~'JSON'\n${r.json}\nJSON\n\nrichiesta = Net::HTTP::Post.new(uri)\nrichiesta["x-api-key"] = ENV["${VARIABILE_CHIAVE}"]\nrichiesta["Content-Type"] = "application/json"\nrichiesta.body = corpo\n\nrisposta = Net::HTTP.start(uri.hostname, uri.port, use_ssl: uri.scheme == "https") { |http| http.request(richiesta) }\ndati = JSON.parse(risposta.body)["dati"]`;
  },
};

/** L'esempio della richiesta nel linguaggio scelto. */
export function esempioChiamata(linguaggio: Linguaggio, richiesta: RichiestaEsempio, origine: string): string {
  return esempi[linguaggio](richiesta, comeUrl(richiesta, origine));
}

export const etichettaLinguaggio = (linguaggio: Linguaggio): string => LINGUAGGI.find((l) => l.valore === linguaggio)?.etichetta ?? linguaggio;

const CHIAVE_PREFERENZA = "fidelity.api.linguaggio";

/** Il linguaggio scelto l'ultima volta, se il browser lo permette. */
export function linguaggioSalvato(): Linguaggio {
  try {
    const v = window.localStorage.getItem(CHIAVE_PREFERENZA);
    return LINGUAGGI.some((l) => l.valore === v) ? (v as Linguaggio) : LINGUAGGIO_PREDEFINITO;
  } catch {
    return LINGUAGGIO_PREDEFINITO;
  }
}

export function salvaLinguaggio(linguaggio: Linguaggio): void {
  try {
    window.localStorage.setItem(CHIAVE_PREFERENZA, linguaggio);
  } catch {
    /* il browser non lo permette: la scelta vale solo finché la pagina è aperta */
  }
}
