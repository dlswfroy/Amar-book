import React from 'react';
import katex from 'katex';
import {
  cleanLatexToUnicode,
  repairUnbalancedDollars,
  sanitizeMathExpression,
} from '../utils/mathFormat';

interface RichMathTextProps {
  text: string;
  className?: string;
}

type Segment =
  | { type: 'text'; content: string }
  | { type: 'inline'; content: string }
  | { type: 'block'; content: string };

function parseSegments(rawInput: string): Segment[] {
  if (!rawInput) return [];
  const input = repairUnbalancedDollars(rawInput);
  const segments: Segment[] = [];
  const regex = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(input)) !== null) {
    if (match.index > lastIndex) {
      segments.push({
        type: 'text',
        content: input.slice(lastIndex, match.index),
      });
    }
    if (match[1] !== undefined) {
      segments.push({ type: 'block', content: match[1].trim() });
    } else if (match[2] !== undefined) {
      segments.push({ type: 'inline', content: match[2].trim() });
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < input.length) {
    segments.push({
      type: 'text',
      content: input.slice(lastIndex),
    });
  }

  return segments;
}

export const RichMathText: React.FC<RichMathTextProps> = ({ text, className = '' }) => {
  const segments = parseSegments(text);

  // Merge leading punctuation (like । , . ; )) from a following text segment onto the inline math span
  const rendered: React.ReactNode[] = [];
  for (let idx = 0; idx < segments.length; idx++) {
    const seg = segments[idx];
    if (seg.type === 'text') {
      if (!seg.content) continue;
      rendered.push(
        <React.Fragment key={idx}>
          {seg.content.split('\n').map((line, lIdx, arr) => (
            <React.Fragment key={lIdx}>
              {line}
              {lIdx < arr.length - 1 && <br />}
            </React.Fragment>
          ))}
        </React.Fragment>
      );
      continue;
    }

    const sanitizedExpr = sanitizeMathExpression(seg.content);
    let html = katex.renderToString(sanitizedExpr, {
      displayMode: seg.type === 'block',
      throwOnError: false,
      strict: false,
      output: 'html',
    });

    const hasParseError = html.includes('katex-error');
    const fallbackUnicode = hasParseError ? cleanLatexToUnicode(sanitizedExpr) : '';

    if (seg.type === 'block') {
      rendered.push(
        hasParseError ? (
          <span key={idx} className="block my-2 text-center font-medium text-slate-900">
            {fallbackUnicode}
          </span>
        ) : (
          <span
            key={idx}
            className="block my-2 overflow-x-auto overflow-y-hidden py-1.5 text-center"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        )
      );
      continue;
    }

    let trailingPunct = '';
    const nextSeg = segments[idx + 1];
    if (nextSeg && nextSeg.type === 'text') {
      const m = nextSeg.content.match(/^([।.,;:?!)}\]]+)/);
      if (m) {
        trailingPunct = m[1];
        nextSeg.content = nextSeg.content.slice(trailingPunct.length);
      }
    }

    rendered.push(
      <span key={idx} className="inline align-baseline mx-0.5 max-w-full">
        {hasParseError ? (
          <span className="inline font-medium text-slate-900">{fallbackUnicode}</span>
        ) : (
          <span className="inline-block max-w-full align-baseline" dangerouslySetInnerHTML={{ __html: html }} />
        )}
        {trailingPunct && <span className="inline">{trailingPunct}</span>}
      </span>
    );
  }

  return <span className={className}>{rendered}</span>;
};
