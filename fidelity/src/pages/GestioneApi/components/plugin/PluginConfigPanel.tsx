import ElencoDati from "@/components/Base/ElencoDati";
import { CodeBlock } from "@/pages/Documentazione/DocsCondivisi";

interface PluginConfigPanelProps {
  template: any;
  templates: any[];
}
// clearOnEmptyAttribute ?: {
//   name: string;
//   value: string;
// };
function PluginConfigPanel({ template, templates }: PluginConfigPanelProps) {
  const pluginCode = `<!-- Elementi HTML -->
<h2 fp-${template.slug}>Le nostre offerte</h2>
<p fp-${template.slug}>Scopri le promozioni attive</p>
<div id="fp-plugin"></div>

<script src="https://cdn.istn.it/1.0.0/index.global.js"></script>
<script>
  (async () => {
    const fp = new FP();

    await fp.init({
      url: '${window.location.origin}/api',
      container: document.getElementById('fp-plugin'),
      slug: '${template.slug}',
      // Opzioni di stile (opzionali)
      styles: {
        gap: '12px',
        padding: '16px',
        grid: {
          columns: 'auto-fill',
          minItemWidth: '280px'
        }
      }
    });

    await fp.render();
  })();
</script>`;

  return (
    // Una voce per riga, etichetta sopra il valore: lo snippet ha bisogno di tutta la larghezza
    <ElencoDati
      disposizione="griglia"
      className="grid-cols-1 sm:grid-cols-1 lg:grid-cols-1"
      voci={[
        { etichetta: "Nome template", valore: template.nome },
        {
          etichetta: "Slug (identificatore runtime)",
          valore: <code className="block rounded-control bg-slate-100 p-2 font-mono text-sm font-normal">{template.slug}</code>,
        },
        { etichetta: "Snippet di integrazione", valore: <CodeBlock language="HTML" code={pluginCode} /> },
      ]}
    />
  );
}

export default PluginConfigPanel;
