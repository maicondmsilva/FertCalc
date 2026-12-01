import { describe, expect, it } from 'vitest';
import type { Carregamento } from '../types/carregamento';
import { agendaHojeAmanha, resumoPainel } from './painelCarregamento';
import { cargasDaAba, contarAbas } from './cotacoesTransportadoras';
import type { CotacaoFreteRelatorio } from '../services/carregamentoService';

const agora = new Date(2026, 11, 1, 10, 0, 0); // 01/12/2026
const carga = (id: string, over: Partial<Carregamento>): Carregamento => ({
  id,
  numero_carregamento: `CAR-${id}`,
  tipo_frete: 'CIF',
  status: 'liberado_total',
  quantidade_total: 30,
  quantidade_liberada: 30,
  quantidade_carregada: 0,
  criado_em: '2026-11-20T10:00:00Z',
  atualizado_em: '2026-11-20T10:00:00Z',
  ...over,
});

const cargas = [
  carga('1', { data_prevista_carregamento: '2026-12-01', quantidade_total: 38 }),
  carga('2', { data_prevista_carregamento: '2026-12-02' }),
  carga('3', { data_prevista_carregamento: '2026-11-25', status: 'aguardando_liberacao' }),
  carga('4', { status: 'cotacao_recebida' }),
  carga('5', {
    status: 'carregado',
    quantidade_carregada: 40,
    valor_frete_unitario: 180,
    data_real_carregamento: '2026-12-01',
  }),
  carga('6', {
    status: 'carregado',
    quantidade_carregada: 20,
    valor_frete_unitario: 150,
    data_real_carregamento: '2026-11-15',
  }),
];

describe('Painel do carregamento', () => {
  it('conta o dia, os atrasados, o frete e o fluxo', () => {
    const r = resumoPainel(cargas, agora);
    expect(r.carregarHoje).toBe(1);
    expect(r.toneladasHoje).toBe(38);
    expect(r.atrasados).toBe(1);
    expect(r.aguardandoFrete).toBe(1);
    expect(r.propostasRecebidas).toBe(1);
    expect(r.carregadoMes).toBe(40);
    expect(r.fretePagoMes).toBe(7200);
    expect(r.freteMedioMes).toBe(180);
    expect(r.carregadosMes).toBe(1);
    expect(r.funil.find((e) => e.id === 'liberado')?.quantidade).toBe(2);
  });

  it('agenda traz hoje antes de amanhã', () => {
    expect(agendaHojeAmanha(cargas, agora).map((a) => [a.carga.id, a.dia])).toEqual([
      ['1', 'hoje'],
      ['2', 'amanha'],
    ]);
  });
});

const cot = (id: string, over: Partial<CotacaoFreteRelatorio>): CotacaoFreteRelatorio =>
  ({
    id,
    carregamento_id: 'c1',
    status: 'respondida',
    criado_em: `2026-11-30T1${id}:00:00Z`,
    atualizado_em: '2026-11-30T15:00:00Z',
    ...over,
  }) as CotacaoFreteRelatorio;

describe('Cotações das transportadoras', () => {
  const lista = [
    cot('1', { valor_cotado: 185 }),
    cot('2', { valor_cotado: 172 }),
    cot('3', { status: 'pendente' }),
    cot('4', { valor_cotado: 150, validade_cotacao: '2026-11-20' }),
    cot('5', { carregamento_id: 'c2', status: 'aprovada', valor_cotado: 170 }),
  ];

  it('agrupa por carga e marca a menor proposta válida', () => {
    const [grupo] = cargasDaAba(lista, 'aprovar', agora);
    expect(grupo.carregamentoId).toBe('c1');
    expect(grupo.menorId).toBe('2');
    expect(grupo.cotacoes.map((c) => c.id)).toEqual(['4', '2', '1', '3']);
  });

  it('conta cargas por aba (vencida vai para encerradas)', () => {
    expect(contarAbas(lista, agora)).toEqual({
      aprovar: 1,
      aguardando: 1,
      aprovadas: 1,
      encerradas: 1,
    });
  });
});
