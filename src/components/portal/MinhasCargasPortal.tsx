import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Factory, MapPin, Package, RefreshCw } from 'lucide-react';
import {
  listarCargasPortal,
  progressoCarga,
  resumoCargasPortal,
  type CargaPortal,
} from '../../services/portalTransportadoraService';
import { useToast } from '../Toast';

const brl = (valor: number) =>
  valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const tons = (valor: number) =>
  `${valor.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 3 })} t`;
const dataBr = (valor?: string) =>
  valor
    ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(valor) ? `${valor}T12:00:00` : valor).toLocaleDateString(
        'pt-BR'
      )
    : '';
const dataHora = (valor?: string) =>
  valor
    ? new Date(valor).toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—';
const mapaSeguro = (url?: string) => (url && /^https?:\/\//i.test(url) ? url : undefined);

const STATUS_CARGA: Record<string, [string, string]> = {
  aguardando_liberacao: ['Aguardando liberação', 'bg-amber-100 text-amber-800'],
  liberado_parcial: ['Liberado em parte', 'bg-emerald-100 text-emerald-800'],
  liberado_total: ['Liberado', 'bg-emerald-100 text-emerald-800'],
  em_carregamento: ['Em carregamento', 'bg-violet-100 text-violet-800'],
  carregado: ['Concluída', 'bg-stone-100 text-stone-700'],
};

const STATUS_VIAGEM: Record<string, [string, string]> = {
  agendado: ['Agendada', 'bg-amber-100 text-amber-800'],
  em_carregamento: ['Carregando', 'bg-violet-100 text-violet-800'],
  concluido: ['Concluída', 'bg-emerald-100 text-emerald-800'],
};

/** Aba do portal: o que foi carregado e o que falta das cargas da transportadora. */
export default function MinhasCargasPortal() {
  const { showError } = useToast();
  const [cargas, setCargas] = useState<CargaPortal[]>([]);
  const [loading, setLoading] = useState(true);
  const [aba, setAba] = useState<'andamento' | 'concluidas'>('andamento');

  const carregar = useCallback(async () => {
    setLoading(true);
    try {
      setCargas(await listarCargasPortal());
    } catch {
      showError('Não foi possível carregar as suas cargas.');
    } finally {
      setLoading(false);
    }
  }, [showError]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const resumo = useMemo(() => resumoCargasPortal(cargas), [cargas]);
  const visiveis = cargas.filter((c) =>
    aba === 'concluidas' ? c.status === 'carregado' : c.status !== 'carregado'
  );

  return (
    <div className="space-y-4">
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl bg-emerald-600 p-5 text-white shadow-sm">
          <p className="text-sm opacity-85">Cargas em andamento</p>
          <p className="mt-1 text-3xl font-black">{resumo.emAndamento}</p>
          <p className="text-xs opacity-75">aprovadas para você</p>
        </div>
        <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
          <p className="text-sm text-stone-500">Carregado</p>
          <p className="mt-1 text-3xl font-black tabular-nums">{tons(resumo.carregado)}</p>
          <p className="text-xs text-stone-400">de {tons(resumo.total)}</p>
        </div>
        <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
          <p className="text-sm text-stone-500">Falta carregar</p>
          <p className="mt-1 text-3xl font-black tabular-nums">{tons(resumo.falta)}</p>
          <p className="text-xs text-stone-400">{tons(resumo.liberadoACarregar)} já liberadas</p>
        </div>
        <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
          <p className="text-sm text-stone-500">Frete carregado</p>
          <p className="mt-1 text-3xl font-black tabular-nums">{brl(resumo.freteCarregado)}</p>
          <p className="text-xs text-stone-400">{brl(resumo.freteAReceber)} ainda por carregar</p>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Situação das cargas" className="flex gap-2">
          {(
            [
              ['andamento', `Em andamento (${resumo.emAndamento})`],
              ['concluidas', `Concluídas (${resumo.concluidas})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={aba === id}
              onClick={() => setAba(id)}
              className={`rounded-full border px-4 py-2 text-sm font-bold ${
                aba === id
                  ? 'border-stone-900 bg-stone-900 text-white'
                  : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => void carregar()}
          disabled={loading}
          aria-label="Atualizar cargas"
          className="rounded-lg border border-stone-200 bg-white p-2.5"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {loading && cargas.length === 0 ? (
        <div role="status" className="rounded-2xl bg-white p-10 text-center text-stone-500">
          Carregando cargas...
        </div>
      ) : visiveis.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-12 text-center">
          <CheckCircle2 className="mx-auto mb-3 h-10 w-10 text-emerald-500" />
          <p className="font-bold">Nenhuma carga nesta aba</p>
        </div>
      ) : (
        visiveis.map((carga) => {
          const p = progressoCarga(carga);
          const [rotulo, cor] = STATUS_CARGA[carga.status] ?? [
            carga.status,
            'bg-stone-100 text-stone-700',
          ];
          const largura = (valor: number) => (p.total > 0 ? `${(valor / p.total) * 100}%` : '0%');
          const mapa = mapaSeguro(carga.mapa);
          return (
            <article
              key={carga.id}
              className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-stone-100 px-2.5 py-1 text-xs font-bold">
                    Carga {carga.numero}
                  </span>
                  <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${cor}`}>
                    {rotulo}
                  </span>
                </div>
                <span className="text-sm text-stone-500">
                  {carga.fretePorTonelada > 0
                    ? `${brl(carga.fretePorTonelada)}/t`
                    : 'frete a definir'}
                  {carga.dataPrevista ? ` · previsto ${dataBr(carga.dataPrevista)}` : ''}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-stone-600">
                {carga.produto && (
                  <span className="flex items-center gap-1.5">
                    <Package className="h-4 w-4 text-stone-400" /> {carga.produto}
                  </span>
                )}
                <span className="flex items-center gap-1.5">
                  <Factory className="h-4 w-4 text-stone-400" />{' '}
                  {carga.origem || 'origem não informada'}
                </span>
                <span className="flex items-center gap-1.5">
                  <MapPin className="h-4 w-4 text-stone-400" />{' '}
                  {carga.destino || 'destino não informado'}
                  {mapa && (
                    <a
                      href={mapa}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-bold text-emerald-700 underline"
                    >
                      ver no mapa
                    </a>
                  )}
                </span>
              </div>

              <div
                className="mt-4 flex h-3 overflow-hidden rounded-full bg-stone-100"
                role="img"
                aria-label={`Carregado ${tons(p.carregado)} de ${tons(p.total)}`}
              >
                <span className="bg-emerald-600" style={{ width: largura(p.carregado) }} />
                <span className="bg-amber-400" style={{ width: largura(p.liberadoACarregar) }} />
              </div>
              <div className="mt-1.5 flex flex-wrap gap-4 text-xs text-stone-600">
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-emerald-600" /> Carregado{' '}
                  {tons(p.carregado)}
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-amber-400" /> Liberado a carregar{' '}
                  {tons(p.liberadoACarregar)}
                </span>
                {p.aguardando > 0 && (
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm bg-stone-200" /> Aguardando liberação{' '}
                    {tons(p.aguardando)}
                  </span>
                )}
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
                {[
                  ['Total', tons(p.total)],
                  ['Liberado', tons(Math.min(carga.liberado, p.total))],
                  ['Carregado', tons(p.carregado)],
                  ['Falta', tons(p.falta)],
                  ['Frete carregado', brl(p.freteCarregado)],
                ].map(([rotuloNum, valor]) => (
                  <div key={rotuloNum} className="rounded-xl bg-stone-50 px-3 py-2">
                    <p className="text-[11px] font-bold uppercase text-stone-500">{rotuloNum}</p>
                    <p className="font-black tabular-nums">{valor}</p>
                  </div>
                ))}
              </div>

              {carga.viagens.length > 0 && (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-stone-50 text-left text-[11px] uppercase text-stone-500">
                        <th className="px-2 py-2">Viagem</th>
                        <th className="px-2 py-2">Agendada</th>
                        <th className="px-2 py-2">Concluída</th>
                        <th className="px-2 py-2">Placa</th>
                        <th className="px-2 py-2">Motorista</th>
                        <th className="px-2 py-2 text-right">Toneladas</th>
                        <th className="px-2 py-2">Situação</th>
                      </tr>
                    </thead>
                    <tbody>
                      {carga.viagens.map((viagem, index) => {
                        const [rotuloViagem, corViagem] = STATUS_VIAGEM[viagem.status] ?? [
                          viagem.status,
                          'bg-stone-100 text-stone-700',
                        ];
                        return (
                          <tr key={viagem.id} className="border-t border-stone-100">
                            <td className="px-2 py-2 font-bold">{index + 1}</td>
                            <td className="px-2 py-2">{dataHora(viagem.dataAgendamento)}</td>
                            <td className="px-2 py-2">{dataHora(viagem.dataConclusao)}</td>
                            <td className="px-2 py-2 font-mono text-xs">
                              {[viagem.placa, viagem.placaCarreta].filter(Boolean).join(' / ') ||
                                '—'}
                            </td>
                            <td className="px-2 py-2">{viagem.motorista || '—'}</td>
                            <td className="px-2 py-2 text-right tabular-nums">
                              {tons(viagem.quantidadeCarregada || viagem.quantidadeAgendada)}
                            </td>
                            <td className="px-2 py-2">
                              <span
                                className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${corViagem}`}
                              >
                                {rotuloViagem}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </article>
          );
        })
      )}
    </div>
  );
}
