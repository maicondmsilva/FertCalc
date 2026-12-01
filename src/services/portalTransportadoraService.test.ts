import { beforeEach, describe, expect, it, vi } from 'vitest';

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('./supabase', () => ({ supabase: { rpc } }));

import {
  abaDaCotacao,
  destinoPortal,
  lerValorBr,
  listarCargasPortal,
  listarCotacoesPortal,
  progressoCarga,
  resumoCargasPortal,
  responderCotacaoPortal,
} from './portalTransportadoraService';

describe('portalTransportadoraService', () => {
  beforeEach(() => rpc.mockReset());

  it('normaliza os valores numéricos retornados pelo banco', async () => {
    rpc.mockResolvedValue({
      data: [{ id: 'q1', quantidade_total: '12.5', valor_cotado: '480.90', prazo_dias: '2' }],
      error: null,
    });
    const [cotacao] = await listarCotacoesPortal();
    expect(cotacao).toMatchObject({ quantidade_total: 12.5, valor_cotado: 480.9, prazo_dias: 2 });
  });

  it('envia somente os parâmetros da resposta controlada', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    await responderCotacaoPortal('q1', {
      aceitar: true,
      valorCotado: 500,
      prazoDias: 3,
      validadeCotacao: '2026-09-30',
      observacoes: '  proposta  ',
    });
    expect(rpc).toHaveBeenCalledWith('responder_cotacao_transportadora', {
      p_cotacao_id: 'q1',
      p_aceitar: true,
      p_valor_cotado: 500,
      p_prazo_dias: 3,
      p_validade_cotacao: '2026-09-30',
      p_observacoes: 'proposta',
    });
  });

  it('propaga falhas da operação protegida', async () => {
    rpc.mockResolvedValue({ data: null, error: new Error('negado') });
    await expect(responderCotacaoPortal('q1', { aceitar: false })).rejects.toThrow('negado');
  });

  it('separa as abas pela situação e lê valores em reais', () => {
    expect(abaDaCotacao('pendente')).toBe('aguardando');
    expect(abaDaCotacao('aprovada')).toBe('aprovadas');
    expect(abaDaCotacao('reprovada')).toBe('encerradas');
    expect(lerValorBr('1.234,50')).toBe(1234.5);
    expect(lerValorBr('185')).toBe(185);
    expect(lerValorBr('abc')).toBeNaN();
  });

  it('monta o destino sem dados do cliente', () => {
    expect(
      destinoPortal({
        destino_fazenda: 'Fazenda Boa Vista',
        destino_cidade: 'Araxá',
        destino_estado: 'MG',
      } as never)
    ).toBe('Fazenda Boa Vista — Araxá/MG');
  });

  it('Minhas cargas: carregado, liberado a carregar, aguardando e frete', async () => {
    rpc.mockResolvedValue({
      data: [
        {
          id: 'c1',
          numero_carregamento: '0142',
          status: 'em_carregamento',
          quantidade_total: '40',
          quantidade_liberada: '32',
          quantidade_carregada: '22',
          quantidade_cancelada: '0',
          valor_frete_unitario: '185',
          destino_fazenda: 'Fazenda Boa Vista',
          destino_cidade: 'Araxá',
          destino_estado: 'MG',
          execucoes: [
            { id: 'e1', status: 'concluido', placa: 'ABC1D23', quantidade_carregada: 22 },
          ],
        },
        {
          id: 'c2',
          numero_carregamento: '0130',
          status: 'carregado',
          quantidade_total: '30',
          quantidade_liberada: '30',
          quantidade_carregada: '30',
          valor_frete_unitario: '170',
          execucoes: [],
        },
      ],
      error: null,
    });
    const cargas = await listarCargasPortal();
    expect(rpc).toHaveBeenCalledWith('get_portal_transportadora_cargas');
    expect(cargas[0].destino).toBe('Fazenda Boa Vista — Araxá/MG');
    expect(cargas[0].viagens[0]).toMatchObject({ placa: 'ABC1D23', quantidadeCarregada: 22 });
    expect(progressoCarga(cargas[0])).toMatchObject({
      total: 40,
      carregado: 22,
      liberadoACarregar: 10,
      aguardando: 8,
      falta: 18,
      freteCarregado: 4070,
      freteAReceber: 3330,
    });
    expect(resumoCargasPortal(cargas)).toMatchObject({
      emAndamento: 1,
      concluidas: 1,
      carregado: 22,
      falta: 18,
      liberadoACarregar: 10,
    });
  });
});
