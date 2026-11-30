import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Loader2, Plus, Target, Trash2, X } from 'lucide-react';
import type { Goal, User as AppUser } from '../types';
import {
  createGoal,
  createNotification,
  deleteGoal,
  getGoals,
  getRealizadoMetasRegiao,
  getUsers,
  updateGoal,
} from '../services/db';
import { useToast } from './Toast';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { useConfirm } from '../hooks/useConfirm';
import { useMyRegions } from '../hooks/useMyRegions';
import RegionFilterSelect, { matchesRegionFilter } from './regions/RegionFilterSelect';
import {
  NOMES_MES,
  mesAno,
  metasDeRegiao,
  problemaNovaMeta,
  progressoMeta,
} from '../utils/regionGoals';

interface GoalsProps {
  currentUser: AppUser;
}

const inputClass =
  'h-11 w-full rounded-xl border border-stone-300 bg-white px-3 text-[15px] text-stone-800 focus:outline-none focus:ring-2 focus:ring-emerald-500';

const tons = (value: number) => `${value.toLocaleString('pt-BR', { maximumFractionDigits: 3 })} t`;

const SITUACAO: Record<Goal['status'], string> = {
  Aprovada: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  Pendente: 'bg-amber-50 text-amber-700 ring-amber-200',
  Reprovada: 'bg-red-50 text-red-700 ring-red-200',
};

/**
 * Metas por região: toneladas fechadas e aprovadas no mês. O realizado é
 * somado no banco para mostrar a região inteira.
 */
export default function Goals({ currentUser }: GoalsProps) {
  const { showSuccess, showError } = useToast();
  const { confirmState, confirm, handleConfirm, handleCancel } = useConfirm();
  const regioes = useMyRegions(currentUser);
  const hoje = new Date();
  const [goals, setGoals] = useState<Goal[]>([]);
  const [realizado, setRealizado] = useState<Record<string, Map<string, number>>>({});
  const [loading, setLoading] = useState(true);
  const [filtroRegiao, setFiltroRegiao] = useState('');
  const [formAberto, setFormAberto] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [nova, setNova] = useState({
    regionId: '',
    month: hoje.getMonth() + 1,
    year: hoje.getFullYear(),
    toneladas: '',
  });

  const permissions = (currentUser.permissions || {}) as Record<string, unknown>;
  const isAdmin = currentUser.role === 'master' || currentUser.role === 'admin';
  const podeCriar = isAdmin || permissions.goals_create === true;
  const podeAprovar = isAdmin || permissions.goals_edit === true;
  const podeExcluir = (goal: Goal) =>
    isAdmin ||
    permissions.goals_delete === true ||
    (goal.userId === currentUser.id && goal.status === 'Pendente');

  const carregar = useCallback(async () => {
    setLoading(true);
    try {
      const lista = metasDeRegiao(await getGoals());
      setGoals(lista);
      const meses = [...new Set(lista.map((goal) => `${goal.year}-${goal.month}`))].slice(0, 24);
      const resultados = await Promise.all(
        meses.map(async (chave) => {
          const [year, month] = chave.split('-').map(Number);
          return [
            chave,
            await getRealizadoMetasRegiao(year, month).catch(() => new Map()),
          ] as const;
        })
      );
      setRealizado(Object.fromEntries(resultados));
    } catch {
      showError('Não foi possível carregar as metas.');
    } finally {
      setLoading(false);
    }
  }, [showError]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  useEffect(() => {
    if (!nova.regionId && regioes.options.length > 0) {
      setNova((atual) => ({ ...atual, regionId: regioes.principalId || regioes.options[0].id }));
    }
  }, [regioes, nova.regionId]);

  const visiveis = useMemo(
    () => goals.filter((goal) => matchesRegionFilter(goal.regionId, filtroRegiao)),
    [goals, filtroRegiao]
  );

  const notificarAprovadores = async (texto: string, regionId: string) => {
    try {
      const usuarios = await getUsers();
      const alvos = usuarios.filter(
        (user) =>
          user.id !== currentUser.id &&
          user.ativo !== false &&
          (user.role === 'master' ||
            user.role === 'admin' ||
            (user.permissions as Record<string, unknown> | undefined)?.goals_edit === true)
      );
      await Promise.all(
        alvos.map((user) =>
          createNotification({
            userId: user.id,
            title: 'Nova Meta Pendente',
            message: texto,
            date: new Date().toISOString(),
            read: false,
            type: 'goal_approval',
            actionUrl: '/approvals?aba=goals',
            dataId: regionId,
          })
        )
      );
    } catch {
      // O aviso não impede a meta de ser criada.
    }
  };

  const criar = async () => {
    const toneladas = Number(nova.toneladas.replace(',', '.')) || 0;
    const problema = problemaNovaMeta({
      regionId: nova.regionId,
      month: nova.month,
      year: nova.year,
      toneladas,
      regioes: regioes.options,
      existentes: goals,
    });
    if (problema) {
      showError(problema);
      return;
    }
    setSalvando(true);
    try {
      const regiao = regioes.options.find((region) => region.id === nova.regionId);
      await createGoal({
        userId: currentUser.id,
        userName: currentUser.name,
        type: 'monthly',
        targetValue: toneladas,
        month: nova.month,
        year: nova.year,
        status: isAdmin ? 'Aprovada' : 'Pendente',
        regionId: nova.regionId,
      });
      if (!isAdmin) {
        void notificarAprovadores(
          `${currentUser.name} criou a meta de ${tons(toneladas)} para ${regiao?.name || 'a região'} em ${mesAno(nova.month, nova.year)}.`,
          nova.regionId
        );
      }
      showSuccess(isAdmin ? 'Meta criada e aprovada.' : 'Meta criada. Aguarda aprovação.');
      setFormAberto(false);
      setNova((atual) => ({ ...atual, toneladas: '' }));
      await carregar();
    } catch (error) {
      showError(error instanceof Error ? error.message : 'Não foi possível criar a meta.');
    } finally {
      setSalvando(false);
    }
  };

  const decidir = async (goal: Goal, status: 'Aprovada' | 'Reprovada') => {
    const ok = await confirm({
      title: status === 'Aprovada' ? 'Aprovar meta' : 'Reprovar meta',
      message: `${goal.regionName || 'Região'} · ${mesAno(goal.month, goal.year)} · ${tons(goal.targetValue)}`,
      confirmLabel: status === 'Aprovada' ? 'Aprovar' : 'Reprovar',
    });
    if (!ok) return;
    try {
      await updateGoal(goal.id, { status });
      showSuccess(status === 'Aprovada' ? 'Meta aprovada.' : 'Meta reprovada.');
      await carregar();
    } catch {
      showError('Não foi possível alterar a meta. Você não pode aprovar a meta que criou.');
    }
  };

  const excluir = async (goal: Goal) => {
    const ok = await confirm({
      title: 'Excluir meta',
      message: `${goal.regionName || 'Região'} · ${mesAno(goal.month, goal.year)}`,
      confirmLabel: 'Excluir',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await deleteGoal(goal.id);
      showSuccess('Meta excluída.');
      await carregar();
    } catch {
      showError('Não foi possível excluir a meta.');
    }
  };

  return (
    <div className="space-y-5 pb-12">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-black text-stone-900">
            <Target className="h-6 w-6 text-emerald-600" /> Metas por região
          </h1>
          <p className="text-sm text-stone-500">
            Toneladas fechadas e aprovadas no mês, somando a região inteira.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <RegionFilterSelect
            regions={regioes.all}
            value={filtroRegiao}
            onChange={setFiltroRegiao}
          />
          {podeCriar && regioes.options.length > 0 && (
            <button
              type="button"
              onClick={() => setFormAberto((atual) => !atual)}
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white hover:bg-emerald-700"
            >
              <Plus className="h-4 w-4" /> Nova meta da região
            </button>
          )}
        </div>
      </header>

      {!regioes.loading && regioes.options.length === 0 && (
        <p className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Nenhuma região disponível. Cadastre as regiões em Configurações → Regiões e vincule os
          usuários para usar as metas.
        </p>
      )}

      {formAberto && (
        <section className="grid gap-3 rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm sm:grid-cols-[minmax(0,1fr)_10rem_8rem_10rem_auto] sm:items-end">
          <label className="block text-xs font-bold uppercase tracking-wide text-stone-500">
            Região
            <select
              value={nova.regionId}
              onChange={(event) => setNova({ ...nova, regionId: event.target.value })}
              className={`${inputClass} mt-1`}
            >
              {regioes.options.map((region) => (
                <option key={region.id} value={region.id}>
                  {region.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-bold uppercase tracking-wide text-stone-500">
            Mês
            <select
              value={nova.month}
              onChange={(event) => setNova({ ...nova, month: Number(event.target.value) })}
              className={`${inputClass} mt-1 capitalize`}
            >
              {NOMES_MES.map((nome, index) => (
                <option key={nome} value={index + 1}>
                  {nome}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-bold uppercase tracking-wide text-stone-500">
            Ano
            <input
              type="number"
              value={nova.year}
              onChange={(event) => setNova({ ...nova, year: Number(event.target.value) })}
              className={`${inputClass} mt-1`}
            />
          </label>
          <label className="block text-xs font-bold uppercase tracking-wide text-stone-500">
            Meta (toneladas)
            <input
              type="text"
              inputMode="decimal"
              value={nova.toneladas}
              onChange={(event) => setNova({ ...nova, toneladas: event.target.value })}
              placeholder="0"
              className={`${inputClass} mt-1 text-right`}
            />
          </label>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={salvando}
              onClick={() => void criar()}
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {salvando ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Check className="h-4 w-4" />
              )}
              Salvar
            </button>
            <button
              type="button"
              onClick={() => setFormAberto(false)}
              aria-label="Cancelar"
              className="inline-flex h-11 items-center rounded-xl px-3 text-stone-500 hover:bg-stone-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </section>
      )}

      <section className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
        {loading ? (
          <div className="flex items-center justify-center gap-2 p-10 text-sm text-stone-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Carregando metas…
          </div>
        ) : visiveis.length === 0 ? (
          <p className="p-10 text-center text-sm text-stone-500">Nenhuma meta cadastrada.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-stone-100 bg-stone-50 text-left text-xs font-bold uppercase tracking-wide text-stone-500">
                  <th className="px-4 py-3">Região</th>
                  <th className="px-4 py-3">Mês</th>
                  <th className="px-4 py-3 text-right">Meta</th>
                  <th className="px-4 py-3">Realizado</th>
                  <th className="px-4 py-3">Situação</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody>
                {visiveis.map((goal) => {
                  const feito =
                    realizado[`${goal.year}-${goal.month}`]?.get(goal.regionId || '') || 0;
                  const progresso = progressoMeta(goal.targetValue, feito);
                  const pct = progresso.percentual ?? 0;
                  return (
                    <tr key={goal.id} className="border-b border-stone-100 last:border-0">
                      <td className="px-4 py-3 font-semibold text-stone-800">
                        {goal.regionName || 'Região'}
                        <span className="block text-xs font-normal text-stone-400">
                          criada por {goal.userName}
                        </span>
                      </td>
                      <td className="px-4 py-3 capitalize text-stone-700">
                        {mesAno(goal.month, goal.year)}
                      </td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums text-stone-900">
                        {tons(goal.targetValue)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div className="h-2 w-28 overflow-hidden rounded-full bg-stone-100">
                            <div
                              className={`h-full rounded-full ${pct >= 100 ? 'bg-emerald-600' : pct >= 70 ? 'bg-emerald-500' : 'bg-amber-500'}`}
                              style={{ width: `${Math.min(pct, 100)}%` }}
                            />
                          </div>
                          <span className="tabular-nums text-stone-700">
                            {tons(feito)} ({Math.round(pct)}%)
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ring-1 ${SITUACAO[goal.status]}`}
                        >
                          {goal.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex gap-1">
                          {podeAprovar &&
                            goal.status === 'Pendente' &&
                            (isAdmin || goal.userId !== currentUser.id) && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void decidir(goal, 'Aprovada')}
                                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                                >
                                  Aprovar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void decidir(goal, 'Reprovada')}
                                  className="rounded-lg bg-red-50 px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100"
                                >
                                  Reprovar
                                </button>
                              </>
                            )}
                          {podeExcluir(goal) && (
                            <button
                              type="button"
                              aria-label="Excluir meta"
                              onClick={() => void excluir(goal)}
                              className="rounded-lg p-1.5 text-stone-400 hover:bg-red-50 hover:text-red-600"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmDialog {...confirmState} onConfirm={handleConfirm} onCancel={handleCancel} />
    </div>
  );
}
