import {
  AlignmentType,
  BorderStyle,
  Document,
  ImageRun,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  UnderlineType,
  VerticalAlign,
  WidthType,
} from 'docx';
import { jsPDF } from 'jspdf';
import { toBnDigits } from './bengali';

export interface MarksheetFormatSettings {
  institutionName: string;
  subtitle: string;
  examTitleYear: string;
  examName: string;
  fullMarksText: string;
  logoDataUrl?: string;
}

export interface MarksheetRowItem {
  id: string;
  roll: string;
  studentName: string;
  writtenMarks: number;
  mcqMarks: number | null;
  practicalMarks: number | null;
  totalMarks: number;
}

export interface MarksheetExportParams {
  classLevel: string;
  subject: string;
  format: MarksheetFormatSettings;
  rows: MarksheetRowItem[];
  resolvedFullMarks: string;
}

const PAGE_W = 1240;
const PAGE_H = 1754;
const MARGIN_X = 96;
const MARGIN_TOP = 84;
const MARGIN_BOTTOM = 84;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const FONT_FAMILY = '"Noto Sans Bengali", "Plus Jakarta Sans", system-ui, sans-serif';

export function formatMarksheetScore(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '';
  const rounded = Math.round(val * 100) / 100;
  return toBnDigits(Number.isInteger(rounded) ? String(rounded) : String(rounded));
}

async function loadDataUrlImage(dataUrl: string): Promise<HTMLImageElement | null> {
  try {
    if (!dataUrl || !dataUrl.startsWith('data:image/')) return null;
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = (err) => reject(err);
      img.src = dataUrl;
    });
  } catch {
    return null;
  }
}

async function dataUrlToPngBytes(
  dataUrl: string
): Promise<{ data: Uint8Array; width: number; height: number } | null> {
  try {
    const img = await loadDataUrlImage(dataUrl);
    if (!img) return null;
    const maxH = 64;
    const ratio = img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 1;
    const height = maxH;
    const width = Math.min(130, Math.max(24, Math.round(height * ratio)));
    const canvas = document.createElement('canvas');
    canvas.width = width * 2;
    canvas.height = height * 2;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const pngBlob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!pngBlob) return null;
    return { data: new Uint8Array(await pngBlob.arrayBuffer()), width, height };
  } catch {
    return null;
  }
}

function fitTextToWidth(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (!text) return '';
  if (ctx.measureText(text).width <= maxWidth) return text;
  let truncated = text;
  while (truncated.length > 1 && ctx.measureText(`${truncated}...`).width > maxWidth) {
    truncated = truncated.slice(0, -1);
  }
  return `${truncated}...`;
}

function createCanvasPage(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = PAGE_W;
  canvas.height = PAGE_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  ctx.textBaseline = 'top';
  return { canvas, ctx };
}

export async function downloadMarksheetPdf(params: MarksheetExportParams): Promise<void> {
  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await document.fonts.ready;
    } catch {
      // ignore font loading timeout
    }
  }

  const { classLevel, subject, format, rows, resolvedFullMarks } = params;
  const logoImg = format.logoDataUrl ? await loadDataUrlImage(format.logoDataUrl) : null;

  const pages: HTMLCanvasElement[] = [];
  const startNewPage = () => {
    const { canvas, ctx } = createCanvasPage();
    pages.push(canvas);
    return ctx;
  };

  let ctx = startNewPage();
  let y = MARGIN_TOP;

  // Top Header Section (matches attached sample PDF cleanly, only drawing filled fields)
  const logoSize = 112;
  const headerStartY = y;

  if (logoImg) {
    const ratio =
      logoImg.naturalWidth && logoImg.naturalHeight
        ? logoImg.naturalWidth / logoImg.naturalHeight
        : 1;
    const drawW = ratio >= 1 ? logoSize : Math.round(logoSize * ratio);
    const drawH = ratio >= 1 ? Math.round(logoSize / ratio) : logoSize;
    const logoX = MARGIN_X + Math.round((logoSize - drawW) / 2);
    const logoY = headerStartY + Math.round((logoSize - drawH) / 2);
    ctx.drawImage(logoImg, logoX, logoY, drawW, drawH);
  }

  const centerX = PAGE_W / 2;
  const headerTextMaxW = logoImg ? CONTENT_W - (logoSize + 40) * 2 : CONTENT_W;
  let textY = headerStartY;

  const instName = format.institutionName.trim();
  const subtitle = format.subtitle.trim();
  const examTitleYear = format.examTitleYear.trim();
  const examName = format.examName.trim();

  if (instName) {
    ctx.font = `700 42px ${FONT_FAMILY}`;
    ctx.fillStyle = '#0f3d2e';
    ctx.textAlign = 'center';
    ctx.fillText(fitTextToWidth(ctx, instName, headerTextMaxW), centerX, textY);
    textY += 52;
  }

  if (subtitle) {
    ctx.font = `600 21px ${FONT_FAMILY}`;
    ctx.fillStyle = '#1f2937';
    ctx.textAlign = 'center';
    ctx.fillText(fitTextToWidth(ctx, subtitle, headerTextMaxW), centerX, textY);
    textY += 34;
  }

  if (examTitleYear) {
    ctx.font = `700 30px ${FONT_FAMILY}`;
    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'center';
    ctx.fillText(fitTextToWidth(ctx, examTitleYear, headerTextMaxW), centerX, textY + 4);
    textY += 46;
  }

  if (examName) {
    const label = `পরীক্ষার নামঃ ${examName}`;
    ctx.font = `700 25px ${FONT_FAMILY}`;
    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'center';
    const fitted = fitTextToWidth(ctx, label, headerTextMaxW);
    ctx.fillText(fitted, centerX, textY + 8);
    const w = ctx.measureText(fitted).width;
    ctx.fillRect(centerX - w / 2, textY + 40, w, 2.5);
    textY += 54;
  }

  y = Math.max(textY + 14, logoImg ? headerStartY + logoSize + 18 : headerStartY + 18);

  // 3-Column Metadata Bar: বিষয়ঃ | শ্রেণিঃ | পূর্ণমান-
  ctx.font = `700 23px ${FONT_FAMILY}`;
  ctx.fillStyle = '#111827';
  ctx.textAlign = 'left';
  ctx.fillText(`বিষয়ঃ ${subject}`, MARGIN_X, y);

  ctx.textAlign = 'center';
  ctx.fillText(`শ্রেণিঃ ${classLevel}`, PAGE_W / 2, y);

  ctx.textAlign = 'right';
  ctx.fillText(`পূর্ণমান- ${resolvedFullMarks || '—'}`, PAGE_W - MARGIN_X, y);
  y += 42;

  // Thick Dark-Emerald Divider Rule
  ctx.fillStyle = '#065f46';
  ctx.fillRect(MARGIN_X, y, CONTENT_W, 5);
  y += 32;

  // Table Column Definitions (matching exact proportions of sample PDF)
  const colWidths = [
    Math.round(CONTENT_W * 0.10), // রোল
    Math.round(CONTENT_W * 0.42), // শিক্ষার্থীর নাম
    Math.round(CONTENT_W * 0.12), // লিখিত
    Math.round(CONTENT_W * 0.12), // নৈবেত্তিক
    Math.round(CONTENT_W * 0.12), // ব্যবহারিক
  ];
  colWidths.push(CONTENT_W - colWidths.reduce((a, b) => a + b, 0)); // মোট

  const colHeaders = ['রোল', 'শিক্ষার্থীর নাম', 'লিখিত', 'নৈবেত্তিক', 'ব্যবহারিক', 'মোট'];
  const headerH = 56;
  const rowH = 44;
  const signatureReserveH = 140;

  const drawTableHeader = (targetCtx: CanvasRenderingContext2D, startY: number) => {
    targetCtx.strokeStyle = '#111827';
    targetCtx.lineWidth = 2;
    targetCtx.fillStyle = '#f8fafc';
    targetCtx.fillRect(MARGIN_X, startY, CONTENT_W, headerH);
    targetCtx.strokeRect(MARGIN_X, startY, CONTENT_W, headerH);

    let x = MARGIN_X;
    for (let i = 0; i < colWidths.length; i++) {
      const w = colWidths[i];
      if (i > 0) {
        targetCtx.beginPath();
        targetCtx.moveTo(x, startY);
        targetCtx.lineTo(x, startY + headerH);
        targetCtx.stroke();
      }
      targetCtx.font = `700 20px ${FONT_FAMILY}`;
      targetCtx.fillStyle = '#111827';
      if (i === 1) {
        targetCtx.textAlign = 'left';
        targetCtx.fillText(colHeaders[i], x + 14, startY + 17);
      } else {
        targetCtx.textAlign = 'center';
        targetCtx.fillText(colHeaders[i], x + w / 2, startY + 17);
      }
      x += w;
    }
    return startY + headerH;
  };

  y = drawTableHeader(ctx, y);

  const displayRows: MarksheetRowItem[] =
    rows.length > 0
      ? rows
      : [
          {
            id: 'empty',
            roll: '',
            studentName: '',
            writtenMarks: Number.NaN,
            mcqMarks: null,
            practicalMarks: null,
            totalMarks: Number.NaN,
          },
        ];

  for (let idx = 0; idx < displayRows.length; idx++) {
    const isLastRow = idx === displayRows.length - 1;
    const neededBelow = isLastRow ? rowH + signatureReserveH : rowH;

    if (y + neededBelow > PAGE_H - MARGIN_BOTTOM) {
      ctx = startNewPage();
      y = MARGIN_TOP;
      ctx.font = `600 18px ${FONT_FAMILY}`;
      ctx.fillStyle = '#475569';
      ctx.textAlign = 'left';
      ctx.fillText(`${subject} · ${classLevel}`, MARGIN_X, y);
      ctx.textAlign = 'right';
      ctx.fillText(`পৃষ্ঠা ${toBnDigits(pages.length)}`, PAGE_W - MARGIN_X, y);
      y += 32;
      y = drawTableHeader(ctx, y);
    }

    const row = displayRows[idx];
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(MARGIN_X, y, CONTENT_W, rowH);

    let x = MARGIN_X;
    const cells = [
      row.roll ? toBnDigits(row.roll) : '',
      row.studentName,
      Number.isNaN(row.writtenMarks) ? '' : formatMarksheetScore(row.writtenMarks),
      formatMarksheetScore(row.mcqMarks),
      formatMarksheetScore(row.practicalMarks),
      Number.isNaN(row.totalMarks) ? '' : formatMarksheetScore(row.totalMarks),
    ];

    for (let c = 0; c < colWidths.length; c++) {
      const w = colWidths[c];
      if (c > 0) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + rowH);
        ctx.stroke();
      }
      ctx.font = c === 5 ? `700 19px ${FONT_FAMILY}` : `500 19px ${FONT_FAMILY}`;
      ctx.fillStyle = '#111827';
      if (c === 1) {
        ctx.textAlign = 'left';
        ctx.fillText(fitTextToWidth(ctx, cells[c], w - 24), x + 14, y + 12);
      } else {
        ctx.textAlign = 'center';
        ctx.fillText(fitTextToWidth(ctx, cells[c], w - 12), x + w / 2, y + 12);
      }
      x += w;
    }

    y += rowH;
  }

  // Bottom Signature Block on last page
  const sigY = Math.max(y + 96, PAGE_H - MARGIN_BOTTOM - 95);
  const sigLineW = 240;
  const leftSigCenterX = MARGIN_X + 180;
  const rightSigCenterX = PAGE_W - MARGIN_X - 180;

  ctx.fillStyle = '#111827';
  ctx.fillRect(leftSigCenterX - sigLineW / 2, sigY, sigLineW, 2.5);
  ctx.fillRect(rightSigCenterX - sigLineW / 2, sigY, sigLineW, 2.5);

  ctx.font = `700 21px ${FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.fillText('শ্রেণি শিক্ষকের স্বাক্ষর', leftSigCenterX, sigY + 14);
  ctx.fillText('প্রধান শিক্ষকের স্বাক্ষর', rightSigCenterX, sigY + 14);

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
    compress: true,
  });

  const pdfW = pdf.internal.pageSize.getWidth();
  const pdfH = pdf.internal.pageSize.getHeight();

  pages.forEach((canvas, index) => {
    if (index > 0) pdf.addPage();
    const imgData = canvas.toDataURL('image/jpeg', 0.92);
    pdf.addImage(imgData, 'JPEG', 0, 0, pdfW, pdfH, undefined, 'FAST');
  });

  const safeSubject = subject.replace(/[^\u0980-\u09FFa-zA-Z0-9_-]+/g, '_');
  const safeClass = classLevel.replace(/[^\u0980-\u09FFa-zA-Z0-9_-]+/g, '_');
  pdf.save(`নম্বরপত্র_${safeSubject}_${safeClass}.pdf`);
}

export async function downloadMarksheetDocx(params: MarksheetExportParams): Promise<void> {
  const { classLevel, subject, format, rows, resolvedFullMarks } = params;
  const children: (Paragraph | Table)[] = [];

  const logoBytes = format.logoDataUrl ? await dataUrlToPngBytes(format.logoDataUrl) : null;
  if (logoBytes) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.LEFT,
        spacing: { after: 60 },
        children: [
          new ImageRun({
            data: logoBytes.data,
            transformation: { width: logoBytes.width, height: logoBytes.height },
            type: 'png',
          }),
        ],
      })
    );
  }

  if (format.institutionName.trim()) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 40 },
        children: [
          new TextRun({
            text: format.institutionName.trim(),
            bold: true,
            size: 36,
            color: '0F3D2E',
          }),
        ],
      })
    );
  }

  if (format.subtitle.trim()) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 60 },
        children: [
          new TextRun({
            text: format.subtitle.trim(),
            size: 20,
            color: '1F2937',
          }),
        ],
      })
    );
  }

  if (format.examTitleYear.trim()) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 60 },
        children: [
          new TextRun({
            text: format.examTitleYear.trim(),
            bold: true,
            size: 26,
            color: '0F172A',
          }),
        ],
      })
    );
  }

  if (format.examName.trim()) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 140 },
        children: [
          new TextRun({
            text: `পরীক্ষার নামঃ ${format.examName.trim()}`,
            bold: true,
            size: 23,
            color: '0F172A',
            underline: { type: UnderlineType.SINGLE },
          }),
        ],
      })
    );
  }

  // Metadata 3-column borderless row with emerald bottom border
  const noBorder = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
  const emeraldBottom = { style: BorderStyle.SINGLE, size: 24, color: '065F46' };
  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: 36, type: WidthType.PERCENTAGE },
              borders: { top: noBorder, left: noBorder, right: noBorder, bottom: emeraldBottom },
              children: [
                new Paragraph({
                  alignment: AlignmentType.LEFT,
                  spacing: { after: 100 },
                  children: [new TextRun({ text: `বিষয়ঃ ${subject}`, bold: true, size: 22 })],
                }),
              ],
            }),
            new TableCell({
              width: { size: 34, type: WidthType.PERCENTAGE },
              borders: { top: noBorder, left: noBorder, right: noBorder, bottom: emeraldBottom },
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { after: 100 },
                  children: [new TextRun({ text: `শ্রেণিঃ ${classLevel}`, bold: true, size: 22 })],
                }),
              ],
            }),
            new TableCell({
              width: { size: 30, type: WidthType.PERCENTAGE },
              borders: { top: noBorder, left: noBorder, right: noBorder, bottom: emeraldBottom },
              children: [
                new Paragraph({
                  alignment: AlignmentType.RIGHT,
                  spacing: { after: 100 },
                  children: [
                    new TextRun({
                      text: `পূর্ণমান- ${resolvedFullMarks || '—'}`,
                      bold: true,
                      size: 22,
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
      ],
    })
  );

  children.push(new Paragraph({ spacing: { before: 140, after: 120 }, children: [] }));

  const cellBorder = { style: BorderStyle.SINGLE, size: 8, color: '111827' };
  const tableBorders = {
    top: cellBorder,
    bottom: cellBorder,
    left: cellBorder,
    right: cellBorder,
  };
  const colPct = [10, 42, 12, 12, 12, 12];
  const headers = ['রোল', 'শিক্ষার্থীর নাম', 'লিখিত', 'নৈবেত্তিক', 'ব্যবহারিক', 'মোট'];

  const headerRow = new TableRow({
    tableHeader: true,
    children: headers.map((label, idx) =>
      new TableCell({
        width: { size: colPct[idx], type: WidthType.PERCENTAGE },
        verticalAlign: VerticalAlign.CENTER,
        shading: { type: ShadingType.CLEAR, fill: 'F8FAFC' },
        borders: tableBorders,
        children: [
          new Paragraph({
            alignment: idx === 1 ? AlignmentType.LEFT : AlignmentType.CENTER,
            spacing: { before: 80, after: 80 },
            children: [new TextRun({ text: label, bold: true, size: 21, color: '111827' })],
          }),
        ],
      })
    ),
  });

  const bodyRows = (
    rows.length > 0
      ? rows
      : [
          {
            id: 'empty',
            roll: '',
            studentName: '',
            writtenMarks: Number.NaN,
            mcqMarks: null,
            practicalMarks: null,
            totalMarks: Number.NaN,
          },
        ]
  ).map((row) => {
    const vals = [
      row.roll ? toBnDigits(row.roll) : '',
      row.studentName,
      Number.isNaN(row.writtenMarks) ? '' : formatMarksheetScore(row.writtenMarks),
      formatMarksheetScore(row.mcqMarks),
      formatMarksheetScore(row.practicalMarks),
      Number.isNaN(row.totalMarks) ? '' : formatMarksheetScore(row.totalMarks),
    ];
    return new TableRow({
      children: vals.map((text, idx) =>
        new TableCell({
          width: { size: colPct[idx], type: WidthType.PERCENTAGE },
          verticalAlign: VerticalAlign.CENTER,
          borders: tableBorders,
          children: [
            new Paragraph({
              alignment: idx === 1 ? AlignmentType.LEFT : AlignmentType.CENTER,
              spacing: { before: 65, after: 65 },
              children: [
                new TextRun({
                  text,
                  bold: idx === 5,
                  size: 20,
                  color: '111827',
                }),
              ],
            }),
          ],
        })
      ),
    });
  });

  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [headerRow, ...bodyRows],
    })
  );

  children.push(new Paragraph({ spacing: { before: 420, after: 200 }, children: [] }));

  const sigLineTop = { style: BorderStyle.SINGLE, size: 8, color: '111827' };
  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: 36, type: WidthType.PERCENTAGE },
              borders: { top: sigLineTop, bottom: noBorder, left: noBorder, right: noBorder },
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { before: 80 },
                  children: [
                    new TextRun({
                      text: 'শ্রেণি শিক্ষকের স্বাক্ষর',
                      bold: true,
                      size: 21,
                      color: '111827',
                    }),
                  ],
                }),
              ],
            }),
            new TableCell({
              width: { size: 28, type: WidthType.PERCENTAGE },
              borders: { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder },
              children: [new Paragraph({ children: [] })],
            }),
            new TableCell({
              width: { size: 36, type: WidthType.PERCENTAGE },
              borders: { top: sigLineTop, bottom: noBorder, left: noBorder, right: noBorder },
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { before: 80 },
                  children: [
                    new TextRun({
                      text: 'প্রধান শিক্ষকের স্বাক্ষর',
                      bold: true,
                      size: 21,
                      color: '111827',
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
      ],
    })
  );

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: { top: 720, bottom: 720, left: 840, right: 840 },
          },
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeSubject = subject.replace(/[^\u0980-\u09FFa-zA-Z0-9_-]+/g, '_');
  const safeClass = classLevel.replace(/[^\u0980-\u09FFa-zA-Z0-9_-]+/g, '_');
  a.href = url;
  a.download = `নম্বরপত্র_${safeSubject}_${safeClass}.docx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
