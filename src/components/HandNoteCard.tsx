import React from 'react';
import { BookOpen, Lightbulb } from 'lucide-react';
import type { HandNoteAnswer } from '../types/question';
import { formatStepLines } from '../utils/mathFormat';
import { RichMathText } from './RichMathText';

interface HandNoteCardProps {
  handNote: HandNoteAnswer;
  label?: string;
}

export const HandNoteCard: React.FC<HandNoteCardProps> = ({ handNote, label = 'হ্যান্ড নোট উত্তর' }) => {
  const stepLines = handNote.explanation
    ? formatStepLines(handNote.explanation)
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
    : [];

  return (
    <div className="mt-2.5 rounded-lg border border-emerald-200 bg-emerald-50/60 p-3.5 text-slate-800 print:bg-white print:border-slate-300">
      <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800 mb-1.5">
        <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{label}</span>
      </div>

      <p className="text-sm font-semibold text-slate-900 leading-relaxed">
        <RichMathText text={handNote.coreIdea} />
      </p>

      {stepLines.length > 0 && (
        <div className="mt-2 space-y-1.5 text-sm text-slate-800 leading-relaxed">
          {stepLines.map((line, idx) => (
            <p key={idx} className="leading-relaxed">
              <RichMathText text={line} />
            </p>
          ))}
        </div>
      )}

      {handNote.bulletPoints && handNote.bulletPoints.length > 0 && (
        <ul className="mt-2.5 space-y-1 text-xs sm:text-sm text-slate-700 list-disc list-inside border-t border-emerald-200/70 pt-2">
          {handNote.bulletPoints.map((point, idx) => (
            <li key={idx} className="leading-relaxed">
              <RichMathText text={point} />
            </li>
          ))}
        </ul>
      )}

      {handNote.memoryTip && (
        <div className="mt-2.5 flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50/80 px-2.5 py-2 text-xs text-amber-900 print:bg-white">
          <Lightbulb className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600" aria-hidden="true" />
          <span>
            <strong className="font-semibold">মনে রাখার কৌশল: </strong>
            <RichMathText text={handNote.memoryTip} />
          </span>
        </div>
      )}
    </div>
  );
};
