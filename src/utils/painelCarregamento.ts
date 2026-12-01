import type { Carregamento, StatusCarregamento } from '../types/carregamento';
import { fretePago } from './freteCarregamento';

/** Contas do Painel do Carregamento (o que precisa de atenção hoje). */

const FINAIS = new Set<StatusCarregamento>(['carregado', 'cancelado']);
const num = (value: unknown) => Number(value) || 0;

const isoLocal = (data: Date) =>
  `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}-${String(data.getDate()).padStart(2, '0')}`;

export interface EtapaFunil {
  id: string;
  label: string;
  /** Etapa da lista de Carregamentos que abre ao clicar. */
  etapaLista: string;
  status: StatusCarregamento[];
  quantidade: number;
}

const FUNIL: Array<Omit<EtapaFunil, 'quantidade'>> = [
  {
    id: 'cotacao',
    label: 'Aguardando cotação',
    etapaLista: 'pendentes',
    status: ['aguardando_cotacao', 'cotacao_solicitada'],
  },
  {
    id: 'proposta',
    label: 'Proposta recebida',
    etapaLista: 'pendentes',
    status: ['cotacao_recebida'],
  },
  {
    id: 'liberacao',
    label: 'Aguardando liberação',
    etapaLista: 'pendentes',
    status: ['aguardando_liberacao'],
  },
  {
    id: 'liberado',
    label: 'Liberado',
    etapaLista: 'liberados',
    status: ['liberado_parcial', 'liberado_total'],
  },
  {
    id: 'carregando',
    label: 'Em carregamento',
    etapaLista: 'em_carregamento',
    status: ['em_carregamento'],
  },
];

export interface ResumoPainel {
  carregarHoje: number;
  toneladasHoje: number;
  atrasados: number;
  aguardandoFrete: number;
  propostasRecebidas: number;
  carregadoMes: number;
  carregamentosMes: number;
  fretePagoMes: number;
  freteMedioMes: number;
  funil: EtapaFunil[];
  carregadosMes: number;
}

/** Números do painel. "Hoje" e "mês" seguem o relógio local. */
export function resumoPainel(carregamentos: Carregamento[], agora = new Date()): ResumoPainel {
  const hoje = isoLocal(agora);
  const mes = hoje.slice(0, 7);
  const ativos = carregamentos.filter((c) => !FINAIS.has(c.status));
  const deHoje = ativos.filter((c) => c.data_prevista_carregamento?.slice(0, 10) === hoje);
  const atrasados = ativos.filter(
    (c) => c.data_prevista_carregamento && c.data_prevista_carregamento.slice(0, 10) < hoje
  );
  // Carregado no mês: o que saiu com data real neste mês (também os parciais).
  const doMes = carregamentos.filter(
    (c) =>
      c.status !== 'cancelado' &&
      num(c.quantidade_carregada) > 0 &&
      (c.data_real_carregamento || '').slice(0, 7) === mes
  );
  const carregadoMes = doMes.reduce((soma, c) => soma + num(c.quantidade_carregada), 0);
  const comFrete = doMes.filter((c) => fretePago(c) > 0);
  const fretePagoMes = comFrete.reduce((soma, c) => soma + fretePago(c), 0);
  const toneladasComFrete = comFrete.reduce((soma, c) => soma + num(c.quantidade_carregada), 0);
  return {
    carregarHoje: deHoje.length,
    toneladasHoje: deHoje.reduce((soma, c) => soma + num(c.quantidade_total), 0),
    atrasados: atrasados.length,
    aguardandoFrete: ativos.filter((c) =>
      ['aguardando_cotacao', 'cotacao_solicitada', 'cotacao_recebida'].includes(c.status)
    ).length,
    propostasRecebidas: ativos.filter((c) => c.status === 'cotacao_recebida').length,
    carregadoMes,
    carregamentosMes: doMes.length,
    fretePagoMes: Math.round(fretePagoMes * 100) / 100,
    freteMedioMes: toneladasComFrete > 0 ? fretePagoMes / toneladasComFrete : 0,
    funil: FUNIL.map((etapa) => ({
      ...etapa,
      quantidade: carregamentos.filter((c) => etapa.status.includes(c.status)).length,
    })),
    carregadosMes: carregamentos.filter(
      (c) => c.status === 'carregado' && (c.data_real_carregamento || '').slice(0, 7) === mes
    ).length,
  };
}

/** Cargas previstas para hoje e amanhã que ainda não terminaram. */
export function agendaHojeAmanha(
  carregamentos: Carregamento[],
  agora = new Date()
): Array<{ carga: Carregamento; dia: 'hoje' | 'amanha' }> {
  const hoje = isoLocal(agora);
  const amanha = isoLocal(new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + 1));
  return carregamentos
    .filter((c) => !FINAIS.has(c.status))
    .map((carga) => {
      const data = carga.data_prevista_carregamento?.slice(0, 10);
      return data === hoje
        ? { carga, dia: 'hoje' as const }
        : data === amanha
          ? { carga, dia: 'amanha' as const }
          : null;
    })
    .filter((item): item is { carga: Carregamento; dia: 'hoje' | 'amanha' } => item !== null)
    .sort(
      (a, b) =>
        (a.dia === b.dia ? 0 : a.dia === 'hoje' ? -1 : 1) ||
        String(a.carga.numero_carregamento).localeCompare(String(b.carga.numero_carregamento))
    );
}
