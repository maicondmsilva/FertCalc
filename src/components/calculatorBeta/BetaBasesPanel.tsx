import React, { useState } from 'react';
import { Plus, Search, Trash2, X } from 'lucide-react';
import type { FormulaBase, RawMaterial } from '../../types';
import { MAX_BASES, baseMemberMap, newFormulaBase } from './baseModel';

interface BetaBasesPanelProps {
  bases: FormulaBase[];
  /** Produtos da lista (macros e micros), marcados ou não. */
  products: RawMaterial[];
  disabled?: boolean;
  /**
   * Altera as bases. `releasedIds`: produtos que saíram de uma base e voltam
   * desmarcados para a lista da fórmula.
   */
  onChange: (next: FormulaBase[], releasedIds?: string[]) => void;
  onClose: () => void;
}

const parseKg = (raw: string): number | undefined => {
  const value = Number(raw.replace(',', '.'));
  return raw.trim() === '' || !(value > 0) ? undefined : Math.min(1000, value);
};

/** Painel "Bases": produtos de cada base e quanto a base pode entrar na fórmula. */
export default function BetaBasesPanel({
  bases,
  products,
  disabled = false,
  onChange,
  onClose,
}: BetaBasesPanelProps) {
  const [search, setSearch] = useState<Record<string, string>>({});
  const members = baseMemberMap(bases);
  const productName = (id: string) => products.find((product) => product.id === id)?.name ?? id;

  const update = (id: string, patch: Partial<FormulaBase>, releasedIds?: string[]) =>
    onChange(
      bases.map((base) => (base.id === id ? { ...base, ...patch } : base)),
      releasedIds
    );

  return (
    <section className="rounded-2xl border border-orange-200 bg-orange-50/50 p-4">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-black text-orange-950">Bases da fórmula</h3>
          <p className="text-sm text-orange-800">
            Marque os produtos que formam a base. A calculadora monta a base que fecha esta fórmula
            pelo menor custo — a garantia da base é resultado do cálculo.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1.5 text-orange-700 hover:bg-orange-100"
          aria-label="Fechar bases"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="grid gap-3 @3xl:grid-cols-2">
        {bases.map((base) => {
          const term = (search[base.id] ?? '').trim().toLowerCase();
          const results = term
            ? products
                .filter(
                  (product) => product.name.toLowerCase().includes(term) && !members.has(product.id)
                )
                .slice(0, 8)
            : [];
          return (
            <div
              key={base.id}
              className="space-y-2.5 rounded-xl border border-orange-200 bg-white p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <input
                  value={base.nome}
                  disabled={disabled}
                  onChange={(event) => update(base.id, { nome: event.target.value })}
                  aria-label="Nome da base"
                  className="h-9 min-w-0 flex-1 rounded-lg border border-stone-200 px-2 text-[15px] font-black text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-400"
                />
                {!disabled && (
                  <button
                    type="button"
                    onClick={() =>
                      onChange(
                        bases.filter((item) => item.id !== base.id),
                        base.produtoIds
                      )
                    }
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1.5 text-sm font-bold text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="h-4 w-4" /> Remover base
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ['minKg', 'Mínimo na fórmula (kg)', 'opcional'],
                    ['maxKg', 'Máximo na fórmula (kg)', 'sem limite'],
                  ] as const
                ).map(([field, label, placeholder]) => (
                  <label key={field} className="text-xs font-bold text-stone-600">
                    {label}
                    <input
                      type="number"
                      min="0"
                      max="1000"
                      step="0.01"
                      inputMode="decimal"
                      disabled={disabled}
                      value={base[field] ?? ''}
                      placeholder={placeholder}
                      onChange={(event) =>
                        update(base.id, { [field]: parseKg(event.target.value) })
                      }
                      className="mt-1 h-9 w-full rounded-lg border border-stone-200 px-2 text-right text-sm font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-orange-400"
                    />
                  </label>
                ))}
              </div>

              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-stone-500">
                  Produtos da base
                </p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {base.produtoIds.map((id) => (
                    <span
                      key={id}
                      className="inline-flex items-center gap-1 rounded-full bg-orange-600 px-2.5 py-1 text-xs font-bold text-white"
                    >
                      {productName(id)}
                      {!disabled && (
                        <button
                          type="button"
                          onClick={() =>
                            update(
                              base.id,
                              { produtoIds: base.produtoIds.filter((item) => item !== id) },
                              [id]
                            )
                          }
                          aria-label={`Tirar ${productName(id)} da base`}
                          className="rounded-full hover:bg-orange-700"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </span>
                  ))}
                  {base.produtoIds.length === 0 && (
                    <span className="text-xs text-stone-400">Nenhum produto na base.</span>
                  )}
                </div>
              </div>

              {!disabled && (
                <div>
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                    <input
                      value={search[base.id] ?? ''}
                      onChange={(event) =>
                        setSearch((current) => ({ ...current, [base.id]: event.target.value }))
                      }
                      placeholder="Buscar produto para a base…"
                      aria-label={`Buscar produto para ${base.nome}`}
                      className="h-9 w-full rounded-lg border border-stone-200 pl-8 pr-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                    />
                  </div>
                  {results.length > 0 && (
                    <ul className="mt-1 max-h-48 overflow-y-auto rounded-lg border border-stone-200 bg-white shadow-sm">
                      {results.map((product) => (
                        <li key={product.id}>
                          <button
                            type="button"
                            onClick={() => {
                              update(base.id, { produtoIds: [...base.produtoIds, product.id] });
                              setSearch((current) => ({ ...current, [base.id]: '' }));
                            }}
                            className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-orange-50"
                          >
                            <span className="font-semibold text-stone-800">{product.name}</span>
                            <Plus className="h-4 w-4 text-orange-600" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  {term && results.length === 0 && (
                    <p className="mt-1 text-xs text-stone-500">
                      Nenhum produto disponível com esse nome.
                    </p>
                  )}
                </div>
              )}

              <p className="text-[11px] text-stone-500">
                Produtos da base entram na fórmula só por ela. O mínimo e o máximo de cada produto
                passam a valer por tonelada de base.
              </p>
            </div>
          );
        })}

        {!disabled && bases.length < MAX_BASES && (
          <button
            type="button"
            onClick={() => onChange([...bases, newFormulaBase(bases)])}
            className="flex min-h-24 items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-orange-300 bg-white/60 p-4 text-sm font-bold text-orange-800 hover:bg-white"
          >
            <Plus className="h-4 w-4" />
            {bases.length === 0 ? 'Criar base' : 'Adicionar outra base'}
          </button>
        )}
      </div>
    </section>
  );
}
