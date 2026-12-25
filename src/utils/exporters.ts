// Zero-dependency real PDF 1.4 & Excel SpreadsheetML (.xls) export engine
// Generates branded downloadable documents directly from live API database data

export interface ReportTableSection {
  heading: string;
  columns: string[];
  rows: string[][];
}

export interface BrandedReportDocument {
  title: string;
  tournamentName: string;
  organizerName: string;
  categoryName: string;
  location: string;
  dateRange: string;
  generatedAt: string;
  sections: ReportTableSection[];
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 200);
}

// ---------------------------------------------------------------------------
// Excel SpreadsheetML (.xls) Generator — Multi-sheet compatible with Excel/Sheets
// ---------------------------------------------------------------------------
function escapeXml(str: string): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function exportReportToExcel(doc: BrandedReportDocument, filename: string): void {
  const worksheets = doc.sections.map((sec, idx) => {
    const sheetName = escapeXml(sec.heading.replace(/[\\/?*[\]:]/g, '').slice(0, 28) || `Sheet${idx + 1}`);
    const headerMetaRows = `
      <Row><Cell ss:StyleID="Title"><Data ss:Type="String">${escapeXml(doc.title)} — ${escapeXml(doc.tournamentName)}</Data></Cell></Row>
      <Row><Cell ss:StyleID="Meta"><Data ss:Type="String">Penyelenggara: ${escapeXml(doc.organizerName)} | Kategori: ${escapeXml(doc.categoryName)} | Lokasi: ${escapeXml(doc.location)}</Data></Cell></Row>
      <Row><Cell ss:StyleID="Meta"><Data ss:Type="String">Tanggal Kompetisi: ${escapeXml(doc.dateRange)} | Dicetak: ${escapeXml(new Date(doc.generatedAt).toLocaleString('id-ID'))} | ArVolley by ARDEV</Data></Cell></Row>
      <Row></Row>
      <Row>${sec.columns.map((c) => `<Cell ss:StyleID="Header"><Data ss:Type="String">${escapeXml(c)}</Data></Cell>`).join('')}</Row>
    `;
    const bodyRows = sec.rows
      .map(
        (r) =>
          `<Row>${r
            .map((cell) => {
              const isNum = /^-?\d+(\.\d+)?$/.test(cell.trim()) && cell.trim().length < 12;
              return `<Cell ss:StyleID="Cell"><Data ss:Type="${isNum ? 'Number' : 'String'}">${escapeXml(cell)}</Data></Cell>`;
            })
            .join('')}</Row>`
      )
      .join('\n');

    return `<Worksheet ss:Name="${sheetName}"><Table>${headerMetaRows}${bodyRows}</Table></Worksheet>`;
  });

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:o="urn:schemas-microsoft-com:office:office"
  xmlns:x="urn:schemas-microsoft-com:office:excel"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Styles>
    <Style ss:ID="Title"><Font ss:Bold="1" ss:Size="13" ss:Color="#172D4A"/></Style>
    <Style ss:ID="Meta"><Font ss:Size="9" ss:Color="#475569"/></Style>
    <Style ss:ID="Header"><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#172D4A" ss:Pattern="Solid"/></Style>
    <Style ss:ID="Cell"><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/></Borders></Style>
  </Styles>
  ${worksheets.join('\n')}
</Workbook>`;

  const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8' });
  triggerBlobDownload(blob, filename.endsWith('.xls') ? filename : `${filename}.xls`);
}

// ---------------------------------------------------------------------------
// Pure TypeScript PDF 1.4 Generator (Multi-page, Branded Header, Page Numbers)
// ---------------------------------------------------------------------------
function sanitizePdfText(str: string): string {
  return String(str ?? '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function truncateCell(str: string, maxChars: number): string {
  const clean = String(str ?? '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, Math.max(1, maxChars - 2))}..`;
}

export function exportReportToPdf(doc: BrandedReportDocument, filename: string): void {
  const pageWidth = 595.28; // A4 portrait pts
  const pageHeight = 841.89;
  const marginX = 36;
  const contentWidth = pageWidth - marginX * 2;

  const pages: string[] = [];
  let cmds: string[] = [];
  let y = pageHeight - 40;

  const drawPageHeader = () => {
    // Navy brand banner bar
    cmds.push('0.090 0.176 0.290 rg');
    cmds.push(`${marginX} ${pageHeight - 76} ${contentWidth} 44 re f`);
    cmds.push('1 1 1 rg');
    cmds.push(`BT /F2 13 Tf ${marginX + 12} ${pageHeight - 52} Td (${sanitizePdfText(doc.title.toUpperCase())}) Tj ET`);
    cmds.push(`BT /F1 8.5 Tf ${marginX + 12} ${pageHeight - 66} Td (${sanitizePdfText(`${doc.tournamentName}  |  ${doc.categoryName}  |  ${doc.organizerName}`)}) Tj ET`);
    cmds.push('0.059 0.090 0.165 rg');
    cmds.push(`BT /F1 8 Tf ${marginX} ${pageHeight - 90} Td (${sanitizePdfText(`Lokasi: ${doc.location}   |   Tanggal: ${doc.dateRange}   |   Dibuat: ${new Date(doc.generatedAt).toLocaleString('id-ID')}`)}) Tj ET`);
    cmds.push('0.886 0.910 0.941 RG 0.6 w');
    cmds.push(`${marginX} ${pageHeight - 96} m ${pageWidth - marginX} ${pageHeight - 96} l S`);
    y = pageHeight - 114;
  };

  const pushNewPage = () => {
    if (cmds.length > 0) pages.push(cmds.join('\n'));
    cmds = [];
    drawPageHeader();
  };

  drawPageHeader();

  for (const sec of doc.sections) {
    if (y < 110) pushNewPage();

    // Section heading
    cmds.push('0.090 0.176 0.290 rg');
    cmds.push(`BT /F2 10.5 Tf ${marginX} ${y} Td (${sanitizePdfText(sec.heading)}) Tj ET`);
    y -= 16;

    const colCount = Math.max(1, sec.columns.length);
    const colW = contentWidth / colCount;
    const maxCharsPerCol = Math.max(6, Math.floor((colW - 6) / 4.4));

    const drawTableHeader = () => {
      cmds.push('0.945 0.961 0.976 rg');
      cmds.push(`${marginX} ${y - 4} ${contentWidth} 16 re f`);
      cmds.push('0.090 0.176 0.290 rg');
      sec.columns.forEach((col, i) => {
        const x = marginX + i * colW + 4;
        cmds.push(`BT /F2 7.5 Tf ${x.toFixed(1)} ${y} Td (${sanitizePdfText(truncateCell(col, maxCharsPerCol))}) Tj ET`);
      });
      y -= 18;
    };

    drawTableHeader();

    if (sec.rows.length === 0) {
      cmds.push('0.40 0.45 0.52 rg');
      cmds.push(`BT /F1 8 Tf ${marginX + 4} ${y} Td (Belum ada data tersedia.) Tj ET`);
      y -= 18;
    } else {
      for (const row of sec.rows) {
        if (y < 60) {
          pushNewPage();
          drawTableHeader();
        }
        cmds.push('0.059 0.090 0.165 rg');
        row.forEach((cell, i) => {
          const x = marginX + i * colW + 4;
          cmds.push(`BT /F1 7.5 Tf ${x.toFixed(1)} ${y} Td (${sanitizePdfText(truncateCell(cell, maxCharsPerCol))}) Tj ET`);
        });
        cmds.push('0.910 0.925 0.945 RG 0.4 w');
        cmds.push(`${marginX} ${y - 4} m ${pageWidth - marginX} ${y - 4} l S`);
        y -= 15;
      }
    }

    y -= 14;
  }

  if (cmds.length > 0) pages.push(cmds.join('\n'));

  // Add footer with page numbers to every page
  const totalPages = pages.length;
  const finalizedStreams = pages.map((stream, idx) => {
    const footer = [
      '0.886 0.910 0.941 RG 0.5 w',
      `${marginX} 34 m ${pageWidth - marginX} 34 l S`,
      '0.392 0.455 0.545 rg',
      `BT /F1 7.5 Tf ${marginX} 22 Td (${sanitizePdfText(`ArVolley by ARDEV  |  Dokumen Resmi Turnamen`)}) Tj ET`,
      `BT /F1 7.5 Tf ${(pageWidth - marginX - 64).toFixed(1)} 22 Td (Halaman ${idx + 1} / ${totalPages}) Tj ET`,
    ].join('\n');
    return `${stream}\n${footer}`;
  });

  // Assemble PDF binary structure
  const objects: string[] = [];
  const addObj = (body: string) => {
    objects.push(body);
    return objects.length;
  };

  const catalogId = addObj(''); // 1
  const pagesId = addObj(''); // 2
  const fontRegularId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'); // 3
  const fontBoldId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>'); // 4

  const pageIds: number[] = [];
  for (const stream of finalizedStreams) {
    const contentId = addObj(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    const pageId = addObj(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R >> >> /Contents ${contentId} 0 R >>`
    );
    pageIds.push(pageId);
  }

  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  objects.forEach((obj, idx) => {
    offsets.push(pdf.length);
    pdf += `${idx + 1} 0 obj\n${obj}\nendobj\n`;
  });

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  const blob = new Blob([pdf], { type: 'application/pdf' });
  triggerBlobDownload(blob, filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}

// ---------------------------------------------------------------------------
// CSV Team Import Parser (name, shortName, clubOrigin, managerName, managerPhone, coachName, seed)
// ---------------------------------------------------------------------------
export function parseTeamsCsv(csvText: string): Array<{
  name: string;
  shortName?: string;
  clubOrigin?: string;
  managerName?: string;
  managerPhone?: string;
  coachName?: string;
  seedNumber?: number | null;
}> {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const rows: Array<{
    name: string;
    shortName?: string;
    clubOrigin?: string;
    managerName?: string;
    managerPhone?: string;
    coachName?: string;
    seedNumber?: number | null;
  }> = [];

  lines.forEach((line, idx) => {
    const parts = line.split(/[;,]/).map((s) => s.trim().replace(/^"|"$/g, ''));
    // Skip header row if detected
    if (idx === 0 && /nama|team|tim/i.test(parts[0] || '')) return;
    if (!parts[0]) return;
    const seedVal = parts[6] ? parseInt(parts[6], 10) : NaN;
    rows.push({
      name: parts[0],
      shortName: parts[1] || undefined,
      clubOrigin: parts[2] || '',
      managerName: parts[3] || '',
      managerPhone: parts[4] || '',
      coachName: parts[5] || '',
      seedNumber: Number.isFinite(seedVal) && seedVal > 0 ? seedVal : null,
    });
  });

  return rows;
}
