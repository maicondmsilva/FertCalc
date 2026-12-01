import { describe, expect, it } from 'vitest';
import { gerarPlanilha, lerPlanilha, objetosParaLinhas } from './planilha';

describe('planilha (exceljs)', () => {
  it('converte objetos em linhas com o cabeçalho de todas as chaves', () => {
    expect(objetosParaLinhas([{ a: 1 }, { b: 'x', a: 2 }])).toEqual([
      ['a', 'b'],
      [1, null],
      [2, 'x'],
    ]);
  });

  it('gera e lê de volta a mesma planilha (modelo de importação)', async () => {
    const buffer = await gerarPlanilha([
      {
        nome: 'Clientes',
        objetos: [
          { Nome: 'Agro Silva', Documento: '12.345.678/0001-90', Toneladas: 38.5 },
          { Nome: 'J. Mendes', Documento: '123.456.789-00' },
        ],
      },
    ]);
    expect(await lerPlanilha(buffer)).toEqual([
      { Nome: 'Agro Silva', Documento: '12.345.678/0001-90', Toneladas: 38.5 },
      { Nome: 'J. Mendes', Documento: '123.456.789-00' },
    ]);
  });

  it('aceita título mesclado, larguras e filtro', async () => {
    const buffer = await gerarPlanilha([
      {
        nome: 'Preços: [teste]',
        linhas: [['Relatório'], [], ['Código', 'Produto'], ['01', 'NPK 04-14-08']],
        larguras: [10, 30],
        mesclarLinhas: [1],
        cabecalhoNaLinha: 3,
        filtroNaLinha: 3,
      },
    ]);
    const { default: ExcelJS } = await import('exceljs');
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(buffer);
    const sheet = book.worksheets[0];
    expect(sheet.name).toBe('Preços- -teste-');
    expect(sheet.getCell('B4').value).toBe('NPK 04-14-08');
    expect(sheet.getColumn(2).width).toBe(30);
  });
});
