import { emptyOnError } from './queryErrors';
import { supabase } from './supabase';
import { dataLocalIso, inicioDoMesLocal } from '../utils/dataLocal';
import {
  Carregamento,
  CotacaoFrete,
  Transportadora,
  Filial,
  LocalCarregamento,
  AlertaCarregamento,
  HistoricoCarregamento,
  FiltrosRelatorioCarregamento,
  KPICarregamento,
  StatusCarregamento,
  TipoFrete,
  ExecucaoCarregamento,
} from '../types/carregamento';

export type CotacaoFreteRelatorio = CotacaoFrete & { carregamento?: Carregamento };

// ─────────────────────────────────────────────────────────────
//  Helpers
// ─────────────────────────────────────────────────────────────

function mapCarregamento(d: Record<string, unknown>): Carregamento {
  return {
    id: d.id as string,
    organization_id: d.organization_id as string,
    pedido_precificacao_id: d.pedido_precificacao_id as string | undefined,
    numero_carregamento: d.numero_carregamento as string,
    numero: d.numero != null ? Number(d.numero) : undefined,
    filial_id: d.filial_id as string | undefined,
    filial: (d.filiais as Filial | undefined) ?? undefined,
    tipo_frete: d.tipo_frete as TipoFrete,
    status: d.status as StatusCarregamento,
    tipo_liberacao: d.tipo_liberacao as Carregamento['tipo_liberacao'],
    quantidade_total: Number(d.quantidade_total ?? 0),
    quantidade_liberada: Number(d.quantidade_liberada ?? 0),
    quantidade_carregada: Number(d.quantidade_carregada ?? 0),
    quantidade_cancelada: Number(d.quantidade_cancelada ?? 0),
    saldo_disponivel: d.saldo_disponivel != null ? Number(d.saldo_disponivel) : undefined,
    data_prevista_carregamento: d.data_prevista_carregamento as string | undefined,
    data_real_carregamento: d.data_real_carregamento as string | undefined,
    data_solicitacao_cotacao: d.data_solicitacao_cotacao as string | undefined,
    data_liberacao: d.data_liberacao as string | undefined,
    transportadora_id: d.transportadora_id as string | undefined,
    transportadora: (d.transportadoras as Transportadora | undefined) ?? undefined,
    valor_frete: d.valor_frete != null ? Number(d.valor_frete) : undefined,
    valor_frete_unitario:
      d.valor_frete_unitario != null ? Number(d.valor_frete_unitario) : undefined,
    observacoes: d.observacoes as string | undefined,
    obs_logistica: d.obs_logistica as string | undefined,
    liberado_por: d.liberado_por as string | undefined,
    criado_por: d.criado_por as string | undefined,
    criado_em: d.criado_em as string,
    atualizado_em: d.atualizado_em as string,
    local_carregamento_id: d.local_carregamento_id as string | undefined,
    local_carregamento: undefined,
    pedido_venda_id: d.pedido_venda_id as string | undefined,
    pedido_venda_numero: d.pedido_venda_numero as string | undefined,
    region_id: (d.region_id as string | null) ?? null,
    obs_cancelamento_parcial: d.obs_cancelamento_parcial as string | undefined,
    motivo_cancelamento_saldo: d.motivo_cancelamento_saldo as string | undefined,
    cancelado_por_id: d.cancelado_por_id as string | undefined,
    cancelado_por_nome: d.cancelado_por_nome as string | undefined,
    cancelado_em: d.cancelado_em as string | undefined,
    pedido_cliente_nome: d.pedido_cliente_nome as string | undefined,
    pedido_produto_nome: d.pedido_produto_nome as string | undefined,
    pedido_data_vencimento: d.pedido_data_vencimento as string | undefined,
    pedido_saldo_disponivel:
      d.pedido_saldo_disponivel != null ? Number(d.pedido_saldo_disponivel) : undefined,
    pedido_quantidade_real:
      d.pedido_quantidade_real != null ? Number(d.pedido_quantidade_real) : undefined,
  };
}

function mapCotacao(d: Record<string, unknown>): CotacaoFrete {
  return {
    id: d.id as string,
    organization_id: d.organization_id as string,
    carregamento_id: d.carregamento_id as string,
    transportadora_id: d.transportadora_id as string | undefined,
    transportadora: (d.transportadoras as Transportadora | undefined) ?? undefined,
    valor_cotado: d.valor_cotado != null ? Number(d.valor_cotado) : undefined,
    prazo_dias: d.prazo_dias != null ? Number(d.prazo_dias) : undefined,
    validade_cotacao: d.validade_cotacao as string | undefined,
    status: d.status as CotacaoFrete['status'],
    observacoes: d.observacoes as string | undefined,
    arquivo_cotacao: d.arquivo_cotacao as string | undefined,
    solicitado_por: d.solicitado_por as string | undefined,
    respondido_por: d.respondido_por as string | undefined,
    criado_em: d.criado_em as string,
    atualizado_em: d.atualizado_em as string,
    arquivada: (d.arquivada as boolean | undefined) ?? false,
    arquivada_em: d.arquivada_em as string | undefined,
    arquivada_por: d.arquivada_por as string | undefined,
  };
}

function mapTransportadora(d: Record<string, unknown>): Transportadora {
  return {
    id: d.id as string,
    organization_id: d.organization_id as string,
    id_numeric: d.id_numeric != null ? Number(d.id_numeric) : undefined,
    nome: d.nome as string,
    cnpj: d.cnpj as string | undefined,
    contato: d.contato as string | undefined,
    telefone: d.telefone as string | undefined,
    email: d.email as string | undefined,
    ativo: (d.ativo ?? true) as boolean,
    criado_em: d.criado_em as string | undefined,
  };
}

// Maps a `branches` table row (from Configurações) to the Filial interface
function mapBranchToFilial(d: Record<string, unknown>): Filial {
  return {
    id: d.id as string,
    nome: d.name as string,
    codigo: d.id_numeric != null ? String(d.id_numeric) : d.id ? (d.id as string).slice(0, 8) : '',
    ativo: (d.ativo ?? true) as boolean,
  };
}

function mapLocalCarregamento(d: Record<string, unknown>): LocalCarregamento {
  return {
    id: d.id as string,
    id_numeric: Number(d.id_numeric),
    nome: d.nome as string,
    filial_id: d.filial_id as string | undefined,
    endereco: d.endereco as string | undefined,
    cidade: d.cidade as string | undefined,
    estado: d.estado as string | undefined,
    maps_url: d.maps_url as string | undefined,
    ativo: Boolean(d.ativo),
    criado_em: d.criado_em as string | undefined,
    atualizado_em: d.atualizado_em as string | undefined,
  };
}

// ─────────────────────────────────────────────────────────────
//  Filiais — busca da tabela `branches` (Configurações)
// ─────────────────────────────────────────────────────────────

export async function getFiliais(): Promise<Filial[]> {
  const { data, error } = await supabase
    .from('branches')
    .select('*')
    .eq('ativo', true)
    .order('name');
  if (error || !data) return emptyOnError(error, 'getFiliais');
  return data.map(mapBranchToFilial);
}

// ─────────────────────────────────────────────────────────────
//  Transportadoras
// ─────────────────────────────────────────────────────────────

export async function getTransportadoras(): Promise<Transportadora[]> {
  const { data, error } = await supabase
    .from('transportadoras')
    .select('*')
    .eq('ativo', true)
    .order('nome');
  if (error || !data) return emptyOnError(error, 'getTransportadoras');
  return data.map(mapTransportadora);
}

export async function getAllTransportadoras(): Promise<Transportadora[]> {
  const { data, error } = await supabase.from('transportadoras').select('*').order('nome');
  if (error || !data) return emptyOnError(error, 'getAllTransportadoras');
  return data.map(mapTransportadora);
}

export async function createTransportadora(
  payload: Omit<Transportadora, 'id' | 'criado_em'>
): Promise<Transportadora> {
  const { data, error } = await supabase.from('transportadoras').insert(payload).select().single();
  if (error || !data) throw error ?? new Error('Não foi possível salvar a transportadora.');
  return mapTransportadora(data);
}

export async function updateTransportadora(
  id: string,
  payload: Partial<Omit<Transportadora, 'id' | 'criado_em'>>
): Promise<boolean> {
  const { data, error } = await supabase
    .from('transportadoras')
    .update(payload)
    .eq('id', id)
    .select('id')
    .single();
  if (error || !data)
    throw error ?? new Error('Registro não encontrado ou sem permissão para salvar.');
  return true;
}

export async function deleteTransportadora(id: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('transportadoras')
    .delete()
    .eq('id', id)
    .select('id')
    .single();
  if (error || !data)
    throw error ?? new Error('Registro não encontrado ou sem permissão para salvar.');
  return true;
}

// ─────────────────────────────────────────────────────────────
//  Carregamentos
// ─────────────────────────────────────────────────────────────

export async function getCarregamentos(
  filialId?: string,
  filiais_permitidas?: string[]
): Promise<Carregamento[]> {
  let query = supabase
    .from('carregamentos')
    .select(
      `
      *,
      branches(*),
      transportadoras!carregamentos_transportadora_id_fkey(*),
      locais_carregamento(*),
      regions(name),
      ${PEDIDO_RELATORIO}
    `
    )
    .order('criado_em', { ascending: false });

  if (filialId) {
    query = query.eq('filial_id', filialId);
  } else if (filiais_permitidas && filiais_permitidas.length > 0) {
    query = query.in('filial_id', filiais_permitidas);
  }

  const { data, error } = await query;
  if (error) throw error;
  if (!data) throw new Error('A consulta de carregamentos nao retornou dados.');
  return data.map((d) => {
    const regiao = (d as Record<string, unknown>).regions as { name?: string } | null;
    return {
      ...mapCarregamentoRelatorio(d as Record<string, unknown>),
      regiao_nome: regiao?.name ?? undefined,
    };
  });
}

/** Contadores do menu do Carregamento (o que está esperando alguém). */
export async function getContadoresCarregamento(): Promise<{
  liberacao: number;
  cotacoesVendedores: number;
  cotacoesTransportadoras: number;
}> {
  const contar = async (consulta: PromiseLike<{ count: number | null }>) =>
    (await consulta).count ?? 0;
  const [liberacao, cotacoesVendedores, cotacoesTransportadoras] = await Promise.all([
    contar(
      supabase
        .from('carregamentos')
        .select('id', { count: 'exact', head: true })
        .in('status', ['aguardando_liberacao', 'liberado_parcial'])
    ),
    contar(
      supabase
        .from('cotacoes_solicitadas')
        .select('id', { count: 'exact', head: true })
        .in('status', ['aguardando', 'em_analise'])
    ),
    contar(
      supabase
        .from('cotacoes_frete')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'respondida')
        .not('arquivada', 'is', true)
    ),
  ]);
  return { liberacao, cotacoesVendedores, cotacoesTransportadoras };
}

export async function getCarregamentoById(id: string): Promise<Carregamento | null> {
  const { data, error } = await supabase
    .from('carregamentos')
    .select(
      '*, branches(*), transportadoras!carregamentos_transportadora_id_fkey(*), locais_carregamento(*)'
    )
    .eq('id', id)
    .single();
  if (error || !data) return null;
  return {
    ...mapCarregamento(data),
    filial: data.branches ? mapBranchToFilial(data.branches as Record<string, unknown>) : undefined,
    transportadora: data.transportadoras ? mapTransportadora(data.transportadoras) : undefined,
    local_carregamento: data.locais_carregamento
      ? mapLocalCarregamento(data.locais_carregamento as Record<string, unknown>)
      : undefined,
  };
}

export async function createCarregamento(
  payload: Omit<
    Carregamento,
    'id' | 'numero_carregamento' | 'criado_em' | 'atualizado_em' | 'filial' | 'transportadora'
  >,
  itens?: {
    pedido_venda_item_id?: string;
    produto_nome: string;
    quantidade_ton: number;
    embalagem?: string;
  }[],
  requestId: string = crypto.randomUUID()
): Promise<Carregamento> {
  const { data, error } = await supabase.rpc('criar_carregamento', {
    p_payload: payload,
    p_itens: itens ?? [],
    p_request_id: requestId,
  });
  if (error || !data)
    throw error ?? new Error('Não foi possível confirmar a gravação do carregamento.');
  return mapCarregamento(data);
}

export async function updateCarregamento(
  id: string,
  payload: Partial<Omit<Carregamento, 'id' | 'criado_em' | 'filial' | 'transportadora'>>
): Promise<boolean> {
  const { data, error } = await supabase
    .from('carregamentos')
    .update({ ...payload, atualizado_em: new Date().toISOString() })
    .eq('id', id)
    .select('id')
    .single();
  if (error || !data)
    throw error ?? new Error('Registro não encontrado ou sem permissão para salvar.');
  return true;
}

export async function updateStatusCarregamento(
  id: string,
  status: StatusCarregamento,
  extra?: Partial<Carregamento>
): Promise<boolean> {
  const { data, error } = await supabase
    .from('carregamentos')
    .update({ status, ...extra, atualizado_em: new Date().toISOString() })
    .eq('id', id)
    .select('id')
    .single();
  if (error || !data)
    throw error ?? new Error('Registro não encontrado ou sem permissão para salvar.');
  return true;
}

export async function deleteCarregamento(id: string, motivo: string): Promise<boolean> {
  const { error } = await supabase.rpc('excluir_carregamento', { p_id: id, p_motivo: motivo });
  if (error) throw error;
  return true;
}

// ─────────────────────────────────────────────────────────────
//  Cotações de Frete
// ─────────────────────────────────────────────────────────────

export async function getCotacoesCarregamento(carregamentoId: string): Promise<CotacaoFrete[]> {
  const { data, error } = await supabase
    .from('cotacoes_frete')
    .select('*, transportadoras!cotacoes_frete_transportadora_id_fkey(*)')
    .eq('carregamento_id', carregamentoId)
    .eq('arquivada', false)
    .order('criado_em', { ascending: false });
  if (error || !data) return emptyOnError(error, 'getCotacoesCarregamento');
  return data.map((d) => ({
    ...mapCotacao(d),
    transportadora: d.transportadoras ? mapTransportadora(d.transportadoras) : undefined,
  }));
}

export async function getCotacoesArquivadas(carregamentoId: string): Promise<CotacaoFrete[]> {
  const { data, error } = await supabase
    .from('cotacoes_frete')
    .select('*, transportadoras!cotacoes_frete_transportadora_id_fkey(*)')
    .eq('carregamento_id', carregamentoId)
    .eq('arquivada', true)
    .order('arquivada_em', { ascending: false });
  if (error || !data) return emptyOnError(error, 'getCotacoesArquivadas');
  return data.map((d) => ({
    ...mapCotacao(d),
    transportadora: d.transportadoras ? mapTransportadora(d.transportadoras) : undefined,
  }));
}

export async function arquivarCotacao(id: string, userId: string): Promise<void> {
  const { error } = await supabase
    .from('cotacoes_frete')
    .update({
      arquivada: true,
      arquivada_em: new Date().toISOString(),
      arquivada_por: userId,
      atualizado_em: new Date().toISOString(),
    })
    .eq('id', id);
  if (error) throw error;
}

export async function createCotacao(
  payload: Omit<CotacaoFrete, 'id' | 'criado_em' | 'atualizado_em' | 'transportadora'>
): Promise<CotacaoFrete> {
  const { data, error } = await supabase.from('cotacoes_frete').insert(payload).select().single();
  if (error || !data) throw error ?? new Error('Não foi possível salvar a cotação.');
  return mapCotacao(data);
}

export async function updateCotacao(
  id: string,
  payload: Partial<Omit<CotacaoFrete, 'id' | 'criado_em' | 'transportadora'>>
): Promise<boolean> {
  const { data, error } = await supabase
    .from('cotacoes_frete')
    .update({ ...payload, atualizado_em: new Date().toISOString() })
    .eq('id', id)
    .select('id')
    .single();
  if (error || !data)
    throw error ?? new Error('Registro não encontrado ou sem permissão para salvar.');
  return true;
}

/** Motivo de erro do banco para mostrar na tela (as mensagens de aprovação já vêm em português). */
export function motivoErroAprovacao(error: unknown): string {
  const mensagem =
    error && typeof error === 'object' && 'message' in error
      ? String((error as { message: unknown }).message)
      : '';
  return /[áéíóúãõç]|cotação|proposta|carregamento|permissão|sessão/i.test(mensagem)
    ? mensagem
    : 'Não foi possível aprovar a proposta. Tente novamente.';
}

export async function aprovarCotacaoFrete(cotacaoId: string): Promise<void> {
  const { error } = await supabase.rpc('aprovar_cotacao_frete', {
    p_cotacao_id: cotacaoId,
  });
  if (error) throw error;
}

export async function liberarCarregamento(
  carregamentoId: string,
  tipo: 'total' | 'parcial',
  quantidade?: number
): Promise<void> {
  const { error } = await supabase.rpc('liberar_carregamento', {
    p_carregamento_id: carregamentoId,
    p_tipo: tipo,
    p_quantidade: tipo === 'parcial' ? quantidade : null,
  });
  if (error) throw error;
}

// ─────────────────────────────────────────────────────────────
//  Alertas
// ─────────────────────────────────────────────────────────────

export async function getAlertasCarregamento(userId: string): Promise<AlertaCarregamento[]> {
  const { data, error } = await supabase
    .from('alertas_carregamento')
    .select('*')
    .eq('destinatario_id', userId)
    .eq('lido', false)
    .order('criado_em', { ascending: false });
  if (error) throw error;
  if (!data) throw new Error('Consulta indisponível. Atualize e tente novamente.');
  return data as AlertaCarregamento[];
}

export async function marcarAlertaLido(id: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('alertas_carregamento')
    .update({ lido: true })
    .eq('id', id)
    .select('id')
    .single();
  if (error || !data)
    throw error ?? new Error('Registro não encontrado ou sem permissão para salvar.');
  return true;
}

// ─────────────────────────────────────────────────────────────
//  Histórico
// ─────────────────────────────────────────────────────────────

export async function getHistoricoCarregamento(
  carregamentoId: string
): Promise<HistoricoCarregamento[]> {
  const { data, error } = await supabase
    .from('historico_carregamento')
    .select('*')
    .eq('carregamento_id', carregamentoId)
    .order('criado_em', { ascending: false });
  if (error) {
    console.error('[carregamentoService] getHistoricoCarregamento error:', error);
    return [];
  }
  if (!data) return [];
  return data as HistoricoCarregamento[];
}

// ─────────────────────────────────────────────────────────────
//  KPIs
// ─────────────────────────────────────────────────────────────

export async function getKPICarregamento(filialId?: string): Promise<KPICarregamento> {
  const now = new Date();
  const today = dataLocalIso(now);
  const firstDayOfMonth = inicioDoMesLocal(now);

  let base = supabase
    .from('carregamentos')
    .select('status, data_real_carregamento, valor_frete_unitario, quantidade_carregada');
  if (filialId) {
    base = supabase
      .from('carregamentos')
      .select('status, data_real_carregamento, valor_frete_unitario, quantidade_carregada')
      .eq('filial_id', filialId);
  }

  const { data } = await base;
  if (!data)
    return { aguardando_cotacao: 0, em_carregamento: 0, carregados_hoje: 0, valor_frete_mes: 0 };

  return {
    aguardando_cotacao: data.filter((d) => d.status === 'aguardando_cotacao').length,
    em_carregamento: data.filter((d) => d.status === 'em_carregamento').length,
    carregados_hoje: data.filter(
      (d) => d.status === 'carregado' && d.data_real_carregamento === today
    ).length,
    valor_frete_mes: data
      .filter(
        (d) =>
          d.status === 'carregado' &&
          d.data_real_carregamento &&
          d.data_real_carregamento >= firstDayOfMonth
      )
      .reduce(
        (acc, d) => acc + Number(d.valor_frete_unitario ?? 0) * Number(d.quantidade_carregada ?? 0),
        0
      ),
  };
}

// ─────────────────────────────────────────────────────────────
//  Relatórios
// ─────────────────────────────────────────────────────────────

const PEDIDO_RELATORIO = `pedidos_venda!carregamentos_pedido_venda_id_fkey(
        numero_pedido,
        cliente_nome_novo,
        ie_nova,
        produto_nome,
        data_vencimento,
        saldo_disponivel,
        quantidade_real,
        local_entrega,
        endereco_entrega,
        cidade_entrega,
        estado_entrega,
        clients!pedidos_venda_cliente_id_fkey(name, state_registration, fazenda)
      )`;

const COLUNA_DATA: Record<NonNullable<FiltrosRelatorioCarregamento['data_base']>, string> = {
  criado: 'criado_em',
  prevista: 'data_prevista_carregamento',
  carregada: 'data_real_carregamento',
};

/** Carregamento com os dados do pedido usados nos relatórios (cliente, IE, destino). */
function mapCarregamentoRelatorio(d: Record<string, unknown>): Carregamento {
  const pv = d.pedidos_venda as Record<string, unknown> | null;
  const cliente = (pv?.clients as Record<string, unknown> | null) ?? null;
  const texto = (value: unknown) =>
    typeof value === 'string' && value.trim() ? value.trim() : undefined;
  return {
    ...mapCarregamento(d),
    filial: d.branches ? mapBranchToFilial(d.branches as Record<string, unknown>) : undefined,
    transportadora: d.transportadoras
      ? mapTransportadora(d.transportadoras as Record<string, unknown>)
      : undefined,
    local_carregamento: d.locais_carregamento
      ? mapLocalCarregamento(d.locais_carregamento as Record<string, unknown>)
      : undefined,
    pedido_venda_numero: texto(d.pedido_venda_numero) ?? texto(pv?.numero_pedido),
    cliente_nome: texto(d.cliente_nome),
    pedido_cliente_nome: texto(pv?.cliente_nome_novo) ?? texto(cliente?.name),
    cliente_ie: texto(pv?.ie_nova) ?? texto(cliente?.state_registration),
    pedido_produto_nome: texto(pv?.produto_nome) ?? texto(d.produto_linha),
    pedido_data_vencimento: pv?.data_vencimento as string | undefined,
    pedido_saldo_disponivel: pv?.saldo_disponivel != null ? Number(pv.saldo_disponivel) : undefined,
    pedido_quantidade_real: pv?.quantidade_real != null ? Number(pv.quantidade_real) : undefined,
    fazenda: texto(d.fazenda) ?? texto(pv?.local_entrega) ?? texto(cliente?.fazenda),
    endereco_entrega: texto(d.endereco_entrega) ?? texto(pv?.endereco_entrega),
    cidade_destino: texto(pv?.cidade_entrega),
    uf_destino: texto(pv?.estado_entrega),
  };
}

export async function getCarregamentosRelatorio(
  filtros: FiltrosRelatorioCarregamento
): Promise<Carregamento[]> {
  let query = supabase
    .from('carregamentos')
    .select(
      `
      *,
      branches(*),
      transportadoras!carregamentos_transportadora_id_fkey(*),
      locais_carregamento(*),
      ${PEDIDO_RELATORIO}
    `
    )
    .order('criado_em', { ascending: false });

  if (filtros.filial_id) query = query.eq('filial_id', filtros.filial_id);
  if (filtros.region_id === 'none') query = query.is('region_id', null);
  else if (filtros.region_id) query = query.eq('region_id', filtros.region_id);
  if (filtros.tipo_frete) query = query.eq('tipo_frete', filtros.tipo_frete);
  if (filtros.status) query = query.eq('status', filtros.status);
  if (filtros.transportadora_ids?.length)
    query = query.in('transportadora_id', filtros.transportadora_ids);
  else if (filtros.transportadora_id)
    query = query.eq('transportadora_id', filtros.transportadora_id);
  if (filtros.local_carregamento_id)
    query = query.eq('local_carregamento_id', filtros.local_carregamento_id);
  const coluna = COLUNA_DATA[filtros.data_base ?? 'criado'];
  const comHora = coluna === 'criado_em';
  if (filtros.data_inicio) query = query.gte(coluna, filtros.data_inicio);
  if (filtros.data_fim)
    query = query.lte(coluna, comHora ? `${filtros.data_fim}T23:59:59` : filtros.data_fim);

  const { data, error } = await query;
  if (error) throw error;
  if (!data) throw new Error('A consulta do relatório de carregamentos não retornou dados.');
  return data.map((d) => mapCarregamentoRelatorio(d as Record<string, unknown>));
}

/** Cotações pedidas às transportadoras no período, com os dados da carga. */
export async function getCotacoesFreteRelatorio(
  filtros: FiltrosRelatorioCarregamento
): Promise<CotacaoFreteRelatorio[]> {
  let query = supabase
    .from('cotacoes_frete')
    .select(
      `
      *,
      transportadoras!cotacoes_frete_transportadora_id_fkey(*),
      carregamentos!cotacoes_frete_carregamento_id_fkey!inner(
        *,
        branches(*),
        locais_carregamento(*),
        ${PEDIDO_RELATORIO}
      )
    `
    )
    .not('arquivada', 'is', true)
    .order('criado_em', { ascending: false });
  if (filtros.transportadora_ids?.length)
    query = query.in('transportadora_id', filtros.transportadora_ids);
  if (filtros.filial_id) query = query.eq('carregamentos.filial_id', filtros.filial_id);
  if (filtros.region_id === 'none') query = query.is('carregamentos.region_id', null);
  else if (filtros.region_id) query = query.eq('carregamentos.region_id', filtros.region_id);
  if (filtros.tipo_frete) query = query.eq('carregamentos.tipo_frete', filtros.tipo_frete);
  if (filtros.data_inicio) query = query.gte('criado_em', filtros.data_inicio);
  if (filtros.data_fim) query = query.lte('criado_em', `${filtros.data_fim}T23:59:59`);

  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []).map((d) => {
    const row = d as Record<string, unknown>;
    return {
      ...mapCotacao(row),
      transportadora: row.transportadoras
        ? mapTransportadora(row.transportadoras as Record<string, unknown>)
        : undefined,
      carregamento: row.carregamentos
        ? mapCarregamentoRelatorio(row.carregamentos as Record<string, unknown>)
        : undefined,
    };
  });
}

// ─────────────────────────────────────────────────────────────
//  Calendário
// ─────────────────────────────────────────────────────────────

export async function getCarregamentosCalendario(
  mes: number,
  ano: number,
  filialId?: string
): Promise<Carregamento[]> {
  const startDate = dataLocalIso(new Date(ano, mes - 1, 1));
  const endDate = dataLocalIso(new Date(ano, mes, 0));

  const selectFields = `
      *,
      branches(*),
      transportadoras!carregamentos_transportadora_id_fkey(*),
      locais_carregamento(*),
      ${PEDIDO_RELATORIO}
    `;

  // Query 1: carregamentos with data_prevista_carregamento in range
  let q1 = supabase
    .from('carregamentos')
    .select(selectFields)
    .not('data_prevista_carregamento', 'is', null)
    .gte('data_prevista_carregamento', startDate)
    .lte('data_prevista_carregamento', endDate);

  if (filialId) q1 = q1.eq('filial_id', filialId);

  // Query 2: carregamentos without data_prevista but with data_real_carregamento in range
  let q2 = supabase
    .from('carregamentos')
    .select(selectFields)
    .is('data_prevista_carregamento', null)
    .not('data_real_carregamento', 'is', null)
    .gte('data_real_carregamento', startDate)
    .lte('data_real_carregamento', endDate);

  if (filialId) q2 = q2.eq('filial_id', filialId);

  const [r1, r2] = await Promise.all([q1, q2]);

  if (r1.error) {
    console.error('[carregamentoService] getCarregamentosCalendario (prevista) error:', r1.error);
  }
  if (r2.error) {
    console.error('[carregamentoService] getCarregamentosCalendario (real) error:', r2.error);
  }

  const rows = [...(r1.data ?? []), ...(r2.data ?? [])];

  const mapRow = (d: Record<string, unknown>): Carregamento => mapCarregamentoRelatorio(d);

  return rows.map(mapRow);
}

// ─────────────────────────────────────────────────────────────
//  Logística
// ─────────────────────────────────────────────────────────────

/** Busca carregamentos para o Painel de Logística com join em pedido_venda */
export async function getCarregamentosLogistica(filialIds?: string[]): Promise<Carregamento[]> {
  let query = supabase
    .from('carregamentos')
    .select(
      `
      *,
      branches(*),
      transportadoras!carregamentos_transportadora_id_fkey(*),
      locais_carregamento(*),
      ${PEDIDO_RELATORIO}
    `
    )
    .not('status', 'in', '(cancelado,carregado)')
    .order('data_prevista_carregamento', { ascending: true, nullsFirst: false });

  if (filialIds && filialIds.length > 0) {
    query = query.in('filial_id', filialIds);
  }

  const { data, error } = await query;
  if (error) throw error;
  if (!data) throw new Error('Consulta indisponível. Atualize e tente novamente.');
  return data.map((d) => mapCarregamentoRelatorio(d as Record<string, unknown>));
}

export async function getCarregamentosByPedidoVenda(pedidoVendaId: string): Promise<{
  aguardando_liberacao: Carregamento[];
  liberado: (Carregamento & { execucoes?: ExecucaoCarregamento[] })[];
  em_carregamento: (Carregamento & { execucoes?: ExecucaoCarregamento[] })[];
  carregado: (Carregamento & { execucoes?: ExecucaoCarregamento[] })[];
  cancelado: Carregamento[];
  resumo: { quantidade_solicitada: number; quantidade_carregada: number; percentual: number };
}> {
  const { data, error } = await supabase
    .from('carregamentos')
    .select('*')
    .eq('pedido_venda_id', pedidoVendaId)
    .order('criado_em', { ascending: false });

  if (error || !data) {
    return {
      aguardando_liberacao: [],
      liberado: [],
      em_carregamento: [],
      carregado: [],
      cancelado: [],
      resumo: { quantidade_solicitada: 0, quantidade_carregada: 0, percentual: 0 },
    };
  }

  const mapped = data.map((row) => mapCarregamento(row));
  const ids = mapped.map((c) => c.id);
  const execucoesByCarregamento: Record<string, ExecucaoCarregamento[]> = {};

  if (ids.length > 0) {
    const { data: execucoesData } = await supabase
      .from('carregamento_execucoes')
      .select('*')
      .in('carregamento_id', ids)
      .order('data_agendamento', { ascending: false });

    for (const row of execucoesData ?? []) {
      const key = row.carregamento_id as string;
      if (!execucoesByCarregamento[key]) execucoesByCarregamento[key] = [];
      execucoesByCarregamento[key].push({
        id: row.id as string,
        id_numeric: row.id_numeric != null ? Number(row.id_numeric) : undefined,
        carregamento_id: key,
        motorista_nome: row.motorista_nome as string,
        motorista_cpf: row.motorista_cpf as string | undefined,
        placa_veiculo: row.placa_veiculo as string,
        placa_carreta: row.placa_carreta as string | undefined,
        quantidade_agendada: Number(row.quantidade_agendada ?? 0),
        quantidade_carregada:
          row.quantidade_carregada != null ? Number(row.quantidade_carregada) : undefined,
        data_agendamento: row.data_agendamento as string | undefined,
        data_inicio_carregamento: row.data_inicio_carregamento as string | undefined,
        data_conclusao_carregamento: row.data_conclusao_carregamento as string | undefined,
        status: row.status as ExecucaoCarregamento['status'],
        motivo_cancelamento: row.motivo_cancelamento as string | undefined,
        observacoes: row.observacoes as string | undefined,
        criado_por: row.criado_por as string | undefined,
        criado_em: row.criado_em as string | undefined,
        atualizado_em: row.atualizado_em as string | undefined,
      });
    }
  }

  const aguardando = mapped.filter((c) => c.status === 'aguardando_liberacao');
  const liberado = mapped
    .filter((c) => c.status === 'liberado_total' || c.status === 'liberado_parcial')
    .map((c) => ({ ...c, execucoes: execucoesByCarregamento[c.id] ?? [] }));
  const emCarregamento = mapped
    .filter((c) => c.status === 'em_carregamento')
    .map((c) => ({ ...c, execucoes: execucoesByCarregamento[c.id] ?? [] }));
  const carregado = mapped
    .filter((c) => c.status === 'carregado')
    .map((c) => ({ ...c, execucoes: execucoesByCarregamento[c.id] ?? [] }));
  const cancelado = mapped.filter((c) => c.status === 'cancelado');

  const quantidadeSolicitada = mapped.reduce((acc, c) => acc + Number(c.quantidade_total ?? 0), 0);
  const quantidadeCarregada = mapped.reduce(
    (acc, c) => acc + Number(c.quantidade_carregada ?? 0),
    0
  );
  const percentual =
    quantidadeSolicitada > 0 ? (quantidadeCarregada / quantidadeSolicitada) * 100 : 0;

  return {
    aguardando_liberacao: aguardando,
    liberado,
    em_carregamento: emCarregamento,
    carregado,
    cancelado,
    resumo: {
      quantidade_solicitada: quantidadeSolicitada,
      quantidade_carregada: quantidadeCarregada,
      percentual,
    },
  };
}

/** Quantidade efetivamente carregada por item do pedido, respeitando o RLS do usuário. */
export async function getQuantidadeCarregadaPorItem(
  pedidoVendaId: string
): Promise<Record<string, number>> {
  const { data, error } = await supabase
    .from('pedidos_venda_itens')
    .select('id, quantidade_carregada')
    .eq('pedido_venda_id', pedidoVendaId);

  if (error) throw error;

  const carregadoPorItem: Record<string, number> = {};
  for (const row of data ?? []) {
    carregadoPorItem[row.id] = Number(row.quantidade_carregada ?? 0);
  }

  return carregadoPorItem;
}

/** Viagem agendada (execução) com a carga, para o Calendário. */
export interface AgendamentoCalendario {
  id: string;
  status: string;
  dia: string;
  horario?: string;
  placa?: string;
  placaCarreta?: string;
  motorista?: string;
  quantidadeAgendada: number;
  quantidadeCarregada: number;
  dataConclusao?: string;
  carga: Carregamento;
}

/**
 * Dia local do agendamento. Datas antigas foram gravadas como meia-noite UTC
 * (só o dia); nelas vale o dia gravado, e não o horário convertido.
 */
export function diaDoAgendamento(valor: string): { dia: string; horario?: string } {
  const data = new Date(valor);
  if (Number.isNaN(data.getTime())) return { dia: valor.slice(0, 10) };
  if (/T00:00:00(\.0+)?(Z|\+00(:00)?)$|^\d{4}-\d{2}-\d{2} 00:00:00\+00$/.test(valor)) {
    return { dia: valor.slice(0, 10) };
  }
  const dia = `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}-${String(data.getDate()).padStart(2, '0')}`;
  const horario = data.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return { dia, horario: horario === '12:00' ? undefined : horario };
}

/** Viagens agendadas no mês (as canceladas ficam de fora). */
export async function getAgendaCalendario(
  mes: number,
  ano: number
): Promise<AgendamentoCalendario[]> {
  // Margem de um dia nas pontas por causa do fuso; o dia exato sai de diaDoAgendamento.
  const inicio = new Date(Date.UTC(ano, mes - 1, 1) - 86_400_000).toISOString();
  const fim = new Date(Date.UTC(ano, mes, 1) + 86_400_000).toISOString();
  const { data, error } = await supabase
    .from('carregamento_execucoes')
    .select(
      `
      *,
      carregamentos!carregamento_execucoes_carregamento_id_fkey(
        *,
        branches(*),
        transportadoras!carregamentos_transportadora_id_fkey(*),
        locais_carregamento(*),
        ${PEDIDO_RELATORIO}
      )
    `
    )
    .neq('status', 'cancelado')
    .gte('data_agendamento', inicio)
    .lt('data_agendamento', fim)
    .order('data_agendamento', { ascending: true });
  if (error) throw error;
  const prefixo = `${ano}-${String(mes).padStart(2, '0')}`;
  return (data ?? [])
    .map((row) => {
      const r = row as Record<string, unknown>;
      const { dia, horario } = diaDoAgendamento(String(r.data_agendamento ?? ''));
      return {
        id: r.id as string,
        status: (r.status as string) || '',
        dia,
        horario,
        placa: (r.placa_veiculo as string) || undefined,
        placaCarreta: (r.placa_carreta as string) || undefined,
        motorista: (r.motorista_nome as string) || undefined,
        quantidadeAgendada: Number(r.quantidade_agendada ?? 0),
        quantidadeCarregada: Number(r.quantidade_carregada ?? 0),
        dataConclusao: (r.data_conclusao_carregamento as string) || undefined,
        carga: mapCarregamentoRelatorio((r.carregamentos ?? {}) as Record<string, unknown>),
      };
    })
    .filter((item) => item.dia.startsWith(prefixo));
}
