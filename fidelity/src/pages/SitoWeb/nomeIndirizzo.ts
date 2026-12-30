import type { IndirizzoWeb } from "../../../lib/sitoWeb/tipi";

export const nomeIndirizzo = ({ insegna, area }: Pick<IndirizzoWeb, "insegna" | "area">) => `${insegna.nome}, ${area.nome}`;
