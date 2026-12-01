import { supabase } from './supabase';
import type { StatusCotacao } from '../types/carregamento';

/** Cotação vista pela transportadora no portal (sem dados do cliente). */
export interface CotacaoPortalTransportadora {
  id: string;
  carregamento_id: string;
  numero_carregamento: string;
  tipo_frete: string;
  quantidade_total: number;
  data_prevista_carregamento?: string;
  local_carregamento?: string;
  cidade_origem?: string;
  estado_origem?: string;
  produto?: string;
  destino_fazenda?: string;
  destino_endereco?: string;
  destino_cidade?: string;
  destino_estado?: string;
  destino_mapa?: string;
  /** Proposta em R$ por tonelada. */
  valor_cotado?: number;
  prazo_dias?: number;
  validade_cotacao?: string;
  status: StatusCotacao;
  observacoes?: string;
  criado_em: string;
  atualizado_em: string;
}

const texto = (value: unknown) =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;

export async function listarCotacoesPortal(): Promise<CotacaoPortalTransportadora[]> {
  const { data, error } = await supabase.rpc('get_portal_transportadora_cotacoes');
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map((item) => ({
    id: item.id as string,
    carregamento_id: item.carregamento_id as string,
    numero_carregamento: (item.numero_carregamento as string) || '',
    tipo_frete: (item.tipo_frete as string) || '',
    quantidade_total: Number(item.quantidade_total ?? 0),
    data_prevista_carregamento: texto(item.data_prevista_carregamento),
    local_carregamento: texto(item.local_carregamento),
    cidade_origem: texto(item.cidade_origem),
    estado_origem: texto(item.estado_origem),
    produto: texto(item.produto),
    destino_fazenda: texto(item.destino_fazenda),
    destino_endereco: texto(item.destino_endereco),
    destino_cidade: texto(item.destino_cidade),
    destino_estado: texto(item.destino_estado),
    destino_mapa: texto(item.destino_mapa),
    valor_cotado: item.valor_cotado == null ? undefined : Number(item.valor_cotado),
    prazo_dias: item.prazo_dias == null ? undefined : Number(item.prazo_dias),
    validade_cotacao: texto(item.validade_cotacao),
    status: item.status as StatusCotacao,
    observacoes: texto(item.observacoes),
    criado_em: item.criado_em as string,
    atualizado_em: item.atualizado_em as string,
  }));
}

/** Nome da transportadora do login (o banco só devolve a própria). */
export async function nomeMinhaTransportadora(): Promise<string> {
  const { data } = await supabase.from('transportadoras').select('nome').limit(1);
  return (data?.[0]?.nome as string | undefined) ?? '';
}

export interface RespostaCotacaoPortal {
  aceitar: boolean;
  /** R$ por tonelada. */
  valorCotado?: number;
  prazoDias?: number;
  validadeCotacao?: string;
  observacoes?: string;
}

export async function responderCotacaoPortal(
  cotacaoId: string,
  resposta: RespostaCotacaoPortal
): Promise<void> {
  const { error } = await supabase.rpc('responder_cotacao_transportadora', {
    p_cotacao_id: cotacaoId,
    p_aceitar: resposta.aceitar,
    p_valor_cotado: resposta.valorCotado ?? null,
    p_prazo_dias: resposta.prazoDias ?? null,
    p_validade_cotacao: resposta.validadeCotacao ?? null,
    p_observacoes: resposta.observacoes?.trim() || null,
  });
  if (error) throw error;
}

export type AbaPortal = 'aguardando' | 'respondidas' | 'aprovadas' | 'encerradas';

/** Aba de cada cotação no portal. */
export function abaDaCotacao(status: string): AbaPortal {
  if (status === 'pendente') return 'aguardando';
  if (status === 'respondida') return 'respondidas';
  if (status === 'aprovada') return 'aprovadas';
  return 'encerradas';
}

export const STATUS_PORTAL: Record<string, string> = {
  pendente: 'Aguardando resposta',
  respondida: 'Respondida',
  aprovada: 'Aprovada',
  reprovada: 'Não escolhida',
  recusada: 'Recusada por você',
};

/** Destino legível: fazenda — endereço — cidade/UF. */
export function destinoPortal(c: CotacaoPortalTransportadora): string {
  const cidade = [c.destino_cidade, c.destino_estado].filter(Boolean).join('/');
  return [c.destino_fazenda, c.destino_endereco, cidade].filter(Boolean).join(' — ');
}

/** Converte "185,50" ou "1.234,5" em número (NaN se inválido). */
export function lerValorBr(valor: string): number {
  const limpo = valor.trim().replace(/\s/g, '');
  if (!limpo) return Number.NaN;
  const normalizado = limpo.includes(',') ? limpo.replace(/\./g, '').replace(',', '.') : limpo;
  return /^\d+(\.\d+)?$/.test(normalizado) ? Number(normalizado) : Number.NaN;
}
