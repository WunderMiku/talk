/* ============================================================
   talk. — Reverse-search Markdown & [[expression]] anchor renderer
   Reverse replies are plain Markdown with [[expression]] anchors.
   The renderer runs on every streamed frame, so it has to be cheap
   and tolerate a half-written [[ at the tail.
   ============================================================ */

import { esc, attr } from "../core/utils.js";

export const ANCHOR_TYPES = { s: "sentence", c: "chunk", w: "word" };
export const REVERSE_ANCHOR_RE = /\[\[([^\[\]\n]{1,140}?)\]\]/g;

export function reverseAnchorWords(text) {
  return String(text || "").trim().split(/\s+/).filter(Boolean).length;
}

const POS_TAIL_RE = /\s*[（(]\s*(?:n|v|vt|vi|adj|adv|prep|conj|pron|det|interj|phr|idiom|formal|informal|spoken|literary)\.?\s*[）)]$/i;
const SKIP_TERM_RE = /^(?:a|b|c|d|vs\.?|or|and|ok|no|yes|ai|ui|api|pdf|cefr|a1|a2|b1|b2|c1|c2|tip|tips|note|notes|usage|example|examples|formal|casual|informal|literary|spoken|written|summary|option)$/i;

export function cleanBracketExpr(expr) {
  let clean = String(expr || "")
    .trim()
    .replace(/^\[+|\]+$/g, "")
    .replace(/\*\*([^*\n]+)\*\*/g, "$1")
    .replace(/`([^`\n]+)`/g, "$1")
    .replace(POS_TAIL_RE, "")
    .trim();
  if (clean.length >= 2 && clean.length <= 64 && !/[.!?]$/.test(clean)) {
    const quoted = clean.match(/^(["“])([^"“”\n]+)\1$/) || (clean.startsWith("“") && clean.endsWith("”") ? [clean, "“", clean.slice(1, -1)] : null);
    if (quoted) clean = quoted[2].trim();
  }
  return clean;
}

export function classifyAnchorType(raw) {
  const clean = cleanBracketExpr(raw);
  if (!clean || /[\u3400-\u9fff]/.test(clean)) return "";
  const words = reverseAnchorWords(clean);
  if (words <= 1) return "word";
  if (words >= 6 || /[.!?…]["'”’)\]]*$/.test(clean)) return "sentence";
  return "chunk";
}

function flattenNestedAnchorsInLine(line) {
  const s = String(line || "");
  if (!s.includes("[[")) return s;
  const tokens = [];
  for (let i = 0; i < s.length; i += 1) {
    if (s[i] === "[" && s[i + 1] === "[") {
      tokens.push({ pos: i, type: "open" });
      i += 1;
    } else if (s[i] === "]" && s[i + 1] === "]") {
      tokens.push({ pos: i, type: "close" });
      i += 1;
    }
  }
  if (tokens.length < 4) return s;
  const drop = new Set();
  const stack = [];
  for (const tok of tokens) {
    if (tok.type === "open") {
      stack.push(tok);
    } else if (stack.length) {
      const opener = stack.pop();
      if (stack.length > 0) {
        drop.add(opener.pos);
        drop.add(tok.pos);
      }
    }
  }
  if (!drop.size) return s;
  let out = "";
  for (let i = 0; i < s.length; i += 1) {
    if (drop.has(i)) {
      i += 1;
      continue;
    }
    out += s[i];
  }
  return out;
}

function repairMalformedAnchorsInLine(line) {
  let s = flattenNestedAnchorsInLine(line);
  if (!s.includes("[") || !s.includes("]")) return s;
  // Collapse accidental triple+ brackets (e.g. [[[term]]] or [[[term]])
  s = s.replace(/\[{3,}/g, "[[").replace(/\]{3,}/g, "]]");
  // Repair unbalanced [[expr] missing one closing bracket (without eating valid [[expr]])
  s = s.replace(/\[\[([^\[\]\n]{1,140}?)\](?!\])/g, "[[$1]]");
  // Repair unbalanced [expr]] missing one opening bracket (without eating valid [[expr]])
  s = s.replace(/(?<!\[)\[([^\[\]\n]{1,140}?)\]\]/g, "[[$1]]");
  return s;
}

function normalizeAnchorLine(line) {
  let out = repairMalformedAnchorsInLine(line);
  if (!out.includes("[[")) return out;
  return out.replace(REVERSE_ANCHOR_RE, (full, rawInner) => {
    const raw = String(rawInner || "").trim();
    if (!raw) return "";
    // Split trailing parenthetical Chinese gloss outside the anchor: [[term（中文）]] -> [[term]]（中文）
    const zhTail = raw.match(/^([A-Za-z][^\n]*?)\s*([（(][^()\n]*[\u3400-\u9fff][^()\n]*[）)])$/);
    if (zhTail) {
      const head = cleanBracketExpr(zhTail[1]);
      if (head && !/[\u3400-\u9fff]/.test(head)) return `[[${head}]]${zhTail[2]}`;
    }
    // Split slash-bundled English alternatives: [[devalue / depreciate]] -> [[devalue]] / [[depreciate]]
    if (raw.includes(" / ") && !/[\u3400-\u9fff]/.test(raw) && !/[.!?]$/.test(raw)) {
      const parts = raw.split(/\s+\/\s+/).map((p) => cleanBracketExpr(p)).filter(Boolean);
      if (parts.length >= 2 && parts.length <= 3 && parts.every((p) => /^[A-Za-z]/.test(p) && p.length <= 48 && reverseAnchorWords(p) <= 5)) {
        return parts.map((p) => `[[${p}]]`).join(" / ");
      }
    }
    const clean = cleanBracketExpr(raw);
    return clean ? `[[${clean}]]` : full;
  });
}

export function stripReverseAnchors(text) {
  return String(text || "")
    .split("\n")
    .map(repairMalformedAnchorsInLine)
    .join("\n")
    .replace(REVERSE_ANCHOR_RE, (_m, expr) => cleanBracketExpr(expr))
    .replace(/\[\[([^\[\]\n]+?)\]\]/g, (_m, expr) => cleanBracketExpr(expr));
}

export function inlineMarkup(text) {
  const slots = [];
  const working = repairMalformedAnchorsInLine(String(text || ""))
    .replace(REVERSE_ANCHOR_RE, (_match, expression) => {
      const clean = cleanBracketExpr(expression);
      if (!clean) return "";
      if (/[\u3400-\u9fff]/.test(clean)) return clean;
      const index = slots.push(clean) - 1;
      return `\u0000${index}\u0000`;
    })
    .replace(/\[\[([^\[\]\n]+?)\]\]/g, (_match, expression) => cleanBracketExpr(expression));
  let html = esc(working);
  html = html.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  html = html.replace(/~~([^~\n]+)~~/g, "<del>$1</del>");
  html = html.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>");
  html = html.replace(/`([^`\n]+)`/g, "<code>$1</code>");
  html = html.replace(/\u0000(\d+)\u0000/g, (_match, index) => {
    const expression = slots[Number(index)] || "";
    const kind = classifyAnchorType(expression) || "chunk";
    const cls = kind === "word" ? "is-word" : kind === "sentence" ? "is-phrase is-sentence" : "is-phrase";
    return `<span class="rev-anchor ${cls}" role="button" tabindex="0" data-action="reverse-anchor" data-kind="${kind}" data-text="${attr(expression)}">${esc(expression)}</span>`;
  });
  return html;
}

export function ensureMarkdownAnchors(source) {
  const englishSentence = (text) => {
    const value = cleanBracketExpr(String(text || "").trim())
      .replace(/^["“]([^"\n]+)["”]$/, "$1")
      .trim();
    if (value.length < 8 || value.length > 140 || /[\u4e00-\u9fff]/.test(value)) return "";
    const words = value.split(/\s+/).filter(Boolean);
    if (words.length < 3 || !/^[A-Za-z"'“(]/.test(value)) return "";
    return value;
  };
  const replaceOutsideAnchors = (text, replacer) => String(text || "")
    .split(/(\[\[[^\n]*?\]\])/)
    .map((part) => (part.startsWith("[[") && part.endsWith("]]") ? part : replacer(part)))
    .join("");
  const promoteInlineBilingualTerms = (line) => {
    if (/^\s*#{1,4}\s/.test(line)) return line;
    const hasZh = /[\u4e00-\u9fff]/.test(line);
    const toAnchor = (raw, original, trailing = "") => {
      const clean = cleanBracketExpr(raw);
      if (!clean || clean.length < 2 || clean.length > 48 || /[\u4e00-\u9fff]/.test(clean) || /[.!?;:]$/.test(clean)) return original;
      if (SKIP_TERM_RE.test(clean) || reverseAnchorWords(clean) > 5) return original;
      if (/^\s*[:：]\s*$/.test(trailing)) return original;
      return `[[${clean}]]${trailing}`;
    };
    return replaceOutsideAnchors(line, (chunk) => {
      let next = chunk.replace(/(?<!\[)\[([A-Za-z][^\[\]\n]{1,140}?)\](?!\]|\()/g, (m, raw) => {
        const clean = cleanBracketExpr(raw);
        if (!clean || /[\u4e00-\u9fff]/.test(clean)) return m;
        if (clean.length <= 48 && reverseAnchorWords(clean) <= 5 && !/[.!?;:]$/.test(clean) && !SKIP_TERM_RE.test(clean)) {
          return `[[${clean}]]`;
        }
        return clean;
      });
      if (!hasZh) return next;
      next = next
        .replace(/\*\*([A-Za-z][^*\n]{0,46}?)\*\*(\s*[:：]?)/g, (m, raw, trail) => toAnchor(raw, m, trail))
        .replace(/`([A-Za-z][^`\n]{0,46}?)`(\s*[:：]?)/g, (m, raw, trail) => toAnchor(raw, m, trail));
      return next;
    });
  };
  const LIST_PREFIX = "^(\\s*(?:[-*•]|\\d+[.)、])\\s+)";
  return String(source || "").split("\n").map((rawLine) => {
    const line = normalizeAnchorLine(rawLine);
    if (/^\s*#{1,4}\s/.test(line)) return line;
    // Sentence (list item, blockquote, or standalone line) followed by Chinese gloss in parentheses.
    const sentenceWithZhGloss = line.match(/^(\s*(?:(?:[-*•]|\d+[.)、])\s+|(?:>\s*)+)?)(?!\[\[)([A-Za-z*"“'`][^\n|]{5,140}?[.!?]["”']?)(\s*[（(][^()\n]*[\u4e00-\u9fff][^()\n]*[）)])\s*$/);
    if (sentenceWithZhGloss && !sentenceWithZhGloss[2].includes("[[")) {
      const valid = englishSentence(sentenceWithZhGloss[2]);
      if (valid) return `${sentenceWithZhGloss[1]}[[${valid}]]${sentenceWithZhGloss[3]}`;
    }
    const bracketPair = line.match(new RegExp(`${LIST_PREFIX}\\[([A-Za-z][^\\n\\]]{0,100}?)\\](\\s+[—–:]\\s+)(.+)$`));
    if (bracketPair && !/[\u3400-\u9fff]/.test(bracketPair[2])) {
      const expr = cleanBracketExpr(bracketPair[2]);
      if (expr && !SKIP_TERM_RE.test(expr)) {
        return promoteInlineBilingualTerms(`${bracketPair[1]}[[${expr}]]${bracketPair[3]}${bracketPair[4]}`);
      }
    }
    const boldPair = line.match(new RegExp(`${LIST_PREFIX}\\*\\*([A-Za-z][^\\n*]{0,90}?)\\*\\*(\\s+[—–:]\\s+)(.+)$`));
    if (boldPair && !/[\u3400-\u9fff]/.test(boldPair[2])) {
      const expr = cleanBracketExpr(boldPair[2]);
      if (expr && !SKIP_TERM_RE.test(expr)) {
        return promoteInlineBilingualTerms(`${boldPair[1]}[[${expr}]]${boldPair[3]}${boldPair[4]}`);
      }
    }
    const pair = line.match(new RegExp(`${LIST_PREFIX}([A-Za-z][^\\n—–\\[\\]]{1,90}?)(\\s+[—–]\\s+)(.+)$`));
    if (pair && !/[\u3400-\u9fff]/.test(pair[2])) {
      const expr = cleanBracketExpr(pair[2]);
      if (expr && !SKIP_TERM_RE.test(expr) && reverseAnchorWords(expr) <= 8) {
        return promoteInlineBilingualTerms(`${pair[1]}[[${expr}]]${pair[3]}${pair[4]}`);
      }
    }
    if (!line.includes("[[")) {
      const bracketSolo = line.match(new RegExp(`${LIST_PREFIX}\\[([A-Za-z][^\\n\\]]{0,138}?)\\]\\s*$`));
      if (bracketSolo && !/[\u3400-\u9fff]/.test(bracketSolo[2])) {
        const expr = cleanBracketExpr(bracketSolo[2]);
        if (expr) return `${bracketSolo[1]}[[${expr}]]`;
      }
      const solo = line.match(new RegExp(`${LIST_PREFIX}([A-Za-z"“][^\\n]{4,140}?[.!?]["”']?)\\s*$`));
      if (solo) {
        const valid = englishSentence(solo[2]);
        if (valid) return `${solo[1]}[[${valid}]]`;
      }
      const quote = line.match(/^(\s*(?:>\s*)+)(.+)$/);
      if (quote) {
        const inner = quote[2].trim().replace(/^\[([^\[\]\n]+)\]$/, "$1");
        const body = englishSentence(inner);
        return body ? `${quote[1]}[[${body}]]` : promoteInlineBilingualTerms(line);
      }
      const wholeBracket = line.match(/^(\s*)\[([^\[\]\n]+)\]\s*$/);
      if (wholeBracket) {
        const inner = cleanBracketExpr(wholeBracket[2]);
        if (inner.length <= 140 && /^[A-Za-z]/.test(inner) && !/[\u4e00-\u9fff]/.test(inner) && reverseAnchorWords(inner) <= 12) {
          return `${wholeBracket[1]}[[${inner}]]`;
        }
        return `${wholeBracket[1]}${inner}`;
      }
    }
    return promoteInlineBilingualTerms(line);
  }).join("\n");
}

function splitTableRow(line) {
  const trimmed = String(line || "").trim();
  if (!trimmed.includes("|")) return null;
  const stripped = trimmed.replace(/^\|/, "").replace(/\|$/, "");
  const cells = [];
  let cur = "";
  for (let i = 0; i < stripped.length; i += 1) {
    if (stripped[i] === "\\" && stripped[i + 1] === "|") {
      cur += "|";
      i += 1;
    } else if (stripped[i] === "|") {
      cells.push(cur.trim());
      cur = "";
    } else {
      cur += stripped[i];
    }
  }
  cells.push(cur.trim());
  return cells.length >= 2 ? cells : null;
}

function isTableSeparator(line) {
  const cells = splitTableRow(line);
  if (!cells) return false;
  return cells.every((cell) => /^:?-{2,}:?$/.test(cell.replace(/\s+/g, "")));
}

function anchorizeTableCell(raw, final, isHead) {
  const text = normalizeAnchorLine(String(raw || "").trim());
  if (!final || !text || text.includes("[[")) return text;
  if (isHead) {
    const numPrefixMatch = text.match(/^(\d+[.)、]\s*)(.+)$/);
    const prefix = numPrefixMatch ? numPrefixMatch[1] : "";
    const body = (numPrefixMatch ? numPrefixMatch[2] : text).trim();
    const boldMatch = body.match(/^\*\*([A-Za-z][^*\n]{0,60}?)\*\*(.*)$/);
    if (boldMatch && !/[\u4e00-\u9fff]/.test(boldMatch[1])) {
      const expr = cleanBracketExpr(boldMatch[1]);
      return expr && !SKIP_TERM_RE.test(expr) ? `${prefix}[[${expr}]]${boldMatch[2]}` : text;
    }
    const splitMatch = body.match(/^([A-Za-z][A-Za-z0-9'’\s-]{0,48}?)(?=\s*(?:[（(/—–]|[\u4e00-\u9fff]))(.*)$/);
    if (splitMatch && splitMatch[1].trim()) {
      const expr = cleanBracketExpr(splitMatch[1]);
      return expr && !SKIP_TERM_RE.test(expr) ? `${prefix}[[${expr}]]${splitMatch[2]}` : text;
    }
    if (!/[\u4e00-\u9fff]/.test(body) && /^[A-Za-z"'“(]/.test(body)) {
      const expr = cleanBracketExpr(body);
      return expr && !SKIP_TERM_RE.test(expr) ? `${prefix}[[${expr}]]` : text;
    }
    return text;
  }
  const plain = cleanBracketExpr(text);
  const words = plain.split(/\s+/).filter(Boolean);
  if (
    plain
    && !/[\u4e00-\u9fff]/.test(plain)
    && /^[A-Za-z]/.test(plain)
    && !/[.!?]$/.test(plain)
    && !SKIP_TERM_RE.test(plain)
    && plain.length <= 28
    && words.length >= 1
    && words.length <= 3
  ) {
    return `[[${plain}]]`;
  }
  return text;
}

function renderTableAsCards(headers, rows, final) {
  if (!rows.length) return "";
  const cards = rows.map((cells) => {
    const rawHead = String(cells[0] || "").trim();
    const headSource = anchorizeTableCell(rawHead, final, true);
    const fields = [];
    for (let i = 1; i < Math.max(headers.length, cells.length); i += 1) {
      const value = String(cells[i] || "").trim();
      if (!value || value === "-" || value === "—") continue;
      const key = String(headers[i] || "").trim();
      const valSource = anchorizeTableCell(value, final, false);
      fields.push(
        `<div class="rev-compare-row">${key ? `<span class="rev-compare-k">${inlineMarkup(key)}</span>` : ""}<span class="rev-compare-v">${inlineMarkup(valSource)}</span></div>`
      );
    }
    return `<div class="rev-compare-card">${headSource ? `<div class="rev-compare-head">${inlineMarkup(headSource)}</div>` : ""}${fields.length ? `<div class="rev-compare-fields">${fields.join("")}</div>` : ""}</div>`;
  });
  return `<div class="rev-compare-list">${cards.join("")}</div>`;
}

export function markdownLite(source, final = true) {
  let text = String(source || "").replace(/\r\n/g, "\n");
  if (final) text = ensureMarkdownAnchors(text);
  if (!final) {
    const open = text.lastIndexOf("[[");
    if (open !== -1 && text.indexOf("]]", open) === -1) text = text.slice(0, open);
  }
  const out = [];
  let paragraph = [];
  let quote = [];
  let list = "";
  let listItems = [];
  let code = null;

  const flushParagraph = () => {
    if (!paragraph.length) return;
    out.push(`<p>${paragraph.join("<br>")}</p>`);
    paragraph = [];
  };
  const flushQuote = () => {
    if (!quote.length) return;
    out.push(`<blockquote>${quote.map((line) => `<p>${line}</p>`).join("")}</blockquote>`);
    quote = [];
  };
  const flushList = () => {
    if (!list) return;
    out.push(`<${list}>${listItems.join("")}</${list}>`);
    list = "";
    listItems = [];
  };

  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i];
    const line = raw.replace(/\s+$/, "");
    if (/^```/.test(line)) {
      flushParagraph(); flushQuote(); flushList();
      if (code === null) code = [];
      else { out.push(`<pre><code>${esc(code.join("\n"))}</code></pre>`); code = null; }
      continue;
    }
    if (code !== null) { code.push(raw); continue; }
    if (!line.trim()) { flushParagraph(); flushQuote(); flushList(); continue; }
    if (/^ {0,3}([-*_])(?: *\1){2,} *$/.test(line)) {
      flushParagraph(); flushQuote(); flushList();
      out.push('<hr class="rev-rule">');
      continue;
    }
    // Convert any Markdown pipe table into mobile-friendly stacked comparison cards.
    if (i + 1 < lines.length && splitTableRow(line) && isTableSeparator(lines[i + 1])) {
      flushParagraph(); flushQuote(); flushList();
      const headers = splitTableRow(line);
      const rows = [];
      i += 2;
      while (i < lines.length) {
        const rowLine = lines[i].replace(/\s+$/, "");
        const rowCells = splitTableRow(rowLine);
        if (!rowLine.trim() || !rowCells || isTableSeparator(rowLine)) {
          i -= 1;
          break;
        }
        rows.push(rowCells);
        i += 1;
      }
      const cardsHtml = renderTableAsCards(headers, rows, final);
      if (cardsHtml) out.push(cardsHtml);
      continue;
    }
    const heading = line.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      flushParagraph(); flushQuote(); flushList();
      const level = Math.min(6, heading[1].length + 2);
      out.push(`<h${level}>${inlineMarkup(heading[2])}</h${level}>`);
      continue;
    }
    const quoted = line.match(/^\s*(?:>\s*)+(.*)$/);
    if (quoted) {
      flushParagraph(); flushList();
      if (quoted[1].trim()) quote.push(inlineMarkup(quoted[1]));
      continue;
    }
    const bullets = line.match(/^\s*[-*•]\s+(.*)$/);
    if (bullets) {
      flushParagraph(); flushQuote();
      if (list !== "ul") { flushList(); list = "ul"; }
      listItems.push(`<li>${inlineMarkup(bullets[1])}</li>`);
      continue;
    }
    const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (numbered) {
      flushParagraph(); flushQuote();
      if (list !== "ol") { flushList(); list = "ol"; }
      listItems.push(`<li>${inlineMarkup(numbered[1])}</li>`);
      continue;
    }
    flushList(); flushQuote();
    paragraph.push(inlineMarkup(line));
  }
  if (code !== null) out.push(`<pre><code>${esc(code.join("\n"))}</code></pre>`);
  flushParagraph(); flushQuote(); flushList();
  return out.join("");
}
