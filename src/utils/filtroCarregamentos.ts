import type { Carregamento } from '../types/carregamento';
import { dataLocalIso } from './dataLocal';

/** Filtros da lista de Carregamentos (fora a aba de situação). */
export type BaseDataCarregamento = 'prevista' | 'criacao' | 'carregada';

export interface FiltroListaCarregamentos {
  base: BaseDataCarregamento;
  de: string;
  ate: string;
  tipoFrete: '' | 'CIF' | 'FOB';
  transportadoraId: string;
}

export const FILTRO_VAZIO: FiltroListaCarregamentos = {
  base: 'prevista',
  de: '',
  ate: '',
  tipoFrete: '',
  transportadoraId: '',
};

/** Dia (AAAA-MM-DD, horário local) usado pelo filtro de período. */
export function dataDaCarga(item: Carregamento, base: BaseDataCarregamento): string {
  if (base === 'criacao') return item.criado_em ? dataLocalIso(new Date(item.criado_em)) : '';
  if (base === 'carregada') return item.data_real_carregamento?.slice(0, 10) ?? '';
  return item.data_prevista_carregamento?.slice(0, 10) ?? '';
}

/** Aplica período, tipo de frete e transportadora. Sem data, a carga sai quando há período. */
export function filtrarCarregamentos(
  lista: Carregamento[],
  filtro: FiltroListaCarregamentos
): Carregamento[] {
  return lista.filter((item) => {
    if (filtro.tipoFrete && item.tipo_frete !== filtro.tipoFrete) return false;
    if (filtro.transportadoraId === 'sem' && item.transportadora_id) return false;
    if (
      filtro.transportadoraId &&
      filtro.transportadoraId !== 'sem' &&
      item.transportadora_id !== filtro.transportadoraId
    )
      return false;
    if (filtro.de || filtro.ate) {
      const dia = dataDaCarga(item, filtro.base);
      if (!dia) return false;
      if (filtro.de && dia < filtro.de) return false;
      if (filtro.ate && dia > filtro.ate) return false;
    }
    return true;
  });
}

/** Atalhos de período (início e fim, inclusive). */
export function periodoRapido(
  atalho: 'hoje' | 'amanha' | '7dias' | 'mes',
  hoje = new Date()
): [string, string] {
  const y = hoje.getFullYear();
  const m = hoje.getMonth();
  const d = hoje.getDate();
  switch (atalho) {
    case 'hoje':
      return [dataLocalIso(hoje), dataLocalIso(hoje)];
    case 'amanha': {
      const amanha = dataLocalIso(new Date(y, m, d + 1));
      return [amanha, amanha];
    }
    case '7dias':
      return [dataLocalIso(hoje), dataLocalIso(new Date(y, m, d + 6))];
    default:
      return [dataLocalIso(new Date(y, m, 1)), dataLocalIso(new Date(y, m + 1, 0))];
  }
}

export const filtroAtivo = (filtro: FiltroListaCarregamentos) =>
  Boolean(filtro.de || filtro.ate || filtro.tipoFrete || filtro.transportadoraId);
