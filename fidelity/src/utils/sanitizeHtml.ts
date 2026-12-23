const ALLOWED_TAGS = new Set([
  "a",
  "b",
  "blockquote",
  "br",
  "code",
  "col",
  "colgroup",
  "em",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "hr",
  "i",
  "li",
  "ol",
  "p",
  "pre",
  "span",
  "s",
  "strong",
  "sub",
  "sup",
  "table",
  "tbody",
  "td",
  "th",
  "thead",
  "tr",
  "u",
  "ul",
]);

const ALLOWED_ATTRS: Record<string, Set<string>> = {
  a: new Set(["href", "title"]),
  td: new Set(["colspan", "rowspan"]),
  th: new Set(["colspan", "rowspan"]),
};

const COLORE = /^(#[0-9a-f]{3,8}|[a-z]+|rgba?\([\d\s.,%]+\))$/i;
const MISURA = /^\d{1,3}(\.\d+)?px$/;

/** Stili che l'editor di testo applica, ognuno con la forma dei suoi valori: gli altri si tolgono. */
const STILI_AMMESSI = new Map<string, RegExp>(Object.entries({
  "background-color": COLORE,
  color: COLORE,
  "font-size": /^\d{1,2}(\.\d+)?px$/,
  "padding-inline-start": MISURA,
  "text-align": /^(left|center|right|justify|start|end)$/,
  "white-space": /^pre-wrap$/,
  width: MISURA,
}));

function stileAmmesso(stile: string): string {
  return stile
    .split(";")
    .map((dichiarazione) => {
      const [nome, ...resto] = dichiarazione.split(":");
      return { nome: nome.trim().toLowerCase(), valore: resto.join(":").trim() };
    })
    .filter(({ nome, valore }) => STILI_AMMESSI.get(nome)?.test(valore))
    .map(({ nome, valore }) => `${nome}: ${valore};`)
    .join(" ");
}

const SAFE_URL_PATTERN = /^(https?:|mailto:|tel:|\/|#)/i;

function sanitizeElementAttributes(element: Element) {
  const tagName = element.tagName.toLowerCase();
  const allowed = ALLOWED_ATTRS[tagName] ?? new Set<string>();

  Array.from(element.attributes).forEach((attribute) => {
    const attributeName = attribute.name.toLowerCase();
    const attributeValue = attribute.value.trim();

    if (attributeName.startsWith("on")) {
      element.removeAttribute(attribute.name);
      return;
    }

    if (attributeName === "style") {
      const stile = stileAmmesso(attributeValue);
      if (stile) element.setAttribute("style", stile);
      else element.removeAttribute("style");
      return;
    }

    if (!allowed.has(attributeName)) {
      element.removeAttribute(attribute.name);
      return;
    }

    if (
      tagName === "a" &&
      attributeName === "href" &&
      attributeValue &&
      !SAFE_URL_PATTERN.test(attributeValue)
    ) {
      element.removeAttribute(attribute.name);
    }
  });

  if (tagName === "a" && element.getAttribute("href")) {
    element.setAttribute("target", "_blank");
    element.setAttribute("rel", "noopener noreferrer");
  }
}

function sanitizeNode(node: Node) {
  if (node.nodeType === Node.COMMENT_NODE) {
    node.parentNode?.removeChild(node);
    return;
  }

  if (node.nodeType !== Node.ELEMENT_NODE) {
    return;
  }

  const element = node as Element;
  const tagName = element.tagName.toLowerCase();

  if (!ALLOWED_TAGS.has(tagName)) {
    const parent = element.parentNode;
    if (!parent) return;

    const children = Array.from(element.childNodes);
    while (element.firstChild) {
      parent.insertBefore(element.firstChild, element);
    }
    parent.removeChild(element);
    children.forEach(sanitizeNode);
    return;
  }

  sanitizeElementAttributes(element);

  Array.from(element.childNodes).forEach(sanitizeNode);
}

export function sanitizeHtml(html?: string | null): string {
  if (!html) return "";
  if (typeof window === "undefined" || typeof DOMParser === "undefined") {
    return html;
  }

  const documentParser = new DOMParser();
  const parsed = documentParser.parseFromString(html, "text/html");
  Array.from(parsed.body.childNodes).forEach(sanitizeNode);
  return parsed.body.innerHTML;
}
