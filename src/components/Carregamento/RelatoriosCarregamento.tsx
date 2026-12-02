import React, { useMemo, useState } from 'react';
import { BarChart3, ChevronDown, FileSpreadsheet, FileText, RefreshCw, Search } from 'lucide-react';
import type {
  Carregamento,
  Filial,
  FiltrosRelatorioCarregamento,
  StatusCarregamento,
  Transportadora,
} from '../../types/carregamento';
import {
  getCarregamentosRelatorio,
  getCotacoesFreteRelatorio,
  type CotacaoFreteRelatorio,
} from '../../services/carregamentoService';
import { getAppSettings } from '../../services/db';
import { useToast } from '../Toast';
import type { Region } from '../../types';
import RegionFilterSelect from '../regions/RegionFilterSelect';
import {
  CARREGAMENTO_GROUP_LABEL,
  CARREGAMENTO_STATUS_LABEL,
  buscarCarregamentos,
  clienteDaCarga,
  destinoDaCarga,
  documentoCarregamentos,
  documentoCotacoes,
  documentoFretesPagos,
  documentoTransportadoras,
  resumoPorTransportadora,
  type CarregamentoGroupBy,
} from '../../utils/carregamentoReport';
import {
  baixarRelatorioExcel,
  criarRelatorioPdf,
  formatarCelula,
  type RelatorioDocumento,
} from '../../utils/relatorioDocumento';
import { saveOrSharePdf } from '../../utils/pdfDelivery';

type Aba = 'carregamentos' | 'transportadoras' | 'fretes' | 'cotacoes';
type DataBase = NonNullable<FiltrosRelatorioCarregamento['data_base']>;

const ABAS: Array<{ id: Aba; label: string; arquivo: string }> = [
  { id: 'carregamentos', label: 'Carregamentos', arquivo: 'relatorio-carregamentos' },
  { id: 'transportadoras', label: 'Transportadoras', arquivo: 'controle-transportadoras' },
  { id: 'fretes', label: 'Fretes pagos', arquivo: 'extrato-fretes-pagos' },
  { id: 'cotacoes', label: 'Cotações de frete', arquivo: 'cotacoes-de-frete' },
];

const BASE_LABEL: Record<DataBase, string> = {
  criado: 'data de criação',
  prevista: 'data prevista',
  carregada: 'data carregada',
};

const iso = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/** Períodos rápidos (início e fim, inclusive). */
export function periodoAtalho(atalho: string, hoje = new Date()): [string, string] {
  const y = hoje.getFullYear();
  const m = hoje.getMonth();
  switch (atalho) {
    case 'mes_passado':
      return [iso(new Date(y, m - 1, 1)), iso(new Date(y, m, 0))];
    case '90_dias':
      return [iso(new Date(y, m, hoje.getDate() - 89)), iso(hoje)];
    case 'ano':
      return [iso(new Date(y, 0, 1)), iso(hoje)];
    default:
      return [iso(new Date(y, m, 1)), iso(hoje)];
  }
}

const ATALHOS: Array<[string, string]> = [
  ['mes', 'Este mês'],
  ['mes_passado', 'Mês passado'],
  ['90_dias', 'Últimos 90 dias'],
  ['ano', 'Este ano'],
];

const inputClass =
  'mt-1 w-full min-w-0 rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-normal text-stone-800 outline-none focus:ring-2 focus:ring-amber-500';
const labelClass = 'block text-[11px] font-bold uppercase tracking-wide text-stone-500';

export function RelatoriosCarregamento({
  filiais,
  transportadoras,
  regioes = [],
}: {
  filiais: Filial[];
  transportadoras: Transportadora[];
  regioes?: Region[];
}) {
  const { showError, showSuccess } = useToast();
  const [aba, setAba] = useState<Aba>('carregamentos');
  const [inicioPadrao, fimPadrao] = periodoAtalho('mes');
  const [inicio, setInicio] = useState(inicioPadrao);
  const [fim, setFim] = useState(fimPadrao);
  const [atalho, setAtalho] = useState('mes');
  const [base, setBase] = useState<DataBase>('criado');
  const [transportadoraIds, setTransportadoraIds] = useState<string[]>([]);
  const [filialId, setFilialId] = useState('');
  const [regiao, setRegiao] = useState('');
  const [tipoFrete, setTipoFrete] = useState<'' | 'CIF' | 'FOB'>('');
  const [status, setStatus] = useState<StatusCarregamento | ''>('');
  const [busca, setBusca] = useState('');
  const [groupBy, setGroupBy] = useState<CarregamentoGroupBy>('transportadora');
  const [carregamentos, setCarregamentos] = useState<Carregamento[]>([]);
  const [cotacoes, setCotacoes] = useState<CotacaoFreteRelatorio[]>([]);
  const [loading, setLoading] = useState(false);
  const [gerado, setGerado] = useState<Aba | null>(null);
  const [exportando, setExportando] = useState<'pdf' | 'excel' | null>(null);

  // Fretes pagos contam pela data em que a carga saiu; cotações, pela data do pedido.
  const baseEfetiva: DataBase = aba === 'fretes' ? 'carregada' : base;
  const nomeRegiao = (id?: string | null) => regioes.find((r) => r.id === id)?.name;

  const filtros = (alvo: Aba, ids = transportadoraIds): FiltrosRelatorioCarregamento => ({
    data_inicio: inicio || undefined,
    data_fim: fim || undefined,
    data_base: alvo === 'fretes' ? 'carregada' : base,
    transportadora_ids: ids.length ? ids : undefined,
    filial_id: filialId || undefined,
    region_id: regiao || undefined,
    tipo_frete: alvo === 'cotacoes' ? '' : tipoFrete,
    status: alvo === 'carregamentos' ? status : '',
  });

  const gerar = async (alvo: Aba = aba, ids = transportadoraIds) => {
    setLoading(true);
    try {
      const f = filtros(alvo, ids);
      const [cargas, cots] = await Promise.all([
        alvo === 'cotacoes' ? Promise.resolve([]) : getCarregamentosRelatorio(f),
        alvo === 'transportadoras' || alvo === 'cotacoes'
          ? getCotacoesFreteRelatorio(f)
          : Promise.resolve([]),
      ]);
      setCarregamentos(cargas.map((c) => ({ ...c, regiao_nome: nomeRegiao(c.region_id) })));
      setCotacoes(cots);
      setGerado(alvo);
    } catch {
      showError('Não foi possível carregar o relatório.');
    } finally {
      setLoading(false);
    }
  };

  const trocarAba = (nova: Aba) => {
    setAba(nova);
    if (gerado) void gerar(nova);
  };

  const textoFiltros = () =>
    [
      inicio || fim
        ? `${aba === 'cotacoes' ? 'Cotações pedidas' : `Período (${BASE_LABEL[baseEfetiva]})`}: ${inicio ? inicio.split('-').reverse().join('/') : '…'} a ${fim ? fim.split('-').reverse().join('/') : '…'}`
        : '',
      transportadoraIds.length
        ? `Transportadoras: ${transportadoraIds
            .map((id) => transportadoras.find((t) => t.id === id)?.nome)
            .filter(Boolean)
            .join(', ')}`
        : '',
      filialId ? `Filial: ${filiais.find((f) => f.id === filialId)?.nome ?? ''}` : '',
      regiao ? `Região: ${regiao === 'none' ? 'Sem região' : (nomeRegiao(regiao) ?? '')}` : '',
      tipoFrete && aba !== 'cotacoes' ? `Frete: ${tipoFrete}` : '',
      status && aba === 'carregamentos' ? `Situação: ${CARREGAMENTO_STATUS_LABEL[status]}` : '',
      busca.trim() ? `Busca: "${busca.trim()}"` : '',
    ]
      .filter(Boolean)
      .join(' · ') || 'Nenhum filtro aplicado';

  const cargasFiltradas = useMemo(
    () => buscarCarregamentos(carregamentos, busca),
    [carregamentos, busca]
  );
  const cotacoesFiltradas = useMemo(() => {
    const termo = busca.trim().toLocaleLowerCase('pt-BR');
    if (!termo) return cotacoes;
    return cotacoes.filter((c) =>
      [
        c.carregamento?.numero_carregamento,
        c.carregamento?.pedido_venda_numero,
        c.carregamento ? clienteDaCarga(c.carregamento) : '',
        c.carregamento?.cliente_ie,
        c.carregamento ? destinoDaCarga(c.carregamento) : '',
        c.transportadora?.nome,
      ]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase('pt-BR')
        .includes(termo)
    );
  }, [cotacoes, busca]);

  const documento: RelatorioDocumento | null = useMemo(() => {
    if (gerado !== aba) return null;
    const f = textoFiltros();
    switch (aba) {
      case 'transportadoras':
        return documentoTransportadoras(cargasFiltradas, cotacoesFiltradas, f);
      case 'fretes':
        return documentoFretesPagos(cargasFiltradas, f);
      case 'cotacoes':
        return documentoCotacoes(cotacoesFiltradas, f);
      default:
        return documentoCarregamentos(cargasFiltradas, groupBy, f);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gerado, aba, cargasFiltradas, cotacoesFiltradas, groupBy]);

  const idsTransportadoras = useMemo(
    () =>
      aba === 'transportadoras'
        ? resumoPorTransportadora(cargasFiltradas, cotacoesFiltradas).map((l) => l.transportadoraId)
        : [],
    [aba, cargasFiltradas, cotacoesFiltradas]
  );

  const abrirExtrato = (id: string) => {
    setTransportadoraIds([id]);
    setAba('fretes');
    void gerar('fretes', [id]);
  };

  const arquivo = ABAS.find((a) => a.id === aba)!.arquivo;

  const exportarPdf = async () => {
    if (!documento) return;
    setExportando('pdf');
    try {
      const marca = await getAppSettings().catch(() => null);
      await saveOrSharePdf(criarRelatorioPdf(documento, marca), `${arquivo}.pdf`, documento.titulo);
      showSuccess('PDF gerado.');
    } catch {
      showError('Não foi possível gerar o PDF.');
    } finally {
      setExportando(null);
    }
  };

  const exportarExcel = async () => {
    if (!documento) return;
    setExportando('excel');
    try {
      const marca = await getAppSettings().catch(() => null);
      await baixarRelatorioExcel(documento, `${arquivo}.xlsx`, marca);
      showSuccess('Planilha gerada.');
    } catch {
      showError('Não foi possível gerar a planilha.');
    } finally {
      setExportando(null);
    }
  };

  const transportadorasAtivas = transportadoras.filter(
    (t) => t.ativo || transportadoraIds.includes(t.id)
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-stone-900">Relatórios de carregamento</h2>
          <p className="text-sm text-stone-500">
            Escolha o relatório, filtre e exporte em PDF ou Excel.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void exportarPdf()}
            disabled={!documento || exportando !== null}
            className="inline-flex items-center gap-2 rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm font-bold text-stone-700 hover:bg-stone-50 disabled:opacity-50"
          >
            <FileText className="h-4 w-4 text-red-600" />{' '}
            {exportando === 'pdf' ? 'Gerando…' : 'PDF'}
          </button>
          <button
            type="button"
            onClick={() => void exportarExcel()}
            disabled={!documento || exportando !== null}
            className="inline-flex items-center gap-2 rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm font-bold text-stone-700 hover:bg-stone-50 disabled:opacity-50"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-600" />{' '}
            {exportando === 'excel' ? 'Gerando…' : 'Excel'}
          </button>
        </div>
      </div>

      <div role="tablist" aria-label="Tipo de relatório" className="flex flex-wrap gap-2">
        {ABAS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={aba === item.id}
            onClick={() => trocarAba(item.id)}
            className={`rounded-full border px-4 py-2 text-sm font-bold transition-colors ${
              aba === item.id
                ? 'border-amber-600 bg-amber-600 text-white'
                : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <section
        className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm"
        aria-label="Filtros"
      >
        <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(100%,12.5rem),1fr))]">
          <div className="col-span-full sm:col-span-2">
            <span className={labelClass}>
              {aba === 'cotacoes' ? 'Cotações pedidas entre' : 'Período'}
            </span>
            <div className="mt-1 grid grid-cols-2 gap-2">
              <input
                type="date"
                aria-label="Início do período"
                value={inicio}
                onChange={(e) => {
                  setInicio(e.target.value);
                  setAtalho('');
                }}
                className={inputClass.replace('mt-1 ', '')}
              />
              <input
                type="date"
                aria-label="Fim do período"
                value={fim}
                onChange={(e) => {
                  setFim(e.target.value);
                  setAtalho('');
                }}
                className={inputClass.replace('mt-1 ', '')}
              />
            </div>
          </div>
          {aba !== 'cotacoes' && (
            <label className={labelClass}>
              Contar pela
              <select
                value={baseEfetiva}
                disabled={aba === 'fretes'}
                onChange={(e) => setBase(e.target.value as DataBase)}
                className={inputClass}
              >
                {(Object.keys(BASE_LABEL) as DataBase[]).map((key) => (
                  <option key={key} value={key}>
                    {BASE_LABEL[key]}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div>
            <span className={labelClass}>Transportadoras</span>
            <details className="relative mt-1">
              <summary className="flex cursor-pointer list-none items-center justify-between rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800">
                <span className="truncate">
                  {transportadoraIds.length === 0
                    ? `Todas (${transportadorasAtivas.length})`
                    : transportadoraIds.length === 1
                      ? transportadoras.find((t) => t.id === transportadoraIds[0])?.nome
                      : `${transportadoraIds.length} selecionadas`}
                </span>
                <ChevronDown className="h-4 w-4 flex-none text-stone-400" />
              </summary>
              <div className="absolute z-20 mt-1 max-h-64 w-full min-w-[14rem] overflow-auto rounded-xl border border-stone-200 bg-white p-2 shadow-xl">
                <button
                  type="button"
                  onClick={() => setTransportadoraIds([])}
                  className="w-full rounded-lg px-2 py-1.5 text-left text-xs font-bold text-amber-700 hover:bg-amber-50"
                >
                  Todas
                </button>
                {transportadorasAtivas.map((t) => (
                  <label
                    key={t.id}
                    className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-stone-50"
                  >
                    <input
                      type="checkbox"
                      checked={transportadoraIds.includes(t.id)}
                      onChange={(e) =>
                        setTransportadoraIds((atual) =>
                          e.target.checked ? [...atual, t.id] : atual.filter((id) => id !== t.id)
                        )
                      }
                    />
                    {t.nome}
                  </label>
                ))}
              </div>
            </details>
          </div>
          <label className={labelClass}>
            Filial / origem
            <select
              value={filialId}
              onChange={(e) => setFilialId(e.target.value)}
              className={inputClass}
            >
              <option value="">Todas</option>
              {filiais.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.nome}
                </option>
              ))}
            </select>
          </label>
          {regioes.length > 0 && (
            <div>
              <span className={labelClass}>Região</span>
              <div className="mt-1">
                <RegionFilterSelect
                  regions={regioes}
                  value={regiao}
                  onChange={setRegiao}
                  className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800 outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
            </div>
          )}
          {aba !== 'cotacoes' && (
            <label className={labelClass}>
              Tipo de frete
              <select
                value={tipoFrete}
                onChange={(e) => setTipoFrete(e.target.value as '' | 'CIF' | 'FOB')}
                className={inputClass}
              >
                <option value="">CIF e FOB</option>
                <option value="CIF">CIF</option>
                <option value="FOB">FOB</option>
              </select>
            </label>
          )}
          {aba === 'carregamentos' && (
            <>
              <label className={labelClass}>
                Situação
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as StatusCarregamento | '')}
                  className={inputClass}
                >
                  <option value="">Todas</option>
                  {(Object.keys(CARREGAMENTO_STATUS_LABEL) as StatusCarregamento[]).map((key) => (
                    <option key={key} value={key}>
                      {CARREGAMENTO_STATUS_LABEL[key]}
                    </option>
                  ))}
                </select>
              </label>
              <label className={labelClass}>
                Agrupar
                <select
                  value={groupBy}
                  onChange={(e) => setGroupBy(e.target.value as CarregamentoGroupBy)}
                  className={inputClass}
                >
                  {(Object.keys(CARREGAMENTO_GROUP_LABEL) as CarregamentoGroupBy[])
                    .filter((key) => key !== 'regiao' || regioes.length > 0)
                    .map((key) => (
                      <option key={key} value={key}>
                        {CARREGAMENTO_GROUP_LABEL[key]}
                      </option>
                    ))}
                </select>
              </label>
            </>
          )}
          <label className={`${labelClass} col-span-full sm:col-span-2`}>
            Buscar
            <span className="relative block">
              <Search className="pointer-events-none absolute left-3 top-1/2 mt-0.5 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="nº da carga, pedido, cliente, IE, cidade…"
                className={`${inputClass} pl-9`}
              />
            </span>
          </label>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className={labelClass}>Atalhos</span>
          {ATALHOS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                const [de, ate] = periodoAtalho(id);
                setInicio(de);
                setFim(ate);
                setAtalho(id);
              }}
              className={`rounded-full border px-3 py-1 text-xs font-bold ${
                atalho === id
                  ? 'border-stone-900 bg-stone-900 text-white'
                  : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
              }`}
            >
              {label}
            </button>
          ))}
          {aba === 'fretes' && (
            <span className="text-xs text-stone-500">Fretes pagos contam pela data carregada.</span>
          )}
          <span className="flex-1" />
          <button
            type="button"
            onClick={() => void gerar()}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg bg-amber-600 px-4 py-2 text-sm font-bold text-white hover:bg-amber-700 disabled:opacity-60"
          >
            {loading ? (
              <RefreshCw className="h-4 w-4 animate-spin" />
            ) : (
              <BarChart3 className="h-4 w-4" />
            )}
            Gerar relatório
          </button>
        </div>
      </section>

      {!documento ? (
        <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-10 text-center text-sm text-stone-500">
          {loading ? 'Carregando…' : 'Escolha os filtros e clique em Gerar relatório.'}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            {documento.indicadores.map((item) => (
              <div
                key={item.rotulo}
                className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm"
              >
                <p className="text-xs font-bold text-stone-500">{item.rotulo}</p>
                <p className="mt-1 text-xl font-black tabular-nums text-stone-900">{item.valor}</p>
              </div>
            ))}
          </div>
          {documento.secoes.length === 0 || documento.secoes.every((s) => s.linhas.length === 0) ? (
            <div className="rounded-2xl border border-stone-200 bg-white p-10 text-center text-sm text-stone-500">
              Nada encontrado com esses filtros.
            </div>
          ) : (
            documento.secoes.map((secao, indice) => (
              <section
                key={`${secao.titulo ?? 'tabela'}-${indice}`}
                className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm"
              >
                {secao.titulo && (
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-emerald-900 px-4 py-2.5 text-sm text-white">
                    <h3 className="font-bold">{secao.titulo}</h3>
                    {secao.resumo && (
                      <span className="text-xs text-emerald-100">{secao.resumo}</span>
                    )}
                  </div>
                )}
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-stone-50 text-left text-[11px] uppercase tracking-wide text-stone-500">
                        {secao.colunas.map((coluna) => (
                          <th
                            key={coluna.titulo}
                            className={`whitespace-nowrap px-3 py-2 font-bold ${
                              coluna.tipo && coluna.tipo !== 'texto' && coluna.tipo !== 'data'
                                ? 'text-right'
                                : ''
                            }`}
                          >
                            {coluna.titulo}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {secao.linhas.map((linha, i) => {
                        const idTransp =
                          aba === 'transportadoras' ? idsTransportadoras[i] : undefined;
                        return (
                          <tr
                            key={i}
                            onClick={idTransp ? () => abrirExtrato(idTransp) : undefined}
                            title={
                              idTransp
                                ? 'Abrir o extrato de fretes desta transportadora'
                                : undefined
                            }
                            className={`border-t border-stone-100 ${idTransp ? 'cursor-pointer hover:bg-amber-50' : ''}`}
                          >
                            {linha.map((valor, j) => {
                              const tipo = secao.colunas[j]?.tipo;
                              const direita = tipo && tipo !== 'texto' && tipo !== 'data';
                              return (
                                <td
                                  key={j}
                                  className={`px-3 py-2 ${direita ? 'whitespace-nowrap text-right tabular-nums' : ''} ${j === 0 ? 'font-bold text-stone-900' : 'text-stone-700'}`}
                                >
                                  {formatarCelula(valor, tipo)}
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                    {secao.total && (
                      <tfoot>
                        <tr className="border-t-2 border-stone-200 bg-emerald-50 font-black text-stone-900">
                          {secao.total.map((valor, j) => {
                            const tipo = secao.colunas[j]?.tipo;
                            const direita = tipo && tipo !== 'texto' && tipo !== 'data';
                            return (
                              <td
                                key={j}
                                className={`px-3 py-2 ${direita ? 'whitespace-nowrap text-right tabular-nums' : ''}`}
                              >
                                {valor === '' || valor === null || valor === undefined
                                  ? ''
                                  : formatarCelula(valor, tipo)}
                              </td>
                            );
                          })}
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </section>
            ))
          )}
          {aba === 'transportadoras' && idsTransportadoras.length > 0 && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-stone-700">
              Clique numa transportadora para abrir o extrato de fretes pagos dela.
            </p>
          )}
        </>
      )}
    </div>
  );
}
