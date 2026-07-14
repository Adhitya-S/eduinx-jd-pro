// Parses the pasted JD into a structured document.
// Handles the specific markdown-ish format the Eduinx team uses.

export type InlinePart = { text: string; bold?: boolean; italic?: boolean; link?: string };

export type Block =
  | { kind: "para"; parts: InlinePart[] }
  | { kind: "list"; items: InlinePart[][] };

export type Section = {
  title: string;
  blocks: Block[];
};

export type Meta = { label: string; value: string };

export type ParsedJD = {
  title: string;
  subtitle?: string;
  company?: string;
  meta: Meta[];
  intro: Block[];              // content before first ## section
  sections: Section[];
  contact: { email?: string; website?: string; applyLine?: string };
};

// --- inline formatting ---
function parseInline(raw: string, jobTitle?: string): InlinePart[] {
  raw = raw.replace(/^[\s📧🌐]+/, "");
  const parts: InlinePart[] = [];
  
  const patterns: string[] = [
    /(\[[^\]]+\]\([^)]+\))/.source, // Markdown link
    /(\*\*[^*]+\*\*)/.source,        // Markdown bold
    /(\*[^*\n]+\*)/.source,          // Markdown italic
    /(\b[\w.+-]+@[\w-]+\.[\w.-]+\b)/.source, // Raw email
    /(\b(?:https?:\/\/|www\.)[^\s)\]"';<,]+\.[a-z]{2,}[^\s)\]"';<,]*)/.source // Raw URL
  ];

  // Match double quotes containing text (non-empty)
  patterns.push(/("[^"]+")/.source);

  if (jobTitle && jobTitle.trim().length > 3) {
    const escaped = jobTitle.replace(/[-\/\\^$*+?.()|[\]{}]/g, "\\$&");
    patterns.push(`(\\b${escaped}\\b)`);
  }

  // Combine patterns
  const tokenRe = new RegExp(patterns.join("|"), "gi");
  
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(raw)) !== null) {
    if (m.index > last) {
      parts.push({ text: raw.slice(last, m.index) });
    }
    const tok = m[0];
    
    if (tok.startsWith("[")) {
      const inner = /\[([^\]]+)\]\(([^)]+)\)/.exec(tok);
      if (inner) {
        parts.push({ text: inner[1], link: inner[2] });
      } else {
        parts.push({ text: tok });
      }
    } else if (tok.startsWith("**")) {
      parts.push({ text: tok.slice(2, -2), bold: true });
    } else if (tok.startsWith("*")) {
      parts.push({ text: tok.slice(1, -1), italic: true });
    } else if (tok.startsWith('"') && tok.endsWith('"')) {
      parts.push({ text: tok, bold: true });
    } else if (tok.includes("@")) {
      parts.push({ text: tok, link: `mailto:${tok}` });
    } else if (/^(https?:\/\/|www\.)/i.test(tok)) {
      const href = tok.startsWith("http") ? tok : `https://${tok}`;
      parts.push({ text: tok, link: href });
    } else if (jobTitle && tok.toLowerCase() === jobTitle.toLowerCase()) {
      parts.push({ text: tok, bold: true });
    } else {
      parts.push({ text: tok });
    }
    
    last = m.index + tok.length;
  }
  
  if (last < raw.length) {
    parts.push({ text: raw.slice(last) });
  }
  
  return parts.length ? parts : [{ text: raw }];
}

function isMetaLine(line: string): Meta | null {
  // 1. Matches *Label:* value    OR    **Label:** value
  const m = /^\*{1,2}([^*:]+):\*{1,2}\s*(.+)$/.exec(line.trim());
  if (m) {
    return { label: m[1].trim(), value: m[2].trim() };
  }
  // 2. Matches plain text Label: value (no asterisks)
  const plainM = /^([A-Z][A-Za-z0-9\s-]{1,29}):\s*(.+)$/.exec(line.trim());
  if (plainM) {
    const label = plainM[1].trim();
    const value = plainM[2].trim();
    
    // Exclude common false positives
    if (/^(http|https|www|ftp)/i.test(value)) return null;
    if (/^[^\s]+@[^\s]+\.[^\s]+$/.test(value)) return null;
    if (/^(email|website|web|apply|resume)/i.test(label)) return null;
    
    return { label, value };
  }
  return null;
}

function detectHeading(line: string, prevLine: string, nextLine: string): string | null {
  const clean = line.trim();
  if (!clean) return null;

  // 1. Explicit markdown heading
  const h = /^#{1,3}\s+(.+)$/.exec(clean);
  if (h) return h[1].trim();

  // 2. Too long to be a heading
  if (clean.length > 55) return null;

  // 3. Ends with common sentence punctuation
  if (/[.,;?]$/.test(clean)) return null;
  
  // 4. Has a colon in the middle
  if (clean.includes(":") && !clean.endsWith(":")) return null;

  const lower = clean.toLowerCase();

  // 5. Common JD Section keywords
  const commonPatterns = [
    /^(about|overview|background|who we are|our mission|company profile)/i,
    /^(key\s+)?responsibilities/i,
    /^(what you will do|role overview|job summary|position overview|the role|about the role)/i,
    /^(key\s+)?requirements/i,
    /^(skills|technical skills|preferred skills|required skills)/i,
    /^(qualifications|experience|eligibility|education|criteria)/i,
    /^(what we offer|benefits|perks|compensation|salary|why join us)/i,
    /^(apply now|how to apply|join us|contact|get in touch)/i,
  ];

  if (commonPatterns.some(pat => pat.test(clean))) {
    return clean.replace(/:$/, "").trim();
  }

  // 6. Short ALL CAPS lines
  if (clean.length >= 3 && clean.length <= 40 && /[A-Z]/.test(clean) && clean === clean.toUpperCase() && !/^[0-9\s-:]+$/.test(clean)) {
    return clean;
  }

  // 7. Title Case isolated lines
  const isPrevEmpty = !prevLine || !prevLine.trim();
  const isNextEmpty = !nextLine || !nextLine.trim();
  
  if (isPrevEmpty && isNextEmpty && clean.length >= 3 && clean.length <= 35) {
    const words = clean.split(/\s+/);
    const capitalizedWords = words.filter(w => /^[A-Z]/.test(w));
    if (capitalizedWords.length >= words.length * 0.7) {
      return clean;
    }
  }

  return null;
}

export function parseJD(input: string): ParsedJD {
  const lines = input.replace(/\r/g, "").split("\n");

  let title = "Job Description";
  let subtitle: string | undefined;
  let company: string | undefined;
  const meta: Meta[] = [];
  const intro: Block[] = [];
  const sections: Section[] = [];
  const contact: ParsedJD["contact"] = {};

  let cursor = 0;

  // --- Header parsing: find first Title / Subtitle ---
  while (cursor < lines.length) {
    const l = lines[cursor].trim();
    if (!l) { cursor++; continue; }
    
    // 1. Matches *Title*(subtitle)
    const t = /^\*([^*]+)\*\s*\(([^)]+)\)\s*$/.exec(l);
    if (t) {
      title = t[1].trim();
      subtitle = t[2].trim();
      cursor++;
      break;
    }
    // 2. Matches plain Title (subtitle) with parentheses
    const tPlain = /^([^(]+)\s*\(([^)]+)\)\s*$/.exec(l);
    if (tPlain && !l.startsWith("#") && !l.startsWith("*") && !l.startsWith("-")) {
      title = tPlain[1].trim();
      subtitle = tPlain[2].trim();
      cursor++;
      break;
    }
    // 3. Matches *Title*
    const t2 = /^\*([^*]+)\*\s*$/.exec(l);
    if (t2) {
      title = t2[1].trim();
      cursor++;
      break;
    }
    // 4. Plain Title (possibly followed by a subtitle line)
    if (!l.startsWith("##") && !l.startsWith("#") && !l.startsWith("*") && !l.startsWith("-")) {
      title = l.replace(/^#+\s*/, "");
      cursor++;
      
      // Check if next non-empty line is a subtitle
      let nextCursor = cursor;
      while (nextCursor < lines.length) {
        const nextL = lines[nextCursor].trim();
        if (!nextL) {
          nextCursor++;
          continue;
        }
        if (isMetaLine(nextL) || nextL.startsWith("#") || nextL.startsWith("*") || nextL.startsWith("-") || nextL.startsWith("•")) {
          break;
        }
        if (nextL.length < 60) {
          subtitle = nextL;
          cursor = nextCursor + 1;
        }
        break;
      }
      break;
    }
    break;
  }

  // --- Meta lines until blank/section ---
  while (cursor < lines.length) {
    const l = lines[cursor].trim();
    if (!l) { cursor++; continue; }
    
    // Check if it's a heading
    const prevL = cursor > 0 ? lines[cursor - 1] : "";
    const nextL = cursor < lines.length - 1 ? lines[cursor + 1] : "";
    if (detectHeading(l, prevL, nextL)) break;
    
    const mt = isMetaLine(l);
    if (mt) {
      if (/company/i.test(mt.label)) company = mt.value;
      else meta.push(mt);
      cursor++;
      continue;
    }
    break;
  }

  // --- Preprocess remaining lines for joining wraps ---
  const processedLines: string[] = [];
  for (let i = cursor; i < lines.length; i++) {
    const raw = lines[i];
    const trim = raw.trim();
    if (!trim) {
      processedLines.push("");
      continue;
    }

    const prevL = i > 0 ? lines[i - 1] : "";
    const startsWithLowercase = /^[a-z]/.test(trim);
    
    if (startsWithLowercase && processedLines.length > 0) {
      const lastIdx = processedLines.length - 1;
      const lastLine = processedLines[lastIdx].trim();
      const lastLineIsHeading = detectHeading(lastLine, lastIdx > 0 ? processedLines[lastIdx - 1] : "", "");
      
      if (lastLine && !lastLineIsHeading) {
        processedLines[lastIdx] = lastLine + " " + trim;
        continue;
      }
    }
    
    processedLines.push(raw);
  }

  // --- Body: intro then sections ---
  let current: Section | null = null;
  let pendingList: InlinePart[][] | null = null;

  const pushBlock = (b: Block) => {
    if (current) current.blocks.push(b);
    else intro.push(b);
  };
  const flushList = () => {
    if (pendingList && pendingList.length) pushBlock({ kind: "list", items: pendingList });
    pendingList = null;
  };

  let pCursor = 0;
  while (pCursor < processedLines.length) {
    const raw = processedLines[pCursor];
    const l = raw.trim();
    pCursor++;

    if (!l) { flushList(); continue; }

    // Heading detection
    const prevLine = pCursor > 1 ? processedLines[pCursor - 2] : "";
    const nextLine = pCursor < processedLines.length ? processedLines[pCursor] : "";
    const headingTitle = detectHeading(l, prevLine, nextLine);
    if (headingTitle) {
      flushList();
      current = { title: headingTitle, blocks: [] };
      sections.push(current);
      continue;
    }

    // Bullet detection
    const b = /^[*\-•+➢▪■*#]+\s+(.+)$|^(\d+)[.)]\s+(.+)$/.exec(l);
    if (b) {
      pendingList = pendingList || [];
      const itemText = b[1] ? b[1] : b[3];
      pendingList.push(parseInline(itemText, title));
      continue;
    }

    // List fallback for list-heavy sections
    if (current && /responsibilit|require|qualific|skill|benefit|perk|what you|what we/i.test(current.title)) {
      const isEmail = /([\w.+-]+@[\w-]+\.[\w.-]+)/.test(l);
      const isWeb = /(https?:\/\/[^\s)\]"'<,]+|www\.[^\s)\]"'<,]+)/i.test(l);
      const isApply = /apply now/i.test(l);
      
      if (!isEmail && !isWeb && !isApply) {
        pendingList = pendingList || [];
        pendingList.push(parseInline(l, title));
        continue;
      }
    }

    flushList();

    // Detect trailing contact info
    const emailM = /([\w.+-]+@[\w-]+\.[\w.-]+)/.exec(l);
    const webM = /(https?:\/\/[^\s)\]"'<,]+|www\.[^\s)\]"'<,]+)/i.exec(l);
    if (emailM && !contact.email) contact.email = emailM[1].replace(/[.,;:!)\]]+$/, "");
    if (webM && !contact.website) contact.website = webM[1].replace(/[.,;:!)\]]+$/, "");

    // "Apply Now" heading
    if (/^\*{2}apply now\*{2}$/i.test(l) || /^apply now$/i.test(l)) {
      contact.applyLine = "Apply Now";
      continue;
    }

    pushBlock({ kind: "para", parts: parseInline(l, title) });
  }
  flushList();

  return { title, subtitle, company, meta, intro, sections, contact };
}
