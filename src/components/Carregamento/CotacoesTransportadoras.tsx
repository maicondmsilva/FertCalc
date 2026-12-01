import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Search, Send } from 'lucide-react';
import type { Carregamento } from '../../types/carregamento';
import {
  aprovarCotacaoFrete,
  getCotacoesFreteRelatorio,
  type CotacaoFreteRelatorio,
} from '../../services/carregamentoService';
import { useToast } from '../Toast';
import {
  abaCotacao,
  cargasDaAba,
  contarAbas,
  cotacaoVencida,
  type AbaCotacoes,
} from '../../utils/cotacoesTransportadoras';
import {
  COTACAO_STATUS_LABEL,
  clienteDaCarga,
  destinoDaCarga,
  origemDaCarga,
} from '../../utils/carregamentoReport';
import { fmtBRL, fmtCarregamentoNum, fmtDate } from './shared';

const ABAS: Array<{ id: AbaCotacoes; label: string }> = [
  { id: 'aprovar', label: 'Para aprovar' },
  { id: 'aguardando', label: 'Aguardando transportadora' },
  { id: 'aprovadas', label: 'Aprovadas' },
  { id: 'encerradas', label: 'Recusadas / vencidas' },
];

const tons = (valor: number) => `${valor.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} t`;

const horasDesde = (iso: string) => {
  const horas = (Date.now() - new Date(iso).getTime()) / 3_600_000;
  if (!Number.isFinite(horas) || horas < 0) return '';
  if (horas < 1) return 'há menos de 1 h';
  if (horas < 24) return `há ${Math.round(horas)} h`;
  return `há ${Math.round(horas / 24)} dia(s)`;
};

/**
 * Cotações das transportadoras (enviadas pelo portal), por carga: compara as
 * propostas, marca a de menor R$/t e aprova. "Pedir a outra transportadora"
 * abre a mesma janela de cotação do carregamento.
 */
export function CotacoesTransportadoras({
  canAprovar,
  onPedirCotacao,
}: {
  canAprovar: boolean;
  onPedirCotacao: (carregamento: Carregamento) => void;
}) {
  const { showError, showSuccess } = useToast();
  const [cotacoes, setCotacoes] = useState<CotacaoFreteRelatorio[]>([]);
  const [loading, setLoading] = useState(true);
  const [aba, setAba] = useState<AbaCotacoes>('aprovar');
  const [busca, setBusca] = useState('');
  const [aprovando, setAprovando] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setLoading(true);
    try {
      setCotacoes(await getCotacoesFreteRelatorio({}));
    } catch {
      showError('Não foi possível carregar as cotações.');
    } finally {
      setLoading(false);
    }
  }, [showError]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const filtradas = useMemo(() => {
    const termo = busca.trim().toLocaleLowerCase('pt-BR');
    if (!termo) return cotacoes;
    return cotacoes.filter((c) =>
      [
        c.carregamento?.numero_carregamento,
        c.carregamento?.pedido_venda_numero,
        c.carregamento ? clienteDaCarga(c.carregamento) : '',
        c.carregamento?.cliente_ie,
        c.carregamento ? destinoDaCarga(c.carregamento) : '',
        c.transportadora?.nome,
      ]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase('pt-BR')
        .includes(termo)
    );
  }, [cotacoes, busca]);

  const contagem = useMemo(() => contarAbas(filtradas), [filtradas]);
  const grupos = useMemo(() => cargasDaAba(filtradas, aba), [filtradas, aba]);

  const aprovar = async (cotacao: CotacaoFreteRelatorio) => {
    const carga = cotacao.carregamento;
    const total = (cotacao.valor_cotado ?? 0) * (carga?.quantidade_total ?? 0);
    if (
      !window.confirm(
        `Aprovar ${cotacao.transportadora?.nome ?? 'a proposta'} por ${fmtBRL(cotacao.valor_cotado ?? 0)}/t (total ${fmtBRL(total)})? As outras propostas desta carga ficam como não escolhidas.`
      )
    )
      return;
    setAprovando(cotacao.id);
    try {
      await aprovarCotacaoFrete(cotacao.id);
      showSuccess('Proposta aprovada e frete aplicado ao carregamento.');
      await carregar();
    } catch {
      showError('Não foi possível aprovar. Confira a validade da proposta e a situação da carga.');
    } finally {
      setAprovando(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-stone-500">
          Propostas enviadas pelas transportadoras no portal — compare por carga e aprove.
        </p>
        <div className="flex items-center gap-2">
          <label className="relative">
            <span className="sr-only">Buscar</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              type="search"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Carga, pedido, cliente, cidade…"
              className="h-10 w-64 max-w-full rounded-lg border border-stone-300 pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-amber-500"
            />
          </label>
          <button
            type="button"
            onClick={() => void carregar()}
            aria-label="Atualizar"
            className="rounded-lg border border-stone-200 bg-white p-2.5"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <div role="tablist" aria-label="Situação das cotações" className="flex flex-wrap gap-2">
        {ABAS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={aba === item.id}
            onClick={() => setAba(item.id)}
            className={`rounded-full border px-4 py-2 text-sm font-bold ${
              aba === item.id
                ? 'border-stone-900 bg-stone-900 text-white'
                : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
            }`}
          >
            {item.label} ({contagem[item.id]})
          </button>
        ))}
      </div>

      {loading && cotacoes.length === 0 ? (
        <div className="flex justify-center py-12">
          <RefreshCw className="h-6 w-6 animate-spin text-stone-300" />
        </div>
      ) : grupos.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-10 text-center text-sm text-stone-500">
          Nenhuma carga nesta aba.
        </div>
      ) : (
        grupos.map((grupo) => {
          const carga = grupo.cotacoes[0].carregamento;
          const propostas = grupo.cotacoes.filter(
            (c) => c.valor_cotado && c.valor_cotado > 0
          ).length;
          const podePedirMais =
            carga &&
            ['aguardando_cotacao', 'cotacao_solicitada', 'cotacao_recebida'].includes(carga.status);
          return (
            <article
              key={grupo.carregamentoId}
              className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-black text-stone-900">
                    Carga {carga ? fmtCarregamentoNum(carga) : '—'}
                    {carga?.pedido_venda_numero ? ` · PV ${carga.pedido_venda_numero}` : ''}{' '}
                    <span className="ml-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-black text-amber-800">
                      {propostas} proposta(s)
                    </span>
                  </p>
                  {carga && (
                    <p className="mt-1 text-xs text-stone-500">
                      {[
                        clienteDaCarga(carga),
                        carga.cliente_ie ? `IE ${carga.cliente_ie}` : '',
                        `${tons(carga.quantidade_total)}${carga.pedido_produto_nome ? ` ${carga.pedido_produto_nome}` : ''}`,
                        [origemDaCarga(carga), destinoDaCarga(carga)].filter(Boolean).join(' → '),
                        carga.data_prevista_carregamento
                          ? `previsto ${fmtDate(carga.data_prevista_carregamento)}`
                          : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                </div>
                {podePedirMais && carga && (
                  <button
                    type="button"
                    onClick={() => onPedirCotacao(carga)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 px-3 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-50"
                  >
                    <Send className="h-3.5 w-3.5" /> Pedir a outra transportadora
                  </button>
                )}
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {grupo.cotacoes.map((cotacao) => {
                  const situacao = abaCotacao(cotacao);
                  const melhor = grupo.menorId === cotacao.id;
                  const total = (cotacao.valor_cotado ?? 0) * (carga?.quantidade_total ?? 0);
                  return (
                    <div
                      key={cotacao.id}
                      className={`rounded-xl border p-3 text-sm ${
                        melhor
                          ? 'border-2 border-emerald-600 bg-emerald-50'
                          : situacao === 'aguardando' || situacao === 'encerradas'
                            ? 'border-stone-200 bg-stone-50'
                            : 'border-stone-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <b className="truncate text-stone-900">
                          {cotacao.transportadora?.nome ?? 'Transportadora'}
                        </b>
                        {melhor ? (
                          <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-black text-white">
                            Menor preço
                          </span>
                        ) : (
                          <span className="text-[11px] font-bold text-stone-500">
                            {cotacaoVencida(cotacao) && cotacao.status === 'respondida'
                              ? 'Vencida'
                              : (COTACAO_STATUS_LABEL[cotacao.status] ?? cotacao.status)}
                          </span>
                        )}
                      </div>
                      {cotacao.valor_cotado ? (
                        <>
                          <p className="mt-1 text-xl font-black tabular-nums">
                            {fmtBRL(cotacao.valor_cotado)}/t
                          </p>
                          <p className="text-xs text-stone-500">
                            Total {fmtBRL(total)}
                            {cotacao.prazo_dias != null
                              ? ` · prazo ${cotacao.prazo_dias} dia(s)`
                              : ''}
                            {cotacao.validade_cotacao
                              ? ` · válida até ${fmtDate(cotacao.validade_cotacao)}`
                              : ''}
                          </p>
                        </>
                      ) : (
                        <p className="mt-1 text-xs text-stone-500">
                          {cotacao.status === 'pendente'
                            ? `pedida ${horasDesde(cotacao.criado_em)} · ainda não respondeu`
                            : 'sem proposta'}
                        </p>
                      )}
                      {cotacao.observacoes && (
                        <p className="mt-1 line-clamp-2 text-xs italic text-stone-500">
                          “{cotacao.observacoes}”
                        </p>
                      )}
                      {situacao === 'aprovar' && canAprovar && (
                        <button
                          type="button"
                          disabled={aprovando !== null}
                          onClick={() => void aprovar(cotacao)}
                          className={`mt-2 rounded-lg px-3 py-1.5 text-xs font-bold disabled:opacity-50 ${
                            melhor
                              ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                              : 'border border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                          }`}
                        >
                          {aprovando === cotacao.id ? 'Aprovando…' : 'Aprovar esta'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </article>
          );
        })
      )}
      {!canAprovar && contagem.aprovar > 0 && (
        <p className="text-xs text-stone-500">
          Você pode ver as propostas, mas a aprovação depende da permissão “Aprovar cotações de
          frete”.
        </p>
      )}
    </div>
  );
}
