import type { CotacaoFreteRelatorio } from '../services/carregamentoService';

/** Agrupa as cotações das transportadoras por carga, para comparar e aprovar. */

export type AbaCotacoes = 'aprovar' | 'aguardando' | 'aprovadas' | 'encerradas';

export function abaCotacao(cotacao: CotacaoFreteRelatorio, hoje = new Date()): AbaCotacoes {
  if (cotacao.status === 'aprovada') return 'aprovadas';
  if (cotacao.status === 'pendente') return 'aguardando';
  if (cotacao.status === 'respondida') {
    return cotacaoVencida(cotacao, hoje) ? 'encerradas' : 'aprovar';
  }
  return 'encerradas';
}

export function cotacaoVencida(cotacao: CotacaoFreteRelatorio, hoje = new Date()): boolean {
  if (!cotacao.validade_cotacao) return false;
  const inicioHoje = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  return new Date(`${cotacao.validade_cotacao.slice(0, 10)}T23:59:59`) < inicioHoje;
}

export interface GrupoCarga {
  carregamentoId: string;
  cotacoes: CotacaoFreteRelatorio[];
  /** Id da proposta de menor R$/t entre as que podem ser aprovadas. */
  menorId: string | null;
}

/**
 * Cargas que têm cotação na aba. Cada carga traz todas as suas cotações (para
 * comparar), ordenadas: propostas pelo menor R$/t, depois as sem resposta.
 */
export function cargasDaAba(
  cotacoes: CotacaoFreteRelatorio[],
  aba: AbaCotacoes,
  hoje = new Date()
): GrupoCarga[] {
  const porCarga = new Map<string, CotacaoFreteRelatorio[]>();
  cotacoes.forEach((cotacao) => {
    porCarga.set(cotacao.carregamento_id, [
      ...(porCarga.get(cotacao.carregamento_id) ?? []),
      cotacao,
    ]);
  });
  const valor = (c: CotacaoFreteRelatorio) =>
    c.valor_cotado && c.valor_cotado > 0 ? c.valor_cotado : Number.POSITIVE_INFINITY;
  return [...porCarga.entries()]
    .filter(([, lista]) => lista.some((cotacao) => abaCotacao(cotacao, hoje) === aba))
    .map(([carregamentoId, lista]) => {
      const ordenadas = [...lista].sort(
        (a, b) => valor(a) - valor(b) || a.criado_em.localeCompare(b.criado_em)
      );
      const aprovaveis = ordenadas.filter((c) => abaCotacao(c, hoje) === 'aprovar');
      return {
        carregamentoId,
        cotacoes: ordenadas,
        menorId: aprovaveis.length > 1 || aba === 'aprovar' ? (aprovaveis[0]?.id ?? null) : null,
      };
    })
    .sort((a, b) => {
      const dataA = a.cotacoes[0]?.carregamento?.data_prevista_carregamento || '9999';
      const dataB = b.cotacoes[0]?.carregamento?.data_prevista_carregamento || '9999';
      return dataA.localeCompare(dataB);
    });
}

export function contarAbas(cotacoes: CotacaoFreteRelatorio[], hoje = new Date()) {
  const total: Record<AbaCotacoes, number> = {
    aprovar: 0,
    aguardando: 0,
    aprovadas: 0,
    encerradas: 0,
  };
  (['aprovar', 'aguardando', 'aprovadas', 'encerradas'] as AbaCotacoes[]).forEach((aba) => {
    total[aba] = cargasDaAba(cotacoes, aba, hoje).length;
  });
  return total;
}
