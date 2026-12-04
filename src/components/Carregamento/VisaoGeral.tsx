import React, { useMemo, useState } from 'react';
import Pagination from '../ui/Pagination';
import { User, PedidoVenda, Client } from '../../types';
import { Package, RefreshCw, X, MapPin, Pencil, Trash2, History, Search } from 'lucide-react';
import { Carregamento, StatusCarregamento } from '../../types/carregamento';
import RegionFilterSelect, { matchesRegionFilter } from '../regions/RegionFilterSelect';
import { useMyRegions } from '../../hooks/useMyRegions';
import { clienteDaCarga, destinoDaCarga } from '../../utils/carregamentoReport';
import {
  FILTRO_VAZIO,
  filtrarCarregamentos,
  filtroAtivo,
  periodoRapido,
  type FiltroListaCarregamentos,
} from '../../utils/filtroCarregamentos';

const campoFiltro =
  'mt-1 h-10 w-full min-w-0 rounded-lg border border-stone-300 bg-white px-2.5 text-sm font-normal normal-case tracking-normal text-stone-800 outline-none focus:ring-2 focus:ring-amber-500';
import { StatusBadge, canEditDeleteCarregamento, fmtCarregamentoNum, fmtDate } from './shared';

export interface TabelaCarregamentosProps {
  carregamentos: Carregamento[];
  currentUser?: User;
  onAction?: (c: Carregamento, action: string) => void;
  showActions?: string[];
  onEdit?: (c: Carregamento) => void;
  onDelete?: (c: Carregamento) => void;
  onCancel?: (c: Carregamento) => void;
  onHistory?: (c: Carregamento) => void;
  canLiberar?: boolean;
  canAceitar?: boolean;
  clients?: Client[];
  pedidos?: PedidoVenda[];
}

export function TabelaCarregamentos({
  carregamentos,
  currentUser,
  onAction,
  showActions = [],
  onEdit,
  onDelete,
  onCancel,
  onHistory,
  canLiberar = true,
  canAceitar = true,
  clients = [],
  pedidos = [],
}: TabelaCarregamentosProps) {
  const hasEditDelete = !!(onEdit || onDelete || onCancel || onHistory);
  if (carregamentos.length === 0) {
    return (
      <div className="text-center py-12 text-stone-400">
        <Package className="w-12 h-12 mx-auto mb-3 opacity-30" />
        <p className="text-sm">Nenhum carregamento encontrado</p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm text-left">
        <thead className="bg-stone-50 text-stone-500 uppercase text-[10px] font-bold border-b border-stone-200">
          <tr>
            <th className="px-4 py-3">Número</th>
            <th className="px-4 py-3">Tipo</th>
            <th className="px-4 py-3">Status</th>
            <th className="px-4 py-3">Pedido de Venda</th>
            <th className="px-4 py-3">Cliente / IE</th>
            <th className="px-4 py-3">Destino</th>
            <th className="px-4 py-3">Origem</th>
            <th className="px-4 py-3">Qtd (ton)</th>
            <th className="px-4 py-3">Dt. Prevista</th>
            <th className="px-4 py-3">Transportadora</th>
            {showActions.length > 0 && <th className="px-4 py-3 text-right">Ações</th>}
            {hasEditDelete && showActions.length === 0 && (
              <th className="px-4 py-3 text-right">Ações</th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-100">
          {carregamentos.map((c) => (
            <tr key={c.id} className="hover:bg-stone-50 transition-colors">
              <td className="px-4 py-3 font-mono font-bold text-stone-700 text-xs">
                {fmtCarregamentoNum(c)}
              </td>
              <td className="px-4 py-3">
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-bold ${
                    c.tipo_frete === 'CIF'
                      ? 'bg-blue-100 text-blue-700'
                      : 'bg-amber-100 text-amber-700'
                  }`}
                >
                  {c.tipo_frete}
                </span>
              </td>
              <td className="px-4 py-3">
                <StatusBadge status={c.status} />
              </td>
              <td className="px-4 py-3">
                {c.pedido_venda_numero ? (
                  <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-bold bg-blue-50 text-blue-700 border border-blue-100">
                    {c.pedido_venda_numero}
                  </span>
                ) : (
                  <span className="text-stone-400 text-xs">—</span>
                )}
              </td>
              <td className="px-4 py-3">
                {(() => {
                  const ped = pedidos.find((p) => p.id === c.pedido_venda_id);
                  const cli = clients.find((cl) => cl.id === ped?.cliente_id);
                  const clientName = clienteDaCarga(c) || cli?.name || ped?.cliente_nome || '—';
                  const ie = c.cliente_ie || cli?.stateRegistration;
                  return (
                    <div className="text-xs">
                      <span
                        className="font-semibold text-stone-800 block truncate max-w-[180px]"
                        title={clientName}
                      >
                        {clientName}
                      </span>
                      {ie && <span className="text-stone-400 text-[10px] block">IE {ie}</span>}
                    </div>
                  );
                })()}
              </td>
              <td className="px-4 py-3 text-xs text-stone-600">
                {destinoDaCarga(c) ? (
                  <span className="flex items-start gap-1 max-w-[220px]" title={destinoDaCarga(c)}>
                    <MapPin className="w-3 h-3 mt-0.5 text-stone-400 flex-shrink-0" />
                    <span className="line-clamp-2">{destinoDaCarga(c)}</span>
                  </span>
                ) : c.tipo_frete === 'FOB' ? (
                  <span className="text-stone-400">cliente retira</span>
                ) : (
                  '—'
                )}
              </td>
              <td className="px-4 py-3 text-stone-600 text-xs">
                {[c.filial?.nome, c.local_carregamento?.nome].filter(Boolean).join(' / ') || '—'}
              </td>
              <td className="px-4 py-3 text-stone-700 font-mono">
                <div className="text-xs">
                  <span className="font-bold">{c.quantidade_total.toFixed(3)}</span>
                  {c.quantidade_liberada > 0 && (
                    <span className="text-emerald-600 ml-1">
                      / {c.quantidade_liberada.toFixed(3)} lib.
                    </span>
                  )}
                </div>
              </td>
              <td className="px-4 py-3 text-stone-600 text-xs">
                {fmtDate(c.data_prevista_carregamento)}
              </td>
              <td className="px-4 py-3 text-stone-600 text-xs">{c.transportadora?.nome ?? '—'}</td>
              {(showActions.length > 0 || hasEditDelete) && (
                <td className="px-4 py-3 text-right">
                  <div className="flex justify-end gap-1">
                    {showActions.includes('cotacao') &&
                      c.tipo_frete === 'CIF' &&
                      [
                        'aguardando_liberacao',
                        'liberado_total',
                        'liberado_parcial',
                        'cotacao_solicitada',
                        'cotacao_recebida',
                      ].includes(c.status) && (
                        <button
                          onClick={() => onAction?.(c, 'cotacao')}
                          className="px-2.5 py-1 text-xs font-bold bg-blue-50 text-blue-700 rounded-lg border border-blue-200 hover:bg-blue-100 transition-colors"
                        >
                          {c.status === 'cotacao_recebida' ||
                          c.status === 'cotacao_solicitada' ||
                          c.transportadora_id
                            ? 'Ver Propostas'
                            : 'Solicitar Cotação'}
                        </button>
                      )}
                    {showActions.includes('liberar') &&
                      canLiberar &&
                      ['aguardando_liberacao', 'liberado_parcial', 'em_carregamento'].includes(
                        c.status
                      ) &&
                      c.quantidade_liberada <
                        c.quantidade_total - (c.quantidade_cancelada || 0) && (
                        <button
                          onClick={() => onAction?.(c, 'liberar')}
                          className="px-2.5 py-1 text-xs font-bold bg-emerald-50 text-emerald-700 rounded-lg border border-emerald-200 hover:bg-emerald-100 transition-colors"
                        >
                          Liberar
                        </button>
                      )}
                    {showActions.includes('transportador') &&
                      c.tipo_frete === 'CIF' &&
                      ['liberado_total', 'liberado_parcial', 'aguardando_liberacao'].includes(
                        c.status
                      ) && (
                        <button
                          onClick={() => onAction?.(c, 'transportador')}
                          className="px-2.5 py-1 text-xs font-bold bg-purple-50 text-purple-700 rounded-lg border border-purple-200 hover:bg-purple-100 transition-colors"
                        >
                          Inf. Transportador
                        </button>
                      )}
                    {showActions.includes('execucoes') &&
                      ['liberado_total', 'liberado_parcial', 'em_carregamento'].includes(
                        c.status
                      ) && (
                        <button
                          onClick={() => onAction?.(c, 'execucoes')}
                          className="px-2.5 py-1 text-xs font-bold bg-violet-50 text-violet-700 rounded-lg border border-violet-200 hover:bg-violet-100 transition-colors"
                        >
                          Execuções
                        </button>
                      )}
                    {/* Edit / Delete / History buttons */}
                    {hasEditDelete &&
                      currentUser &&
                      (() => {
                        const perms = canEditDeleteCarregamento(c, currentUser);
                        return (
                          <>
                            {onEdit && (
                              <button
                                onClick={() => (perms.canEdit ? onEdit(c) : undefined)}
                                disabled={!perms.canEdit}
                                title={
                                  perms.canEdit
                                    ? 'Editar carregamento'
                                    : 'Sem permissão para editar esta solicitação'
                                }
                                className={`p-1.5 rounded-lg transition-colors ${
                                  perms.canEdit
                                    ? 'text-stone-400 hover:text-amber-600 hover:bg-amber-50'
                                    : 'text-stone-300 opacity-50 cursor-not-allowed'
                                }`}
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {onDelete && (
                              <button
                                onClick={() => (perms.canDelete ? onDelete(c) : undefined)}
                                disabled={!perms.canDelete}
                                title={
                                  perms.canDelete
                                    ? 'Excluir carregamento'
                                    : 'Somente a equipe logística pode excluir após aprovação'
                                }
                                className={`p-1.5 rounded-lg transition-colors ${
                                  perms.canDelete
                                    ? 'text-stone-400 hover:text-red-600 hover:bg-red-50'
                                    : 'text-stone-300 opacity-50 cursor-not-allowed'
                                }`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {onCancel &&
                              c.status !== 'cancelado' &&
                              c.status !== 'carregado' &&
                              perms.canDelete && (
                                <button
                                  onClick={() => onCancel(c)}
                                  title="Cancelar carregamento"
                                  className="p-1.5 rounded-lg transition-colors text-stone-400 hover:text-orange-600 hover:bg-orange-50"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              )}
                            {onHistory && (
                              <button
                                onClick={() => onHistory(c)}
                                title="Histórico de modificações"
                                className="p-1.5 rounded-lg transition-colors text-stone-400 hover:text-blue-600 hover:bg-blue-50"
                              >
                                <History className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </>
                        );
                      })()}
                  </div>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
//  VIEW: Visão Geral
// ─────────────────────────────────────────────────────────────────────────────
type EtapaCarregamento =
  | 'pendentes'
  | 'liberados'
  | 'em_carregamento'
  | 'carregados'
  | 'cancelados'
  | 'todos';

const ETAPAS: Array<{ id: EtapaCarregamento; label: string; status: StatusCarregamento[] }> = [
  {
    id: 'pendentes',
    label: 'Aguardando',
    status: [
      'aguardando_cotacao',
      'cotacao_solicitada',
      'cotacao_recebida',
      'aguardando_liberacao',
    ],
  },
  { id: 'liberados', label: 'Liberados', status: ['liberado_parcial', 'liberado_total'] },
  { id: 'em_carregamento', label: 'Em carregamento', status: ['em_carregamento'] },
  { id: 'carregados', label: 'Carregados', status: ['carregado'] },
  { id: 'cancelados', label: 'Cancelados', status: ['cancelado'] },
  { id: 'todos', label: 'Todos', status: [] },
];

export function VisaoGeral({
  carregamentos,
  loading,
  onAction,
  currentUser,
  onEdit,
  onDelete,
  onCancel,
  onHistory,
  canLiberar,
  canAceitar,
  clients = [],
  pedidos = [],
}: {
  carregamentos: Carregamento[];
  loading: boolean;
  onAction: (c: Carregamento, action: string) => void;
  currentUser?: User;
  onEdit?: (c: Carregamento) => void;
  onDelete?: (c: Carregamento) => void;
  onCancel?: (c: Carregamento) => void;
  onHistory?: (c: Carregamento) => void;
  canLiberar?: boolean;
  canAceitar?: boolean;
  clients?: Client[];
  pedidos?: PedidoVenda[];
}) {
  // Uma lista só, separada por etapa, com busca e paginação.
  // O Painel abre a lista já na etapa clicada (?etapa=...).
  // O chat abre a lista buscando a carga citada (?busca=...), em todas as etapas.
  const buscaDaUrl = new URLSearchParams(globalThis.location?.search ?? '').get('busca') ?? '';
  const [etapa, setEtapa] = useState<EtapaCarregamento>(() => {
    const pedida = new URLSearchParams(globalThis.location?.search ?? '').get('etapa');
    if (ETAPAS.some((item) => item.id === pedida)) return pedida as EtapaCarregamento;
    return buscaDaUrl ? ('todos' as EtapaCarregamento) : 'pendentes';
  });
  const [busca, setBusca] = useState(buscaDaUrl);
  // Região: filtro e nome na busca (o acesso continua por filial).
  const { all: regioes } = useMyRegions(currentUser);
  const [regiao, setRegiao] = useState('');
  const nomeRegiao = (id?: string | null) => regioes.find((r) => r.id === id)?.name;
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);
  // Período, tipo de frete e transportadora valem para todas as abas (e para as contagens).
  const [filtro, setFiltro] = useState<FiltroListaCarregamentos>(FILTRO_VAZIO);
  const transportadorasDaLista = useMemo(() => {
    const mapa = new Map<string, string>();
    carregamentos.forEach((c) => {
      if (c.transportadora_id)
        mapa.set(c.transportadora_id, c.transportadora?.nome || 'Transportadora');
    });
    return [...mapa.entries()].sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'));
  }, [carregamentos]);
  const baseFiltrada = useMemo(
    () =>
      filtrarCarregamentos(carregamentos, filtro).filter((c) =>
        matchesRegionFilter(c.region_id, regiao)
      ),
    [carregamentos, filtro, regiao]
  );
  const mudarFiltro = (parcial: Partial<FiltroListaCarregamentos>) => {
    setFiltro((atual) => ({ ...atual, ...parcial }));
    setPage(1);
  };
  const porEtapa = useMemo(() => {
    const counts = Object.fromEntries(ETAPAS.map((item) => [item.id, 0])) as Record<
      EtapaCarregamento,
      number
    >;
    baseFiltrada.forEach((c) => {
      ETAPAS.forEach((item) => {
        if (item.status.length === 0 || item.status.includes(c.status)) counts[item.id] += 1;
      });
    });
    return counts;
  }, [baseFiltrada]);
  const filtrados = useMemo(() => {
    const atual = ETAPAS.find((item) => item.id === etapa)!;
    const termo = busca.trim().toLocaleLowerCase('pt-BR');
    return baseFiltrada.filter((c) => {
      if (atual.status.length > 0 && !atual.status.includes(c.status)) return false;
      if (!termo) return true;
      return [
        c.numero_carregamento,
        c.pedido_venda_numero,
        c.pedido_cliente_nome,
        c.cliente_nome,
        c.pedido_produto_nome,
        c.transportadora?.nome,
        c.filial?.nome,
        nomeRegiao(c.region_id),
      ]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase('pt-BR')
        .includes(termo);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseFiltrada, etapa, busca, regioes]);
  const totalPages = Math.max(1, Math.ceil(filtrados.length / pageSize));
  const paginaAtual = Math.min(page, totalPages);
  const visiveis = filtrados.slice((paginaAtual - 1) * pageSize, paginaAtual * pageSize);

  return (
    <div className="space-y-6">
      {/* Carregamentos por etapa */}
      <div className="rounded-2xl border border-stone-200 bg-white shadow-sm">
        <div className="space-y-3 border-b border-stone-100 p-4">
          <div className="flex flex-wrap gap-1 rounded-xl bg-stone-100 p-1" role="tablist">
            {ETAPAS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={etapa === item.id}
                onClick={() => {
                  setEtapa(item.id);
                  setPage(1);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold sm:text-sm ${
                  etapa === item.id
                    ? 'bg-white text-stone-900 shadow-sm'
                    : 'text-stone-500 hover:text-stone-700'
                }`}
              >
                {item.label} <span className="text-stone-400">{porEtapa[item.id]}</span>
              </button>
            ))}
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <label className="relative block flex-1">
              <span className="sr-only">Buscar carregamento</span>
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                type="search"
                value={busca}
                onChange={(event) => {
                  setBusca(event.target.value);
                  setPage(1);
                }}
                placeholder="Número, pedido, cliente, produto, transportadora, filial ou região"
                className="h-11 w-full rounded-xl border border-stone-300 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </label>
            <RegionFilterSelect
              regions={regioes}
              value={regiao}
              onChange={(value) => {
                setRegiao(value);
                setPage(1);
              }}
            />
          </div>
          <div className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(min(100%,10.5rem),1fr))]">
            <label className="text-[11px] font-bold uppercase tracking-wide text-stone-500">
              Data
              <select
                value={filtro.base}
                onChange={(e) =>
                  mudarFiltro({ base: e.target.value as FiltroListaCarregamentos['base'] })
                }
                className={campoFiltro}
              >
                <option value="prevista">Prevista</option>
                <option value="criacao">Criação</option>
                <option value="carregada">Carregada</option>
              </select>
            </label>
            <label className="text-[11px] font-bold uppercase tracking-wide text-stone-500">
              De
              <input
                type="date"
                value={filtro.de}
                onChange={(e) => mudarFiltro({ de: e.target.value })}
                className={campoFiltro}
              />
            </label>
            <label className="text-[11px] font-bold uppercase tracking-wide text-stone-500">
              Até
              <input
                type="date"
                value={filtro.ate}
                onChange={(e) => mudarFiltro({ ate: e.target.value })}
                className={campoFiltro}
              />
            </label>
            <label className="text-[11px] font-bold uppercase tracking-wide text-stone-500">
              Frete
              <select
                value={filtro.tipoFrete}
                onChange={(e) =>
                  mudarFiltro({
                    tipoFrete: e.target.value as FiltroListaCarregamentos['tipoFrete'],
                  })
                }
                className={campoFiltro}
              >
                <option value="">CIF e FOB</option>
                <option value="CIF">CIF</option>
                <option value="FOB">FOB</option>
              </select>
            </label>
            <label className="text-[11px] font-bold uppercase tracking-wide text-stone-500">
              Transportadora
              <select
                value={filtro.transportadoraId}
                onChange={(e) => mudarFiltro({ transportadoraId: e.target.value })}
                className={campoFiltro}
              >
                <option value="">Todas</option>
                <option value="sem">Sem transportadora</option>
                {transportadorasDaLista.map(([id, nome]) => (
                  <option key={id} value={id}>
                    {nome}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ['hoje', 'Hoje'],
                ['amanha', 'Amanhã'],
                ['7dias', 'Próximos 7 dias'],
                ['mes', 'Este mês'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  const [de, ate] = periodoRapido(id);
                  mudarFiltro({ de, ate });
                }}
                className="rounded-full border border-stone-200 bg-stone-50 px-3 py-1 text-xs font-bold text-stone-700 hover:bg-stone-100"
              >
                {label}
              </button>
            ))}
            {filtroAtivo(filtro) && (
              <button
                type="button"
                onClick={() => mudarFiltro(FILTRO_VAZIO)}
                className="rounded-full px-3 py-1 text-xs font-bold text-amber-700 hover:bg-amber-50"
              >
                Limpar filtros
              </button>
            )}
          </div>
        </div>
        {loading ? (
          <div className="flex justify-center py-12">
            <RefreshCw className="w-6 h-6 animate-spin text-stone-300" />
          </div>
        ) : visiveis.length === 0 ? (
          <p className="py-12 text-center text-sm text-stone-400">
            Nenhum carregamento nesta etapa
            {busca.trim() || filtroAtivo(filtro) ? ' com estes filtros' : ''}.
          </p>
        ) : (
          <TabelaCarregamentos
            carregamentos={visiveis}
            currentUser={currentUser}
            onAction={onAction}
            showActions={['cotacao', 'liberar', 'execucoes']}
            onEdit={onEdit}
            onDelete={onDelete}
            onCancel={onCancel}
            onHistory={onHistory}
            canLiberar={canLiberar}
            canAceitar={canAceitar}
            clients={clients}
            pedidos={pedidos}
          />
        )}
        <div className="border-t border-stone-100 p-3">
          <Pagination
            page={paginaAtual}
            totalPages={totalPages}
            totalItems={filtrados.length}
            firstItemNumber={filtrados.length === 0 ? 0 : (paginaAtual - 1) * pageSize + 1}
            lastItemNumber={Math.min(filtrados.length, paginaAtual * pageSize)}
            pageSize={pageSize}
            pageSizeOptions={[12, 25, 50]}
            itemLabel="carregamentos"
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
//  VIEW: Solicitação de Cotação
// ─────────────────────────────────────────────────────────────────────────────
