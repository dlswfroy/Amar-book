const SUB_MAP: Record<string, string> = {
  '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄',
  '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉',
  '+': '₊', '-': '₋', '=': '₌', '(': '₍', ')': '₎',
  a: 'ₐ', e: 'ₑ', o: 'ₒ', x: 'ₓ', h: 'ₕ', k: 'ₖ', l: 'ₗ', m: 'ₘ', n: 'ₙ', p: 'ₚ', s: 'ₛ', t: 'ₜ',
};

const SUP_MAP: Record<string, string> = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴',
  '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
  '+': '⁺', '-': '⁻', '=': '⁼', '(': '⁽', ')': '⁾',
  n: 'ⁿ', i: 'ⁱ',
};

function readBalancedBraces(str: string, openIdx: number): { content: string; nextIdx: number } | null {
  if (str[openIdx] !== '{') return null;
  let depth = 0;
  for (let i = openIdx; i < str.length; i++) {
    if (str[i] === '{') depth++;
    else if (str[i] === '}') {
      depth--;
      if (depth === 0) {
        return {
          content: str.slice(openIdx + 1, i),
          nextIdx: i + 1,
        };
      }
    }
  }
  return null;
}

function replaceCommandWithTwoArgs(
  input: string,
  cmd: string,
  formatter: (arg1: string, arg2: string) => string
): string {
  let out = input;
  let safety = 0;
  while (safety < 40) {
    const idx = out.indexOf(cmd);
    if (idx === -1) break;
    let pos = idx + cmd.length;
    while (pos < out.length && out[pos] === ' ') pos++;
    const first = readBalancedBraces(out, pos);
    if (!first) break;
    let pos2 = first.nextIdx;
    while (pos2 < out.length && out[pos2] === ' ') pos2++;
    const second = readBalancedBraces(out, pos2);
    if (!second) break;
    const replacement = formatter(first.content, second.content);
    out = out.slice(0, idx) + replacement + out.slice(second.nextIdx);
    safety++;
  }
  return out;
}

function replaceCommandWithOneArg(
  input: string,
  cmd: string,
  formatter: (arg: string) => string
): string {
  let out = input;
  let safety = 0;
  while (safety < 40) {
    const idx = out.indexOf(cmd);
    if (idx === -1) break;
    let pos = idx + cmd.length;
    while (pos < out.length && out[pos] === ' ') pos++;
    const arg = readBalancedBraces(out, pos);
    if (!arg) break;
    const replacement = formatter(arg.content);
    out = out.slice(0, idx) + replacement + out.slice(arg.nextIdx);
    safety++;
  }
  return out;
}

export function normalizeLiteralNewlines(text: string): string {
  if (!text) return '';
  return text
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/\r\n/g, '\n')
    .replace(/\\r\\n/g, '\n')
    .replace(/\\n(?!(?:eq?|u|abla|eg|ot(?:in)?|i|less|gtr|leq|geq|atural|ewline)\b)/g, '\n');
}

export function cleanLatexToUnicode(text: string): string {
  if (!text) return '';

  let s = normalizeLiteralNewlines(text)
    .replace(/\$\$([\s\S]+?)\$\$/g, '$1')
    .replace(/\$([^$\n]+?)\$/g, '$1')
    .replace(/\\\\/g, '\n')
    .replace(/\\begin\{[^}]+\}|\\end\{[^}]+\}/g, '');

  // Handle nested \frac, \dfrac, \tfrac, \sqrt, \text, \operatorname
  s = replaceCommandWithTwoArgs(s, '\\dfrac', (a, b) => {
    const aa = a.trim().length > 2 && /[+\-*/]/.test(a) ? `(${a.trim()})` : a.trim();
    const bb = b.trim().length > 2 && /[+\-*/]/.test(b) ? `(${b.trim()})` : b.trim();
    return `${aa}/${bb}`;
  });
  s = replaceCommandWithTwoArgs(s, '\\tfrac', (a, b) => `${a.trim()}/${b.trim()}`);
  s = replaceCommandWithTwoArgs(s, '\\frac', (a, b) => {
    const aa = a.trim().length > 2 && /[+\-*/]/.test(a) ? `(${a.trim()})` : a.trim();
    const bb = b.trim().length > 2 && /[+\-*/]/.test(b) ? `(${b.trim()})` : b.trim();
    return `${aa}/${bb}`;
  });
  s = replaceCommandWithOneArg(s, '\\sqrt', (a) => `√(${a.trim()})`);
  s = replaceCommandWithOneArg(s, '\\operatorname', (a) => `${a.trim()} `);
  s = replaceCommandWithOneArg(s, '\\text', (a) => a);
  s = replaceCommandWithOneArg(s, '\\mathrm', (a) => a);
  s = replaceCommandWithOneArg(s, '\\mathbf', (a) => a);

  // Also fix malformed \fracx or similar if AI missed braces
  s = s.replace(/\\frac([a-zA-Z0-9²³]+)/g, '$1');

  // Named math & trig functions
  s = s
    .replace(/\\(sin|cos|tan|cot|sec|csc|cosec|log|ln|lim|max|min|det|deg)\b/g, '$1')
    .replace(/\\left\s*([(\[{|])/g, '$1')
    .replace(/\\right\s*([)\]}|])/g, '$1')
    .replace(/\\left\.|\\right\./g, '')
    .replace(/\\(quad|qquad|,|;|!)/g, ' ')
    .replace(/\\times/g, '×')
    .replace(/\\cdot/g, '·')
    .replace(/\\div/g, '÷')
    .replace(/\\pm/g, '±')
    .replace(/\\mp/g, '∓')
    .replace(/\\propto/g, '∝')
    .replace(/\\rightarrow|\\longrightarrow|\\to\b/g, '→')
    .replace(/\\leftarrow|\\longleftarrow/g, '←')
    .replace(/\\Rightarrow/g, '⇒')
    .replace(/\\Leftrightarrow/g, '⇔')
    .replace(/\\rightleftharpoons/g, '⇌')
    .replace(/\\approx/g, '≈')
    .replace(/\\equiv/g, '≡')
    .replace(/\\neq|\\ne\b/g, '≠')
    .replace(/\\leq|\\le\b/g, '≤')
    .replace(/\\geq|\\ge\b/g, '≥')
    .replace(/\\therefore/g, '∴')
    .replace(/\\because/g, '∵')
    .replace(/\\infty/g, '∞')
    .replace(/\\degree|\^\\circ|\\circ/g, '°')
    .replace(/\\theta/g, 'θ')
    .replace(/\\alpha/g, 'α')
    .replace(/\\beta/g, 'β')
    .replace(/\\gamma/g, 'γ')
    .replace(/\\delta/g, 'δ')
    .replace(/\\Delta/g, 'Δ')
    .replace(/\\pi/g, 'π')
    .replace(/\\phi/g, 'φ')
    .replace(/\\sigma/g, 'σ')
    .replace(/\\omega/g, 'ω')
    .replace(/\\Omega/g, 'Ω')
    .replace(/\\mu/g, 'μ')
    .replace(/\\lambda/g, 'λ')
    .replace(/\\rho/g, 'ρ')
    .replace(/\\eta/g, 'η')
    .replace(/\\angle/g, '∠')
    .replace(/\\triangle/g, '△')
    .replace(/\\perp/g, '⊥')
    .replace(/\\parallel/g, '∥')
    // Handle ^ and _ scripts
    .replace(/\^\{([^}]+)\}/g, (_m, g1) =>
      String(g1)
        .split('')
        .map((c) => SUP_MAP[c] ?? c)
        .join('')
    )
    .replace(/\^([0-9ni])/g, (_m, d) => SUP_MAP[d] ?? `^${d}`)
    .replace(/_\{([^}]+)\}/g, (_m, g1) =>
      String(g1)
        .split('')
        .map((c) => SUB_MAP[c] ?? c)
        .join('')
    )
    .replace(/_([0-9])/g, (_m, d) => SUB_MAP[d] ?? `_${d}`)
    // Add clean spacing between function name and Greek/variable when concatenated (e.g. secθ -> sec θ)
    .replace(/\b(sin|cos|tan|cot|sec|csc|cosec|log|ln)(θ|α|β|γ|φ|A|B|C|x|y)/g, '$1 $2')
    .replace(/\b(sin|cos|tan|cot|sec|csc|cosec)(²|³)(θ|α|β|γ|φ|A|B|C|x|y)/g, '$1$2 $3')
    // Strip any leftover backslashes before commands or stray braces
    .replace(/\\([a-zA-Z]+)/g, '$1')
    .replace(/[{}]/g, '')
    .replace(/ {2,}/g, ' ');

  return s.trim();
}

function hasTopLevelBengali(chunk: string): boolean {
  let braceDepth = 0;
  for (let i = 0; i < chunk.length; i++) {
    const ch = chunk[i];
    if (ch === '{' && chunk[i - 1] !== '\\') {
      braceDepth++;
      continue;
    }
    if (ch === '}' && chunk[i - 1] !== '\\') {
      braceDepth = Math.max(0, braceDepth - 1);
      continue;
    }
    if (braceDepth === 0 && /[\u0981-\u09E3]/.test(ch)) {
      return true;
    }
  }
  return false;
}

export function repairUnbalancedDollars(input: string): string {
  if (!input) return '';

  const lines = normalizeLiteralNewlines(input).split('\n');
  const repaired = lines.map((rawLine) => {
    const line = rawLine;
    if (!line.trim()) return line;

    // Collect positions of single unescaped '$' (ignoring '$$')
    const singleDollarIndices: number[] = [];
    for (let i = 0; i < line.length; i++) {
      if (line[i] === '$' && line[i - 1] !== '\\') {
        if (line[i + 1] === '$') {
          i++; // skip '$$'
        } else {
          singleDollarIndices.push(i);
        }
      }
    }

    // Zero single '$' and no '$$' — check for bare LaTeX equations like "= \frac{1}{\cos\theta}"
    if (singleDollarIndices.length === 0 && !line.includes('$$')) {
      const trimmed = line.trim();
      const hasLatexCmd = /\\[a-zA-Z]{2,}/.test(trimmed);
      if (hasLatexCmd && !hasTopLevelBengali(trimmed)) {
        const m = trimmed.match(/^(.*?)([।.,;?!]*)$/);
        const core = (m?.[1] || trimmed).trim();
        const punct = m?.[2] || '';
        return `$${core}$${punct}`;
      }
      return line;
    }

    if (singleDollarIndices.length % 2 === 0) {
      return line;
    }

    const lastIdx = singleDollarIndices[singleDollarIndices.length - 1];
    const before = line.slice(0, lastIdx);
    const after = line.slice(lastIdx + 1);

    // Case A: Opening '$' has content after it but forgot closing '$' (e.g. "বামপক্ষ $= b\sqrt{a^2 - 1}")
    if (/(\\[a-zA-Z]+|\^|_|=|\{|\}|^[=\s]*[a-zA-Z0-9])/.test(after.trim())) {
      let braceDepth = 0;
      let splitAt = after.length;
      for (let i = 0; i < after.length; i++) {
        const ch = after[i];
        if (ch === '{' && after[i - 1] !== '\\') braceDepth++;
        else if (ch === '}' && after[i - 1] !== '\\') braceDepth = Math.max(0, braceDepth - 1);
        else if (braceDepth === 0 && (/[\u0981-\u09E3]/.test(ch) || ch === '।')) {
          splitAt = i;
          break;
        }
      }

      const mathPart = after.slice(0, splitAt).replace(/\s+$/, '');
      const trailingSpace = after.slice(mathPart.length, splitAt);
      const rest = after.slice(splitAt);
      if (mathPart.trim().length > 0 && /(\\[a-zA-Z]+|\^|_|=|[a-zA-Z0-9])/.test(mathPart)) {
        return `${before}$${mathPart}$${trailingSpace}${rest}`;
      }
    }

    // Case B: Closing '$' is at the end (e.g. "= a$")
    if (/^\s*[।.,;?!]*$/.test(after)) {
      const eqMatch = before.match(/^(.*?)(=\s*.*)$/);
      if (eqMatch && !hasTopLevelBengali(eqMatch[2])) {
        return `${eqMatch[1]}$${eqMatch[2].trim()}$${after}`;
      }
    }

    return line;
  });

  return repaired.join('\n');
}

function splitMathAwareEquals(line: string): string {
  const trimmed = line.trim();
  if (!trimmed) return '';

  // Find top-level '=' positions (outside {...} and not part of <=, >=, !=, ==)
  const eqPositions: Array<{ index: number; inDollar: boolean }> = [];
  let inDollar = false;
  let braceDepth = 0;

  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === '$' && trimmed[i - 1] !== '\\') {
      if (trimmed[i + 1] === '$') {
        inDollar = !inDollar;
        i++;
      } else {
        inDollar = !inDollar;
      }
      continue;
    }
    if (ch === '{' && trimmed[i - 1] !== '\\') {
      braceDepth++;
      continue;
    }
    if (ch === '}' && trimmed[i - 1] !== '\\') {
      braceDepth = Math.max(0, braceDepth - 1);
      continue;
    }
    if (ch === '=' && braceDepth === 0) {
      const prev = trimmed[i - 1] || '';
      const next = trimmed[i + 1] || '';
      if (prev === '<' || prev === '>' || prev === '!' || prev === '=' || next === '=') {
        continue;
      }
      eqPositions.push({ index: i, inDollar });
    }
  }

  if (eqPositions.length < 2) {
    return trimmed;
  }

  const startsWithSideLabel = /^(বামপক্ষ|ডানপক্ষ|L\.H\.S\.?|R\.H\.S\.?)\b/i.test(trimmed);
  const shouldAttemptSplit = startsWithSideLabel || trimmed.length > 36;
  if (!shouldAttemptSplit) {
    return trimmed;
  }

  // Only split on '=' from index 1 onwards when the chunk since the previous '=' is pure math
  // (no Bengali prose words like "এবং b" separating two independent equations).
  const splitStarts = eqPositions.slice(1).filter((eq, idx) => {
    const prevEqIndex = eqPositions[idx].index;
    const between = trimmed.slice(prevEqIndex + 1, eq.index);
    return !hasTopLevelBengali(between);
  });

  if (splitStarts.length === 0) {
    return trimmed;
  }

  // Reconstruct segments carefully, balancing $...$ across line breaks
  const lines: string[] = [];
  let cursor = 0;
  let openDollar = false;

  const updateDollarState = (segment: string, initial: boolean): boolean => {
    let state = initial;
    for (let i = 0; i < segment.length; i++) {
      if (segment[i] === '$' && segment[i - 1] !== '\\') {
        if (segment[i + 1] === '$') i++;
        state = !state;
      }
    }
    return state;
  };

  for (const eq of splitStarts) {
    let rawChunk = trimmed.slice(cursor, eq.index).trim();
    const wasOpen = openDollar;
    openDollar = updateDollarState(rawChunk, openDollar);

    if (wasOpen && !rawChunk.startsWith('$')) {
      rawChunk = `$${rawChunk}`;
    }
    if (openDollar && !rawChunk.endsWith('$')) {
      rawChunk = `${rawChunk}$`;
    }
    rawChunk = rawChunk.replace(/\$\s*\$/g, '').trim();
    if (rawChunk) {
      lines.push(rawChunk);
    }
    cursor = eq.index;
  }

  let tail = trimmed.slice(cursor).trim();
  if (openDollar && !tail.startsWith('$')) {
    tail = `$${tail}`;
  }
  tail = tail.replace(/\$\s*\$/g, '').trim();
  if (tail) {
    lines.push(tail);
  }

  return lines.join('\n');
}

export function formatStepLines(text: string): string {
  if (!text) return '';
  let s = normalizeLiteralNewlines(text);

  // Attach orphan punctuation lines (e.g. a lone "।" or ".") back onto the previous line
  s = s.replace(/\n+\s*([।.,;?!]+)(?=\s*(?:\n|$))/g, '$1');

  // Merge lines where '=' was left dangling at the end of a line onto the same line before re-splitting
  s = s
    .replace(/\s*=\s*\$\s*\n+\s*\$/g, ' = ')
    .replace(/\s*=\s*\n+\s*(?![।.,])/g, ' = ')
    // Also merge standalone "বামপক্ষ\n= ..." or "ডানপক্ষ\n= ..."
    .replace(/(বামপক্ষ|ডানপক্ষ|L\.H\.S\.?|R\.H\.S\.?)\s*\n+\s*=\s*/gi, '$1 = ');

  s = s
    .replace(/।\s*(?=আমরা জানি|দেওয়া আছে|প্রদত্ত|ধাপ\s*[০-৯0-9]+|বা,|সুতরাং|অতএব|এখন|আবার|তাই|যেহেতু|বামপক্ষ|ডানপক্ষ|উত্তর[:ঃ]|উভয়পক্ষ|প্রশ্নমতে|শর্তমতে)/g, '।\n')
    .replace(/([0-9a-zA-Z)θ²³x।$}])\s+(?=বা,\s)/g, '$1\n')
    .replace(/([।;])\s*(?=ধাপ\s*[০-৯0-9]+\s*[:ঃ])/g, '$1\n')
    .replace(/\s+(?=বামপক্ষ\s*=|ডানপক্ষ\s*=|L\.H\.S\.?\s*=|R\.H\.S\.?\s*=|∴|অতএব,|সুতরাং,)/g, '\n');

  // Split chained equations so every '=' starts cleanly at the left of its line, then repair any unclosed '$'
  s = s
    .split('\n')
    .map((line) => splitMathAwareEquals(line))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');

  s = repairUnbalancedDollars(s);

  return s.trim();
}
