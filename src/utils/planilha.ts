/**
 * Planilhas Excel (.xlsx) com o exceljs — substitui o pacote xlsx (SheetJS),
 * que tem falhas de segurança sem correção publicada no npm.
 */

export type CelulaPlanilha = string | number | boolean | Date | null | undefined;

export interface AbaPlanilha {
  nome: string;
  /** Linhas prontas (a primeira pode ser o cabeçalho). */
  linhas?: CelulaPlanilha[][];
  /** Ou objetos: as chaves viram o cabeçalho, na ordem em que aparecem. */
  objetos?: Array<Record<string, unknown>>;
  /** Largura de cada coluna, em caracteres. */
  larguras?: number[];
  /** Linhas (1 = primeira) mescladas da coluna A até a última coluna usada. */
  mesclarLinhas?: number[];
  /** Filtro automático: linha do cabeçalho (1 = primeira). */
  filtroNaLinha?: number;
  /** Cabeçalho em negrito: número da linha (1 = primeira). */
  cabecalhoNaLinha?: number;
}

const nomeAba = (nome: string) => nome.replace(/[\\/*?:[\]]/g, '-').slice(0, 31) || 'Planilha';

const valorCelula = (valor: unknown): CelulaPlanilha => {
  if (valor === null || valor === undefined) return null;
  if (typeof valor === 'string' || typeof valor === 'number' || typeof valor === 'boolean')
    return valor;
  if (valor instanceof Date) return valor;
  return String(valor);
};

/** Converte objetos em linhas (cabeçalho = união das chaves, na ordem de aparição). */
export function objetosParaLinhas(objetos: Array<Record<string, unknown>>): CelulaPlanilha[][] {
  const colunas: string[] = [];
  objetos.forEach((objeto) =>
    Object.keys(objeto).forEach((chave) => {
      if (!colunas.includes(chave)) colunas.push(chave);
    })
  );
  return [colunas, ...objetos.map((objeto) => colunas.map((chave) => valorCelula(objeto[chave])))];
}

/** Monta o arquivo .xlsx. */
export async function gerarPlanilha(abas: AbaPlanilha[]): Promise<ArrayBuffer> {
  const { default: ExcelJS } = await import('exceljs');
  const book = new ExcelJS.Workbook();
  abas.forEach((aba) => {
    const sheet = book.addWorksheet(nomeAba(aba.nome));
    const linhas = aba.linhas ?? objetosParaLinhas(aba.objetos ?? []);
    const cabecalho = aba.cabecalhoNaLinha ?? (aba.objetos ? 1 : undefined);
    linhas.forEach((linha) => sheet.addRow(linha.map(valorCelula)));
    const totalColunas = Math.max(1, ...linhas.map((linha) => linha.length));
    if (aba.larguras) {
      aba.larguras.forEach((largura, index) => {
        sheet.getColumn(index + 1).width = largura;
      });
    } else {
      for (let coluna = 1; coluna <= totalColunas; coluna += 1) {
        const maior = Math.max(
          10,
          ...linhas.map((linha) => String(linha[coluna - 1] ?? '').length + 2)
        );
        sheet.getColumn(coluna).width = Math.min(maior, 50);
      }
    }
    aba.mesclarLinhas?.forEach((linha) => {
      if (totalColunas > 1) sheet.mergeCells(linha, 1, linha, totalColunas);
    });
    if (cabecalho) sheet.getRow(cabecalho).font = { bold: true };
    if (aba.filtroNaLinha && linhas.length >= aba.filtroNaLinha) {
      sheet.autoFilter = {
        from: { row: aba.filtroNaLinha, column: 1 },
        to: { row: linhas.length, column: totalColunas },
      };
    }
  });
  return book.xlsx.writeBuffer() as Promise<ArrayBuffer>;
}

/** Gera e baixa o arquivo .xlsx. */
export async function baixarPlanilha(abas: AbaPlanilha[], nomeArquivo: string): Promise<void> {
  const buffer = await gerarPlanilha(abas);
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = nomeArquivo.endsWith('.xlsx') ? nomeArquivo : `${nomeArquivo}.xlsx`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const textoCelula = (valor: unknown): unknown => {
  if (valor && typeof valor === 'object') {
    const v = valor as { text?: string; result?: unknown; richText?: Array<{ text: string }> };
    if (v.richText) return v.richText.map((parte) => parte.text).join('');
    if ('result' in v) return v.result;
    if (typeof v.text === 'string') return v.text;
  }
  return valor;
};

/** Lê a primeira aba de um .xlsx como objetos (cabeçalho = primeira linha). */
export async function lerPlanilha(dados: ArrayBuffer): Promise<Array<Record<string, unknown>>> {
  const { default: ExcelJS } = await import('exceljs');
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(dados);
  const sheet = book.worksheets[0];
  if (!sheet) return [];
  const cabecalho: string[] = [];
  sheet.getRow(1).eachCell({ includeEmpty: true }, (cell, coluna) => {
    cabecalho[coluna - 1] = String(textoCelula(cell.value) ?? '').trim();
  });
  const resultado: Array<Record<string, unknown>> = [];
  sheet.eachRow((row, numero) => {
    if (numero === 1) return;
    const objeto: Record<string, unknown> = {};
    let temValor = false;
    cabecalho.forEach((chave, index) => {
      if (!chave) return;
      const valor = textoCelula(row.getCell(index + 1).value);
      if (valor !== null && valor !== undefined && valor !== '') {
        objeto[chave] = valor;
        temValor = true;
      }
    });
    if (temValor) resultado.push(objeto);
  });
  return resultado;
}
