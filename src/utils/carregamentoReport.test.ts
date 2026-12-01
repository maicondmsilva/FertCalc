import { describe, expect, it } from 'vitest';
import type { Carregamento } from '../types/carregamento';
import {
  CARREGAMENTO_COLUNAS,
  buscarCarregamentos,
  carregamentosComFretePago,
  destinoDaCarga,
  documentoCarregamentos,
  documentoCotacoes,
  documentoFretesPagos,
  documentoTransportadoras,
  formatarHoras,
  groupCarregamentos,
  horasDeResposta,
  linhaCarregamento,
  resumoPorTransportadora,
  summarizeCarregamentos,
  type CotacaoRelatorio,
} from './carregamentoReport';
import { freteAPagar, fretePago, fretePrevisto } from './freteCarregamento';
import { criarRelatorioPdf, formatarCelula, gerarRelatorioExcel } from './relatorioDocumento';

const carga = (overrides: Partial<Carregamento>): Carregamento => ({
  id: 'c1',
  numero_carregamento: 'CAR-2026-0001',
  tipo_frete: 'CIF',
  status: 'carregado',
  quantidade_total: 30,
  quantidade_liberada: 30,
  quantidade_carregada: 30,
  valor_frete_unitario: 100,
  valor_frete: 3000,
  data_real_carregamento: '2026-11-10',
  criado_em: '2026-11-08T12:00:00Z',
  atualizado_em: '2026-11-10T12:00:00Z',
  transportadora_id: 't1',
  transportadora: { id: 't1', nome: 'TransAgro', ativo: true },
  filial: { id: 'f1', nome: 'Uberaba', codigo: 'UBA', ativo: true },
  pedido_venda_numero: '3381',
  pedido_cliente_nome: 'Agro Silva',
  cliente_ie: '001.234.567',
  fazenda: 'Fazenda Boa Vista',
  cidade_destino: 'Araxá',
  uf_destino: 'MG',
  ...overrides,
});

const items = [
  carga({}),
  carga({
    id: 'c2',
    numero_carregamento: 'CAR-2026-0002',
    status: 'em_carregamento',
    quantidade_total: 20,
    quantidade_carregada: 10,
    valor_frete_unitario: 120,
    transportadora_id: 't2',
    transportadora: { id: 't2', nome: 'Via Minas', ativo: true },
    data_real_carregamento: '2026-12-02',
  }),
  carga({
    id: 'c3',
    tipo_frete: 'FOB',
    transportadora_id: undefined,
    transportadora: undefined,
    status: 'aguardando_liberacao',
    quantidade_liberada: 0,
    quantidade_carregada: 0,
    valor_frete_unitario: undefined,
    data_real_carregamento: undefined,
  }),
];

describe('frete por tonelada', () => {
  it('separa R$/t, total previsto, pago e a pagar', () => {
    const item = items[1];
    expect(fretePrevisto(item)).toBe(2400);
    expect(fretePago(item)).toBe(1200);
    expect(freteAPagar(item)).toBe(1200);
    expect(freteAPagar(items[0])).toBe(0);
  });

  it('resumo soma o frete pago, não o R$/t', () => {
    const resumo = summarizeCarregamentos(items);
    expect(resumo.registros).toBe(3);
    expect(resumo.carregado).toBe(40);
    expect(resumo.fretePago).toBe(3000 + 1200);
    expect(resumo.freteMedio).toBeCloseTo(4200 / 40);
    expect(resumo.aPagar).toBe(1200);
  });
});

describe('relatório de carregamentos', () => {
  it('traz pedido, cliente, IE e destino em cada linha', () => {
    const linha = linhaCarregamento(items[0]);
    expect(linha).toHaveLength(CARREGAMENTO_COLUNAS.length);
    expect(linha).toEqual(
      expect.arrayContaining(['3381', 'Agro Silva', '001.234.567', 'Fazenda Boa Vista — Araxá/MG'])
    );
    expect(linha[12]).toBe(100);
    expect(linha[13]).toBe(3000);
  });

  it('agrupa por transportadora (FOB separado)', () => {
    const labels = groupCarregamentos(items, 'transportadora').map((g) => g.label);
    expect(labels).toEqual(['TransAgro', 'Via Minas', 'FOB (cliente retira)']);
  });

  it('busca por IE e cidade sem acento', () => {
    expect(buscarCarregamentos(items, '001.234').length).toBe(3);
    expect(buscarCarregamentos(items, 'araxa').length).toBe(3);
    expect(buscarCarregamentos(items, '0002').map((i) => i.id)).toEqual(['c2']);
  });

  it('documento tem total no último grupo', () => {
    const doc = documentoCarregamentos(items, 'transportadora', 'Nenhum filtro');
    expect(doc.secoes).toHaveLength(3);
    expect(doc.secoes[2].total?.[13]).toBe(4200);
    expect(doc.indicadores.find((i) => i.rotulo === 'Frete pago')?.valor).toContain('4.200,00');
  });

  it('destino junta fazenda, endereço e cidade', () => {
    expect(destinoDaCarga(carga({ endereco_entrega: 'MG-190 km 32' }))).toBe(
      'Fazenda Boa Vista — MG-190 km 32 — Araxá/MG'
    );
  });
});

const cotacao = (over: Partial<CotacaoRelatorio>): CotacaoRelatorio => ({
  id: 'q1',
  carregamento_id: 'c1',
  transportadora_id: 't1',
  transportadora: { id: 't1', nome: 'TransAgro', ativo: true },
  valor_cotado: 100,
  status: 'aprovada',
  respondido_por: 'u',
  criado_em: '2026-11-01T10:00:00Z',
  atualizado_em: '2026-11-01T13:00:00Z',
  carregamento: items[0],
  ...over,
});

describe('controle de transportadoras', () => {
  const cotacoes = [
    cotacao({}),
    cotacao({ id: 'q2', status: 'pendente', respondido_por: undefined, valor_cotado: undefined }),
    cotacao({
      id: 'q3',
      transportadora_id: 't2',
      transportadora: { id: 't2', nome: 'Via Minas', ativo: true },
      status: 'respondida',
      valor_cotado: 120,
      atualizado_em: '2026-11-02T10:00:00Z',
    }),
  ];

  it('resume carregamentos, frete pago e cotações por transportadora', () => {
    const linhas = resumoPorTransportadora(items, cotacoes);
    expect(linhas.map((l) => l.nome)).toEqual(['TransAgro', 'Via Minas']);
    const trans = linhas[0];
    expect(trans.toneladas).toBe(30);
    expect(trans.fretePago).toBe(3000);
    expect(trans.participacao).toBeCloseTo(75);
    expect(trans.cotacoesPedidas).toBe(2);
    expect(trans.cotacoesRespondidas).toBe(1);
    expect(trans.aprovadas).toBe(1);
    expect(trans.respostaMediaHoras).toBe(3);
    expect(linhas[1].respostaMediaHoras).toBe(24);
  });

  it('formata tempo de resposta', () => {
    expect(formatarHoras(0.5)).toBe('30 min');
    expect(formatarHoras(5)).toBe('5 h');
    expect(formatarHoras(36)).toBe('1,5 dia(s)');
    expect(horasDeResposta(cotacoes[1])).toBeNull();
  });

  it('gera documento de transportadoras e de cotações', () => {
    const doc = documentoTransportadoras(items, cotacoes, 'f');
    expect(doc.secoes[0].linhas).toHaveLength(2);
    expect(doc.secoes[0].total?.[4]).toBe(4200);
    const cot = documentoCotacoes(cotacoes, 'f');
    expect(cot.secoes[0].linhas[0]).toEqual(
      expect.arrayContaining(['CAR-2026-0001', '3381', 'Agro Silva', '001.234.567', 3000])
    );
  });
});

describe('extrato de fretes pagos', () => {
  it('só entra carga com frete pago, separada por mês', () => {
    expect(carregamentosComFretePago(items).map((i) => i.id)).toEqual(['c1', 'c2']);
    const doc = documentoFretesPagos(items, 'f');
    expect(doc.secoes.map((s) => s.titulo)).toEqual([
      'Novembro de 2026',
      'Dezembro de 2026',
      'Resumo por transportadora',
    ]);
    expect(doc.secoes[2].total?.[4]).toBe(4200);
  });
});

describe('documento com a marca da empresa', () => {
  const doc = documentoCarregamentos(items, 'nenhum', 'Nenhum filtro');

  it('formata células por tipo', () => {
    expect(formatarCelula(1234.5, 'moeda')).toMatch(/R\$\s*1\.234,50/);
    expect(formatarCelula(12.5, 'toneladas')).toBe('12,5 t');
    expect(formatarCelula(null, 'moeda')).toBe('—');
  });

  it('gera o PDF', () => {
    const pdf = criarRelatorioPdf(doc, {
      companyName: 'Minha Empresa',
      companyLogo: '',
      showCompanyName: true,
    });
    expect(pdf.getNumberOfPages()).toBeGreaterThan(0);
  });

  it('gera o Excel com números', async () => {
    const buffer = await gerarRelatorioExcel(doc, {
      companyName: 'Minha Empresa',
      companyLogo: '',
      showCompanyName: true,
    });
    const { default: ExcelJS } = await import('exceljs');
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(buffer);
    const sheet = book.getWorksheet('Relatório')!;
    const valores: unknown[] = [];
    sheet.eachRow((row) => row.eachCell((cell) => valores.push(cell.value)));
    expect(valores).toContain('Minha Empresa');
    expect(valores).toContain('Agro Silva');
    expect(valores).toContain(3000);
  });
});
