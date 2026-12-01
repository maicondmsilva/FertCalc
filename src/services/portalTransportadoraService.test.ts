import { beforeEach, describe, expect, it, vi } from 'vitest';

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('./supabase', () => ({ supabase: { rpc } }));

import {
  abaDaCotacao,
  destinoPortal,
  lerValorBr,
  listarCotacoesPortal,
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
});
