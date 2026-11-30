import type { Goal, PricingRecord, Region } from '../types';
import { calculatePricingDashboardStats } from './pricingDashboard';
import { getPricingTotalTons } from './pricingMetrics';
import { metaAprovadaDaRegiao, progressoMeta, type ProgressoMeta } from './regionGoals';

export interface ComparativoRegiao {
  regionId: string | null;
  nome: string;
  vendas: number;
  volume: number;
  conversao: number;
  meta: ProgressoMeta | null;
}

const fechadaAprovada = (pricing: PricingRecord) =>
  pricing.status === 'Fechada' && pricing.approvalStatus === 'Aprovada';

/** Comparativo por região no mês (vendas, volume, conversão e meta). */
export function comparativoPorRegiao(
  monthPricings: PricingRecord[],
  regions: Region[],
  goals: Goal[],
  realizado: Map<string, number>,
  period: string
): ComparativoRegiao[] {
  const [year, month] = period.split('-').map(Number);
  const grupos = new Map<string, PricingRecord[]>();
  monthPricings.forEach((pricing) => {
    const chave = pricing.regionId || '';
    grupos.set(chave, [...(grupos.get(chave) || []), pricing]);
  });
  regions.forEach((region) => {
    if (!grupos.has(region.id) && metaAprovadaDaRegiao(goals, region.id, year, month)) {
      grupos.set(region.id, []);
    }
  });
  const nomes = new Map(regions.map((region) => [region.id, region.name]));
  return [...grupos.entries()]
    .map(([chave, lista]) => {
      const stats = calculatePricingDashboardStats(lista);
      const meta = chave ? metaAprovadaDaRegiao(goals, chave, year, month) : null;
      return {
        regionId: chave || null,
        nome: chave ? nomes.get(chave) || 'Região removida' : 'Sem região',
        vendas: stats.totalValue,
        volume: stats.closedTons,
        conversao: stats.conversionRate,
        meta: meta ? progressoMeta(meta.targetValue, realizado.get(chave) || 0) : null,
      };
    })
    .sort((left, right) =>
      !left.regionId ? 1 : !right.regionId ? -1 : right.vendas - left.vendas
    );
}

export interface MetaPainel {
  titulo: string;
  progresso: ProgressoMeta;
  /** Toneladas fechadas e aprovadas do próprio usuário nas regiões da meta. */
  contribuicao: number;
}

/**
 * Meta mostrada no painel: a da região escolhida; com "todas", a soma das
 * metas aprovadas das regiões visíveis.
 */
export function metaDoPainel(
  goals: Goal[],
  realizado: Map<string, number>,
  regions: Region[],
  filtro: string,
  period: string,
  monthPricings: PricingRecord[],
  userId: string
): MetaPainel | null {
  const [year, month] = period.split('-').map(Number);
  const alvo =
    filtro && filtro !== 'none' ? regions.filter((region) => region.id === filtro) : regions;
  const metas = alvo
    .map((region) => ({ region, meta: metaAprovadaDaRegiao(goals, region.id, year, month) }))
    .filter((item): item is { region: Region; meta: Goal } => item.meta !== null);
  if (metas.length === 0) return null;
  const ids = new Set(metas.map((item) => item.region.id));
  const total = metas.reduce((soma, item) => soma + item.meta.targetValue, 0);
  const feito = metas.reduce((soma, item) => soma + (realizado.get(item.region.id) || 0), 0);
  const contribuicao = monthPricings
    .filter(
      (pricing) =>
        pricing.userId === userId && fechadaAprovada(pricing) && ids.has(pricing.regionId || '')
    )
    .reduce((soma, pricing) => soma + getPricingTotalTons(pricing), 0);
  return {
    titulo: metas.length === 1 ? `Meta da região — ${metas[0].region.name}` : 'Meta das regiões',
    progresso: progressoMeta(total, feito),
    contribuicao,
  };
}
