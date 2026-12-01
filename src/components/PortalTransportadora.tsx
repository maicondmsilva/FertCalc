import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import {
  CalendarDays,
  CheckCircle2,
  Factory,
  LogOut,
  MapPin,
  Package,
  RefreshCw,
  Truck,
  XCircle,
} from 'lucide-react';
import type { User } from '../types';
import {
  STATUS_PORTAL,
  abaDaCotacao,
  destinoPortal,
  lerValorBr,
  listarCotacoesPortal,
  nomeMinhaTransportadora,
  responderCotacaoPortal,
  type AbaPortal,
  type CotacaoPortalTransportadora,
} from '../services/portalTransportadoraService';
import { useToast } from './Toast';
import MinhasCargasPortal from './portal/MinhasCargasPortal';
import { useNotifications } from '../hooks/useNotifications';
import { NotificationBell } from './notifications/NotificationBell';
import { NotificationPanel } from './notifications/NotificationPanel';
import { NotificationCard } from './notifications/NotificationCard';

const ABAS: Array<{ id: AbaPortal; label: string }> = [
  { id: 'aguardando', label: 'Aguardando resposta' },
  { id: 'respondidas', label: 'Respondidas' },
  { id: 'aprovadas', label: 'Aprovadas' },
  { id: 'encerradas', label: 'Recusadas / encerradas' },
];

const COR_STATUS: Record<string, string> = {
  pendente: 'bg-amber-100 text-amber-800',
  respondida: 'bg-emerald-100 text-emerald-800',
  aprovada: 'bg-blue-100 text-blue-800',
};

const brl = (valor: number) =>
  valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dataBr = (valor?: string) =>
  valor
    ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(valor) ? `${valor}T12:00:00` : valor).toLocaleDateString(
        'pt-BR'
      )
    : '';
const mapaSeguro = (url?: string) => (url && /^https?:\/\//i.test(url) ? url : undefined);

interface Formulario {
  valor: string;
  prazo: string;
  validade: string;
  observacoes: string;
}
const VAZIO: Formulario = { valor: '', prazo: '', validade: '', observacoes: '' };

export default function PortalTransportadora({
  currentUser,
  onLogout,
}: {
  currentUser: User;
  onLogout: () => void;
}) {
  const [cotacoes, setCotacoes] = useState<CotacaoPortalTransportadora[]>([]);
  const [empresa, setEmpresa] = useState('');
  const [loading, setLoading] = useState(true);
  const [aba, setAba] = useState<AbaPortal>('aguardando');
  const [secao, setSecao] = useState<'cotacoes' | 'cargas'>('cotacoes');
  const [formularios, setFormularios] = useState<Record<string, Formulario>>({});
  const [salvando, setSalvando] = useState<string | null>(null);
  const [avisosAbertos, setAvisosAbertos] = useState(false);
  const { showError, showSuccess } = useToast();
  const {
    notifications,
    unreadCount,
    activeToasts,
    removeToast,
    markAsRead,
    markAllRead,
    clearAll,
  } = useNotifications(currentUser.id);

  const carregar = useCallback(async () => {
    setLoading(true);
    try {
      setCotacoes(await listarCotacoesPortal());
    } catch {
      showError('Não foi possível carregar as cotações.');
    } finally {
      setLoading(false);
    }
  }, [showError]);

  useEffect(() => {
    void carregar();
    nomeMinhaTransportadora()
      .then(setEmpresa)
      .catch(() => undefined);
  }, [carregar]);

  // Aviso novo de cotação: atualiza a lista.
  const ultimoAviso = notifications[0]?.id;
  useEffect(() => {
    if (ultimoAviso) void carregar();
  }, [ultimoAviso, carregar]);

  const contagem = useMemo(() => {
    const total: Record<AbaPortal, number> = {
      aguardando: 0,
      respondidas: 0,
      aprovadas: 0,
      encerradas: 0,
    };
    cotacoes.forEach((c) => {
      total[abaDaCotacao(c.status)] += 1;
    });
    return total;
  }, [cotacoes]);
  const visiveis = cotacoes.filter((c) => abaDaCotacao(c.status) === aba);

  const formulario = (id: string) => formularios[id] ?? VAZIO;
  const alterar = (id: string, campo: keyof Formulario, valor: string) =>
    setFormularios((atual) => ({ ...atual, [id]: { ...formulario(id), [campo]: valor } }));

  const responder = async (cotacao: CotacaoPortalTransportadora, aceitar: boolean) => {
    const form = formulario(cotacao.id);
    const porTon = lerValorBr(form.valor);
    if (aceitar && (!Number.isFinite(porTon) || porTon <= 0)) {
      showError('Informe o frete em R$ por tonelada.');
      return;
    }
    if (!aceitar && !window.confirm(`Recusar a cotação da carga ${cotacao.numero_carregamento}?`))
      return;
    setSalvando(cotacao.id);
    try {
      await responderCotacaoPortal(cotacao.id, {
        aceitar,
        valorCotado: aceitar ? porTon : undefined,
        prazoDias: form.prazo ? Number(form.prazo) : undefined,
        validadeCotacao: form.validade || undefined,
        observacoes: form.observacoes,
      });
      showSuccess(aceitar ? 'Proposta enviada.' : 'Cotação recusada.');
      setFormularios((atual) => {
        const { [cotacao.id]: _removido, ...resto } = atual;
        return resto;
      });
      await carregar();
    } catch {
      showError('Não foi possível enviar. A cotação pode não estar mais disponível.');
    } finally {
      setSalvando(null);
    }
  };

  const inputClass =
    'mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-normal outline-none focus:ring-2 focus:ring-emerald-500';

  return (
    <div className="min-h-screen bg-stone-100 text-stone-900">
      <header className="border-b border-stone-200 bg-white px-4 py-3 sm:px-8">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="rounded-xl bg-emerald-600 p-2.5 text-white">
              <Truck className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-bold uppercase tracking-wider text-emerald-700">
                Portal da transportadora{empresa ? ` · ${empresa}` : ''}
              </p>
              <h1 className="truncate font-black">Olá, {currentUser.name}</h1>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="relative notification-trigger">
              <NotificationBell
                unreadCount={unreadCount}
                onBellClick={() => {
                  const abrir = !avisosAbertos;
                  setAvisosAbertos(abrir);
                  if (abrir) markAllRead();
                }}
              />
              <NotificationPanel
                isOpen={avisosAbertos}
                onClose={() => setAvisosAbertos(false)}
                notifications={notifications}
                unreadCount={unreadCount}
                onMarkAsRead={markAsRead}
                onClearAll={clearAll}
                onSettings={() => setAvisosAbertos(false)}
              />
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="flex items-center gap-2 rounded-lg border border-stone-200 px-3 py-2 text-sm font-bold hover:bg-stone-50"
            >
              <LogOut className="h-4 w-4" /> Sair
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl p-4 sm:p-8">
        <div
          role="tablist"
          aria-label="Portal"
          className="mb-5 flex gap-2 border-b border-stone-200"
        >
          {(
            [
              ['cotacoes', 'Cotações'],
              ['cargas', 'Minhas cargas'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={secao === id}
              onClick={() => setSecao(id)}
              className={`-mb-px border-b-2 px-4 py-2.5 text-sm font-black ${
                secao === id
                  ? 'border-emerald-600 text-emerald-700'
                  : 'border-transparent text-stone-500 hover:text-stone-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {secao === 'cargas' ? (
          <MinhasCargasPortal />
        ) : (
          <>
            <section className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl bg-emerald-600 p-5 text-white shadow-sm">
                <p className="text-sm opacity-85">Aguardando sua resposta</p>
                <p className="mt-1 text-3xl font-black">{contagem.aguardando}</p>
              </div>
              <div className="rounded-2xl bg-white p-5 shadow-sm">
                <p className="text-sm text-stone-500">Respondidas</p>
                <p className="mt-1 text-3xl font-black">{contagem.respondidas}</p>
              </div>
              <div className="rounded-2xl bg-white p-5 shadow-sm">
                <p className="text-sm text-stone-500">Aprovadas para você</p>
                <p className="mt-1 text-3xl font-black">{contagem.aprovadas}</p>
              </div>
            </section>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <div role="tablist" aria-label="Cotações" className="flex flex-wrap gap-2">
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
              <button
                type="button"
                onClick={() => void carregar()}
                disabled={loading}
                aria-label="Atualizar cotações"
                className="rounded-lg border border-stone-200 bg-white p-2.5"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>

            <div className="mt-4 grid gap-4">
              {loading && cotacoes.length === 0 ? (
                <div role="status" className="rounded-2xl bg-white p-10 text-center text-stone-500">
                  Carregando cotações...
                </div>
              ) : visiveis.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-12 text-center">
                  <CheckCircle2 className="mx-auto mb-3 h-10 w-10 text-emerald-500" />
                  <p className="font-bold">Nenhuma cotação nesta aba</p>
                </div>
              ) : (
                visiveis.map((c) => {
                  const form = formulario(c.id);
                  const porTon = lerValorBr(form.valor);
                  const total = Number.isFinite(porTon) ? porTon * c.quantidade_total : null;
                  const destino = destinoPortal(c);
                  const mapa = mapaSeguro(c.destino_mapa);
                  const origem = [
                    c.local_carregamento,
                    [c.cidade_origem, c.estado_origem].filter(Boolean).join('/'),
                  ]
                    .filter(Boolean)
                    .join(' — ');
                  return (
                    <article
                      key={c.id}
                      className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full bg-stone-100 px-2.5 py-1 text-xs font-bold">
                            Carga {c.numero_carregamento}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-1 text-xs font-bold ${COR_STATUS[c.status] ?? 'bg-stone-100 text-stone-600'}`}
                          >
                            {STATUS_PORTAL[c.status] ?? c.status}
                          </span>
                        </div>
                        <span className="text-xs text-stone-500">
                          Solicitada em {dataBr(c.criado_em)}
                        </span>
                      </div>
                      <div className="mt-3 grid gap-x-6 gap-y-2 text-sm text-stone-700 sm:grid-cols-2">
                        <span className="flex items-start gap-2">
                          <Package className="mt-0.5 h-4 w-4 flex-none text-stone-400" />
                          <span>
                            <b>{c.quantidade_total.toLocaleString('pt-BR')} t</b>
                            {c.produto ? ` · ${c.produto}` : ''} · {c.tipo_frete}
                          </span>
                        </span>
                        <span className="flex items-start gap-2">
                          <CalendarDays className="mt-0.5 h-4 w-4 flex-none text-stone-400" />
                          <span>
                            Carregamento previsto:{' '}
                            <b>{dataBr(c.data_prevista_carregamento) || 'a definir'}</b>
                          </span>
                        </span>
                        <span className="flex items-start gap-2">
                          <Factory className="mt-0.5 h-4 w-4 flex-none text-stone-400" />
                          <span>Origem: {origem || 'não informada'}</span>
                        </span>
                        <span className="flex items-start gap-2">
                          <MapPin className="mt-0.5 h-4 w-4 flex-none text-stone-400" />
                          <span>
                            Destino: {destino || 'não informado'}
                            {mapa && (
                              <>
                                {' · '}
                                <a
                                  href={mapa}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="font-bold text-emerald-700 underline"
                                >
                                  ver no mapa
                                </a>
                              </>
                            )}
                          </span>
                        </span>
                      </div>

                      {c.status === 'pendente' ? (
                        <>
                          <div className="mt-4 grid gap-3 rounded-xl bg-stone-50 p-3 sm:grid-cols-4">
                            <label className="text-xs font-bold text-stone-600">
                              Frete (R$ por tonelada)
                              <input
                                value={form.valor}
                                onChange={(e) => alterar(c.id, 'valor', e.target.value)}
                                inputMode="decimal"
                                placeholder="0,00"
                                className={inputClass}
                              />
                            </label>
                            <div className="text-xs font-bold text-stone-600">
                              Total da carga
                              <p className="mt-1 rounded-lg bg-white px-3 py-2 text-sm font-black text-stone-900 ring-1 ring-stone-200">
                                {total !== null && total > 0 ? brl(total) : '—'}
                              </p>
                            </div>
                            <label className="text-xs font-bold text-stone-600">
                              Prazo (dias)
                              <input
                                value={form.prazo}
                                onChange={(e) => alterar(c.id, 'prazo', e.target.value)}
                                type="number"
                                min="0"
                                className={inputClass}
                              />
                            </label>
                            <label className="text-xs font-bold text-stone-600">
                              Validade da proposta
                              <input
                                value={form.validade}
                                onChange={(e) => alterar(c.id, 'validade', e.target.value)}
                                type="date"
                                className={inputClass}
                              />
                            </label>
                            <label className="text-xs font-bold text-stone-600 sm:col-span-4">
                              Observações
                              <textarea
                                value={form.observacoes}
                                onChange={(e) => alterar(c.id, 'observacoes', e.target.value)}
                                maxLength={1000}
                                rows={2}
                                className={inputClass}
                              />
                            </label>
                          </div>
                          <div className="mt-3 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                            <button
                              type="button"
                              disabled={salvando !== null}
                              onClick={() => void responder(c, false)}
                              className="flex items-center justify-center gap-2 rounded-lg border border-red-200 px-4 py-2.5 text-sm font-bold text-red-700 hover:bg-red-50 disabled:opacity-50"
                            >
                              <XCircle className="h-4 w-4" /> Recusar
                            </button>
                            <button
                              type="button"
                              disabled={salvando !== null}
                              onClick={() => void responder(c, true)}
                              className="flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                            >
                              <CheckCircle2 className="h-4 w-4" />
                              {salvando === c.id ? 'Enviando...' : 'Enviar proposta'}
                            </button>
                          </div>
                        </>
                      ) : (
                        c.valor_cotado != null && (
                          <p className="mt-3 text-sm text-stone-600">
                            Sua proposta:{' '}
                            <b className="text-stone-900">
                              {brl(c.valor_cotado)}/t · {brl(c.valor_cotado * c.quantidade_total)}
                            </b>
                            {c.prazo_dias != null ? ` · prazo ${c.prazo_dias} dia(s)` : ''}
                            {c.validade_cotacao
                              ? ` · válida até ${dataBr(c.validade_cotacao)}`
                              : ''}
                          </p>
                        )
                      )}
                    </article>
                  );
                })
              )}
            </div>
          </>
        )}
      </main>

      <div className="pointer-events-none fixed bottom-4 right-4 z-[9999] flex max-w-[calc(100vw-2rem)] flex-col gap-2">
        <AnimatePresence>
          {activeToasts.map((toast) => (
            <div key={toast.id} className="pointer-events-auto">
              <NotificationCard
                notification={toast}
                onClose={removeToast}
                onOpen={(item) => {
                  markAsRead(item.id);
                  setSecao('cotacoes');
                  setAba('aguardando');
                }}
                autoClose={true}
              />
            </div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
