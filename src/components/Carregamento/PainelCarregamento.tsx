import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, CalendarDays, RefreshCw } from 'lucide-react';
import type { User } from '../../types';
import type { AlertaCarregamento, Carregamento } from '../../types/carregamento';
import { getContadoresCarregamento } from '../../services/carregamentoService';
import { useMyRegions } from '../../hooks/useMyRegions';
import RegionFilterSelect, { matchesRegionFilter } from '../regions/RegionFilterSelect';
import AcompanhamentoOperacional, {
  obterCarregamentosAtrasados,
  obterCarregamentosComSaldoAntigo,
} from './AcompanhamentoOperacional';
import { agendaHojeAmanha, resumoPainel } from '../../utils/painelCarregamento';
import { clienteDaCarga, destinoDaCarga } from '../../utils/carregamentoReport';
import { navigateInsideApp } from '../notifications/NotificationCard';
import { fmtBRL, fmtCarregamentoNum, fmtDate } from './shared';

const tons = (valor: number) => `${valor.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} t`;

/** Painel do dia: números, fluxo, agenda e o que precisa de alguém. */
export function PainelCarregamento({
  carregamentos,
  alertas,
  loading,
  currentUser,
  onAction,
  onMarcarAlertaLido,
}: {
  carregamentos: Carregamento[];
  alertas: AlertaCarregamento[];
  loading: boolean;
  currentUser: User;
  onAction: (c: Carregamento, action: string) => void;
  onMarcarAlertaLido: (alerta: AlertaCarregamento) => void;
}) {
  const { all: regioes } = useMyRegions(currentUser);
  const [regiao, setRegiao] = useState('');
  const [cotacoesVendedores, setCotacoesVendedores] = useState(0);
  const [propostasTransportadoras, setPropostasTransportadoras] = useState(0);

  useEffect(() => {
    let ativo = true;
    getContadoresCarregamento()
      .then((c) => {
        if (!ativo) return;
        setCotacoesVendedores(c.cotacoesVendedores);
        setPropostasTransportadoras(c.cotacoesTransportadoras);
      })
      .catch(() => undefined);
    return () => {
      ativo = false;
    };
  }, [carregamentos]);

  const daRegiao = useMemo(
    () => carregamentos.filter((c) => matchesRegionFilter(c.region_id, regiao)),
    [carregamentos, regiao]
  );
  const resumo = useMemo(() => resumoPainel(daRegiao), [daRegiao]);
  const agenda = useMemo(() => agendaHojeAmanha(daRegiao), [daRegiao]);
  const atrasados = useMemo(() => obterCarregamentosAtrasados(daRegiao), [daRegiao]);
  const saldoParado = useMemo(() => obterCarregamentosComSaldoAntigo(daRegiao, 15), [daRegiao]);

  const abrir = (url: string) => navigateInsideApp(url);
  const hojeTexto = new Date().toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
  });

  const pendencias = [
    atrasados.length > 0 && {
      titulo: `${atrasados.length} carregamento(s) atrasado(s)`,
      detalhe: `mais antigo: ${fmtCarregamentoNum(atrasados[0])}, previsto ${fmtDate(atrasados[0].data_prevista_carregamento)}`,
      acao: 'Ver',
      cor: 'bg-red-100 text-red-800',
      url: '/carregamento_lista?etapa=pendentes',
    },
    propostasTransportadoras > 0 && {
      titulo: `${propostasTransportadoras} proposta(s) de transportadoras`,
      detalhe: 'aguardando a sua aprovação',
      acao: 'Aprovar',
      cor: 'bg-emerald-100 text-emerald-800',
      url: '/carregamento_cotacoes',
    },
    cotacoesVendedores > 0 && {
      titulo: `${cotacoesVendedores} cotação(ões) de vendedores`,
      detalhe: 'aguardando resposta da logística',
      acao: 'Responder',
      cor: 'bg-amber-100 text-amber-800',
      url: '/carregamento_solicitacao',
    },
    saldoParado.length > 0 && {
      titulo: 'Saldo parado há 15 dias ou mais',
      detalhe: `${saldoParado.length} carregamento(s)`,
      acao: 'Ver',
      cor: 'bg-stone-100 text-stone-700',
      url: '/carregamento_lista?etapa=liberados',
    },
  ].filter(Boolean) as Array<{
    titulo: string;
    detalhe: string;
    acao: string;
    cor: string;
    url: string;
  }>;

  const kpis = [
    {
      rotulo: 'Carregar hoje',
      valor: String(resumo.carregarHoje),
      detalhe: `${tons(resumo.toneladasHoje)} previstas`,
    },
    {
      rotulo: 'Atrasados',
      valor: String(resumo.atrasados),
      detalhe: 'data prevista vencida',
      alerta: resumo.atrasados > 0,
    },
    {
      rotulo: 'Aguardando frete',
      valor: String(resumo.aguardandoFrete),
      detalhe: `${resumo.propostasRecebidas} com proposta para aprovar`,
    },
    {
      rotulo: 'Carregado no mês',
      valor: tons(resumo.carregadoMes),
      detalhe: `${resumo.carregamentosMes} carregamento(s)`,
    },
    {
      rotulo: 'Frete pago no mês',
      valor: fmtBRL(resumo.fretePagoMes),
      detalhe:
        resumo.freteMedioMes > 0 ? `${fmtBRL(resumo.freteMedioMes)}/t médio` : 'sem frete no mês',
    },
  ];

  if (loading && carregamentos.length === 0) {
    return (
      <div className="flex justify-center py-16">
        <RefreshCw className="h-6 w-6 animate-spin text-stone-300" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-bold text-stone-600">
          {hojeTexto.charAt(0).toUpperCase() + hojeTexto.slice(1)}
        </p>
        {regioes.length > 0 && (
          <RegionFilterSelect regions={regioes} value={regiao} onChange={setRegiao} />
        )}
      </div>

      <section
        aria-label="Indicadores"
        className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5"
      >
        {kpis.map((kpi) => (
          <div
            key={kpi.rotulo}
            className={`rounded-2xl border p-4 shadow-sm ${kpi.alerta ? 'border-red-200 bg-red-50' : 'border-stone-200 bg-white'}`}
          >
            <p className="text-xs font-bold text-stone-500">{kpi.rotulo}</p>
            <p
              className={`mt-1 text-2xl font-black tabular-nums ${kpi.alerta ? 'text-red-700' : 'text-stone-900'}`}
            >
              {kpi.valor}
            </p>
            <p className="text-xs text-stone-400">{kpi.detalhe}</p>
          </div>
        ))}
      </section>

      <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-black text-stone-900">Fluxo dos carregamentos</h2>
          <button
            type="button"
            onClick={() => abrir('/carregamento_lista')}
            className="inline-flex items-center gap-1 text-xs font-bold text-amber-700 hover:underline"
          >
            abrir lista <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {resumo.funil.map((etapa) => (
            <button
              key={etapa.id}
              type="button"
              onClick={() => abrir(`/carregamento_lista?etapa=${etapa.etapaLista}`)}
              className="rounded-xl border border-stone-200 bg-stone-50 p-3 text-center hover:border-amber-300 hover:bg-amber-50"
            >
              <span className="block text-xl font-black tabular-nums">{etapa.quantidade}</span>
              <span className="text-[11px] font-bold text-stone-500">{etapa.label}</span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => abrir('/carregamento_lista?etapa=carregados')}
            className="rounded-xl border border-stone-200 bg-stone-50 p-3 text-center hover:border-amber-300 hover:bg-amber-50"
          >
            <span className="block text-xl font-black tabular-nums">{resumo.carregadosMes}</span>
            <span className="text-[11px] font-bold text-stone-500">Carregado (mês)</span>
          </button>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[1.35fr_1fr]">
        <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-black text-stone-900">Agenda de hoje e amanhã</h2>
            <button
              type="button"
              onClick={() => abrir('/carregamento_calendario')}
              className="inline-flex items-center gap-1 text-xs font-bold text-amber-700 hover:underline"
            >
              <CalendarDays className="h-3.5 w-3.5" /> calendário
            </button>
          </div>
          {agenda.length === 0 ? (
            <p className="py-6 text-center text-sm text-stone-400">
              Nada previsto para hoje e amanhã.
            </p>
          ) : (
            <ul className="divide-y divide-stone-100">
              {agenda.slice(0, 8).map(({ carga, dia }) => {
                const destino = destinoDaCarga(carga);
                return (
                  <li key={carga.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm">
                        <b>
                          {fmtCarregamentoNum(carga)}
                          {carga.pedido_venda_numero ? ` · PV ${carga.pedido_venda_numero}` : ''}
                        </b>
                        {' · '}
                        {destino ||
                          (carga.tipo_frete === 'FOB' ? 'retirada FOB' : 'destino não informado')}
                      </p>
                      <p className="truncate text-xs text-stone-500">
                        {[
                          clienteDaCarga(carga),
                          carga.cliente_ie ? `IE ${carga.cliente_ie}` : '',
                          tons(carga.quantidade_total),
                          carga.transportadora?.nome ||
                            (carga.tipo_frete === 'FOB' ? 'cliente retira' : 'sem transportadora'),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                    <span
                      className={`flex-none rounded-full px-2 py-0.5 text-[11px] font-black ${
                        dia === 'hoje' ? 'bg-blue-100 text-blue-800' : 'bg-stone-100 text-stone-600'
                      }`}
                    >
                      {dia === 'hoje' ? 'Hoje' : 'Amanhã'}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-black text-stone-900">Precisa de você</h2>
            <span className="text-xs font-bold text-amber-700">{pendencias.length} item(ns)</span>
          </div>
          {pendencias.length === 0 ? (
            <p className="py-6 text-center text-sm text-stone-400">Tudo em dia.</p>
          ) : (
            <ul className="divide-y divide-stone-100">
              {pendencias.map((item) => (
                <li key={item.titulo}>
                  <button
                    type="button"
                    onClick={() => abrir(item.url)}
                    className="flex w-full items-center justify-between gap-3 py-2.5 text-left"
                  >
                    <span className="min-w-0">
                      <span className="block text-sm font-bold text-stone-900">{item.titulo}</span>
                      <span className="block truncate text-xs text-stone-500">{item.detalhe}</span>
                    </span>
                    <span
                      className={`flex-none rounded-full px-2 py-0.5 text-[11px] font-black ${item.cor}`}
                    >
                      {item.acao}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {alertas.length > 0 || daRegiao.some((c) => c.status === 'em_carregamento') ? (
        <AcompanhamentoOperacional
          carregamentos={daRegiao}
          alertas={alertas}
          onAbrirExecucoes={(carregamento) => onAction(carregamento, 'execucoes')}
          onMarcarAlertaLido={onMarcarAlertaLido}
        />
      ) : (
        <p className="flex items-center gap-2 text-xs text-stone-400">
          <AlertTriangle className="h-3.5 w-3.5" /> Sem alertas nem cargas em execução agora.
        </p>
      )}
    </div>
  );
}
