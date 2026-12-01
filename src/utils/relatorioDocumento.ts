import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { AppSettings } from '../types';
import { drawCompanyLogo } from './pdfBranding';
import { getCompanyDisplayName } from './companyBranding';
import { tamanhoLogoExcel } from './propostaDocumento';

/**
 * Documento de relatório com a marca da empresa (logo e nome conforme
 * Configurações › Personalização). O mesmo conteúdo gera o PDF e o Excel, para
 * os dois saírem sempre iguais.
 */

export type TipoColuna = 'texto' | 'numero' | 'toneladas' | 'moeda' | 'percentual' | 'data';
export type Celula = string | number | null | undefined;

export interface RelatorioColuna {
  titulo: string;
  tipo?: TipoColuna;
  /** Largura no Excel (caracteres). */
  largura?: number;
}

export interface RelatorioSecao {
  titulo?: string;
  resumo?: string;
  colunas: RelatorioColuna[];
  linhas: Celula[][];
  total?: Celula[];
}

export interface RelatorioDocumento {
  titulo: string;
  subtitulo?: string;
  filtros: string;
  indicadores: Array<{ rotulo: string; valor: string }>;
  secoes: RelatorioSecao[];
}

export type MarcaEmpresa = Pick<AppSettings, 'companyName' | 'companyLogo' | 'showCompanyName'>;

const VERDE: [number, number, number] = [16, 94, 58];
const ARGB_VERDE = 'FF105E3A';

const brl = (value: number) =>
  value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2 });

/** Texto da célula no PDF conforme o tipo da coluna. */
export function formatarCelula(valor: Celula, tipo: TipoColuna = 'texto'): string {
  if (valor === null || valor === undefined || valor === '') return '—';
  if (typeof valor === 'string') return valor;
  switch (tipo) {
    case 'moeda':
      return brl(valor);
    case 'toneladas':
      return `${valor.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 3 })} t`;
    case 'percentual':
      return `${valor.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
    default:
      return valor.toLocaleString('pt-BR', { maximumFractionDigits: 3 });
  }
}

const alinhaDireita = (tipo?: TipoColuna) =>
  tipo === 'numero' || tipo === 'toneladas' || tipo === 'moeda' || tipo === 'percentual';

/** PDF paisagem com cabeçalho da empresa, indicadores, seções e rodapé paginado. */
export function criarRelatorioPdf(
  documento: RelatorioDocumento,
  marca?: MarcaEmpresa | null,
  agora: Date = new Date()
): jsPDF {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const largura = doc.internal.pageSize.getWidth();
  const altura = doc.internal.pageSize.getHeight();
  const margem = 12;
  const nomeEmpresa = getCompanyDisplayName(marca ?? undefined);

  // Cabeçalho: logo e nome à esquerda, título à direita.
  const larguraLogo = drawCompanyLogo(doc, marca, { x: margem, y: 8, maxWidth: 42, maxHeight: 16 });
  if (nomeEmpresa || !larguraLogo) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(...VERDE);
    doc.text(nomeEmpresa || 'FertCalc', margem + (larguraLogo ? larguraLogo + 4 : 0), 17.5);
  }
  doc.setTextColor(28, 25, 23);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(documento.titulo, largura - margem, 13.5, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 100, 100);
  if (documento.subtitulo) doc.text(documento.subtitulo, largura - margem, 19, { align: 'right' });
  doc.text(`Emitido em ${agora.toLocaleString('pt-BR')}`, largura - margem, 23.5, {
    align: 'right',
  });
  doc.setDrawColor(...VERDE);
  doc.setLineWidth(0.6);
  doc.line(margem, 27, largura - margem, 27);
  doc.setFontSize(8);
  doc.setTextColor(90, 90, 90);
  const linhasFiltro = doc.splitTextToSize(`Filtros: ${documento.filtros}`, largura - margem * 2);
  doc.text(linhasFiltro.slice(0, 2), margem, 32);
  let cursor = 32 + Math.min(linhasFiltro.length, 2) * 4;

  // Indicadores.
  if (documento.indicadores.length > 0) {
    const caixas = documento.indicadores.slice(0, 6);
    const larguraCaixa = (largura - margem * 2 - (caixas.length - 1) * 3) / caixas.length;
    caixas.forEach(({ rotulo, valor }, index) => {
      const x = margem + index * (larguraCaixa + 3);
      doc.setFillColor(240, 247, 243);
      doc.roundedRect(x, cursor, larguraCaixa, 14, 2, 2, 'F');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(90, 90, 90);
      doc.text(rotulo.toUpperCase(), x + 3, cursor + 5);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(28, 25, 23);
      doc.text(valor, x + 3, cursor + 11);
    });
    cursor += 19;
  }

  documento.secoes.forEach((secao) => {
    if (secao.titulo) {
      if (cursor > altura - 35) {
        doc.addPage();
        cursor = 14;
      }
      doc.setFillColor(...VERDE);
      doc.roundedRect(margem, cursor, largura - margem * 2, 7, 1, 1, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.text(secao.titulo, margem + 3, cursor + 4.8);
      if (secao.resumo)
        doc.text(secao.resumo, largura - margem - 3, cursor + 4.8, { align: 'right' });
      cursor += 8;
    }
    const estilos: Record<number, { halign: 'right' }> = {};
    secao.colunas.forEach((coluna, index) => {
      if (alinhaDireita(coluna.tipo)) estilos[index] = { halign: 'right' };
    });
    autoTable(doc, {
      startY: cursor,
      head: [secao.colunas.map((coluna) => coluna.titulo)],
      body: secao.linhas.map((linha) =>
        linha.map((valor, index) => formatarCelula(valor, secao.colunas[index]?.tipo))
      ),
      foot: secao.total
        ? [
            secao.total.map((valor, index) =>
              valor === '' || valor === null || valor === undefined
                ? ''
                : formatarCelula(valor, secao.colunas[index]?.tipo)
            ),
          ]
        : undefined,
      showFoot: 'lastPage',
      theme: 'grid',
      margin: { left: margem, right: margem, bottom: 14 },
      styles: {
        font: 'helvetica',
        fontSize: 7,
        cellPadding: 1.4,
        textColor: [30, 30, 30],
        lineColor: [215, 215, 215],
        lineWidth: 0.1,
        overflow: 'linebreak',
      },
      headStyles: { fillColor: [28, 25, 23], textColor: [255, 255, 255], fontStyle: 'bold' },
      footStyles: { fillColor: [240, 247, 243], textColor: [28, 25, 23], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [250, 250, 249] },
      columnStyles: estilos,
    });
    cursor =
      ((doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? cursor) + 6;
  });

  const paginas = doc.getNumberOfPages();
  const rodape = [nomeEmpresa, documento.titulo].filter(Boolean).join(' · ');
  for (let pagina = 1; pagina <= paginas; pagina += 1) {
    doc.setPage(pagina);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(120, 120, 120);
    doc.text(rodape, margem, altura - 6);
    doc.text(`Página ${pagina} de ${paginas}`, largura - margem, altura - 6, { align: 'right' });
  }
  return doc;
}

const FORMATO_EXCEL: Partial<Record<TipoColuna, string>> = {
  moeda: '"R$" #,##0.00',
  toneladas: '#,##0.000" t"',
  numero: '#,##0.###',
  percentual: '0.0"%"',
};

/** Excel com a logo, o cabeçalho da empresa, os filtros, os indicadores e as seções. */
export async function gerarRelatorioExcel(
  documento: RelatorioDocumento,
  marca?: MarcaEmpresa | null,
  agora: Date = new Date()
): Promise<ArrayBuffer> {
  const { default: ExcelJS } = await import('exceljs');
  const book = new ExcelJS.Workbook();
  book.creator = marca?.companyName || 'FertCalc';
  const sheet = book.addWorksheet('Relatório', {
    pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1 },
    views: [{ showGridLines: false }],
  });
  const colunas = Math.max(...documento.secoes.map((secao) => secao.colunas.length), 4);
  sheet.columns = Array.from({ length: colunas }, (_, index) => ({
    width: Math.max(
      12,
      ...documento.secoes.map((secao) => secao.colunas[index]?.largura ?? 0),
      ...documento.secoes.map((secao) => (secao.colunas[index]?.titulo.length ?? 0) + 4)
    ),
  }));

  const logo = marca?.companyLogo;
  const match = logo ? /^data:image\/(png|jpe?g);base64,(.+)$/i.exec(logo) : null;
  let colunaTitulo = 1;
  if (match) {
    const imageId = book.addImage({
      base64: match[2],
      extension: match[1].toLowerCase().startsWith('jp') ? 'jpeg' : 'png',
    });
    sheet.addImage(imageId, { tl: { col: 0, row: 0 }, ext: tamanhoLogoExcel(match[2], 140, 56) });
    colunaTitulo = 3;
  }
  for (let row = 1; row <= 4; row += 1) sheet.getRow(row).height = 16;
  const nomeEmpresa = getCompanyDisplayName(marca ?? undefined);
  const cabecalho: Array<[string, Partial<import('exceljs').Font>]> = [];
  if (nomeEmpresa)
    cabecalho.push([nomeEmpresa, { bold: true, size: 14, color: { argb: ARGB_VERDE } }]);
  cabecalho.push([documento.titulo, { bold: true, size: nomeEmpresa ? 12 : 14 }]);
  cabecalho.push([
    [documento.subtitulo, `Emitido em ${agora.toLocaleString('pt-BR')}`]
      .filter(Boolean)
      .join(' · '),
    { size: 10, color: { argb: 'FF6E6964' } },
  ]);
  cabecalho.forEach(([texto, fonte], index) => {
    const cell = sheet.getCell(index + 1, colunaTitulo);
    cell.value = texto;
    cell.font = fonte;
  });

  let linha = 6;
  sheet.getCell(linha, 1).value = `Filtros: ${documento.filtros}`;
  sheet.getCell(linha, 1).font = { italic: true, size: 9, color: { argb: 'FF57534E' } };
  linha += 2;

  if (documento.indicadores.length > 0) {
    documento.indicadores.forEach(({ rotulo, valor }, index) => {
      const titulo = sheet.getCell(linha, index + 1);
      titulo.value = rotulo;
      titulo.font = { size: 8, bold: true, color: { argb: 'FF6E6964' } };
      const dado = sheet.getCell(linha + 1, index + 1);
      dado.value = valor;
      dado.font = { size: 12, bold: true };
      [titulo, dado].forEach((cell) => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0F7F3' } };
      });
    });
    linha += 3;
  }

  documento.secoes.forEach((secao) => {
    if (secao.titulo) {
      sheet.mergeCells(linha, 1, linha, secao.colunas.length);
      const cell = sheet.getCell(linha, 1);
      cell.value = secao.resumo ? `${secao.titulo} — ${secao.resumo}` : secao.titulo;
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ARGB_VERDE } };
      linha += 1;
    }
    const cabecalhoTabela = sheet.getRow(linha);
    secao.colunas.forEach((coluna, index) => {
      const cell = cabecalhoTabela.getCell(index + 1);
      cell.value = coluna.titulo;
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1C1917' } };
      cell.alignment = {
        horizontal: alinhaDireita(coluna.tipo) ? 'right' : 'left',
        wrapText: true,
      };
    });
    linha += 1;
    const escrever = (valores: Celula[], negrito = false) => {
      const row = sheet.getRow(linha);
      valores.forEach((valor, index) => {
        const coluna = secao.colunas[index];
        const cell = row.getCell(index + 1);
        cell.value = valor === undefined || valor === '' ? null : valor;
        const formato = coluna?.tipo ? FORMATO_EXCEL[coluna.tipo] : undefined;
        if (formato && typeof valor === 'number') cell.numFmt = formato;
        if (negrito) {
          cell.font = { bold: true };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0F7F3' } };
        }
        cell.border = { bottom: { style: 'hair', color: { argb: 'FFD6D3D1' } } };
      });
      linha += 1;
    };
    secao.linhas.forEach((valores) => escrever(valores));
    if (secao.total) escrever(secao.total, true);
    linha += 1;
  });

  return book.xlsx.writeBuffer() as Promise<ArrayBuffer>;
}

/** Baixa o Excel gerado. */
export async function baixarRelatorioExcel(
  documento: RelatorioDocumento,
  nomeArquivo: string,
  marca?: MarcaEmpresa | null
) {
  const buffer = await gerarRelatorioExcel(documento, marca);
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = nomeArquivo;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
