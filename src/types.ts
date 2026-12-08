import React from 'react';

export type NutrientType = 'macro' | 'micro' | 'finished';

export interface FinishedProduct {
  id: string;
  code: string;
  name: string;
  description?: string;
  price?: number;
  minQuantity?: number;
}

export interface UnifiedProduct {
  id: string;
  name: string;
  code: string;
  type: NutrientType;
  minQuantity: number;
  maxQuantity?: number;
  categories: string[];

  // Specific fields mapped from macro/micro/finished
  n?: number;
  p?: number;
  k?: number;
  s?: number;
  ca?: number;
  microGuarantees?: MicroGuarantee[];
  brandId?: string;
  formulaSuffix?: string;
  isPremiumLine?: boolean;
  availableInCalculatorWithoutPriceList?: boolean;
  extraLoadingLocationIds?: string[];
  description?: string;
  price?: number;
  ativo?: boolean;
}

export interface MicroGuarantee {
  name: string;
  value: number;
}

export interface IncompatibilityRule {
  id: string;
  materialAId: string;
  materialBId: string;
  materialAName: string;
  materialBName: string;
}

export interface RawMaterial {
  id: string;
  code?: string;
  brandId?: string;
  type: NutrientType;
  name: string;
  price: number;
  /** Preço em dólar (US$/t) na mesma lista; `price` é sempre em reais nas listas novas. */
  priceUSD?: number;
  listPrice?: number;
  isManualPrice?: boolean;
  /** Está na lista de preço, mas sem preço na moeda escolhida (aparece zerado). */
  isMissingListPrice?: boolean;
  /** Matéria-prima informada pelo usuário na calculadora (não está no cadastro). */
  isCustomMaterial?: boolean;
  n: number;
  p: number;
  k: number;
  s: number;
  ca: number;
  microGuarantees: MicroGuarantee[];
  minQty: number;
  maxQty: number;
  selected: boolean;
  quantity: number;
  categories?: string[];
  formulaSuffix?: string;
  isPremiumLine?: boolean;
  /** Marcado à mão fora do filtro (📌): continua marcado ao trocar o filtro. */
  pinned?: boolean;
  isFertigranP?: boolean;
  minQuantity?: number;
  maxQuantity?: number;
  microInputMode?: 'kg' | 'percent';
  selectedMicroGuarantee?: string;
  desiredGuaranteePercent?: number;
  materialOrder?: number;
  availableInCalculatorWithoutPriceList?: boolean;
  extraLoadingLocationIds?: string[];
  isOutsidePriceList?: boolean;
  ativo?: boolean;
}

export interface CompatibilityCategory {
  id: string;
  nome: string;
  ordem: number;
  ativo: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface User {
  id: string;
  organizationId?: string;
  idNumeric: number;
  email: string;
  name: string;
  nickname: string;
  ativo: boolean;
  role: string;
  accessProfileId?: string;
  managedUserIds?: string[];
  filiais_permitidas?: string[]; // array de UUIDs de branches permitidas
  requer_alteracao_senha?: boolean;
  permissions?: {
    // Módulos (acesso à página)
    dashboard: boolean;
    calculator: boolean;
    simplified_calculator?: boolean;
    /** Acesso à página de teste do novo layout da calculadora simplificada. */
    simplified_calculator_beta?: boolean;
    history: boolean;
    clients: boolean;
    agents: boolean;
    goals: boolean;
    priceLists: boolean;
    branches: boolean;
    users: boolean;
    accessProfiles?: boolean;
    regions_manage?: boolean;
    accessLevels?: boolean;
    settings: boolean;
    approvals: boolean;
    reports: boolean;
    managementReports: boolean;
    chat_access?: boolean;
    savedFormulas?: boolean;
    savedFormulas_delete?: boolean;
    savedFormulas_report?: boolean;
    pricingReport?: boolean;
    commissionReport?: boolean;
    pricingBySeller?: boolean;
    produtosFormulados?: boolean;
    produtosFormulados_edit?: boolean;
    // Sub-permissões da Calculadora
    calculator_savePricing?: boolean;
    calculator_generatePDF?: boolean;
    calculator_saveFormula?: boolean;
    calculator_fertigranP?: boolean;
    calculator_profitabilityCheck?: boolean;
    calculator_roundBatch?: boolean;
    calculator_extraProducts?: boolean;
    calculator_overrideGuaranteeDivergence?: boolean;
    // Sub-permissões de Histórico
    history_changeStatus?: boolean;
    history_editPricing?: boolean;
    // Sub-permissões de Aprovações
    approvals_canApprove?: boolean;
    // Sub-permissões CRUD
    clients_create?: boolean;
    clients_edit?: boolean;
    clients_delete?: boolean;
    agents_create?: boolean;
    agents_edit?: boolean;
    agents_delete?: boolean;
    priceLists_create?: boolean;
    priceLists_edit?: boolean;
    priceLists_delete?: boolean;
    branches_create?: boolean;
    branches_edit?: boolean;
    branches_delete?: boolean;
    macro_create?: boolean;
    macro_edit?: boolean;
    macro_delete?: boolean;
    micro_create?: boolean;
    micro_edit?: boolean;
    micro_delete?: boolean;
    macro?: boolean;
    micro?: boolean;
    expenses?: boolean;
    creditCard?: import('./types/expense.types').ExpenseRole;
    // Módulo Carregamento
    carregamento?: boolean;
    carregamento_solicitar_cotacao?: boolean;
    carregamento_liberar?: boolean;
    carregamento_logistica?: boolean;
    carregamento_informar_transportador?: boolean;
    carregamento_relatorios?: boolean;
    carregamento_admin?: boolean;
    carregamento_all_filiais?: boolean;
    carregamento_cancelar?: boolean;
    carregamento_configurar_filiais?: boolean;
    carregamento_tratar_cotacao?: boolean;
    carregamento_aprovar_cotacao?: boolean;
    carregamento_ver_arquivadas?: boolean;
    carregamento_filial_ids?: string[];
  };
}

export interface Unidade {
  id: string;
  id_numeric?: number;
  nome: string;
  ordem_exibicao: number;
  ativo: boolean;
}

export type IndicadorCategoria = string;

export interface Categoria {
  id: string;
  nome: string;
  ordem: number;
  visivel_capa?: boolean;
}

export interface Indicador {
  id: string;
  nome: string;
  categoria: IndicadorCategoria;
  unidade_medida: string;
  digitavel: boolean;
  ordem?: number;
  formula?: string;
}

export interface Lancamento {
  id: string;
  data: string; // ISO date string
  unidade_id: string;
  indicador_id: string;
  valor: number;
  observacao?: string;
  usuario_id: string;
  created_at: string; // ISO timestamp
  updated_at: string; // ISO timestamp
}

export interface MetaMensal {
  id: string;
  unidade_id: string;
  ano: number;
  mes: number; // 1-12
  indicador_id: string;
  valor_meta: number;
}

export interface ConfiguracaoIndicador {
  unidade_id: string;
  indicador_id: string;
  nome_personalizado: string;
  visivel: boolean;
  cor_fundo?: string;
}

export interface DiasUteisMes {
  unidade_id: string;
  ano: number;
  mes: number;
  total_dias_uteis: number;
}

export const DEFAULT_CATEGORIAS: string[] = [
  'Faturamento',
  'Carregamento',
  'Rentabilidade',
  'Cancelamentos',
  'Entrada de Pedidos',
  'Carteira de Pedidos',
  'Produção',
];

export interface AppSettings {
  companyName: string;
  companyLogo: string; // Base64
  /** Mostra o nome escrito ao lado da logo (topo das páginas e relatórios). Padrão: sim. */
  showCompanyName?: boolean;
  companyCnpj?: string;
  pricingTerms?: string;
  defaultFactorBRL?: number;
  defaultFactorUSD?: number;
}

export interface Address {
  cep: string;
  street: string;
  number: string;
  neighborhood: string;
  city: string;
  state: string;
}

export interface Client {
  id: string;
  organizationId?: string;
  code: string;
  name: string;
  document: string; // CPF or CNPJ
  email?: string;
  phone?: string;
  stateRegistration?: string;
  fazenda?: string;
  address?: Address;
  // Endereço de Entrega
  deliveryAddress?: Address;
  deliverySameAsAddress?: boolean;
}

export interface Agent {
  id: string;
  organizationId?: string;
  code: string;
  name: string;
  document: string;
  email?: string;
  phone?: string;
  ie?: string;
  address?: Address;
}

export interface PriceList {
  id: string;
  idNumeric?: number;
  organizationId?: string;
  publicationId?: string;
  name: string;
  branchId?: string;
  local_carregamento_id?: string;
  date: string;
  currency?: 'BRL' | 'USD';
  exchangeRate?: number;
  dollarRate?: number; // Para efeito de conhecimento em listas BRL
  macros: RawMaterial[];
  micros: RawMaterial[];
  /** Preenchido quando a lista foi arquivada (já usada em precificações). */
  arquivadoEm?: string;
}

export type PriceListCurrency = 'BRL' | 'USD';
export type PriceListPublicationStatus = 'draft' | 'published' | 'archived';

export interface PriceListPublication {
  id: string;
  idNumeric: number;
  organizationId?: string;
  name: string;
  competence: string;
  revision: number;
  currency: PriceListCurrency;
  exchangeRate?: number;
  validFrom?: string;
  validUntil?: string;
  notes?: string;
  status: PriceListPublicationStatus;
  createdAt?: string;
  updatedAt?: string;
}

export interface Branch {
  id: string;
  organizationId?: string;
  id_numeric?: number;
  name: string;
  ativo?: boolean;
}

export interface Brand {
  id: string;
  organizationId?: string;
  code: string;
  name: string;
}

export interface MacroMaterial {
  id: string;
  organizationId?: string;
  code: string;
  name: string;
  n: number;
  p: number;
  k: number;
  s: number;
  ca: number;
  microGuarantees: MicroGuarantee[];
  brandId: string;
  categories?: string[];
  formulaSuffix?: string;
  isPremiumLine?: boolean;
  minQuantity?: number;
  maxQuantity?: number;
  availableInCalculatorWithoutPriceList?: boolean;
  extraLoadingLocationIds?: string[];
  ativo?: boolean;
}

export interface MicroMaterial {
  id: string;
  organizationId?: string;
  code: string;
  name: string;
  /** Fonte de NPK do micro (%); 0 quando o micro não tem NPK. */
  n?: number;
  p?: number;
  k?: number;
  microGuarantees: MicroGuarantee[];
  categories?: string[];
  formulaSuffix?: string;
  minQuantity?: number;
  maxQuantity?: number;
  isPremiumLine?: boolean;
  availableInCalculatorWithoutPriceList?: boolean;
  extraLoadingLocationIds?: string[];
  ativo?: boolean;
}

export interface ProfitabilityAnalysis {
  pricingRecordId: string;
  calculationIndex: number;
  formulaName: string;
  unitaryPrice: number;
  factor: number;
  baseCost: number;
  baseCostAfterFactor: number;
  freightDeduction: number;
  commissionRate: number;
  commissionDeduction: number;
  interestRate: number;
  interestDeduction: number;
  taxRate: number;
  taxDeduction: number;
  netRevenue: number;
  profitability: number;
  profitabilityPercent: number;
  currency?: PriceListCurrency;
  exchangeRate?: number;
  unitaryPriceBRL?: number;
  baseCostBRL?: number;
  netRevenueBRL?: number;
  profitabilityBRL?: number;
  dueDate?: string;
  exemptCurrentMonth?: boolean;
  interestStartDate?: string;
  jurosElevado?: boolean;
  paymentCondition?: 'vencimento' | 'ddf';
  dataCarregamento?: string;
  ddfDias?: number;
  daysOfInterest?: number;
  packagingValue?: number;
  packagingDeduction?: number;
  analyzedByUserId: string;
  analyzedByName: string;
  analyzedAt: string;
}

/** Base (pré-mistura) usada dentro de uma fórmula da calculadora de teste. */
export interface FormulaBase {
  id: string;
  nome: string;
  /** Produtos que podem compor a base (macros e micros da lista). */
  produtoIds: string[];
  /** Quantidade mínima e máxima da base na fórmula (kg por tonelada), se informadas. */
  minKg?: number;
  maxKg?: number;
}

export interface TargetFormula {
  id: string;
  savedFormulaId?: string;
  formula: string;
  selected: boolean;
  modo_calculo?: 'formulacao' | 'produtos_livres';
  produtos_livres?: Array<{
    productId: string;
    quantity: number;
  }>;
  category?: 'phosphated' | 'nitrogenous' | 'fertigran_p' | 'all';
  factors: PricingFactors;
  summary?: PricingSummary;
  macros: RawMaterial[];
  micros: RawMaterial[];
  targetN?: number;
  targetP?: number;
  targetK?: number;
  targetCa?: number;
  targetS?: number;
  /** Meta de magnésio com a regra de faixa de Ca e S (usada pela calculadora de teste). */
  targetMg?: number;
  targetMicros?: Record<string, number>;
  approximation?: FormulaApproximation;
  /**
   * O último cálculo não fechou a fórmula-alvo: summary/quantidades mostram o
   * resultado mais próximo (o da sugestão). Não pode ser salva assim.
   */
  notClosed?: boolean;
  /** Calculadora de teste: batida em kg inteiros (botão "Arredondar batida"). */
  arredondarBatida?: boolean;
  /**
   * Calculadora de teste: bases da fórmula (pré-misturas). Os produtos de uma base
   * só entram na fórmula por ela; a composição da base é calculada junto com a
   * fórmula, pelo menor custo.
   */
  bases?: FormulaBase[];
  /** Resultado do último arredondamento (o que mudou em relação à fórmula com decimais). */
  arredondamento?: {
    status: 'mesmos_produtos' | 'trocou_produtos' | 'nao_fecha';
    /** Quantidades da fórmula com decimais, por produto (kg). */
    quantidadesSemArredondar: Record<string, number>;
    custoBaseSemArredondar: number;
    entraram: string[];
    sairam: string[];
    /** Sobra quebrada dos produtos fixos (mín = máx) que foi para um único produto. */
    sobra?: { kg: number; produtoId: string; totalFixos: number };
  };
  guaranteeDivergenceAuthorization?: {
    authorizedByUserId: string;
    authorizedByUserName: string;
    authorizedAt: string;
    justification: string;
    divergences: Array<{
      nutrient: string;
      target: number;
      calculated: number;
    }>;
  };
  profitabilityAnalysis?: ProfitabilityAnalysis;
}

export interface FormulaApproximation {
  suggestedFormula: string;
  macros: RawMaterial[];
  micros: RawMaterial[];
  summary: PricingSummary;
  deviationScore: number;
  targetMicros: Record<string, number>;
}

export interface SavedFormula {
  id: string;
  organizationId?: string;
  id_numeric?: number;
  userId: string;
  userName: string;
  name: string;
  date: string;
  targetFormula: string;
  category?: TargetFormula['category'];
  targetCa?: number;
  targetS?: number;
  targetMicros?: Record<string, number>;
  macros: RawMaterial[];
  micros: RawMaterial[];
  local_carregamento_id?: string;
  protectedMaterialIds?: string[];
  isRevisionFromSavedFormula?: boolean;
  /** Data em que a batida foi arquivada (fora das listas, recuperável). */
  arquivadaEm?: string;
}

export interface PricingFactors {
  targetFormula: string;
  factor: number;
  discount: number;
  margin: number;
  freight: number;
  tipoFrete: 'CIF' | 'FOB';
  cotacaoFreteId?: string;
  cotacaoFreteNumero?: string;
  taxRate: number;
  commission: number;
  monthlyInterestRate: number;
  dueDate: string;
  exemptCurrentMonth: boolean;
  interestStartDate?: string;
  /** Juros elevado: os juros incidem também sobre o frete. Desligado = cálculo atual. */
  jurosElevado?: boolean;
  paymentCondition?: 'vencimento' | 'ddf';
  dataCarregamento?: string;
  ddfDias?: number;
  client: Client;
  agent: Agent;
  branchId: string;
  /** Região escolhida ao salvar a precificação. */
  regionId?: string;
  priceListId: string;
  priceListCurrency?: PriceListCurrency;
  priceListExchangeRate?: number;
  appliedExchangeRate?: number;
  exchangeRateSource?: 'list' | 'manual';
  local_carregamento_id?: string;
  totalTons: number;
  commercialObservation?: string;
  embalagem_id?: string;
  embalagem_nome?: string;
  embalagem_valor?: number;
  embalagem_ajuste?: 'nenhum' | 'cobrar' | 'descontar';
}

export interface Embalagem {
  id: string;
  id_numeric: number;
  nome: string;
  cobrar: boolean;
  descontar?: boolean;
  valor_cobrar?: number | null;
  valor_descontar?: number | null;
  desconto?: boolean;
  valor?: number;
  tipo_valor?: 'por_tonelada' | 'fixo';
  ativo: boolean;
  criado_em?: string;
}

export interface PricingSummary {
  currency?: PriceListCurrency;
  exchangeRate?: number;
  exchangeRateSource?: 'list' | 'manual';
  exchangeRateValid?: boolean;
  totalWeight: number;
  baseCost: number;
  basePrice: number;
  interestValue: number;
  taxValue: number;
  commissionValue: number;
  freightValue: number;
  finalPrice: number;
  totalSaleValue: number;
  baseCostBRL?: number;
  basePriceBRL?: number;
  interestValueBRL?: number;
  taxValueBRL?: number;
  commissionValueBRL?: number;
  freightValueBRL?: number;
  finalPriceBRL?: number;
  totalSaleValueBRL?: number;
  resultingN: number;
  resultingP: number;
  resultingK: number;
  resultingS: number;
  resultingCa: number;
  /** Magnésio total da mistura (%), usado quando o Mg segue a regra de faixa. */
  resultingMg?: number;
  resultingMicros: Record<string, number>;
}

export interface PricingHistoryEntry {
  date: string;
  userId: string;
  userName: string;
  action: string;
}

export interface PricingRecord {
  id: string;
  organizationId?: string;
  cod?: number;
  modo_calculo?: 'formulacao' | 'produtos_livres';
  userId: string;
  userName?: string;
  userCode?: string;
  date: string;
  status: 'Em Andamento' | 'Fechada' | 'Perdida' | 'Excluída';
  approvalStatus: 'Pendente' | 'Aprovada' | 'Reprovada';
  macros: RawMaterial[];
  micros: RawMaterial[];
  factors: PricingFactors;
  summary: PricingSummary;
  calculations?: TargetFormula[];
  history?: PricingHistoryEntry[];
  commercialObservation?: string;
  formattedCod?: string;
  transferToUserId?: string;
  transferToUserName?: string;
  /** Região em que a precificação foi salva (muda só pela transferência). */
  regionId?: string | null;
  rejectionObservation?: string;
  deletionRequest?: {
    reason: string;
    requestedBy: string; // userId
    userName: string;
    date: string;
    status: 'Pendente' | 'Aprovada' | 'Reprovada';
  };
}

export interface Goal {
  id: string;
  organizationId?: string;
  userId: string;
  userName: string;
  type: 'monthly' | 'annual';
  targetValue: number;
  month?: number; // 1-12
  year: number;
  status: 'Pendente' | 'Aprovada' | 'Reprovada';
  /** Meta da região (toneladas fechadas e aprovadas no mês). */
  regionId?: string | null;
  regionName?: string;
}

export interface Notification {
  id: string;
  userId: string; // Recipient
  title: string;
  message: string;
  date: string;
  read: boolean;
  type:
    | 'goal_change'
    | 'pricing_approval'
    | 'goal_approval'
    | 'pricing_transfer'
    | 'pricing_deletion_request';
  dataId?: string;
  /** Página aberta ao clicar no aviso; sem ele, vale o padrão do tipo. */
  actionUrl?: string;
}

export interface NavItem {
  id: string;
  label: string;
  icon: React.ForwardRefExoticComponent<any>;
  permission: string;
  type?: 'parent' | 'child';
  badge?: number;
  children?: NavItem[];
}

export interface FertigranPFormula {
  id: string;
  nome: string;
  npk_n: number;
  npk_p: number;
  npk_k: number;
  ca: number;
  s: number;
  materias_primas: string[];
  ativo: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface PedidoVendaItem {
  id?: string;
  organization_id?: string;
  pedido_venda_id?: string;
  produto_nome: string;
  formulacao?: string;
  quantidade_ton: number;
  quantidade_reservada?: number;
  quantidade_carregada?: number;
  saldo_disponivel?: number;
  saldo_a_carregar?: number;
  preco_unitario?: number;
  embalagem?: string;
  precificacao_id?: string;
  criado_em?: string;
}

export interface AccessLevel {
  id: string;
  code: string;
  name: string;
  description?: string;
  is_system: boolean;
  hierarchy_level: number;
  default_permissions: Record<string, unknown>;
  created_at?: string;
  updated_at?: string;
}

export interface PedidoVenda {
  id: string;
  organization_id?: string;
  precificacao_id?: string;
  numero_pedido?: string;
  barra_pedido?: string;
  data_pedido?: string; // Vencimento
  quantidade_real?: number;
  embalagem?: string; // Sacaria
  valor_unitario_negociado?: number;
  valor_total_negociado?: number;
  tipo_frete?: string; // CIF ou FOB
  valor_frete?: number; // valor do frete quando CIF
  status: 'pendente' | 'em_carregamento' | 'concluido' | 'cancelado';
  status_pedido?: string; // 'ativo' | 'cancelado' — campo banco
  pdf_url?: string;
  dados_extraidos?: Record<string, any>;
  importado_por?: string;
  criado_em?: string;
  atualizado_em?: string;
  // Extended fields
  cliente_id?: string;
  cliente_nome?: string;
  cliente_ie?: string;
  cliente_fazenda?: string;
  produto_nome?: string;
  quantidade_carregada?: number;
  quantidade_reservada?: number;
  quantidade_original?: number;
  quantidade_desmembrada?: number;
  quantidade_cancelada_definitiva?: number;
  saldo_disponivel?: number;
  saldo_a_carregar?: number;
  preco_unitario?: number;
  condicao_pagamento?: string;
  observacoes?: string;
  filial_id?: string;
  formulacao_alterada?: boolean;
  pedido_pai_id?: string;
  data_vencimento?: string;
  emitente?: number;
  /** Dados comerciais */
  safra?: string;
  previsao_entrega?: string;
  local_entrega?: string;
  numero_contrato?: string;
  /** Vindos da carteira (consulta com junções) */
  /** Entrega e carregamento herdados da precificação (endereço muda com histórico). */
  local_carregamento_id?: string | null;
  endereco_entrega?: string | null;
  cidade_entrega?: string | null;
  estado_entrega?: string | null;
  maps_url?: string | null;
  cotacao_frete_id?: string | null;
  /** Região dona do pedido (para mudar de região, cria-se um novo emitente). */
  region_id?: string | null;
  regiao_nome?: string;
  vendedor_nome?: string;
  ultima_movimentacao?: string;
  itens?: PedidoVendaItem[];
  // Joined fields
  precificacao?: PricingRecord;
}

export interface CancelamentoPedido {
  id: string;
  organization_id?: string;
  pedido_origem_id: string;
  pedido_destino_id?: string;
  tipo: 'canc_substitui' | 'definitivo';
  quantidade: number;
  motivo?: string;
  usuario_id?: string;
  usuario_nome?: string;
  criado_em: string;
  // Joined
  pedido_origem?: Partial<PedidoVenda>;
  pedido_destino?: Partial<PedidoVenda>;
}

export interface ComparisonHistory {
  id: string;
  usuario_id: string;
  usuario_nome: string;
  formula_original: string;
  formula_nova: string;
  hectares: number;
  dose_original: number;
  dose_nova: number;
  reducoes_aplicadas: {
    n: number;
    p: number;
    k: number;
    categoria?: string;
    fatores_comerciais?: Partial<PricingFactors>;
    incluir_pdf?: boolean;
    composicao?: Array<{ material: string; qtd: number }>;
    garantias_finais?: Record<string, unknown>;
  };
  created_at?: string;
}

/** Região comercial (independente da filial). */
export interface Region {
  id: string;
  organizationId?: string;
  name: string;
  code?: string | null;
  ativo: boolean;
}
