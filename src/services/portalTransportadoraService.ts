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

/** Viagem (execução) de uma carga, como a transportadora vê no portal. */
export interface ViagemPortal {
  id: string;
  status: string;
  placa?: string;
  placaCarreta?: string;
  motorista?: string;
  quantidadeAgendada: number;
  quantidadeCarregada: number;
  dataAgendamento?: string;
  dataInicio?: string;
  dataConclusao?: string;
}

/** Carga aprovada para a transportadora (sem dados do cliente). */
export interface CargaPortal {
  id: string;
  numero: string;
  status: string;
  tipoFrete: string;
  total: number;
  liberado: number;
  carregado: number;
  cancelado: number;
  dataPrevista?: string;
  dataReal?: string;
  fretePorTonelada: number;
  produto?: string;
  origem: string;
  destino: string;
  mapa?: string;
  viagens: ViagemPortal[];
}

export async function listarCargasPortal(): Promise<CargaPortal[]> {
  const { data, error } = await supabase.rpc('get_portal_transportadora_cargas');
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map((item) => {
    const cidadeDestino = [texto(item.destino_cidade), texto(item.destino_estado)]
      .filter(Boolean)
      .join('/');
    const cidadeOrigem = [texto(item.cidade_origem), texto(item.estado_origem)]
      .filter(Boolean)
      .join('/');
    return {
      id: item.id as string,
      numero: (item.numero_carregamento as string) || '',
      status: (item.status as string) || '',
      tipoFrete: (item.tipo_frete as string) || '',
      total: Number(item.quantidade_total ?? 0),
      liberado: Number(item.quantidade_liberada ?? 0),
      carregado: Number(item.quantidade_carregada ?? 0),
      cancelado: Number(item.quantidade_cancelada ?? 0),
      dataPrevista: texto(item.data_prevista_carregamento),
      dataReal: texto(item.data_real_carregamento),
      fretePorTonelada: Number(item.valor_frete_unitario ?? 0),
      produto: texto(item.produto),
      origem: [texto(item.local_carregamento), cidadeOrigem].filter(Boolean).join(' — '),
      destino: [texto(item.destino_fazenda), texto(item.destino_endereco), cidadeDestino]
        .filter(Boolean)
        .join(' — '),
      mapa: texto(item.destino_mapa),
      viagens: ((item.execucoes as Record<string, unknown>[] | null) ?? []).map((v) => ({
        id: v.id as string,
        status: (v.status as string) || '',
        placa: texto(v.placa),
        placaCarreta: texto(v.placa_carreta),
        motorista: texto(v.motorista),
        quantidadeAgendada: Number(v.quantidade_agendada ?? 0),
        quantidadeCarregada: Number(v.quantidade_carregada ?? 0),
        dataAgendamento: texto(v.data_agendamento),
        dataInicio: texto(v.data_inicio),
        dataConclusao: texto(v.data_conclusao),
      })),
    };
  });
}

/** Quanto falta de uma carga: carregado, liberado ainda por carregar e o que aguarda liberação. */
export function progressoCarga(carga: CargaPortal) {
  const total = Math.max(0, carga.total - carga.cancelado);
  const carregado = Math.min(carga.carregado, total);
  const liberadoACarregar = Math.max(0, Math.min(carga.liberado, total) - carregado);
  const aguardando = Math.max(0, total - carregado - liberadoACarregar);
  const falta = Math.max(0, total - carregado);
  return {
    total,
    carregado,
    liberadoACarregar,
    aguardando,
    falta,
    freteCarregado: Math.round(carga.fretePorTonelada * carregado * 100) / 100,
    freteAReceber: Math.round(carga.fretePorTonelada * falta * 100) / 100,
    percentual: total > 0 ? (carregado / total) * 100 : 0,
  };
}

/** Soma do portal: cargas em andamento, carregado, falta e frete. */
export function resumoCargasPortal(cargas: CargaPortal[]) {
  const andamento = cargas.filter((c) => c.status !== 'carregado');
  const soma = (lista: CargaPortal[], campo: keyof ReturnType<typeof progressoCarga>) =>
    lista.reduce((total, carga) => total + progressoCarga(carga)[campo], 0);
  return {
    emAndamento: andamento.length,
    concluidas: cargas.length - andamento.length,
    carregado: soma(andamento, 'carregado'),
    total: soma(andamento, 'total'),
    falta: soma(andamento, 'falta'),
    liberadoACarregar: soma(andamento, 'liberadoACarregar'),
    freteCarregado: soma(andamento, 'freteCarregado'),
    freteAReceber: soma(andamento, 'freteAReceber'),
  };
}
