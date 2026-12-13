import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  ShadingType,
  TextRun,
} from 'docx';
import { detectPaperPattern } from '../data/curriculum';
import type { GeneratedQuestionPaper, HandNoteAnswer, QuestionViewMode } from '../types/question';
import { toBnDigits } from './bengali';
import { cleanLatexToUnicode, formatStepLines } from './mathFormat';

function cleanLatexForWord(text: string): string {
  return cleanLatexToUnicode(text);
}

async function dataUrlToPngLogo(
  dataUrl: string
): Promise<{ data: Uint8Array; width: number; height: number } | null> {
  try {
    if (!dataUrl || !dataUrl.startsWith('data:image/')) return null;
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = (err) => reject(err);
      image.src = dataUrl;
    });
    const maxH = 68;
    const ratio = img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 1;
    const height = maxH;
    const width = Math.min(160, Math.max(24, Math.round(height * ratio)));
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

async function svgToPngBytes(svgString: string): Promise<Uint8Array | null> {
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

    const width = 640;
    const ratio = img.naturalHeight && img.naturalWidth ? img.naturalHeight / img.naturalWidth : 230 / 420;
    const height = Math.round(width * ratio);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      URL.revokeObjectURL(url);
      return null;
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    URL.revokeObjectURL(url);

    const pngBlob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!pngBlob) return null;
    const buffer = await pngBlob.arrayBuffer();
    return new Uint8Array(buffer);
  } catch {
    return null;
  }
}

function buildHandNoteParagraphs(handNote: HandNoteAnswer, titlePrefix = 'হ্যান্ড নোট উত্তর'): Paragraph[] {
  const items: Paragraph[] = [
    new Paragraph({
      spacing: { before: 80, after: 40 },
      shading: { type: ShadingType.CLEAR, fill: 'ECFDF5' },
      border: {
        top: { style: BorderStyle.SINGLE, size: 4, color: 'A7F3D0' },
        bottom: { style: BorderStyle.SINGLE, size: 4, color: 'A7F3D0' },
        left: { style: BorderStyle.SINGLE, size: 4, color: 'A7F3D0' },
        right: { style: BorderStyle.SINGLE, size: 4, color: 'A7F3D0' },
      },
      children: [
        new TextRun({
          text: `${titlePrefix}: `,
          bold: true,
          color: '065F46',
          size: 21,
        }),
        new TextRun({
          text: cleanLatexForWord(handNote.coreIdea),
          bold: true,
          color: '0F172A',
          size: 21,
        }),
      ],
    }),
  ];

  const stepLines = handNote.explanation
    ? formatStepLines(handNote.explanation)
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
    : [];

  for (const stepLine of stepLines) {
    items.push(
      new Paragraph({
        spacing: { before: 30, after: 30 },
        indent: { left: 240 },
        children: [
          new TextRun({
            text: cleanLatexForWord(stepLine),
            size: 20,
            color: '1E293B',
          }),
        ],
      })
    );
  }

  for (const pt of handNote.bulletPoints || []) {
    items.push(
      new Paragraph({
        spacing: { before: 20, after: 20 },
        indent: { left: 420 },
        children: [
          new TextRun({
            text: `• ${cleanLatexForWord(pt)}`,
            size: 19,
            color: '334155',
          }),
        ],
      })
    );
  }

  if (handNote.memoryTip) {
    items.push(
      new Paragraph({
        spacing: { before: 30, after: 80 },
        indent: { left: 240 },
        children: [
          new TextRun({
            text: 'মনে রাখার টিপস: ',
            bold: true,
            size: 19,
            color: 'B45309',
          }),
          new TextRun({
            text: cleanLatexForWord(handNote.memoryTip),
            italics: true,
            size: 19,
            color: '78350F',
          }),
        ],
      })
    );
  }

  return items;
}

export async function downloadQuestionPaperDocx(
  paper: GeneratedQuestionPaper,
  mode: QuestionViewMode
): Promise<void> {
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
          ? 'খ বিভাগ: সংক্ষিপ্ত প্রশ্ন (Short Questions)'
          : 'সংক্ষিপ্ত প্রশ্ন (Short Questions)';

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
        : 'ইংরেজি বিশেষ অংশ: Grammar & Vocabulary';

  const children: Paragraph[] = [];

  if (paper.logoDataUrl) {
    const logo = await dataUrlToPngLogo(paper.logoDataUrl);
    if (logo) {
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 80 },
          children: [
            new ImageRun({
              type: 'png',
              data: logo.data,
              transformation: { width: logo.width, height: logo.height },
            }),
          ],
        })
      );
    }
  }

  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 60 },
      children: [
        new TextRun({
          text: paper.institutionName,
          bold: true,
          size: 32,
          color: '0F172A',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 60 },
      children: [
        new TextRun({
          text: `${paper.examTitle} — ${paper.setCode}`,
          bold: true,
          size: 24,
          color: '334155',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 120 },
      children: [
        new TextRun({
          text: `শ্রেণি: ${paper.classLevel}  |  বিষয়: ${paper.subject}  |  অধ্যায়: ${paper.chapter}`,
          size: 21,
          color: '475569',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 200 },
      border: {
        bottom: { style: BorderStyle.SINGLE, size: 6, color: 'CBD5E1' },
      },
      children: [
        new TextRun({
          text: `সময়: ${paper.duration}    |    পূর্ণমান: ${toBnDigits(paper.totalMarks)}    |    কাঠিন্য: সহজ ${toBnDigits(paper.summary.easyPercent)}% · মধ্যমান ${toBnDigits(paper.summary.mediumPercent)}% · কঠিন ${toBnDigits(paper.summary.hardPercent)}%`,
          size: 20,
          color: '475569',
        }),
      ],
    })
  );

  if (paper.watermarkText?.trim()) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 100 },
        children: [
          new TextRun({
            text: `ওয়াটারমার্ক: ${paper.watermarkText.trim()}`,
            italics: true,
            size: 16,
            color: '94A3B8',
          }),
        ],
      })
    );
  }

  if (mode === 'handnote') {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 120, after: 120 },
        children: [
          new TextRun({
            text: 'সহজ সরল হ্যান্ড নোট উত্তরপত্র',
            bold: true,
            color: '065F46',
            size: 26,
          }),
        ],
      })
    );
  }

  // Creative Questions
  if (paper.cqQuestions.length > 0) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 200, after: 100 },
        children: [
          new TextRun({
            text: 'ক বিভাগ: সৃজনশীল প্রশ্ন (Creative Questions)',
            bold: true,
            size: 25,
            color: '0F172A',
          }),
        ],
      })
    );

    for (const cq of paper.cqQuestions) {
      children.push(
        new Paragraph({
          spacing: { before: 140, after: 60 },
          children: [
            new TextRun({
              text: `প্রশ্ন ${toBnDigits(cq.number)}. `,
              bold: true,
              size: 22,
              color: '0F172A',
            }),
            new TextRun({
              text: `[${cq.difficulty}] `,
              bold: true,
              size: 18,
              color: '64748B',
            }),
            new TextRun({
              text: cleanLatexForWord(cq.stem),
              size: 21,
              color: '0F172A',
            }),
          ],
        })
      );

      if (showQuestions && cq.svgDiagram) {
        const pngBytes = await svgToPngBytes(cq.svgDiagram);
        if (pngBytes) {
          children.push(
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { before: 60, after: 40 },
              children: [
                new ImageRun({
                  type: 'png',
                  data: pngBytes,
                  transformation: { width: 340, height: 190 },
                }),
              ],
            })
          );
          if (cq.diagramCaption) {
            children.push(
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: 80 },
                children: [
                  new TextRun({
                    text: cq.diagramCaption,
                    italics: true,
                    size: 18,
                    color: '475569',
                  }),
                ],
              })
            );
          }
        }
      }

      for (const sq of cq.subQuestions) {
        children.push(
          new Paragraph({
            spacing: { before: 50, after: 40 },
            indent: { left: 240 },
            children: [
              new TextRun({
                text: `(${sq.label}) `,
                bold: true,
                size: 21,
                color: '0F172A',
              }),
              new TextRun({
                text: cleanLatexForWord(sq.question),
                size: 21,
                color: '1E293B',
              }),
              new TextRun({
                text: `  [${toBnDigits(sq.marks)}]`,
                bold: true,
                size: 19,
                color: '475569',
              }),
            ],
          })
        );

        if (showAnswers) {
          children.push(...buildHandNoteParagraphs(sq.handNote, `(${sq.label}) হ্যান্ড নোট`));
        }
      }
    }
  }

  // Short Questions
  if (paper.shortQuestions.length > 0) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 220, after: 100 },
        children: [
          new TextRun({
            text: shortHeading,
            bold: true,
            size: 25,
            color: '0F172A',
          }),
        ],
      })
    );

    for (const sq of paper.shortQuestions) {
      children.push(
        new Paragraph({
          spacing: { before: 100, after: 50 },
          children: [
            new TextRun({
              text: `${toBnDigits(sq.number)}. `,
              bold: true,
              size: 21,
            }),
            new TextRun({
              text: cleanLatexForWord(sq.question),
              size: 21,
            }),
            new TextRun({
              text: `  [${toBnDigits(sq.marks)} · ${sq.difficulty}]`,
              size: 18,
              color: '64748B',
            }),
          ],
        })
      );

      if (showQuestions && sq.svgDiagram) {
        const pngBytes = await svgToPngBytes(sq.svgDiagram);
        if (pngBytes) {
          children.push(
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { before: 40, after: 60 },
              children: [
                new ImageRun({
                  type: 'png',
                  data: pngBytes,
                  transformation: { width: 320, height: 180 },
                }),
              ],
            })
          );
        }
      }

      if (showAnswers) {
        children.push(...buildHandNoteParagraphs(sq.handNote, 'হ্যান্ড নোট উত্তর'));
      }
    }
  }

  // MCQ Questions
  if (paper.mcqQuestions.length > 0) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 220, after: 100 },
        children: [
          new TextRun({
            text: mcqHeading,
            bold: true,
            size: 25,
            color: '0F172A',
          }),
        ],
      })
    );

    for (const mcq of paper.mcqQuestions) {
      children.push(
        new Paragraph({
          spacing: { before: 100, after: 40 },
          children: [
            new TextRun({
              text: `${toBnDigits(mcq.number)}. `,
              bold: true,
              size: 21,
            }),
            new TextRun({
              text: cleanLatexForWord(mcq.question),
              size: 21,
            }),
            new TextRun({
              text: `  [${mcq.difficulty}]`,
              size: 18,
              color: '64748B',
            }),
          ],
        })
      );

      if (showQuestions && mcq.svgDiagram) {
        const pngBytes = await svgToPngBytes(mcq.svgDiagram);
        if (pngBytes) {
          children.push(
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { before: 40, after: 60 },
              children: [
                new ImageRun({
                  type: 'png',
                  data: pngBytes,
                  transformation: { width: 300, height: 170 },
                }),
              ],
            })
          );
        }
      }

      const optsText = mcq.options.map((o) => `(${o.label}) ${cleanLatexForWord(o.text)}`).join('    ');
      children.push(
        new Paragraph({
          spacing: { before: 20, after: 50 },
          indent: { left: 240 },
          children: [
            new TextRun({
              text: optsText,
              size: 20,
              color: '1E293B',
            }),
          ],
        })
      );

      if (showAnswers) {
        children.push(
          new Paragraph({
            spacing: { before: 20, after: 20 },
            indent: { left: 240 },
            children: [
              new TextRun({
                text: `সঠিক উত্তর: (${mcq.correctLabel})`,
                bold: true,
                color: '059669',
                size: 20,
              }),
            ],
          })
        );
        children.push(...buildHandNoteParagraphs(mcq.handNote, 'ব্যাখ্যা ও হ্যান্ড নোট'));
      }
    }
  }

  // Specialized Syllabus Items (Bangla 2nd Nirmiti / English 1st & 2nd)
  if (paper.englishItems.length > 0) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 220, after: 100 },
        children: [
          new TextRun({
            text: specialHeading,
            bold: true,
            size: 25,
            color: '0F172A',
          }),
        ],
      })
    );

    for (const item of paper.englishItems) {
      children.push(
        new Paragraph({
          spacing: { before: 100, after: 30 },
          children: [
            new TextRun({
              text: `${isBangla2nd ? toBnDigits(item.number) : item.number}. [${item.category} · ${item.subType}] `,
              bold: true,
              size: 20,
              color: '334155',
            }),
            new TextRun({
              text: item.instruction,
              italics: true,
              size: 20,
              color: '475569',
            }),
            new TextRun({
              text: `  [${isBangla2nd ? toBnDigits(item.marks) : item.marks}]`,
              bold: true,
              size: 19,
            }),
          ],
        }),
        new Paragraph({
          spacing: { before: 20, after: 40 },
          indent: { left: 240 },
          children: [
            new TextRun({
              text: cleanLatexForWord(item.promptText),
              size: 21,
              color: '0F172A',
            }),
          ],
        })
      );

      if (item.options && item.options.length > 0) {
        children.push(
          new Paragraph({
            spacing: { after: 40 },
            indent: { left: 320 },
            children: [
              new TextRun({
                text: item.options.join('   |   '),
                size: 19,
                color: '334155',
              }),
            ],
          })
        );
      }

      if (showAnswers) {
        children.push(
          new Paragraph({
            spacing: { before: 20, after: 20 },
            indent: { left: 240 },
            children: [
              new TextRun({
                text: isBangla2nd ? `মূল উত্তর: ${item.correctAnswer}` : `Answer: ${item.correctAnswer}`,
                bold: true,
                color: '059669',
                size: 20,
              }),
            ],
          })
        );
        children.push(...buildHandNoteParagraphs(item.handNote, 'সহজ বাংলা হ্যান্ড নোট'));
      }
    }
  }

  const footerLabel =
    paper.footerText?.trim() || `${paper.institutionName} · জাতীয় শিক্ষাক্রম (NCTB) অনুসারী প্রশ্ন ও হ্যান্ড নোট`;

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: {
            font: 'Nirmala UI',
          },
        },
      },
    },
    sections: [
      {
        properties: {},
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: footerLabel,
                    size: 17,
                    color: '64748B',
                  }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeSub = paper.subject.replace(/\s+/g, '_');
  const suffix = mode === 'paper' ? 'প্রশ্নপত্র' : mode === 'handnote' ? 'হ্যান্ড_নোট_উত্তর' : 'প্রশ্ন_ও_হ্যান্ড_নোট';
  a.href = url;
  a.download = `${safeSub}_${suffix}.docx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Student Hand-Note Booklet / Lecture Sheet (.docx)
 */
export async function downloadHandNoteBookletDocx(paper: GeneratedQuestionPaper): Promise<void> {
  const children: Paragraph[] = [];

  if (paper.logoDataUrl) {
    const logo = await dataUrlToPngLogo(paper.logoDataUrl);
    if (logo) {
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 80 },
          children: [
            new ImageRun({
              type: 'png',
              data: logo.data,
              transformation: { width: logo.width, height: logo.height },
            }),
          ],
        })
      );
    }
  }

  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 60 },
      children: [
        new TextRun({
          text: paper.institutionName,
          bold: true,
          size: 30,
          color: '0F172A',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 60 },
      children: [
        new TextRun({
          text: `লেকচার শিট ও হ্যান্ড-নোট বুকলেট — ${paper.subject}`,
          bold: true,
          size: 24,
          color: '065F46',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 180 },
      border: {
        bottom: { style: BorderStyle.SINGLE, size: 6, color: '059669' },
      },
      children: [
        new TextRun({
          text: `শ্রেণি: ${paper.classLevel}  |  অধ্যায়: ${paper.chapter}`,
          size: 20,
          color: '475569',
        }),
      ],
    })
  );

  let topicIdx = 1;
  for (const cq of paper.cqQuestions) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 180, after: 80 },
        children: [
          new TextRun({
            text: `টপিক ${toBnDigits(topicIdx++)}: ${cq.topicTag || `প্রশ্ন ${toBnDigits(cq.number)}`}`,
            bold: true,
            size: 24,
            color: '0F172A',
          }),
        ],
      })
    );
    if (cq.svgDiagram) {
      const pngBytes = await svgToPngBytes(cq.svgDiagram);
      if (pngBytes) {
        children.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 40, after: 60 },
            children: [
              new ImageRun({
                type: 'png',
                data: pngBytes,
                transformation: { width: 320, height: 180 },
              }),
            ],
          })
        );
      }
    }
    for (const sq of cq.subQuestions) {
      children.push(...buildHandNoteParagraphs(sq.handNote, `(${sq.label}) ${cleanLatexForWord(sq.question)}`));
    }
  }

  if (paper.shortQuestions.length > 0) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 200, after: 80 },
        children: [
          new TextRun({
            text: 'গুরুত্বপূর্ণ কনসেপ্ট ও সংক্ষিপ্ত নোট',
            bold: true,
            size: 24,
            color: '0F172A',
          }),
        ],
      })
    );
    for (const sq of paper.shortQuestions) {
      children.push(...buildHandNoteParagraphs(sq.handNote, `${toBnDigits(sq.number)}. ${cleanLatexForWord(sq.question)}`));
    }
  }

  if (paper.mcqQuestions.length > 0) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 200, after: 80 },
        children: [
          new TextRun({
            text: 'কুইক ফ্যাক্টস ও সূত্র নোট (MCQ সারসংক্ষেপ)',
            bold: true,
            size: 24,
            color: '0F172A',
          }),
        ],
      })
    );
    for (const mcq of paper.mcqQuestions) {
      const correctOpt = mcq.options.find((o) => o.label === mcq.correctLabel);
      const ans = correctOpt ? `${mcq.correctLabel}) ${correctOpt.text}` : mcq.correctLabel;
      children.push(
        ...buildHandNoteParagraphs(
          mcq.handNote,
          `${toBnDigits(mcq.number)}. ${cleanLatexForWord(mcq.question)} [উত্তর: ${cleanLatexForWord(ans)}]`
        )
      );
    }
  }

  if (paper.englishItems.length > 0) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 200, after: 80 },
        children: [
          new TextRun({
            text: 'Grammar, Passage ও রচনা নোট',
            bold: true,
            size: 24,
            color: '0F172A',
          }),
        ],
      })
    );
    for (const item of paper.englishItems) {
      children.push(
        ...buildHandNoteParagraphs(
          item.handNote,
          `${toBnDigits(item.number)}. [${item.category}] ${cleanLatexForWord(item.correctAnswer)}`
        )
      );
    }
  }

  const footerLabel =
    paper.footerText?.trim() || `${paper.institutionName} · স্টুডেন্ট হ্যান্ড নোট বুকলেট`;

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: { font: 'Nirmala UI' },
        },
      },
    },
    sections: [
      {
        properties: {},
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: footerLabel,
                    size: 17,
                    color: '64748B',
                  }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeSub = paper.subject.replace(/\s+/g, '_');
  a.href = url;
  a.download = `${safeSub}_হ্যান্ড_নোট_বুকলেট.docx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
