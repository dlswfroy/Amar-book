import { jsPDF } from 'jspdf';
import { detectPaperPattern } from '../data/curriculum';
import type { GeneratedQuestionPaper, HandNoteAnswer, QuestionViewMode } from '../types/question';
import { toBnDigits } from './bengali';
import { cleanLatexToUnicode, formatStepLines } from './mathFormat';

const PAGE_W = 1240;
const PAGE_H = 1754;
const MARGIN_X = 82;
const MARGIN_TOP = 78;
const MARGIN_BOTTOM = 84;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const FONT_FAMILY = '"Noto Sans Bengali", "Plus Jakarta Sans", system-ui, sans-serif';

async function svgToImage(svgString: string): Promise<HTMLImageElement | null> {
  try {
    let svg = svgString.trim();
    if (!/xmlns=/.test(svg)) {
      svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
    }
    if (!/width=/.test(svg)) {
      svg = svg.replace('<svg', '<svg width="420" height="230"');
    }

    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = (err) => reject(err);
      image.src = url;
    });
    URL.revokeObjectURL(url);
    return img;
  } catch {
    return null;
  }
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

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const paragraphs = text.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let currentLine = '';

    for (const word of words) {
      const testLine = currentLine ? `${currentLine} ${word}` : word;
      if (ctx.measureText(testLine).width <= maxWidth) {
        currentLine = testLine;
      } else {
        if (currentLine) {
          lines.push(currentLine);
        }
        if (ctx.measureText(word).width > maxWidth) {
          let chunk = '';
          for (const ch of word) {
            if (ctx.measureText(chunk + ch).width > maxWidth) {
              lines.push(chunk);
              chunk = ch;
            } else {
              chunk += ch;
            }
          }
          currentLine = chunk;
        } else {
          currentLine = word;
        }
      }
    }
    if (currentLine) {
      lines.push(currentLine);
    }
  }

  return lines;
}

class PdfPaginator {
  pages: HTMLCanvasElement[] = [];
  ctx!: CanvasRenderingContext2D;
  y = MARGIN_TOP;

  constructor() {
    this.addPage();
  }

  addPage() {
    const canvas = document.createElement('canvas');
    canvas.width = PAGE_W;
    canvas.height = PAGE_H;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas context unavailable');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);
    ctx.textBaseline = 'top';
    this.pages.push(canvas);
    this.ctx = ctx;
    this.y = MARGIN_TOP;
  }

  ensureSpace(neededHeight: number) {
    if (this.y + neededHeight > PAGE_H - MARGIN_BOTTOM) {
      this.addPage();
    }
  }

  drawTextLines(
    text: string,
    options: {
      x?: number;
      maxWidth?: number;
      fontSize?: number;
      fontWeight?: 'normal' | 'bold' | '600' | '700';
      color?: string;
      lineHeight?: number;
      align?: CanvasTextAlign;
      italic?: boolean;
    } = {}
  ) {
    const {
      x = MARGIN_X,
      maxWidth = CONTENT_W,
      fontSize = 21,
      fontWeight = 'normal',
      color = '#0F172A',
      lineHeight = fontSize * 1.48,
      align = 'left',
      italic = false,
    } = options;

    this.ctx.font = `${italic ? 'italic ' : ''}${fontWeight} ${fontSize}px ${FONT_FAMILY}`;
    this.ctx.fillStyle = color;
    this.ctx.textAlign = align;

    const lines = wrapLines(this.ctx, cleanLatexToUnicode(text), maxWidth);
    for (const line of lines) {
      this.ensureSpace(lineHeight);
      this.ctx.font = `${italic ? 'italic ' : ''}${fontWeight} ${fontSize}px ${FONT_FAMILY}`;
      this.ctx.fillStyle = color;
      this.ctx.textAlign = align;
      this.ctx.fillText(line, x, this.y);
      this.y += lineHeight;
    }
    this.ctx.textAlign = 'left';
  }

  drawSectionHeader(title: string, rightLabel?: string) {
    this.y += 14;
    this.ensureSpace(52);
    this.ctx.font = `700 24px ${FONT_FAMILY}`;
    this.ctx.fillStyle = '#0F172A';
    this.ctx.textAlign = 'left';
    this.ctx.fillText(title, MARGIN_X, this.y);

    if (rightLabel) {
      this.ctx.font = `600 18px ${FONT_FAMILY}`;
      this.ctx.fillStyle = '#64748B';
      this.ctx.textAlign = 'right';
      this.ctx.fillText(rightLabel, PAGE_W - MARGIN_X, this.y + 4);
      this.ctx.textAlign = 'left';
    }

    this.y += 34;
    this.ctx.strokeStyle = '#94A3B8';
    this.ctx.lineWidth = 1.5;
    this.ctx.beginPath();
    this.ctx.moveTo(MARGIN_X, this.y);
    this.ctx.lineTo(PAGE_W - MARGIN_X, this.y);
    this.ctx.stroke();
    this.y += 14;
  }

  async drawSvgDiagram(svgCode: string, caption?: string) {
    const img = await svgToImage(svgCode);
    if (!img) return;

    const drawW = 540;
    const aspect = img.naturalHeight && img.naturalWidth ? img.naturalHeight / img.naturalWidth : 230 / 420;
    const drawH = Math.min(300, Math.round(drawW * aspect));
    const totalBoxH = drawH + (caption ? 54 : 28);

    this.ensureSpace(totalBoxH + 12);

    const boxW = drawW + 40;
    const boxX = MARGIN_X + (CONTENT_W - boxW) / 2;
    const boxY = this.y;

    this.ctx.fillStyle = '#FFFFFF';
    this.ctx.strokeStyle = '#CBD5E1';
    this.ctx.lineWidth = 1.5;
    this.ctx.beginPath();
    this.ctx.roundRect(boxX, boxY, boxW, totalBoxH, 10);
    this.ctx.fill();
    this.ctx.stroke();

    this.ctx.drawImage(img, boxX + 20, boxY + 14, drawW, drawH);

    if (caption) {
      this.ctx.font = `600 17px ${FONT_FAMILY}`;
      this.ctx.fillStyle = '#475569';
      this.ctx.textAlign = 'center';
      this.ctx.fillText(cleanLatexToUnicode(caption), PAGE_W / 2, boxY + drawH + 22);
      this.ctx.textAlign = 'left';
    }

    this.y += totalBoxH + 16;
  }

  drawHandNote(handNote: HandNoteAnswer, title = 'হ্যান্ড নোট উত্তর', indentX = 0) {
    const boxX = MARGIN_X + indentX;
    const boxW = CONTENT_W - indentX;
    const padX = 20;
    const innerW = boxW - padX * 2;

    const lineH19 = 29;
    const lineH18 = 28;

    this.ctx.font = `700 19px ${FONT_FAMILY}`;
    const coreLines = wrapLines(this.ctx, cleanLatexToUnicode(handNote.coreIdea), innerW);

    this.ctx.font = `normal 18px ${FONT_FAMILY}`;
    const formattedExplanation = handNote.explanation
      ? formatStepLines(handNote.explanation)
      : '';
    const expLines = formattedExplanation
      ? wrapLines(this.ctx, cleanLatexToUnicode(formattedExplanation), innerW)
      : [];

    const bulletLines: string[] = [];
    for (const pt of handNote.bulletPoints || []) {
      const wrapped = wrapLines(this.ctx, `• ${cleanLatexToUnicode(pt)}`, innerW - 10);
      bulletLines.push(...wrapped);
    }

    const tipLines = handNote.memoryTip
      ? wrapLines(this.ctx, `মনে রাখার কৌশল: ${cleanLatexToUnicode(handNote.memoryTip)}`, innerW - 16)
      : [];

    const boxH =
      20 +
      26 + // title
      coreLines.length * lineH19 +
      (expLines.length > 0 ? 10 + expLines.length * lineH18 : 0) +
      (bulletLines.length > 0 ? 10 + bulletLines.length * lineH18 : 0) +
      (tipLines.length > 0 ? 14 + tipLines.length * 24 + 16 : 0) +
      16;

    const maxPageBodyH = PAGE_H - MARGIN_TOP - MARGIN_BOTTOM;

    // If the entire box fits on one page, draw as a single rounded card
    if (boxH <= maxPageBodyH) {
      if (this.y + boxH > PAGE_H - MARGIN_BOTTOM) {
        this.addPage();
      }
      const startY = this.y;

      this.ctx.fillStyle = '#ECFDF5';
      this.ctx.strokeStyle = '#A7F3D0';
      this.ctx.lineWidth = 1.5;
      this.ctx.beginPath();
      this.ctx.roundRect(boxX, startY, boxW, boxH, 10);
      this.ctx.fill();
      this.ctx.stroke();

      let curY = startY + 16;

      this.ctx.font = `700 17px ${FONT_FAMILY}`;
      this.ctx.fillStyle = '#065F46';
      this.ctx.fillText(title, boxX + padX, curY);
      curY += 26;

      this.ctx.font = `700 19px ${FONT_FAMILY}`;
      this.ctx.fillStyle = '#0F172A';
      for (const l of coreLines) {
        this.ctx.fillText(l, boxX + padX, curY);
        curY += lineH19;
      }

      if (expLines.length > 0) {
        curY += 10;
        this.ctx.font = `normal 18px ${FONT_FAMILY}`;
        this.ctx.fillStyle = '#1E293B';
        for (const l of expLines) {
          this.ctx.fillText(l, boxX + padX, curY);
          curY += lineH18;
        }
      }

      if (bulletLines.length > 0) {
        curY += 10;
        this.ctx.font = `normal 18px ${FONT_FAMILY}`;
        this.ctx.fillStyle = '#334155';
        for (const l of bulletLines) {
          this.ctx.fillText(l, boxX + padX + 8, curY);
          curY += lineH18;
        }
      }

      if (tipLines.length > 0) {
        curY += 12;
        const tipH = tipLines.length * 24 + 14;
        this.ctx.fillStyle = '#FFFBEB';
        this.ctx.strokeStyle = '#FDE68A';
        this.ctx.lineWidth = 1;
        this.ctx.beginPath();
        this.ctx.roundRect(boxX + padX, curY, innerW, tipH, 6);
        this.ctx.fill();
        this.ctx.stroke();

        let tipY = curY + 8;
        this.ctx.font = `600 16px ${FONT_FAMILY}`;
        this.ctx.fillStyle = '#92400E';
        for (const l of tipLines) {
          this.ctx.fillText(l, boxX + padX + 10, tipY);
          tipY += 24;
        }
      }

      this.y = startY + boxH + 14;
      return;
    }

    // Fallback for very long multi-step derivations: paginate cleanly line-by-line
    this.ensureSpace(70);
    this.ctx.font = `700 17px ${FONT_FAMILY}`;
    this.ctx.fillStyle = '#065F46';
    this.ctx.fillText(title, boxX + padX, this.y);
    this.y += 26;

    this.drawTextLines(cleanLatexToUnicode(handNote.coreIdea), {
      x: boxX + padX,
      maxWidth: innerW,
      fontSize: 19,
      fontWeight: '700',
      color: '#0F172A',
      lineHeight: lineH19,
    });

    if (formattedExplanation) {
      this.y += 6;
      this.drawTextLines(formattedExplanation, {
        x: boxX + padX,
        maxWidth: innerW,
        fontSize: 18,
        color: '#1E293B',
        lineHeight: lineH18,
      });
    }

    if (bulletLines.length > 0) {
      this.y += 6;
      for (const b of handNote.bulletPoints || []) {
        this.drawTextLines(`• ${b}`, {
          x: boxX + padX + 8,
          maxWidth: innerW - 8,
          fontSize: 18,
          color: '#334155',
          lineHeight: lineH18,
        });
      }
    }

    if (handNote.memoryTip) {
      this.y += 8;
      this.drawTextLines(`মনে রাখার কৌশল: ${handNote.memoryTip}`, {
        x: boxX + padX,
        maxWidth: innerW,
        fontSize: 16,
        fontWeight: '600',
        color: '#92400E',
        lineHeight: 24,
      });
    }

    this.y += 12;
  }

  finalizeFooters(options?: { footerText?: string; watermarkText?: string }) {
    const total = this.pages.length;
    const footerLabel =
      options?.footerText?.trim() || 'জাতীয় শিক্ষাক্রম (NCTB) অনুসারী প্রশ্ন ও হ্যান্ড নোট';
    const watermark = options?.watermarkText?.trim();

    this.pages.forEach((canvas, idx) => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      if (watermark) {
        ctx.save();
        ctx.translate(PAGE_W / 2, PAGE_H / 2);
        ctx.rotate(-Math.PI / 5);
        ctx.globalAlpha = 0.055;
        ctx.font = `700 68px ${FONT_FAMILY}`;
        ctx.fillStyle = '#0F172A';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(watermark, 0, 0);
        ctx.restore();
      }

      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(MARGIN_X, PAGE_H - 58);
      ctx.lineTo(PAGE_W - MARGIN_X, PAGE_H - 58);
      ctx.stroke();

      ctx.font = `normal 16px ${FONT_FAMILY}`;
      ctx.fillStyle = '#64748B';
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
      ctx.fillText(footerLabel, MARGIN_X, PAGE_H - 46);

      ctx.textAlign = 'right';
      ctx.fillText(`পৃষ্ঠা ${toBnDigits(idx + 1)} / ${toBnDigits(total)}`, PAGE_W - MARGIN_X, PAGE_H - 46);
      ctx.textAlign = 'left';
    });
  }
}

export async function downloadQuestionPaperPdf(
  paper: GeneratedQuestionPaper,
  mode: QuestionViewMode
): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const showQuestions = mode === 'paper' || mode === 'combined';
  const showAnswers = mode === 'handnote' || mode === 'combined';
  const paperPattern = detectPaperPattern(paper.subject);
  const isBangla2nd = paperPattern === 'bangla_2nd';
  const isEnglish1st = paperPattern === 'english_1st';
  const isEnglish2nd = paperPattern === 'english_2nd';

  const shortHeading = isBangla2nd
    ? 'ব্যাকরণ সংক্ষিপ্ত ও প্রয়োগমূলক প্রশ্ন'
    : isEnglish1st
      ? 'Reading Test: Open-Ended Questions (Q&A)'
      : isEnglish2nd
        ? 'Grammar Short Practice'
        : paper.cqQuestions.length > 0
          ? 'খ বিভাগ: সংক্ষিপ্ত উত্তর প্রশ্ন'
          : 'সংক্ষিপ্ত উত্তর প্রশ্ন';

  const mcqHeading = isBangla2nd
    ? 'ব্যাকরণ বহুনির্বাচনী প্রশ্ন (MCQ)'
    : isEnglish1st
      ? 'Reading Test: Multiple Choice Questions (MCQ)'
      : isEnglish2nd
        ? 'Grammar MCQ'
        : paper.cqQuestions.length > 0
          ? 'গ বিভাগ: বহুনির্বাচনী প্রশ্ন (MCQ)'
          : 'বহুনির্বাচনী প্রশ্ন (MCQ)';

  const specialHeading = isBangla2nd
    ? 'নির্মিতি ও রচনামূলক অংশ'
    : isEnglish1st
      ? 'English 1st Paper: Reading & Writing Test'
      : isEnglish2nd
        ? 'English 2nd Paper: Grammar & Composition'
        : 'English Special: Grammar & Vocabulary';

  const paginator = new PdfPaginator();

  // Optional Institution Logo
  if (paper.logoDataUrl) {
    const logoImg = await loadDataUrlImage(paper.logoDataUrl);
    if (logoImg) {
      const maxH = 74;
      const ratio = logoImg.naturalWidth && logoImg.naturalHeight ? logoImg.naturalWidth / logoImg.naturalHeight : 1;
      const drawH = maxH;
      const drawW = Math.min(180, Math.round(drawH * ratio));
      paginator.ctx.drawImage(logoImg, (PAGE_W - drawW) / 2, paginator.y, drawW, drawH);
      paginator.y += drawH + 10;
    }
  }

  // Institutional Header
  paginator.drawTextLines(paper.institutionName, {
    x: PAGE_W / 2,
    fontSize: 30,
    fontWeight: '700',
    color: '#0F172A',
    align: 'center',
    lineHeight: 40,
  });

  paginator.drawTextLines(`${paper.examTitle} — ${paper.setCode}`, {
    x: PAGE_W / 2,
    fontSize: 22,
    fontWeight: '600',
    color: '#1E293B',
    align: 'center',
    lineHeight: 32,
  });

  paginator.drawTextLines(
    `শ্রেণি: ${paper.classLevel}  ·  বিষয়: ${paper.subject}  ·  অধ্যায়: ${paper.chapter}`,
    {
      x: PAGE_W / 2,
      fontSize: 19,
      color: '#475569',
      align: 'center',
      lineHeight: 28,
    }
  );

  paginator.y += 6;
  paginator.ctx.strokeStyle = '#CBD5E1';
  paginator.ctx.lineWidth = 1.5;
  paginator.ctx.beginPath();
  paginator.ctx.moveTo(MARGIN_X, paginator.y);
  paginator.ctx.lineTo(PAGE_W - MARGIN_X, paginator.y);
  paginator.ctx.stroke();
  paginator.y += 12;

  paginator.ctx.font = `600 18px ${FONT_FAMILY}`;
  paginator.ctx.fillStyle = '#0F172A';
  paginator.ctx.textAlign = 'left';
  paginator.ctx.fillText(`সময়: ${paper.duration}`, MARGIN_X, paginator.y);
  paginator.ctx.textAlign = 'center';
  paginator.ctx.fillText(
    mode === 'handnote'
      ? 'সহজ সরল হ্যান্ড নোট উত্তরপত্র'
      : mode === 'paper'
        ? 'প্রশ্নপত্র (NCTB)'
        : 'প্রশ্ন ও হ্যান্ড নোট গাইড',
    PAGE_W / 2,
    paginator.y
  );
  paginator.ctx.textAlign = 'right';
  paginator.ctx.fillText(`পূর্ণমান: ${toBnDigits(paper.totalMarks)}`, PAGE_W - MARGIN_X, paginator.y);
  paginator.ctx.textAlign = 'left';
  paginator.y += 32;

  paginator.ctx.strokeStyle = '#0F172A';
  paginator.ctx.lineWidth = 2.5;
  paginator.ctx.beginPath();
  paginator.ctx.moveTo(MARGIN_X, paginator.y);
  paginator.ctx.lineTo(PAGE_W - MARGIN_X, paginator.y);
  paginator.ctx.stroke();
  paginator.y += 12;

  // Creative Questions
  if (paper.cqQuestions.length > 0) {
    paginator.drawSectionHeader(
      'ক বিভাগ: সৃজনশীল প্রশ্ন',
      `(${toBnDigits(paper.cqQuestions.length)} × ১০ = ${toBnDigits(paper.cqQuestions.length * 10)} নম্বর)`
    );

    for (const cq of paper.cqQuestions) {
      paginator.ensureSpace(90);
      paginator.drawTextLines(`প্রশ্ন ${toBnDigits(cq.number)}। [${cq.topicTag} · ${cq.difficulty}]`, {
        fontSize: 20,
        fontWeight: '700',
        color: '#0F172A',
        lineHeight: 30,
      });

      if (showQuestions) {
        paginator.drawTextLines(cq.stem, {
          fontSize: 20,
          color: '#1E293B',
          lineHeight: 30,
        });
        paginator.y += 6;
        if (cq.svgDiagram) {
          await paginator.drawSvgDiagram(cq.svgDiagram, cq.diagramCaption);
        }
      }

      for (const sq of cq.subQuestions) {
        paginator.ensureSpace(48);
        paginator.drawTextLines(
          `(${sq.label}) ${sq.question}  [${toBnDigits(sq.marks)}]`,
          {
            x: MARGIN_X + 20,
            maxWidth: CONTENT_W - 20,
            fontSize: 19,
            fontWeight: '600',
            color: '#0F172A',
            lineHeight: 28,
          }
        );
        paginator.y += 4;
        if (showAnswers) {
          paginator.drawHandNote(sq.handNote, `(${sq.label}) হ্যান্ড নোট উত্তর`, 24);
        }
      }
      paginator.y += 10;
    }
  }

  // Short Questions
  if (paper.shortQuestions.length > 0) {
    paginator.drawSectionHeader(
      shortHeading,
      `(${toBnDigits(paper.shortQuestions.length)}টি প্রশ্ন)`
    );

    for (const sq of paper.shortQuestions) {
      paginator.ensureSpace(64);
      paginator.drawTextLines(
        `${toBnDigits(sq.number)}। ${sq.question}  [${toBnDigits(sq.marks)} · ${sq.difficulty}]`,
        {
          fontSize: 20,
          fontWeight: '600',
          color: '#0F172A',
          lineHeight: 30,
        }
      );
      paginator.y += 4;

      if (showQuestions && sq.svgDiagram) {
        await paginator.drawSvgDiagram(sq.svgDiagram, sq.diagramCaption);
      }

      if (showAnswers) {
        paginator.drawHandNote(sq.handNote, 'সহজ হ্যান্ড নোট উত্তর', 16);
      }
      paginator.y += 8;
    }
  }

  // MCQ Questions
  if (paper.mcqQuestions.length > 0) {
    paginator.drawSectionHeader(
      mcqHeading,
      `(${toBnDigits(paper.mcqQuestions.length)}টি প্রশ্ন)`
    );

    for (const mcq of paper.mcqQuestions) {
      paginator.ensureSpace(110);
      paginator.drawTextLines(
        `${toBnDigits(mcq.number)}। ${mcq.question}  [${mcq.difficulty}]`,
        {
          fontSize: 20,
          fontWeight: '600',
          color: '#0F172A',
          lineHeight: 30,
        }
      );
      paginator.y += 4;

      if (showQuestions && mcq.svgDiagram) {
        await paginator.drawSvgDiagram(mcq.svgDiagram, mcq.diagramCaption);
      }

      if (showQuestions) {
        const colW = (CONTENT_W - 36) / 2;
        for (let r = 0; r < mcq.options.length; r += 2) {
          const leftOpt = mcq.options[r];
          const rightOpt = mcq.options[r + 1];
          const leftText = `(${leftOpt.label}) ${cleanLatexToUnicode(leftOpt.text)}`;
          const rightText = rightOpt ? `(${rightOpt.label}) ${cleanLatexToUnicode(rightOpt.text)}` : '';

          paginator.ctx.font = `normal 18px ${FONT_FAMILY}`;
          const lLines = wrapLines(paginator.ctx, leftText, colW - 16);
          const rLines = rightOpt ? wrapLines(paginator.ctx, rightText, colW - 16) : [];
          const rowH = Math.max(lLines.length, rLines.length, 1) * 26 + 10;

          paginator.ensureSpace(rowH + 6);
          const rowY = paginator.y;

          const drawOptBox = (optLabel: string, lines: string[], bx: number) => {
            const isCorrect = showAnswers && optLabel === mcq.correctLabel;
            paginator.ctx.fillStyle = isCorrect ? '#ECFDF5' : '#FFFFFF';
            paginator.ctx.strokeStyle = isCorrect ? '#10B981' : '#E2E8F0';
            paginator.ctx.lineWidth = isCorrect ? 2 : 1;
            paginator.ctx.beginPath();
            paginator.ctx.roundRect(bx, rowY, colW, rowH, 6);
            paginator.ctx.fill();
            paginator.ctx.stroke();

            paginator.ctx.font = `${isCorrect ? '700' : 'normal'} 18px ${FONT_FAMILY}`;
            paginator.ctx.fillStyle = isCorrect ? '#065F46' : '#1E293B';
            let ty = rowY + 6;
            for (const l of lines) {
              paginator.ctx.fillText(l, bx + 10, ty);
              ty += 26;
            }
          };

          drawOptBox(leftOpt.label, lLines, MARGIN_X + 18);
          if (rightOpt) {
            drawOptBox(rightOpt.label, rLines, MARGIN_X + 18 + colW + 18);
          }
          paginator.y = rowY + rowH + 8;
        }
      }

      if (showAnswers) {
        paginator.drawHandNote(
          mcq.handNote,
          `সঠিক উত্তর: (${mcq.correctLabel}) · হ্যান্ড নোট ব্যাখ্যা`,
          18
        );
      }
      paginator.y += 8;
    }
  }

  // Specialized Syllabus Items (Bangla 2nd Nirmiti / English 1st & 2nd)
  if (paper.englishItems.length > 0) {
    paginator.drawSectionHeader(
      specialHeading,
      isBangla2nd
        ? `(${toBnDigits(paper.englishItems.length)}টি প্রশ্ন)`
        : `(${toBnDigits(paper.englishItems.length)} items)`
    );

    for (const item of paper.englishItems) {
      paginator.ensureSpace(80);
      paginator.drawTextLines(
        `${isBangla2nd ? toBnDigits(item.number) : item.number}. [${item.category} · ${item.subType} · ${item.difficulty}]  [${isBangla2nd ? toBnDigits(item.marks) : item.marks}]`,
        {
          fontSize: 18,
          fontWeight: '700',
          color: '#334155',
          lineHeight: 26,
        }
      );

      if (showQuestions) {
        paginator.drawTextLines(item.instruction, {
          x: MARGIN_X + 16,
          maxWidth: CONTENT_W - 16,
          fontSize: 18,
          italic: true,
          color: '#475569',
          lineHeight: 26,
        });
        paginator.drawTextLines(item.promptText, {
          x: MARGIN_X + 16,
          maxWidth: CONTENT_W - 16,
          fontSize: 20,
          color: '#0F172A',
          lineHeight: 30,
        });
        if (item.options && item.options.length > 0) {
          paginator.drawTextLines(item.options.join('   |   '), {
            x: MARGIN_X + 20,
            maxWidth: CONTENT_W - 20,
            fontSize: 17,
            color: '#334155',
            lineHeight: 25,
          });
        }
      }

      if (showAnswers) {
        paginator.drawHandNote(
          item.handNote,
          isBangla2nd
            ? `মূল উত্তর: ${item.correctAnswer} · হ্যান্ড নোট সমাধান`
            : `Answer: ${item.correctAnswer} · বাংলা হ্যান্ড নোট`,
          16
        );
      }
      paginator.y += 8;
    }
  }

  paginator.finalizeFooters({
    footerText: paper.footerText,
    watermarkText: paper.watermarkText,
  });

  // Assemble multi-page A4 PDF
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  paginator.pages.forEach((canvas, idx) => {
    if (idx > 0) {
      pdf.addPage('a4', 'portrait');
    }
    const imgData = canvas.toDataURL('image/jpeg', 0.94);
    pdf.addImage(imgData, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
  });

  const blob = pdf.output('blob');
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeSub = paper.subject.replace(/\s+/g, '_');
  const suffix = mode === 'paper' ? 'প্রশ্নপত্র' : mode === 'handnote' ? 'হ্যান্ড_নোট_উত্তর' : 'প্রশ্ন_ও_হ্যান্ড_নোট';
  a.href = url;
  a.download = `${safeSub}_${suffix}.pdf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Student Hand-Note Booklet / Lecture Sheet PDF
 * Focuses strictly on Core Ideas, Formulas/Equations, Bullet Notes, Memory Tips, and Diagrams.
 */
export async function downloadHandNoteBookletPdf(paper: GeneratedQuestionPaper): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const paginator = new PdfPaginator();

  if (paper.logoDataUrl) {
    const logoImg = await loadDataUrlImage(paper.logoDataUrl);
    if (logoImg) {
      const drawH = 68;
      const ratio = logoImg.naturalWidth && logoImg.naturalHeight ? logoImg.naturalWidth / logoImg.naturalHeight : 1;
      const drawW = Math.min(160, Math.round(drawH * ratio));
      paginator.ctx.drawImage(logoImg, (PAGE_W - drawW) / 2, paginator.y, drawW, drawH);
      paginator.y += drawH + 10;
    }
  }

  paginator.drawTextLines(paper.institutionName, {
    x: PAGE_W / 2,
    fontSize: 28,
    fontWeight: '700',
    color: '#0F172A',
    align: 'center',
    lineHeight: 38,
  });

  paginator.drawTextLines(`লেকচার শিট ও হ্যান্ড-নোট বুকলেট — ${paper.subject}`, {
    x: PAGE_W / 2,
    fontSize: 21,
    fontWeight: '700',
    color: '#065F46',
    align: 'center',
    lineHeight: 30,
  });

  paginator.drawTextLines(
    `শ্রেণি: ${paper.classLevel}  ·  অধ্যায়: ${paper.chapter}`,
    {
      x: PAGE_W / 2,
      fontSize: 18,
      color: '#475569',
      align: 'center',
      lineHeight: 26,
    }
  );

  paginator.y += 8;
  paginator.ctx.strokeStyle = '#059669';
  paginator.ctx.lineWidth = 2;
  paginator.ctx.beginPath();
  paginator.ctx.moveTo(MARGIN_X, paginator.y);
  paginator.ctx.lineTo(PAGE_W - MARGIN_X, paginator.y);
  paginator.ctx.stroke();
  paginator.y += 16;

  let noteNum = 1;

  for (const cq of paper.cqQuestions) {
    paginator.drawSectionHeader(
      `টপিক ${toBnDigits(noteNum++)}: ${cq.topicTag || `প্রশ্ন ${toBnDigits(cq.number)}`}`,
      `সৃজনশীল কনসেপ্ট নোট`
    );
    if (cq.svgDiagram) {
      await paginator.drawSvgDiagram(cq.svgDiagram, cq.diagramCaption);
    }
    for (const sq of cq.subQuestions) {
      paginator.drawHandNote(
        sq.handNote,
        `(${sq.label}) ${sq.cognitiveLevel} — ${cleanLatexToUnicode(sq.question)}`,
        0
      );
    }
  }

  if (paper.shortQuestions.length > 0) {
    paginator.drawSectionHeader('গুরুত্বপূর্ণ কনসেপ্ট ও সংক্ষিপ্ত নোট', `${toBnDigits(paper.shortQuestions.length)}টি পয়েন্ট`);
    for (const sq of paper.shortQuestions) {
      if (sq.svgDiagram) {
        await paginator.drawSvgDiagram(sq.svgDiagram, sq.diagramCaption);
      }
      paginator.drawHandNote(
        sq.handNote,
        `${toBnDigits(sq.number)}। ${cleanLatexToUnicode(sq.question)}`,
        0
      );
    }
  }

  if (paper.mcqQuestions.length > 0) {
    paginator.drawSectionHeader('বহুনির্বাচনী কুইক ফ্যাক্টস ও সূত্র নোট', `${toBnDigits(paper.mcqQuestions.length)}টি ফ্যাক্ট`);
    for (const mcq of paper.mcqQuestions) {
      const correctOpt = mcq.options.find((o) => o.label === mcq.correctLabel);
      const ansText = correctOpt ? `${mcq.correctLabel}) ${correctOpt.text}` : mcq.correctLabel;
      paginator.drawHandNote(
        mcq.handNote,
        `${toBnDigits(mcq.number)}। সঠিক উত্তর (${cleanLatexToUnicode(ansText)}) — ${cleanLatexToUnicode(mcq.question)}`,
        0
      );
    }
  }

  if (paper.englishItems.length > 0) {
    paginator.drawSectionHeader('Grammar, Passage ও রচনা নোট', `${toBnDigits(paper.englishItems.length)}টি আইটেম`);
    for (const item of paper.englishItems) {
      paginator.drawHandNote(
        item.handNote,
        `${toBnDigits(item.number)}। [${item.category}] ${cleanLatexToUnicode(item.correctAnswer)}`,
        0
      );
    }
  }

  paginator.finalizeFooters({
    footerText: paper.footerText || `${paper.institutionName} · স্টুডেন্ট হ্যান্ড নোট বুকলেট`,
    watermarkText: paper.watermarkText,
  });

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  paginator.pages.forEach((canvas, idx) => {
    if (idx > 0) pdf.addPage('a4', 'portrait');
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.94), 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
  });

  const blob = pdf.output('blob');
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeSub = paper.subject.replace(/\s+/g, '_');
  a.href = url;
  a.download = `${safeSub}_হ্যান্ড_নোট_বুকলেট.pdf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Printable A4 OMR Bubble Sheet PDF matching the paper's MCQ count (minimum 20 bubbles).
 */
export async function downloadOmrSheetPdf(paper: GeneratedQuestionPaper): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const totalMcq = Math.max(20, Math.min(100, paper.mcqQuestions.length || 30));
  const paginator = new PdfPaginator();
  const ctx = paginator.ctx;

  // Corner fiducial marks for crisp photo/OMR alignment
  const drawFiducials = (pageCtx: CanvasRenderingContext2D) => {
    pageCtx.fillStyle = '#0F172A';
    const sz = 20;
    pageCtx.fillRect(36, 36, sz, sz);
    pageCtx.fillRect(PAGE_W - 36 - sz, 36, sz, sz);
    pageCtx.fillRect(36, PAGE_H - 36 - sz, sz, sz);
    pageCtx.fillRect(PAGE_W - 36 - sz, PAGE_H - 36 - sz, sz, sz);
  };
  drawFiducials(ctx);

  if (paper.logoDataUrl) {
    const logoImg = await loadDataUrlImage(paper.logoDataUrl);
    if (logoImg) {
      const drawH = 56;
      const ratio = logoImg.naturalWidth && logoImg.naturalHeight ? logoImg.naturalWidth / logoImg.naturalHeight : 1;
      const drawW = Math.min(140, Math.round(drawH * ratio));
      ctx.drawImage(logoImg, (PAGE_W - drawW) / 2, paginator.y, drawW, drawH);
      paginator.y += drawH + 8;
    }
  }

  paginator.drawTextLines(paper.institutionName, {
    x: PAGE_W / 2,
    fontSize: 28,
    fontWeight: '700',
    color: '#0F172A',
    align: 'center',
    lineHeight: 36,
  });
  paginator.drawTextLines(`OMR উত্তরপত্র (MCQ Bubble Sheet) — ${paper.examTitle} (${paper.setCode})`, {
    x: PAGE_W / 2,
    fontSize: 20,
    fontWeight: '700',
    color: '#065F46',
    align: 'center',
    lineHeight: 28,
  });
  paginator.drawTextLines(
    `শ্রেণি: ${paper.classLevel}  ·  বিষয়: ${paper.subject}  ·  মোট MCQ: ${toBnDigits(totalMcq)}টি`,
    {
      x: PAGE_W / 2,
      fontSize: 17,
      color: '#475569',
      align: 'center',
      lineHeight: 24,
    }
  );

  paginator.y += 10;
  // Student Info Box
  const infoBoxY = paginator.y;
  const infoBoxH = 128;
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.8;
  ctx.strokeRect(MARGIN_X, infoBoxY, CONTENT_W, infoBoxH);

  ctx.font = `600 18px ${FONT_FAMILY}`;
  ctx.fillStyle = '#0F172A';
  ctx.textAlign = 'left';
  ctx.fillText('শিক্ষার্থীর নাম: _____________________________________________', MARGIN_X + 20, infoBoxY + 22);
  ctx.fillText('রোল নম্বর: ___________________', MARGIN_X + 20, infoBoxY + 62);
  ctx.fillText('রেজিস্ট্রেশন / শ্রেণি: ___________________', MARGIN_X + 430, infoBoxY + 62);
  ctx.font = `normal 15px ${FONT_FAMILY}`;
  ctx.fillStyle = '#475569';
  ctx.fillText('নির্দেশনা: সঠিক বৃত্তটি (ক/খ/গ/ঘ) কালো বলপয়েন্ট কলম দিয়ে সম্পূর্ণ ভরাট করো। একাধিক বৃত্ত ভরাট করলে উত্তর বাতিল হবে।', MARGIN_X + 20, infoBoxY + 98);

  paginator.y = infoBoxY + infoBoxH + 24;

  // Bubble grid: 3 columns, 25 rows per page max -> 75 per page!
  const cols = totalMcq <= 40 ? 2 : 3;
  const colGap = 28;
  const colW = (CONTENT_W - colGap * (cols - 1)) / cols;
  const rowH = 44;
  const rowsPerColPerPage = Math.floor((PAGE_H - MARGIN_BOTTOM - paginator.y - 40) / rowH);
  const itemsPerPage = rowsPerColPerPage * cols;
  const labels: Array<'ক' | 'খ' | 'গ' | 'ঘ'> = ['ক', 'খ', 'গ', 'ঘ'];

  for (let startIdx = 0; startIdx < totalMcq; startIdx += itemsPerPage) {
    if (startIdx > 0) {
      paginator.addPage();
      drawFiducials(paginator.ctx);
      paginator.y = MARGIN_TOP + 12;
    }

    const pageCtx = paginator.ctx;
    const gridTopY = paginator.y;
    const endIdx = Math.min(totalMcq, startIdx + itemsPerPage);
    const countOnPage = endIdx - startIdx;
    const rowsNeeded = Math.ceil(countOnPage / cols);

    for (let c = 0; c < cols; c++) {
      const colX = MARGIN_X + c * (colW + colGap);
      // Column header bar
      pageCtx.fillStyle = '#F1F5F9';
      pageCtx.strokeStyle = '#94A3B8';
      pageCtx.lineWidth = 1.2;
      pageCtx.fillRect(colX, gridTopY, colW, 34);
      pageCtx.strokeRect(colX, gridTopY, colW, 34);

      pageCtx.font = `700 16px ${FONT_FAMILY}`;
      pageCtx.fillStyle = '#0F172A';
      pageCtx.textAlign = 'left';
      pageCtx.fillText('নং', colX + 12, gridTopY + 8);
      labels.forEach((lbl, lIdx) => {
        const cx = colX + 74 + lIdx * Math.min(58, (colW - 88) / 4);
        pageCtx.textAlign = 'center';
        pageCtx.fillText(lbl, cx, gridTopY + 8);
      });
      pageCtx.textAlign = 'left';

      for (let r = 0; r < rowsNeeded; r++) {
        const qIndex = startIdx + c * rowsNeeded + r;
        if (qIndex >= endIdx) continue;
        const ry = gridTopY + 34 + r * rowH;

        pageCtx.strokeStyle = '#CBD5E1';
        pageCtx.lineWidth = 1;
        pageCtx.strokeRect(colX, ry, colW, rowH);

        if (r % 2 === 1) {
          pageCtx.fillStyle = '#F8FAFC';
          pageCtx.fillRect(colX + 1, ry + 1, colW - 2, rowH - 2);
        }

        pageCtx.font = `700 17px ${FONT_FAMILY}`;
        pageCtx.fillStyle = '#0F172A';
        pageCtx.textAlign = 'left';
        pageCtx.fillText(`${toBnDigits(qIndex + 1)}`, colX + 12, ry + 13);

        labels.forEach((lbl, lIdx) => {
          const cx = colX + 74 + lIdx * Math.min(58, (colW - 88) / 4);
          const cy = ry + rowH / 2;
          pageCtx.beginPath();
          pageCtx.arc(cx, cy, 14, 0, Math.PI * 2);
          pageCtx.fillStyle = '#FFFFFF';
          pageCtx.fill();
          pageCtx.strokeStyle = '#334155';
          pageCtx.lineWidth = 1.6;
          pageCtx.stroke();

          pageCtx.font = `600 13px ${FONT_FAMILY}`;
          pageCtx.fillStyle = '#64748B';
          pageCtx.textAlign = 'center';
          pageCtx.textBaseline = 'middle';
          pageCtx.fillText(lbl, cx, cy + 1);
          pageCtx.textBaseline = 'top';
        });
      }
    }
  }

  paginator.finalizeFooters({
    footerText: paper.footerText || `${paper.institutionName} · OMR উত্তরপত্র`,
    watermarkText: paper.watermarkText,
  });

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  paginator.pages.forEach((canvas, idx) => {
    if (idx > 0) pdf.addPage('a4', 'portrait');
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.95), 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
  });

  const blob = pdf.output('blob');
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeSub = paper.subject.replace(/\s+/g, '_');
  a.href = url;
  a.download = `${safeSub}_OMR_Sheet.pdf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
