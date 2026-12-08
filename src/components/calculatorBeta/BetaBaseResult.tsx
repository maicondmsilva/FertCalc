import React from 'react';
import type { BaseSummary } from './baseModel';
import { formatKg, formatMoney, formatPercent } from './betaCalculatorModel';
import { formatGuarantee } from '../../utils/formatters';

/** Base calculada: garantia, custo e composição por tonelada de base. */
export default function BetaBaseResult({
  base,
  currency,
}: {
  base: BaseSummary;
  currency: 'BRL' | 'USD';
}) {
  return (
    <section className="overflow-hidden rounded-2xl border border-orange-200">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-orange-200 bg-orange-50 px-4 py-3">
        <h3 className="text-[15px] font-black text-orange-950">
          {base.nome} · {base.npkLabel}
          <span className="ml-2 font-mono text-xs font-bold text-orange-800">
            {base.guarantees
              .map((item) => `${item.label} ${formatGuarantee(item.value)}`)
              .join(' · ')}
          </span>
        </h3>
        <span className="text-xs font-bold uppercase tracking-wide text-orange-800">
          {formatKg(base.totalKg)} na fórmula · {formatMoney(base.costPerTon, currency)}/t de base
        </span>
      </div>
      <table className="w-full text-[15px]">
        <thead>
          <tr className="text-right text-xs font-bold uppercase tracking-wide text-stone-500">
            <th className="px-4 pb-2 pt-3 text-left">Produto</th>
            <th className="px-3 pb-2 pt-3">Por tonelada de base</th>
            <th className="px-3 pb-2 pt-3">%</th>
            <th className="px-4 pb-2 pt-3">Na fórmula</th>
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {base.items.map((item) => (
            <tr key={item.id} className="border-t border-stone-100 text-right">
              <td className="px-4 py-2 text-left font-semibold text-stone-800">{item.name}</td>
              <td className="px-3 py-2 font-black text-stone-900">{formatKg(item.kgPerTon)}</td>
              <td className="px-3 py-2 text-stone-600">{formatPercent(item.percent)}</td>
              <td className="px-4 py-2 text-stone-600">{formatKg(item.kgInFormula)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-orange-200 bg-orange-50/60 text-right font-black tabular-nums">
            <td className="px-4 py-2 text-left">Total da base</td>
            <td className="px-3 py-2">1.000 kg</td>
            <td className="px-3 py-2">100</td>
            <td className="px-4 py-2">{formatKg(base.totalKg)}</td>
          </tr>
        </tfoot>
      </table>
      <p className="border-t border-orange-100 px-4 py-2 text-xs text-stone-500">
        Para usar esta base em outras fórmulas, cadastre-a em Produtos com esta garantia e
        composição.
      </p>
    </section>
  );
}
