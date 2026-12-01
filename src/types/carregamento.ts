// ─────────────────────────────────────────────────────────────
//  Carregamento module — type definitions
// ─────────────────────────────────────────────────────────────

export type TipoFrete = 'CIF' | 'FOB';

export type StatusCarregamento =
  | 'aguardando_cotacao'
  | 'cotacao_solicitada'
  | 'cotacao_recebida'
  | 'aguardando_liberacao'
  | 'liberado_parcial'
  | 'liberado_total'
  | 'em_carregamento'
  | 'carregado'
  | 'cancelado';

export type TipoLiberacao = 'total' | 'parcial';

export type StatusCotacao =
  | 'pendente'
  | 'respondida'
  | 'recusada'
  | 'aprovada'
  | 'reprovada'
  | 'expirada';

// ── Filial ────────────────────────────────────────────────────
export interface Filial {
  id: string;
  nome: string;
  codigo: string;
  cidade?: string;
  estado?: string;
  ativo: boolean;
  criado_em?: string;
}

// ── Transportadora ────────────────────────────────────────────
export interface Transportadora {
  id: string;
  organization_id?: string;
  id_numeric?: number;
  nome: string;
  cnpj?: string;
  contato?: string;
  telefone?: string;
  email?: string;
  ativo: boolean;
  criado_em?: string;
}

// ── Carregamento ──────────────────────────────────────────────
export interface Carregamento {
  id: string;
  organization_id?: string;
  /** Região (do pedido; sem pedido, a principal de quem criou). */
  region_id?: string | null;
  /** Nome da região (só nos relatórios). */
  regiao_nome?: string;
  pedido_precificacao_id?: string;
  numero_carregamento: string;
  numero?: number;
  filial_id?: string;
  filial?: Filial;
  tipo_frete: TipoFrete;
  status: StatusCarregamento;
  tipo_liberacao?: TipoLiberacao;
  quantidade_total: number;
  quantidade_liberada: number;
  quantidade_carregada: number;
  quantidade_cancelada?: number;
  saldo_disponivel?: number;
  saldo_a_carregar?: number;
  data_prevista_carregamento?: string;
  data_real_carregamento?: string;
  data_solicitacao_cotacao?: string;
  data_liberacao?: string;
  transportadora_id?: string;
  transportadora?: Transportadora;
  valor_frete?: number;
  valor_frete_unitario?: number;
  observacoes?: string;
  obs_logistica?: string;
  liberado_por?: string;
  criado_por?: string;
  criado_em: string;
  atualizado_em: string;
  // joined fields
  cliente_nome?: string;
  vendedor_nome?: string;
  local_carregamento_id?: string;
  local_carregamento?: LocalCarregamento;
  // pedido de venda link
  pedido_venda_id?: string;
  pedido_venda_numero?: string;
  // cancellation fields
  obs_cancelamento_parcial?: string;
  motivo_cancelamento_saldo?: string;
  cancelado_por_id?: string;
  cancelado_por_nome?: string;
  cancelado_em?: string;
  // Dados do pedido de venda vinculado (populados via join ou lookup)
  pedido_cliente_nome?: string;
  pedido_produto_nome?: string;
  pedido_data_vencimento?: string;
  pedido_saldo_disponivel?: number;
  pedido_quantidade_real?: number;
  // Relatórios: IE do cliente e destino da entrega (do pedido, com o carregamento como reserva)
  cliente_ie?: string;
  fazenda?: string;
  endereco_entrega?: string;
  cidade_destino?: string;
  uf_destino?: string;
}

export type StatusExecucaoCarregamento = 'agendado' | 'em_carregamento' | 'concluido' | 'cancelado';

export interface ExecucaoCarregamento {
  id: string;
  organization_id?: string;
  id_numeric?: number;
  carregamento_id: string;
  motorista_nome: string;
  motorista_cpf?: string;
  placa_veiculo: string;
  placa_carreta?: string;
  quantidade_agendada: number;
  quantidade_carregada?: number;
  data_agendamento?: string;
  data_inicio_carregamento?: string;
  data_conclusao_carregamento?: string;
  status: StatusExecucaoCarregamento;
  motivo_cancelamento?: string;
  observacoes?: string;
  criado_por?: string;
  criado_em?: string;
  atualizado_em?: string;
}

// ── Cotação de Frete ──────────────────────────────────────────
export interface CotacaoFrete {
  id: string;
  organization_id?: string;
  carregamento_id: string;
  transportadora_id?: string;
  transportadora?: Transportadora;
  valor_cotado?: number;
  prazo_dias?: number;
  validade_cotacao?: string;
  status: StatusCotacao;
  observacoes?: string;
  arquivo_cotacao?: string;
  solicitado_por?: string;
  respondido_por?: string;
  criado_em: string;
  atualizado_em: string;
  // soft delete
  arquivada?: boolean;
  arquivada_em?: string;
  arquivada_por?: string;
}

// ── Alerta de Carregamento ────────────────────────────────────
export interface AlertaCarregamento {
  id: string;
  organization_id?: string;
  carregamento_id: string;
  tipo: string;
  mensagem: string;
  lido: boolean;
  destinatario_id?: string;
  criado_em: string;
}

// ── Histórico de Status ───────────────────────────────────────
export interface HistoricoCarregamento {
  id: string;
  organization_id?: string;
  carregamento_id: string;
  status_anterior?: string;
  status_novo?: string;
  descricao?: string;
  alterado_por?: string;
  criado_em: string;
}

// ── Filtros de Relatório ──────────────────────────────────────
export interface FiltrosRelatorioCarregamento {
  filial_id?: string;
  /** '' = todas, 'none' = sem região, ou o id da região. */
  region_id?: string;
  tipo_frete?: TipoFrete | '';
  status?: StatusCarregamento | '';
  transportadora_id?: string;
  local_carregamento_id?: string;
  data_inicio?: string;
  data_fim?: string;
  /** Várias transportadoras de uma vez (tem prioridade sobre transportadora_id). */
  transportadora_ids?: string[];
  /** Data usada pelo período: criação, prevista ou carregada. */
  data_base?: 'criado' | 'prevista' | 'carregada';
}

// ── KPIs ──────────────────────────────────────────────────────
export interface KPICarregamento {
  aguardando_cotacao: number;
  em_carregamento: number;
  carregados_hoje: number;
  valor_frete_mes: number;
}

// ── Local de Carregamento ─────────────────────────────────────
export interface LocalCarregamento {
  id: string;
  organizationId?: string;
  id_numeric: number;
  nome: string;
  filial_id?: string;
  filial?: Filial;
  endereco?: string;
  cidade?: string;
  estado?: string;
  maps_url?: string;
  ativo: boolean;
  criado_em?: string;
  atualizado_em?: string;
}

// ── Cotação Solicitada (independente) ─────────────────────────
export type StatusCotacaoSolicitada =
  | 'aguardando'
  | 'em_analise'
  | 'cotado'
  | 'aprovado'
  | 'cancelado';

export interface CotacaoSolicitada {
  id: string;
  organization_id?: string;
  /** Região (do pedido/precificação; senão, a principal de quem solicitou). */
  region_id?: string | null;
  numero_cotacao: string;
  solicitado_por?: string;
  solicitante_nome?: string;
  cliente_id?: string;
  cliente_nome?: string;
  filial_id?: string;
  filial?: Filial;
  local_carregamento_id?: string;
  local_carregamento?: LocalCarregamento;
  endereco_entrega?: string;
  fazenda?: string;
  maps_url?: string;
  pedido_venda_id?: string;
  produto?: string;
  quantidade_ton?: number;
  observacoes?: string;
  status: StatusCotacaoSolicitada;
  responsavel_id?: string;
  transportadora_id?: string;
  transportadora?: Transportadora;
  transportadora_nome?: string;
  valor_frete?: number;
  valor_frete_unitario?: number;
  prazo_entrega_dias?: number;
  obs_responsavel?: string;
  cotado_em?: string;
  aprovado_em?: string;
  /** Até quando a cotação aprovada fica disponível para o solicitante (AAAA-MM-DD). */
  validade_ate?: string | null;
  precificacao_id?: string;
  criado_em: string;
  atualizado_em: string;
  // additional delivery fields
  inscricao_estadual?: string;
  cidade_entrega?: string;
  estado_entrega?: string;
  // rejection fields
  motivo_recusa?: string;
  recusado_por_id?: string;
  recusado_por_nome?: string;
  recusado_em?: string;
}
