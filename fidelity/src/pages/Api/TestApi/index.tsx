import Pagina from "@/components/Base/Pagina";
import withSessionCheck from "@/components/SessionChecker";
import ProvaDato from "./ProvaDato";

/** Prova delle query della GDO: le API esterne del plugin non hanno più una pagina. */
function TestApiPage() {
  return (
    <Pagina
      titolo="Prova delle API"
      descrizione="Chiama una query della GDO e guarda cosa risponde."
    >
      <ProvaDato />
    </Pagina>
  );
}

export default withSessionCheck(TestApiPage);
