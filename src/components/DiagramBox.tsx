import React from 'react';

interface DiagramBoxProps {
  svgCode: string;
  caption?: string;
}

function normalizeSvgForDisplay(raw: string): string {
  let clean = raw
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son\w+\s*=\s*(['"]).*?\1/gi, '');
  clean = clean.replace(/<svg\b([^>]*)>/i, (_full, attrs) => {
    const cleanedAttrs = attrs
      .replace(/\swidth\s*=\s*(['"]).*?\1/gi, '')
      .replace(/\sheight\s*=\s*(['"]).*?\1/gi, '');
    return `<svg${cleanedAttrs} class="w-full h-auto max-h-[240px] block mx-auto">`;
  });
  return clean;
}

export const DiagramBox: React.FC<DiagramBoxProps> = ({ svgCode, caption }) => {
  const safeSvg = normalizeSvgForDisplay(svgCode);

  return (
    <figure className="my-3 rounded-lg border border-slate-200 bg-white p-3 print:border-slate-300">
      <div
        className="w-full max-w-[440px] mx-auto overflow-hidden"
        dangerouslySetInnerHTML={{ __html: safeSvg }}
      />
      {caption && (
        <figcaption className="mt-2 text-center text-xs font-medium text-slate-600">
          {caption}
        </figcaption>
      )}
    </figure>
  );
};
