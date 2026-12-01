import React, { useState } from 'react';
import { PedidoVenda, Client } from '../../types';
import { Truck, Package, AlertTriangle, RefreshCw, MapPin } from 'lucide-react';
import { Carregamento } from '../../types/carregamento';
import { TabelaCarregamentos } from './VisaoGeral';
import { StatusBadge, fmtCarregamentoNum, fmtDate } from './shared';
import { clienteDaCarga, destinoDaCarga } from '../../utils/carregamentoReport';
import { dataLocalIso } from '../../utils/dataLocal';

export function LiberacaoCarregamento({
  carregamentos,
  loading,
  onAction,
  canLiberar,
  clients = [],
  pedidos = [],
}: {
  carregamentos: Carregamento[];
  loading: boolean;
  onAction: (c: Carregamento, action: string) => void;
  canLiberar?: boolean;
  clients?: Client[];
  pedidos?: PedidoVenda[];
}) {
  const prontos = carregamentos.filter(
    (c) =>
      ['aguardando_liberacao', 'liberado_parcial', 'em_carregamento'].includes(c.status) &&
      c.quantidade_liberada < c.quantidade_total - (c.quantidade_cancelada || 0)
  );
  const liberados = carregamentos.filter((c) => c.status === 'liberado_total');

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl border border-stone-200 shadow-sm">
        <div className="p-4 border-b border-stone-100">
          <h3 className="font-bold text-stone-800 text-sm">
            Prontos para Liberação ({prontos.length})
          </h3>
          <p className="text-xs text-stone-500 mt-0.5">
            Pedidos com cotação aprovada aguardando liberação
          </p>
        </div>
        {loading ? (
          <div className="flex justify-center py-12">
            <RefreshCw className="w-6 h-6 animate-spin text-stone-300" />
          </div>
        ) : (
          <TabelaCarregamentos
            carregamentos={prontos}
            onAction={onAction}
            showActions={['liberar', 'execucoes']}
            canLiberar={canLiberar}
            clients={clients}
            pedidos={pedidos}
          />
        )}
      </div>

      <div className="bg-white rounded-xl border border-stone-200 shadow-sm">
        <div className="p-4 border-b border-stone-100">
          <h3 className="font-bold text-stone-800 text-sm">Liberados ({liberados.length})</h3>
        </div>
        <TabelaCarregamentos carregamentos={liberados} clients={clients} pedidos={pedidos} />
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
//  VIEW: Logística e execução
// ─────────────────────────────────────────────────────────────────────────────
type FiltroFrete = 'todos' | 'CIF' | 'FOB';

/** Prazos de urgência: carga para hoje/amanhã ou vencimento do pedido em até 7 dias. */
function urgencia(c: Carregamento, agora = new Date()): 'atrasado' | 'urgente' | null {
  const hoje = dataLocalIso(agora);
  const amanha = dataLocalIso(new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + 1));
  if (c.pedido_data_vencimento) {
    const venc = new Date(`${c.pedido_data_vencimento}T00:00:00`);
    if (venc < agora) return 'atrasado';
    if ((venc.getTime() - agora.getTime()) / 86_400_000 <= 7) return 'urgente';
  }
  if (c.data_prevista_carregamento && c.data_prevista_carregamento.slice(0, 10) < hoje)
    return 'atrasado';
  if (c.data_prevista_carregamento === hoje || c.data_prevista_carregamento === amanha)
    return 'urgente';
  return null;
}

export function PainelLogistica({
  carregamentos,
  loading,
  onAction,
  canAceitar,
}: {
  carregamentos: Carregamento[];
  loading: boolean;
  onAction: (c: Carregamento, action: string) => void;
  canAceitar?: boolean;
}) {
  const [filtro, setFiltro] = useState<FiltroFrete>('todos');
  const ativos = carregamentos.filter((c) => c.status !== 'cancelado' && c.status !== 'carregado');
  const contagem = {
    todos: ativos.length,
    CIF: ativos.filter((c) => c.tipo_frete === 'CIF').length,
    FOB: ativos.filter((c) => c.tipo_frete === 'FOB').length,
  };
  const lista = ativos
    .filter((c) => filtro === 'todos' || c.tipo_frete === filtro)
    .sort((a, b) =>
      String(a.data_prevista_carregamento || '9999').localeCompare(
        String(b.data_prevista_carregamento || '9999')
      )
    );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Tipo de frete" className="flex flex-wrap gap-2">
          {(
            [
              ['todos', 'Todos'],
              ['CIF', 'CIF — informar transportador'],
              ['FOB', 'FOB — cliente retira'],
            ] as Array<[FiltroFrete, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={filtro === id}
              onClick={() => setFiltro(id)}
              className={`rounded-full border px-4 py-2 text-sm font-bold ${
                filtro === id
                  ? 'border-stone-900 bg-stone-900 text-white'
                  : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
              }`}
            >
              {label} ({contagem[id]})
            </button>
          ))}
        </div>
        <span className="flex items-center gap-3 text-xs text-stone-500">
          <span className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-red-400" /> vencido
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-orange-400" /> urgente
          </span>
        </span>
      </div>

      <div className="rounded-2xl border border-stone-200 bg-white shadow-sm">
        {loading ? (
          <div className="flex justify-center py-12">
            <RefreshCw className="h-6 w-6 animate-spin text-stone-300" />
          </div>
        ) : lista.length === 0 ? (
          <p className="py-10 text-center text-sm text-stone-400">Nenhum carregamento pendente.</p>
        ) : (
          <ul className="divide-y divide-stone-100">
            {lista.map((c) => {
              const nivel = urgencia(c);
              const destino = destinoDaCarga(c);
              return (
                <li
                  key={c.id}
                  className={`flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between ${
                    nivel === 'atrasado'
                      ? 'border-l-4 border-red-400 bg-red-50'
                      : nivel === 'urgente'
                        ? 'border-l-4 border-orange-400 bg-orange-50'
                        : ''
                  }`}
                >
                  <div className="flex min-w-0 gap-3">
                    {nivel && (
                      <AlertTriangle
                        className={`mt-0.5 h-4 w-4 flex-none ${nivel === 'atrasado' ? 'text-red-500' : 'text-orange-500'}`}
                      />
                    )}
                    <div className="min-w-0 text-xs text-stone-500">
                      <p className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold text-emerald-600">
                          {fmtCarregamentoNum(c)}
                        </span>
                        {c.pedido_venda_numero && (
                          <span className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-stone-600">
                            PV {c.pedido_venda_numero}
                          </span>
                        )}
                        <span className="rounded bg-stone-100 px-1.5 py-0.5 font-bold text-stone-600">
                          {c.tipo_frete}
                        </span>
                      </p>
                      {clienteDaCarga(c) && (
                        <p className="mt-0.5 truncate text-sm font-medium text-stone-800">
                          {clienteDaCarga(c)}
                          {c.cliente_ie ? (
                            <span className="text-xs text-stone-500"> · IE {c.cliente_ie}</span>
                          ) : null}
                        </p>
                      )}
                      <p className="truncate">
                        <Package className="mr-1 inline h-3.5 w-3.5" />
                        {c.quantidade_total.toLocaleString('pt-BR')} t
                        {c.pedido_produto_nome ? ` · ${c.pedido_produto_nome}` : ''} · previsto{' '}
                        {fmtDate(c.data_prevista_carregamento)}
                        {c.pedido_data_vencimento
                          ? ` · vence ${fmtDate(c.pedido_data_vencimento)}`
                          : ''}
                      </p>
                      {destino && (
                        <p className="truncate">
                          <MapPin className="mr-1 inline h-3.5 w-3.5" />
                          {destino}
                        </p>
                      )}
                      {c.pedido_saldo_disponivel != null && c.pedido_quantidade_real != null && (
                        <p>
                          Saldo do pedido:{' '}
                          <b
                            className={
                              c.pedido_saldo_disponivel > 0 ? 'text-emerald-600' : 'text-red-600'
                            }
                          >
                            {c.pedido_saldo_disponivel.toLocaleString('pt-BR')} /{' '}
                            {c.pedido_quantidade_real.toLocaleString('pt-BR')} t
                          </b>
                        </p>
                      )}
                      {c.transportadora && (
                        <p className="font-medium text-blue-700">
                          <Truck className="mr-1 inline h-3.5 w-3.5" />
                          {c.transportadora.nome}
                          {c.valor_frete_unitario
                            ? ` · R$ ${c.valor_frete_unitario.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}/t`
                            : ''}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-none items-center gap-2">
                    <StatusBadge status={c.status} />
                    {c.tipo_frete === 'CIF' && (
                      <button
                        type="button"
                        onClick={() => onAction(c, 'transportador')}
                        className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-700"
                      >
                        {c.transportadora ? 'Atualizar transportador' : 'Informar transportador'}
                      </button>
                    )}
                    {canAceitar !== false &&
                      ['liberado_total', 'liberado_parcial', 'em_carregamento'].includes(
                        c.status
                      ) && (
                        <button
                          type="button"
                          onClick={() => onAction(c, 'execucoes')}
                          className="rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-violet-700"
                        >
                          Execuções
                        </button>
                      )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
