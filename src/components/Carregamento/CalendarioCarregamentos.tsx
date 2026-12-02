import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, MapPin, RefreshCw, Truck, X } from 'lucide-react';
import type { User } from '../../types';
import {
  getAgendaCalendario,
  type AgendamentoCalendario,
} from '../../services/carregamentoService';
import { subscribeToOrderLoadingChanges } from '../../services/orderLoadingSubscription';
import { fmtBRL, fmtCarregamentoNum } from './shared';
import { clienteDaCarga, destinoDaCarga } from '../../utils/carregamentoReport';
import { dataLocalIso } from '../../utils/dataLocal';

const MESES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

const SITUACAO: Record<string, { rotulo: string; cor: string; ponto: string }> = {
  agendado: { rotulo: 'Agendado', cor: 'bg-amber-100 text-amber-900', ponto: 'bg-amber-500' },
  em_carregamento: {
    rotulo: 'Carregando',
    cor: 'bg-violet-100 text-violet-900',
    ponto: 'bg-violet-500',
  },
  concluido: {
    rotulo: 'Carregado',
    cor: 'bg-emerald-100 text-emerald-900',
    ponto: 'bg-emerald-600',
  },
};
const situacao = (status: string) =>
  SITUACAO[status] ?? { rotulo: status, cor: 'bg-stone-100 text-stone-700', ponto: 'bg-stone-400' };

const tons = (valor: number) =>
  `${valor.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 3 })} t`;

/**
 * Calendário dos carregamentos agendados: cada viagem (veículo, motorista e
 * toneladas) aparece no dia marcado. A data pedida na solicitação não entra.
 */
export function CalendarioCarregamentos({ currentUser: _currentUser }: { currentUser: User }) {
  const agora = new Date();
  const [mes, setMes] = useState(agora.getMonth() + 1);
  const [ano, setAno] = useState(agora.getFullYear());
  const [agenda, setAgenda] = useState<AgendamentoCalendario[]>([]);
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState('');
  const [diaAberto, setDiaAberto] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setLoading(true);
    setErro('');
    try {
      setAgenda(await getAgendaCalendario(mes, ano));
    } catch {
      setErro('Não foi possível carregar a agenda.');
    } finally {
      setLoading(false);
    }
  }, [mes, ano]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = subscribeToOrderLoadingChanges(() => {
      clearTimeout(timer);
      timer = setTimeout(() => void carregar(), 350);
    });
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [carregar]);

  const mudarMes = (direcao: number) => {
    const alvo = new Date(ano, mes - 1 + direcao, 1);
    setMes(alvo.getMonth() + 1);
    setAno(alvo.getFullYear());
    setDiaAberto(null);
  };

  const porDia = useMemo(() => {
    const mapa = new Map<string, AgendamentoCalendario[]>();
    agenda.forEach((item) => mapa.set(item.dia, [...(mapa.get(item.dia) ?? []), item]));
    // Com horário primeiro, em ordem; sem horário (só o dia) no fim.
    mapa.forEach((itens) =>
      itens.sort((a, b) => (a.horario ?? '99:99').localeCompare(b.horario ?? '99:99'))
    );
    return mapa;
  }, [agenda]);

  const primeiroDia = new Date(ano, mes - 1, 1).getDay();
  const diasNoMes = new Date(ano, mes, 0).getDate();
  const celulas: Array<number | null> = [
    ...Array.from({ length: primeiroDia }, () => null),
    ...Array.from({ length: diasNoMes }, (_, i) => i + 1),
  ];
  const hoje = dataLocalIso(agora);
  const chave = (dia: number) =>
    `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;

  const resumo = useMemo(
    () => ({
      viagens: agenda.length,
      agendadas: agenda.filter((a) => a.status === 'agendado').length,
      toneladas: agenda.reduce(
        (soma, a) =>
          soma + (a.status === 'concluido' ? a.quantidadeCarregada : a.quantidadeAgendada),
        0
      ),
    }),
    [agenda]
  );

  const doDia = diaAberto ? (porDia.get(diaAberto) ?? []) : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => mudarMes(-1)}
            aria-label="Mês anterior"
            className="rounded-lg p-2 text-stone-500 hover:bg-stone-100"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <h3 className="min-w-[10rem] text-center text-lg font-black text-stone-900">
            {MESES[mes - 1]} {ano}
          </h3>
          <button
            type="button"
            onClick={() => mudarMes(1)}
            aria-label="Próximo mês"
            className="rounded-lg p-2 text-stone-500 hover:bg-stone-100"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setMes(agora.getMonth() + 1);
              setAno(agora.getFullYear());
            }}
            className="ml-1 rounded-full border border-stone-200 px-3 py-1 text-xs font-bold text-stone-700 hover:bg-stone-50"
          >
            Hoje
          </button>
        </div>
        <div className="flex flex-wrap gap-4 text-sm text-stone-600">
          <span>
            <b className="text-stone-900">{resumo.viagens}</b> viagem(ns) no mês
          </span>
          <span>
            <b className="text-stone-900">{resumo.agendadas}</b> a carregar
          </span>
          <span>
            <b className="text-stone-900">{tons(resumo.toneladas)}</b>
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-stone-600">
        {Object.values(SITUACAO).map((s) => (
          <span key={s.rotulo} className="flex items-center gap-1.5">
            <span className={`h-2.5 w-2.5 rounded-full ${s.ponto}`} /> {s.rotulo}
          </span>
        ))}
        <span className="text-stone-400">
          · aparecem só os carregamentos com veículo agendado (Execuções)
        </span>
      </div>

      {erro && (
        <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {erro}
        </p>
      )}

      <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
        <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
          <div className="grid grid-cols-7 border-b border-stone-200 bg-stone-50">
            {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((d) => (
              <div
                key={d}
                className="py-2 text-center text-[11px] font-bold uppercase text-stone-500"
              >
                {d}
              </div>
            ))}
          </div>
          {loading && agenda.length === 0 ? (
            <div className="flex justify-center py-16">
              <RefreshCw className="h-6 w-6 animate-spin text-stone-300" />
            </div>
          ) : (
            <div className="grid grid-cols-7">
              {celulas.map((dia, i) => {
                if (!dia)
                  return (
                    <div
                      key={`vazio-${i}`}
                      className="min-h-[92px] border-b border-r border-stone-100 bg-stone-50/60"
                    />
                  );
                const data = chave(dia);
                const itens = porDia.get(data) ?? [];
                const ehHoje = data === hoje;
                const aberto = data === diaAberto;
                return (
                  <button
                    key={data}
                    type="button"
                    onClick={() => setDiaAberto(aberto ? null : data)}
                    className={`min-h-[92px] border-b border-r border-stone-100 p-1.5 text-left align-top transition-colors ${
                      aberto
                        ? 'bg-amber-50 ring-2 ring-inset ring-amber-400'
                        : ehHoje
                          ? 'bg-emerald-50/60'
                          : 'hover:bg-stone-50'
                    }`}
                  >
                    <span
                      className={`mb-1 flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                        ehHoje ? 'bg-emerald-600 text-white' : 'text-stone-600'
                      }`}
                    >
                      {dia}
                    </span>
                    <span className="block space-y-0.5">
                      {itens.slice(0, 3).map((item) => (
                        <span
                          key={item.id}
                          className={`block truncate rounded px-1 py-0.5 text-[10px] font-bold ${situacao(item.status).cor}`}
                          title={`${fmtCarregamentoNum(item.carga)} · ${item.placa ?? ''} · ${clienteDaCarga(item.carga)}`}
                        >
                          {item.horario ? `${item.horario} ` : ''}
                          {fmtCarregamentoNum(item.carga)}
                          {item.placa ? ` · ${item.placa}` : ''}
                        </span>
                      ))}
                      {itens.length > 3 && (
                        <span className="block text-[10px] font-bold text-stone-500">
                          +{itens.length - 3} mais
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <aside
          className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm"
          aria-live="polite"
        >
          {!diaAberto ? (
            <div className="flex h-full flex-col items-center justify-center py-10 text-center text-sm text-stone-500">
              <Truck className="mb-2 h-8 w-8 text-stone-300" />
              Clique num dia para ver os carregamentos agendados.
            </div>
          ) : (
            <>
              <div className="mb-3 flex items-center justify-between">
                <h4 className="font-black text-stone-900">
                  {new Date(`${diaAberto}T12:00:00`).toLocaleDateString('pt-BR', {
                    weekday: 'long',
                    day: '2-digit',
                    month: '2-digit',
                  })}
                </h4>
                <button
                  type="button"
                  onClick={() => setDiaAberto(null)}
                  aria-label="Fechar"
                  className="rounded p-1 hover:bg-stone-100"
                >
                  <X className="h-4 w-4 text-stone-400" />
                </button>
              </div>
              {doDia.length === 0 ? (
                <p className="py-6 text-center text-sm text-stone-400">
                  Nenhum carregamento agendado.
                </p>
              ) : (
                <ul className="space-y-3">
                  {doDia.map((item) => {
                    const s = situacao(item.status);
                    const destino = destinoDaCarga(item.carga);
                    return (
                      <li key={item.id} className="rounded-xl border border-stone-200 p-3 text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <b className="font-mono text-emerald-700">
                            {fmtCarregamentoNum(item.carga)}
                          </b>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${s.cor}`}
                          >
                            {s.rotulo}
                          </span>
                        </div>
                        <p className="mt-1 font-medium text-stone-800">
                          {clienteDaCarga(item.carga) || '—'}
                          {item.carga.cliente_ie && (
                            <span className="text-xs text-stone-500">
                              {' '}
                              · IE {item.carga.cliente_ie}
                            </span>
                          )}
                        </p>
                        {item.carga.pedido_venda_numero && (
                          <p className="text-xs text-stone-500">
                            Pedido {item.carga.pedido_venda_numero}
                          </p>
                        )}
                        {destino && (
                          <p className="mt-1 flex items-start gap-1 text-xs text-stone-600">
                            <MapPin className="mt-0.5 h-3 w-3 flex-none text-stone-400" /> {destino}
                          </p>
                        )}
                        <p className="mt-2 flex items-start gap-1 text-xs text-stone-600">
                          <Truck className="mt-0.5 h-3 w-3 flex-none text-stone-400" />
                          {[
                            item.carga.transportadora?.nome,
                            item.placa,
                            item.placaCarreta,
                            item.motorista,
                          ]
                            .filter(Boolean)
                            .join(' · ') || 'veículo não informado'}
                        </p>
                        <p className="mt-1 text-xs font-bold text-stone-800">
                          {item.status === 'concluido'
                            ? `${tons(item.quantidadeCarregada)} carregadas`
                            : `${tons(item.quantidadeAgendada)} agendadas`}
                          {item.horario ? ` · ${item.horario}` : ''}
                          {item.carga.valor_frete_unitario
                            ? ` · ${fmtBRL(item.carga.valor_frete_unitario)}/t`
                            : ''}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
