import { supabase } from './supabase';
import { mapPricingRecord } from './db';
import type { PricingRecord } from '../types';

/**
 * Só as colunas que o painel usa (sem matérias-primas, histórico, observações
 * e pedido de exclusão) e sem precificações excluídas. O banco já limita ao
 * que o usuário pode ver (RLS). Em erro, lança — o painel mostra o aviso em
 * vez de exibir zeros como se não houvesse vendas.
 */
export const DASHBOARD_PRICING_COLUMNS =
  'id, cod, user_id, user_name, date, status, approval_status, factors, summary, calculations, created_at, region_id';

export async function getDashboardPricings(): Promise<PricingRecord[]> {
  const { data, error } = await supabase
    .from('pricing_records')
    .select(DASHBOARD_PRICING_COLUMNS)
    .neq('status', 'Excluída')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []).map((row) => mapPricingRecord(row as Record<string, unknown>));
}

export interface OperacaoResumo {
  pedidosAbertos: number;
  saldoToneladas: number;
  carregamentosMes: number;
  toneladasCarregadas: number;
  cotacoesAguardando: number;
  propostasVigentes: number;
  propostasVencendo: number;
}

type Linha = { region_id?: string | null; [key: string]: unknown };

/** Consulta que falha (sem acesso ao módulo) vira lista vazia: o painel não quebra. */
async function linhas(query: PromiseLike<{ data: unknown; error: unknown }>): Promise<Linha[]> {
  try {
    const { data, error } = await query;
    return error ? [] : (data as Linha[]) || [];
  } catch {
    return [];
  }
}

const isoDia = (date: Date) => {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

/**
 * Faixa de Operação do painel: pedidos em aberto, carregamentos do mês,
 * cotações de frete aguardando e propostas vigentes. O banco já limita ao que
 * o usuário pode ver; o filtro de região é aplicado aqui.
 */
export async function getOperacaoResumo(
  period: string,
  regionMatch: (regionId?: string | null) => boolean,
  today: Date = new Date()
): Promise<OperacaoResumo> {
  const [year, month] = period.split('-').map(Number);
  const inicio = new Date(year, month - 1, 1).toISOString();
  const fim = new Date(year, month, 1).toISOString();
  const hoje = isoDia(today);
  const daqui3 = isoDia(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 3));

  const [pedidos, carregamentos, cotacoes, propostas] = await Promise.all([
    linhas(
      supabase
        .from('pedidos_venda')
        .select('region_id, saldo_disponivel')
        .in('status', ['pendente', 'em_carregamento'])
    ),
    linhas(
      supabase
        .from('carregamentos')
        .select('region_id, quantidade_carregada')
        .gte('criado_em', inicio)
        .lt('criado_em', fim)
        .neq('status', 'cancelado')
    ),
    linhas(
      supabase
        .from('cotacoes_solicitadas')
        .select('region_id')
        .in('status', ['aguardando', 'em_analise'])
    ),
    linhas(
      supabase
        .from('propostas_precos')
        .select('region_id, valida_ate')
        .eq('status', 'vigente')
        .gte('valida_ate', hoje)
    ),
  ]);
  const daRegiao = (lista: Linha[]) => lista.filter((linha) => regionMatch(linha.region_id));
  const soma = (lista: Linha[], campo: string) =>
    lista.reduce((total, linha) => total + (Number(linha[campo]) || 0), 0);

  const pedidosRegiao = daRegiao(pedidos);
  const carregamentosRegiao = daRegiao(carregamentos);
  const propostasRegiao = daRegiao(propostas);
  return {
    pedidosAbertos: pedidosRegiao.length,
    saldoToneladas: soma(pedidosRegiao, 'saldo_disponivel'),
    carregamentosMes: carregamentosRegiao.length,
    toneladasCarregadas: soma(carregamentosRegiao, 'quantidade_carregada'),
    cotacoesAguardando: daRegiao(cotacoes).length,
    propostasVigentes: propostasRegiao.length,
    propostasVencendo: propostasRegiao.filter((linha) => String(linha.valida_ate) <= daqui3).length,
  };
}
