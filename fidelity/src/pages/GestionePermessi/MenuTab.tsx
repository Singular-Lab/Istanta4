import SoloDaComputer from '@/components/Base/SoloDaComputer';
import EditorMenu from './menu/EditorMenu';

/**
 * Scheda "Menu" della gestione accessi: l'editor del menu di ogni tipo di utente e sotto-ruolo
 * (src/pages/GestionePermessi/menu/).
 */
export default function MenuTab() {
  // Sotto i 1024 px un avviso al posto dell'editor: le voci si spostano trascinandole fra gruppi e aree
  return (
    <SoloDaComputer descrizione="I menu si compongono trascinando le voci fra gruppi e aree: servono uno schermo largo e il mouse.">
      <EditorMenu />
    </SoloDaComputer>
  );
}
