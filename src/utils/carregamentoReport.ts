import type { Carregamento, CotacaoFrete, StatusCarregamento } from '../types/carregamento';
import { fretePago, fretePorTonelada, freteAPagar } from './freteCarregamento';
import type { RelatorioColuna, RelatorioDocumento, RelatorioSecao } from './relatorioDocumento';

/**
 * Relatórios do módulo Carregamento: carregamentos, transportadoras, fretes
 * pagos e cotações de frete. Aqui ficam só as contas e a montagem das tabelas;
 * o PDF e o Excel saem de utils/relatorioDocumento.
 */

export type CarregamentoGroupBy = 'nenhum' | 'transportadora' | 'status' | 'filial' | 'regiao';

export const CARREGAMENTO_GROUP_LABEL: Record<CarregamentoGroupBy, string> = {
  nenhum: 'Sem agrupamento',
  transportadora: 'Por transportadora',
  status: 'Por situação',
  filial: 'Por filial',
  regiao: 'Por região',
};

export const CARREGAMENTO_STATUS_LABEL: Record<StatusCarregamento, string> = {
  aguardando_cotacao: 'Aguardando cotação',
  cotacao_solicitada: 'Cotação solicitada',
  cotacao_recebida: 'Cotação recebida',
  aguardando_liberacao: 'Aguardando liberação',
  liberado_parcial: 'Liberado parcial',
  liberado_total: 'Liberado total',
  em_carregamento: 'Em carregamento',
  carregado: 'Carregado',
  cancelado: 'Cancelado',
};

export const COTACAO_STATUS_LABEL: Record<string, string> = {
  pendente: 'Aguardando transportadora',
  respondida: 'Proposta recebida',
  aprovada: 'Aprovada',
  reprovada: 'Não escolhida',
  recusada: 'Recusada pela transportadora',
};

const num = (value: unknown) => Number(value) || 0;

export const dataBr = (value?: string) => {
  if (!value) return '';
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T12:00:00`)
    : new Date(value);
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toLocaleDateString('pt-BR');
};

// ── Dados de cada carga ─────────────────────────────────────────────────────

export const clienteDaCarga = (item: Carregamento) =>
  item.pedido_cliente_nome || item.cliente_nome || '';

export const destinoDaCarga = (item: Carregamento) => {
  const cidade = [item.cidade_destino, item.uf_destino].filter(Boolean).join('/');
  return [item.fazenda, item.endereco_entrega, cidade].filter(Boolean).join(' — ');
};

export const origemDaCarga = (item: Carregamento) =>
  [item.filial?.nome, item.local_carregamento?.nome].filter(Boolean).join(' / ');

export const transportadoraDaCarga = (item: Carregamento) =>
  item.transportadora?.nome ||
  (item.tipo_frete === 'FOB' ? 'FOB (cliente retira)' : 'Sem transportadora');

// ── Resumo ─────────────────────────────────────────────────────────────────

export interface CarregamentoSummary {
  registros: number;
  solicitado: number;
  liberado: number;
  carregado: number;
  /** R$/t × toneladas carregadas. */
  fretePago: number;
  /** Frete pago ÷ toneladas carregadas com frete. */
  freteMedio: number;
  /** R$/t × saldo ainda a carregar. */
  aPagar: number;
  comAPagar: number;
}

export function summarizeCarregamentos(items: Carregamento[]): CarregamentoSummary {
  let toneladasComFrete = 0;
  const resumo = items.reduce(
    (total, item) => {
      const pago = fretePago(item);
      if (pago > 0) toneladasComFrete += num(item.quantidade_carregada);
      const aPagar = freteAPagar(item);
      return {
        ...total,
        solicitado: total.solicitado + num(item.quantidade_total),
        liberado: total.liberado + num(item.quantidade_liberada),
        carregado: total.carregado + num(item.quantidade_carregada),
        fretePago: total.fretePago + pago,
        aPagar: total.aPagar + aPagar,
        comAPagar: total.comAPagar + (aPagar > 0 ? 1 : 0),
      };
    },
    { solicitado: 0, liberado: 0, carregado: 0, fretePago: 0, aPagar: 0, comAPagar: 0 }
  );
  return {
    registros: items.length,
    ...resumo,
    fretePago: Math.round(resumo.fretePago * 100) / 100,
    aPagar: Math.round(resumo.aPagar * 100) / 100,
    freteMedio: toneladasComFrete > 0 ? resumo.fretePago / toneladasComFrete : 0,
  };
}

// ── Agrupamento ────────────────────────────────────────────────────────────

export interface CarregamentoGroup {
  key: string;
  label: string;
  items: Carregamento[];
  summary: CarregamentoSummary;
}

function groupLabel(item: Carregamento, by: CarregamentoGroupBy): string {
  switch (by) {
    case 'transportadora':
      return transportadoraDaCarga(item);
    case 'status':
      return CARREGAMENTO_STATUS_LABEL[item.status] || item.status;
    case 'filial':
      return item.filial?.nome || 'Sem filial';
    case 'regiao':
      return item.regiao_nome || 'Sem região';
    default:
      return 'Todos os carregamentos';
  }
}

/** Agrupa e ordena os grupos pelo volume carregado (maior primeiro). */
export function groupCarregamentos(
  items: Carregamento[],
  by: CarregamentoGroupBy
): CarregamentoGroup[] {
  const groups = new Map<string, Carregamento[]>();
  items.forEach((item) => {
    const label = groupLabel(item, by);
    groups.set(label, [...(groups.get(label) ?? []), item]);
  });
  return [...groups.entries()]
    .map(([label, groupItems]) => ({
      key: label,
      label,
      items: groupItems,
      summary: summarizeCarregamentos(groupItems),
    }))
    .sort(
      (left, right) =>
        right.summary.carregado - left.summary.carregado ||
        right.summary.solicitado - left.summary.solicitado ||
        left.label.localeCompare(right.label, 'pt-BR')
    );
}

// ── Busca ──────────────────────────────────────────────────────────────────

const normalizar = (texto: string) =>
  texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('pt-BR');

/** Busca por nº da carga, pedido, cliente, IE, destino, produto ou transportadora. */
export function buscarCarregamentos(items: Carregamento[], termo: string): Carregamento[] {
  const alvo = normalizar(termo.trim());
  if (!alvo) return items;
  return items.filter((item) =>
    normalizar(
      [
        item.numero_carregamento,
        item.pedido_venda_numero,
        clienteDaCarga(item),
        item.cliente_ie,
        destinoDaCarga(item),
        item.pedido_produto_nome,
        item.transportadora?.nome,
      ]
        .filter(Boolean)
        .join(' ')
    ).includes(alvo)
  );
}

// ── 1. Carregamentos ───────────────────────────────────────────────────────

export const CARREGAMENTO_COLUNAS: RelatorioColuna[] = [
  { titulo: 'Nº', largura: 15 },
  { titulo: 'Data', tipo: 'data', largura: 11 },
  { titulo: 'Pedido', largura: 11 },
  { titulo: 'Cliente', largura: 28 },
  { titulo: 'IE', largura: 15 },
  { titulo: 'Destino', largura: 34 },
  { titulo: 'Produto', largura: 22 },
  { titulo: 'Origem', largura: 18 },
  { titulo: 'Frete', largura: 7 },
  { titulo: 'Transportadora', largura: 22 },
  { titulo: 'Solicitado', tipo: 'toneladas' },
  { titulo: 'Carregado', tipo: 'toneladas' },
  { titulo: 'Frete R$/t', tipo: 'moeda' },
  { titulo: 'Frete pago', tipo: 'moeda', largura: 14 },
  { titulo: 'Situação', largura: 18 },
];

export function linhaCarregamento(item: Carregamento) {
  const porTon = fretePorTonelada(item);
  return [
    item.numero_carregamento || String(item.numero ?? ''),
    dataBr(item.data_real_carregamento || item.data_prevista_carregamento || item.criado_em),
    item.pedido_venda_numero || '',
    clienteDaCarga(item),
    item.cliente_ie || '',
    destinoDaCarga(item),
    item.pedido_produto_nome || '',
    origemDaCarga(item),
    item.tipo_frete,
    item.transportadora?.nome || (item.tipo_frete === 'FOB' ? 'Cliente retira' : ''),
    num(item.quantidade_total),
    num(item.quantidade_carregada),
    porTon > 0 ? porTon : null,
    porTon > 0 && fretePago(item) > 0 ? fretePago(item) : null,
    CARREGAMENTO_STATUS_LABEL[item.status] || item.status,
  ];
}

function totalCarregamentos(resumo: CarregamentoSummary) {
  return [
    'Total',
    '',
    '',
    `${resumo.registros} carregamento(s)`,
    '',
    '',
    '',
    '',
    '',
    '',
    resumo.solicitado,
    resumo.carregado,
    resumo.freteMedio > 0 ? resumo.freteMedio : null,
    resumo.fretePago,
    '',
  ];
}

const brl = (value: number) =>
  value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2 });
const tons = (value: number) => `${value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} t`;

export function indicadoresFrete(resumo: CarregamentoSummary) {
  return [
    { rotulo: 'Carregamentos', valor: String(resumo.registros) },
    { rotulo: 'Toneladas carregadas', valor: tons(resumo.carregado) },
    { rotulo: 'Frete pago', valor: brl(resumo.fretePago) },
    { rotulo: 'Frete médio', valor: resumo.freteMedio > 0 ? `${brl(resumo.freteMedio)}/t` : '—' },
    { rotulo: 'A pagar (falta carregar)', valor: brl(resumo.aPagar) },
  ];
}

export function documentoCarregamentos(
  items: Carregamento[],
  groupBy: CarregamentoGroupBy,
  filtros: string
): RelatorioDocumento {
  const grupos = groupCarregamentos(items, groupBy);
  const secoes: RelatorioSecao[] = grupos.map((grupo) => ({
    titulo: groupBy === 'nenhum' ? undefined : grupo.label,
    resumo:
      groupBy === 'nenhum'
        ? undefined
        : `${grupo.summary.registros} carregamento(s) · ${tons(grupo.summary.carregado)} · frete pago ${brl(grupo.summary.fretePago)}`,
    colunas: CARREGAMENTO_COLUNAS,
    linhas: grupo.items.map(linhaCarregamento),
    total: groupBy === 'nenhum' ? totalCarregamentos(grupo.summary) : undefined,
  }));
  const resumo = summarizeCarregamentos(items);
  if (groupBy !== 'nenhum' && secoes.length > 0) {
    secoes[secoes.length - 1] = { ...secoes[secoes.length - 1], total: totalCarregamentos(resumo) };
  }
  return {
    titulo: 'Relatório de carregamentos',
    subtitulo: CARREGAMENTO_GROUP_LABEL[groupBy],
    filtros,
    indicadores: indicadoresFrete(resumo),
    secoes,
  };
}

// ── 2. Transportadoras ─────────────────────────────────────────────────────

export interface CotacaoRelatorio extends CotacaoFrete {
  carregamento?: Carregamento;
}

export interface LinhaTransportadora {
  transportadoraId: string;
  nome: string;
  carregamentos: number;
  toneladas: number;
  participacao: number;
  fretePago: number;
  freteMedio: number;
  menorPorTon: number | null;
  maiorPorTon: number | null;
  cotacoesPedidas: number;
  cotacoesRespondidas: number;
  aprovadas: number;
  /** Tempo médio de resposta em horas (null sem respostas). */
  respostaMediaHoras: number | null;
}

const RESPONDIDAS = new Set(['respondida', 'aprovada', 'reprovada', 'recusada']);

/** Horas entre o pedido e a resposta da transportadora (null sem resposta). */
export function horasDeResposta(cotacao: CotacaoFrete): number | null {
  if (!RESPONDIDAS.has(cotacao.status) || !cotacao.respondido_por) return null;
  const inicio = new Date(cotacao.criado_em).getTime();
  const fim = new Date(cotacao.atualizado_em).getTime();
  if (!Number.isFinite(inicio) || !Number.isFinite(fim) || fim < inicio) return null;
  return (fim - inicio) / 3_600_000;
}

export function formatarHoras(horas: number | null): string {
  if (horas === null) return '';
  if (horas < 1) return `${Math.max(1, Math.round(horas * 60))} min`;
  if (horas < 24) return `${Math.round(horas)} h`;
  const dias = horas / 24;
  return `${dias.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} dia(s)`;
}

/** Controle por transportadora: o que carregou, quanto custou e como responde às cotações. */
export function resumoPorTransportadora(
  carregamentos: Carregamento[],
  cotacoes: CotacaoRelatorio[]
): LinhaTransportadora[] {
  const linhas = new Map<string, LinhaTransportadora & { _respostas: number[]; _tons: number }>();
  const linha = (id: string, nome: string) => {
    if (!linhas.has(id)) {
      linhas.set(id, {
        transportadoraId: id,
        nome,
        carregamentos: 0,
        toneladas: 0,
        participacao: 0,
        fretePago: 0,
        freteMedio: 0,
        menorPorTon: null,
        maiorPorTon: null,
        cotacoesPedidas: 0,
        cotacoesRespondidas: 0,
        aprovadas: 0,
        respostaMediaHoras: null,
        _respostas: [],
        _tons: 0,
      });
    }
    return linhas.get(id)!;
  };

  carregamentos.forEach((item) => {
    if (!item.transportadora_id || item.status === 'cancelado') return;
    const atual = linha(item.transportadora_id, item.transportadora?.nome || 'Transportadora');
    const carregado = num(item.quantidade_carregada);
    if (carregado <= 0) return;
    const porTon = fretePorTonelada(item);
    atual.carregamentos += 1;
    atual.toneladas += carregado;
    atual.fretePago += fretePago(item);
    if (porTon > 0) {
      atual._tons += carregado;
      atual.menorPorTon = atual.menorPorTon === null ? porTon : Math.min(atual.menorPorTon, porTon);
      atual.maiorPorTon = atual.maiorPorTon === null ? porTon : Math.max(atual.maiorPorTon, porTon);
    }
  });

  cotacoes.forEach((cotacao) => {
    if (!cotacao.transportadora_id) return;
    const atual = linha(
      cotacao.transportadora_id,
      cotacao.transportadora?.nome || 'Transportadora'
    );
    atual.cotacoesPedidas += 1;
    if (RESPONDIDAS.has(cotacao.status) && cotacao.respondido_por) atual.cotacoesRespondidas += 1;
    if (cotacao.status === 'aprovada') atual.aprovadas += 1;
    const horas = horasDeResposta(cotacao);
    if (horas !== null) atual._respostas.push(horas);
  });

  const totalToneladas = [...linhas.values()].reduce((soma, item) => soma + item.toneladas, 0);
  return [...linhas.values()]
    .map(({ _respostas, _tons, ...item }) => ({
      ...item,
      fretePago: Math.round(item.fretePago * 100) / 100,
      freteMedio: _tons > 0 ? item.fretePago / _tons : 0,
      participacao: totalToneladas > 0 ? (item.toneladas / totalToneladas) * 100 : 0,
      respostaMediaHoras:
        _respostas.length > 0 ? _respostas.reduce((a, b) => a + b, 0) / _respostas.length : null,
    }))
    .sort(
      (left, right) =>
        right.toneladas - left.toneladas ||
        right.cotacoesPedidas - left.cotacoesPedidas ||
        left.nome.localeCompare(right.nome, 'pt-BR')
    );
}

export const TRANSPORTADORA_COLUNAS: RelatorioColuna[] = [
  { titulo: 'Transportadora', largura: 30 },
  { titulo: 'Carregamentos', tipo: 'numero' },
  { titulo: 'Toneladas', tipo: 'toneladas' },
  { titulo: 'Participação', tipo: 'percentual' },
  { titulo: 'Frete pago', tipo: 'moeda', largura: 15 },
  { titulo: 'R$/t médio', tipo: 'moeda' },
  { titulo: 'Menor R$/t', tipo: 'moeda' },
  { titulo: 'Maior R$/t', tipo: 'moeda' },
  { titulo: 'Cotações pedidas', tipo: 'numero' },
  { titulo: 'Respondidas', tipo: 'numero' },
  { titulo: 'Aprovadas', tipo: 'numero' },
  { titulo: 'Resposta média', largura: 14 },
];

export function documentoTransportadoras(
  carregamentos: Carregamento[],
  cotacoes: CotacaoRelatorio[],
  filtros: string
): RelatorioDocumento {
  const linhas = resumoPorTransportadora(carregamentos, cotacoes);
  const resumo = summarizeCarregamentos(carregamentos);
  const pedidas = linhas.reduce((s, l) => s + l.cotacoesPedidas, 0);
  const respondidas = linhas.reduce((s, l) => s + l.cotacoesRespondidas, 0);
  return {
    titulo: 'Controle de transportadoras',
    subtitulo: 'Carregamentos, frete pago e cotações por transportadora',
    filtros,
    indicadores: [
      { rotulo: 'Frete pago', valor: brl(resumo.fretePago) },
      { rotulo: 'Toneladas carregadas', valor: tons(resumo.carregado) },
      { rotulo: 'Frete médio', valor: resumo.freteMedio > 0 ? `${brl(resumo.freteMedio)}/t` : '—' },
      {
        rotulo: 'Cotações respondidas',
        valor:
          pedidas > 0
            ? `${Math.round((respondidas / pedidas) * 100)}% (${respondidas}/${pedidas})`
            : '—',
      },
      { rotulo: 'A pagar (falta carregar)', valor: brl(resumo.aPagar) },
    ],
    secoes: [
      {
        colunas: TRANSPORTADORA_COLUNAS,
        linhas: linhas.map((l) => [
          l.nome,
          l.carregamentos,
          l.toneladas,
          l.participacao,
          l.fretePago,
          l.freteMedio || null,
          l.menorPorTon,
          l.maiorPorTon,
          l.cotacoesPedidas,
          l.cotacoesRespondidas,
          l.aprovadas,
          formatarHoras(l.respostaMediaHoras),
        ]),
        total: [
          'Total',
          linhas.reduce((s, l) => s + l.carregamentos, 0),
          linhas.reduce((s, l) => s + l.toneladas, 0),
          linhas.length > 0 ? 100 : null,
          linhas.reduce((s, l) => s + l.fretePago, 0),
          resumo.freteMedio || null,
          null,
          null,
          pedidas,
          respondidas,
          linhas.reduce((s, l) => s + l.aprovadas, 0),
          '',
        ],
      },
    ],
  };
}

// ── 3. Fretes pagos ────────────────────────────────────────────────────────

/** Carregamentos que geraram frete pago (CIF, com R$/t e algo carregado). */
export function carregamentosComFretePago(items: Carregamento[]): Carregamento[] {
  return items
    .filter((item) => fretePago(item) > 0)
    .sort((left, right) =>
      (left.data_real_carregamento || left.criado_em).localeCompare(
        right.data_real_carregamento || right.criado_em
      )
    );
}

const MESES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

const mesDaCarga = (item: Carregamento) => {
  const data = item.data_real_carregamento || item.criado_em?.slice(0, 10) || '';
  const [ano, mes] = data.split('-').map(Number);
  return ano && mes
    ? { chave: `${ano}-${String(mes).padStart(2, '0')}`, nome: `${MESES[mes - 1]} de ${ano}` }
    : { chave: '', nome: 'Sem data' };
};

export const FRETE_PAGO_COLUNAS: RelatorioColuna[] = [
  { titulo: 'Data', tipo: 'data', largura: 11 },
  { titulo: 'Nº', largura: 15 },
  { titulo: 'Pedido', largura: 11 },
  { titulo: 'Cliente', largura: 28 },
  { titulo: 'IE', largura: 15 },
  { titulo: 'Destino', largura: 34 },
  { titulo: 'Origem', largura: 18 },
  { titulo: 'Transportadora', largura: 24 },
  { titulo: 'Toneladas', tipo: 'toneladas' },
  { titulo: 'R$/t', tipo: 'moeda' },
  { titulo: 'Total pago', tipo: 'moeda', largura: 15 },
];

export function documentoFretesPagos(items: Carregamento[], filtros: string): RelatorioDocumento {
  const pagos = carregamentosComFretePago(items);
  const meses = new Map<string, { nome: string; itens: Carregamento[] }>();
  pagos.forEach((item) => {
    const { chave, nome } = mesDaCarga(item);
    if (!meses.has(chave)) meses.set(chave, { nome, itens: [] });
    meses.get(chave)!.itens.push(item);
  });
  const resumo = summarizeCarregamentos(pagos);
  const secoes: RelatorioSecao[] = [...meses.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, mes]) => {
      const r = summarizeCarregamentos(mes.itens);
      return {
        titulo: mes.nome.charAt(0).toUpperCase() + mes.nome.slice(1),
        resumo: `${r.registros} carregamento(s) · ${tons(r.carregado)} · ${brl(r.fretePago)}`,
        colunas: FRETE_PAGO_COLUNAS,
        linhas: mes.itens.map((item) => [
          dataBr(item.data_real_carregamento || item.criado_em),
          item.numero_carregamento,
          item.pedido_venda_numero || '',
          clienteDaCarga(item),
          item.cliente_ie || '',
          destinoDaCarga(item),
          origemDaCarga(item),
          item.transportadora?.nome || '',
          num(item.quantidade_carregada),
          fretePorTonelada(item),
          fretePago(item),
        ]),
        total: [
          'Total do mês',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          r.carregado,
          r.freteMedio || null,
          r.fretePago,
        ],
      };
    });
  // Resumo por transportadora no fim.
  const porTransportadora = resumoPorTransportadora(pagos, []).filter((l) => l.fretePago > 0);
  if (porTransportadora.length > 0) {
    secoes.push({
      titulo: 'Resumo por transportadora',
      colunas: [
        { titulo: 'Transportadora', largura: 30 },
        { titulo: 'Carregamentos', tipo: 'numero' },
        { titulo: 'Toneladas', tipo: 'toneladas' },
        { titulo: 'R$/t médio', tipo: 'moeda' },
        { titulo: 'Total pago', tipo: 'moeda' },
      ],
      linhas: porTransportadora.map((l) => [
        l.nome,
        l.carregamentos,
        l.toneladas,
        l.freteMedio,
        l.fretePago,
      ]),
      total: [
        'Total',
        resumo.registros,
        resumo.carregado,
        resumo.freteMedio || null,
        resumo.fretePago,
      ],
    });
  }
  return {
    titulo: 'Extrato de fretes pagos',
    subtitulo: 'Frete pago = R$/t × toneladas carregadas',
    filtros,
    indicadores: [
      { rotulo: 'Total pago', valor: brl(resumo.fretePago) },
      { rotulo: 'Toneladas carregadas', valor: tons(resumo.carregado) },
      { rotulo: 'Frete médio', valor: resumo.freteMedio > 0 ? `${brl(resumo.freteMedio)}/t` : '—' },
      { rotulo: 'Carregamentos', valor: String(resumo.registros) },
    ],
    secoes,
  };
}

// ── 4. Cotações de frete ───────────────────────────────────────────────────

export const COTACAO_COLUNAS: RelatorioColuna[] = [
  { titulo: 'Pedida em', tipo: 'data', largura: 11 },
  { titulo: 'Carga', largura: 15 },
  { titulo: 'Pedido', largura: 11 },
  { titulo: 'Cliente', largura: 26 },
  { titulo: 'IE', largura: 15 },
  { titulo: 'Destino', largura: 32 },
  { titulo: 'Transportadora', largura: 24 },
  { titulo: 'Toneladas', tipo: 'toneladas' },
  { titulo: 'R$/t cotado', tipo: 'moeda' },
  { titulo: 'Total', tipo: 'moeda' },
  { titulo: 'Prazo (dias)', tipo: 'numero' },
  { titulo: 'Validade', tipo: 'data' },
  { titulo: 'Situação', largura: 24 },
  { titulo: 'Respondeu em', largura: 13 },
];

export function linhaCotacao(cotacao: CotacaoRelatorio) {
  const carga = cotacao.carregamento;
  const toneladas = num(carga?.quantidade_total);
  const porTon = num(cotacao.valor_cotado);
  return [
    dataBr(cotacao.criado_em),
    carga?.numero_carregamento || '',
    carga?.pedido_venda_numero || '',
    carga ? clienteDaCarga(carga) : '',
    carga?.cliente_ie || '',
    carga ? destinoDaCarga(carga) : '',
    cotacao.transportadora?.nome || '',
    toneladas,
    porTon > 0 ? porTon : null,
    porTon > 0 ? Math.round(porTon * toneladas * 100) / 100 : null,
    cotacao.prazo_dias ?? null,
    dataBr(cotacao.validade_cotacao),
    COTACAO_STATUS_LABEL[cotacao.status] || cotacao.status,
    formatarHoras(horasDeResposta(cotacao)),
  ];
}

export function documentoCotacoes(
  cotacoes: CotacaoRelatorio[],
  filtros: string
): RelatorioDocumento {
  const respondidas = cotacoes.filter((c) => horasDeResposta(c) !== null);
  const aprovadas = cotacoes.filter((c) => c.status === 'aprovada');
  const valores = cotacoes.map((c) => num(c.valor_cotado)).filter((v) => v > 0);
  const media = valores.length > 0 ? valores.reduce((a, b) => a + b, 0) / valores.length : 0;
  const horas = respondidas.map((c) => horasDeResposta(c)!);
  return {
    titulo: 'Cotações de frete',
    subtitulo: 'Propostas pedidas às transportadoras',
    filtros,
    indicadores: [
      { rotulo: 'Cotações pedidas', valor: String(cotacoes.length) },
      {
        rotulo: 'Respondidas',
        valor:
          cotacoes.length > 0
            ? `${respondidas.length} (${Math.round((respondidas.length / cotacoes.length) * 100)}%)`
            : '0',
      },
      { rotulo: 'Aprovadas', valor: String(aprovadas.length) },
      { rotulo: 'R$/t médio cotado', valor: media > 0 ? brl(media) : '—' },
      {
        rotulo: 'Resposta média',
        valor:
          horas.length > 0 ? formatarHoras(horas.reduce((a, b) => a + b, 0) / horas.length) : '—',
      },
    ],
    secoes: [{ colunas: COTACAO_COLUNAS, linhas: cotacoes.map(linhaCotacao) }],
  };
}
