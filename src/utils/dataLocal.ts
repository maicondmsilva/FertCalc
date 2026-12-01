/**
 * Datas no fuso de quem usa o sistema (Brasília). `toISOString()` devolve a
 * data em UTC: depois das 21h ela já é o dia seguinte. Use estas funções para
 * "hoje", início de mês e datas exibidas.
 */

const doisDigitos = (valor: number) => String(valor).padStart(2, '0');

/** AAAA-MM-DD no horário local. */
export function dataLocalIso(data: Date = new Date()): string {
  return `${data.getFullYear()}-${doisDigitos(data.getMonth() + 1)}-${doisDigitos(data.getDate())}`;
}

/** Hoje (AAAA-MM-DD) no horário local. */
export const hojeLocal = (): string => dataLocalIso(new Date());

/** Primeiro dia do mês (AAAA-MM-DD) no horário local. */
export function inicioDoMesLocal(data: Date = new Date()): string {
  return dataLocalIso(new Date(data.getFullYear(), data.getMonth(), 1));
}
