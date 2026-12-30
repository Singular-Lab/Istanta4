import { databaseDiProva } from './database-di-prova';

/*
 * I test e2e non toccano mai il database di olimpo/.env, su cui Olimpo all'avvio allinea le tabelle: usano
 * quello di OLIMPO_TEST_DB_URL, oppure nessuno. ConfigModule non sovrascrive le variabili già presenti.
 */
const prova = databaseDiProva();
Object.assign(process.env, {
  DB_HOST: prova?.host ?? '127.0.0.1',
  DB_PORT: String(prova?.port ?? 1),
  DB_USER: prova?.utente ?? 'nessuno',
  DB_PASSWORD: prova?.password ?? '',
  DB_NAME: prova?.database ?? 'nessuno_test',
});
