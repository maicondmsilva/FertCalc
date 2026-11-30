import React from 'react';
import { ClipboardList, FileText, MessageSquare, Target, Truck } from 'lucide-react';
import type { OperacaoResumo } from '../../services/dashboardService';
import type { ComparativoRegiao, MetaPainel } from '../../utils/regionDashboard';
import { brl, card, tons } from './DashboardWidgets';

/** Faixa de Operação: pedidos, carregamentos, cotações e propostas da região. */
export function OperationStrip({ resumo }: { resumo: OperacaoResumo | null }) {
  const itens = [
    {
      icon: ClipboardList,
      label: 'Pedidos em aberto',
      valor: resumo?.pedidosAbertos,
      detalhe: resumo ? `${tons(resumo.saldoToneladas)} de saldo` : '',
    },
    {
      icon: Truck,
      label: 'Carregamentos do mês',
      valor: resumo?.carregamentosMes,
      detalhe: resumo ? `${tons(resumo.toneladasCarregadas)} carregadas` : '',
    },
    {
      icon: MessageSquare,
      label: 'Cotações aguardando',
      valor: resumo?.cotacoesAguardando,
      detalhe: 'frete a responder',
    },
    {
      icon: FileText,
      label: 'Propostas vigentes',
      valor: resumo?.propostasVigentes,
      detalhe: resumo?.propostasVencendo
        ? `${resumo.propostasVencendo} vencem em até 3 dias`
        : 'nenhuma vencendo',
    },
  ];
  return (
    <section
      aria-label="Operação"
      className={`${card} grid grid-cols-2 divide-stone-100 lg:grid-cols-4 lg:divide-x`}
    >
      {itens.map(({ icon: Icon, label, valor, detalhe }) => (
        <div key={label} className="p-4">
          <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-stone-500">
            <Icon className="h-4 w-4" /> {label}
          </p>
          <p className="mt-1 text-2xl font-black tabular-nums text-stone-900">
            {valor === undefined ? '—' : valor}
          </p>
          <p className="text-xs text-stone-500">{detalhe}</p>
        </div>
      ))}
    </section>
  );
}

/** Meta da região (toneladas fechadas e aprovadas no mês). */
export function RegionGoalCard({ meta }: { meta: MetaPainel | null }) {
  const pct = meta?.progresso.percentual ?? null;
  return (
    <section className={`${card} flex flex-col p-5`}>
      <h2 className="mb-4 flex items-center gap-2 text-base font-black text-stone-900">
        <Target className="h-5 w-5 text-emerald-600" /> {meta ? meta.titulo : 'Meta da região'}
      </h2>
      {meta ? (
        <div className="flex flex-1 flex-col justify-center gap-3">
          <div className="flex items-end justify-between gap-2">
            <p className="text-4xl font-black tabular-nums text-stone-900">
              {pct === null ? '—' : `${Math.round(pct)}%`}
            </p>
            <p className="text-right text-sm text-stone-500">
              {tons(meta.progresso.realizado)} de {tons(meta.progresso.meta)}
              <br />
              {meta.progresso.falta > 0 ? `faltam ${tons(meta.progresso.falta)}` : 'meta atingida'}
            </p>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-stone-100">
            <div
              className={`h-full rounded-full ${(pct ?? 0) >= 70 ? 'bg-emerald-600' : 'bg-amber-500'}`}
              style={{ width: `${Math.min(pct ?? 0, 100)}%` }}
            />
          </div>
          <p className="text-sm text-stone-500">
            Sua contribuição: <strong className="text-stone-800">{tons(meta.contribuicao)}</strong>
            {meta.progresso.realizado > 0
              ? ` (${Math.round((meta.contribuicao / meta.progresso.realizado) * 100)}% da região)`
              : ''}
          </p>
        </div>
      ) : (
        <p className="flex flex-1 items-center text-sm text-stone-500">
          Nenhuma meta aprovada para a região neste mês. Cadastre em Metas.
        </p>
      )}
    </section>
  );
}

/** Comparativo entre regiões (gerente e admin). */
export function RegionComparison({
  linhas,
  minhasRegioes,
}: {
  linhas: ComparativoRegiao[];
  minhasRegioes: Set<string>;
}) {
  return (
    <section className={`${card} p-5`}>
      <h2 className="mb-3 text-base font-black text-stone-900">Comparativo por região</h2>
      {linhas.length === 0 ? (
        <p className="text-sm text-stone-500">Sem precificações no mês.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs font-bold uppercase tracking-wide text-stone-500">
                <th className="py-2 pr-3">Região</th>
                <th className="py-2 pr-3 text-right">Vendas</th>
                <th className="py-2 pr-3 text-right">Volume</th>
                <th className="py-2 pr-3 text-right">Conversão</th>
                <th className="w-48 py-2">Meta</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((linha) => {
                const pct = linha.meta?.percentual ?? null;
                return (
                  <tr key={linha.regionId || 'none'} className="border-t border-stone-100">
                    <td
                      className={`py-2.5 pr-3 ${linha.regionId ? 'font-bold text-stone-900' : 'text-stone-500'}`}
                    >
                      {linha.nome}
                      {linha.regionId && minhasRegioes.has(linha.regionId) && (
                        <span className="ml-1.5 rounded bg-violet-100 px-1.5 text-[11px] font-bold text-violet-700">
                          sua
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">{brl(linha.vendas)}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">{tons(linha.volume)}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">
                      {linha.regionId
                        ? `${linha.conversao.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`
                        : '—'}
                    </td>
                    <td className="py-2.5">
                      {pct === null ? (
                        <span className="text-stone-400">—</span>
                      ) : (
                        <span className="flex items-center gap-2">
                          <span className="h-2 flex-1 overflow-hidden rounded-full bg-stone-100">
                            <span
                              className={`block h-full rounded-full ${pct >= 70 ? 'bg-emerald-600' : 'bg-amber-500'}`}
                              style={{ width: `${Math.min(pct, 100)}%` }}
                            />
                          </span>
                          <b className="tabular-nums">{Math.round(pct)}%</b>
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
