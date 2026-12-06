/* ============================================================
   talk. — Reverse-search Markdown & [[expression]] anchor renderer
   Reverse replies are plain Markdown with [[expression]] anchors.
   The renderer runs on every streamed frame, so it has to be cheap
   and tolerate a half-written [[ at the tail.
   ============================================================ */

import { esc, attr } from "../core/utils.js";

export const ANCHOR_TYPES = { s: "sentence", c: "chunk", w: "word" };
export const REVERSE_ANCHOR_RE = /\[\[([^\n]{1,140}?)\]\]/g;

export function reverseAnchorWords(text) {
  return String(text || "").trim().split(/\s+/).filter(Boolean).length;
}

function cleanBracketExpr(expr) {
  return String(expr || "").trim().replace(/^\*\*([^\n]+)\*\*$/, "$1").trim();
}

export function stripReverseAnchors(text) {
  return String(text || "")
    .replace(REVERSE_ANCHOR_RE, (_m, expr) => cleanBracketExpr(expr))
    .replace(/\[\[([^\n]+?)\]\]/g, (_m, expr) => cleanBracketExpr(expr));
}

export function inlineMarkup(text) {
  const slots = [];
  const working = String(text || "")
    .replace(REVERSE_ANCHOR_RE, (_match, expression) => {
      const clean = cleanBracketExpr(expression);
      if (!clean) return "";
      const index = slots.push(clean) - 1;
      return `\u0000${index}\u0000`;
    })
    .replace(/\[\[([^\n]+?)\]\]/g, (_match, expression) => cleanBracketExpr(expression));
  let html = esc(working);
  html = html.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  html = html.replace(/~~([^~\n]+)~~/g, "<del>$1</del>");
  html = html.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>");
  html = html.replace(/`([^`\n]+)`/g, "<code>$1</code>");
  html = html.replace(/\u0000(\d+)\u0000/g, (_match, index) => {
    const expression = slots[Number(index)] || "";
    const cls = reverseAnchorWords(expression) <= 2 ? "is-word" : "is-phrase";
    return `<span class="rev-anchor ${cls}" role="button" tabindex="0" data-action="reverse-anchor" data-text="${attr(expression)}">${esc(expression)}</span>`;
  });
  return html;
}

export function ensureMarkdownAnchors(source) {
  const englishSentence = (text) => {
    const value = String(text || "").trim();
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
    if (!/[\u4e00-\u9fff]/.test(line) || /^\s*#{1,4}\s/.test(line)) return line;
    const toAnchor = (_m, raw) => {
      const clean = String(raw || "").trim();
      if (!clean || clean.length > 48 || /[\u4e00-\u9fff]/.test(clean) || /[.!?;:]$/.test(clean)) return _m;
      if (reverseAnchorWords(clean) > 5) return _m;
      return `[[${clean}]]`;
    };
    return replaceOutsideAnchors(line, (chunk) => chunk
      .replace(/\*\*([A-Za-z][^*\n]{0,46}?)\*\*/g, toAnchor)
      .replace(/`([A-Za-z][^`\n]{0,46}?)`/g, toAnchor));
  };
  return String(source || "").split("\n").map((line) => {
    if (/^\s*#{1,4}\s/.test(line)) return line;
    const bulletWithZhGloss = line.match(/^(\s*(?:[-*]|\d+[.)、])\s+)([A-Za-z*"“'`][^\n|]{5,140}?[.!?])(\s*[（(][^()\n]*[\u4e00-\u9fff][^()\n]*[）)])\s*$/);
    if (bulletWithZhGloss && !bulletWithZhGloss[2].includes("[[")) {
      const cleanEn = bulletWithZhGloss[2]
        .replace(/\*\*([^*\n]+)\*\*/g, "$1")
        .replace(/`([^`\n]+)`/g, "$1")
        .trim();
      const valid = englishSentence(cleanEn);
      if (valid) return `${bulletWithZhGloss[1]}[[${valid}]]${bulletWithZhGloss[3]}`;
    }
    if (!line.includes("[[")) {
      const bracketPair = line.match(/^(\s*[-*]\s+)\[([A-Za-z][^\n\]]{0,100}?)\](\s+[—–:]\s+)(.+)$/);
      if (bracketPair) return promoteInlineBilingualTerms(`${bracketPair[1]}[[${bracketPair[2].trim()}]]${bracketPair[3]}${bracketPair[4]}`);
      const boldPair = line.match(/^(\s*[-*]\s+)\*\*([A-Za-z][^\n*]{0,90}?)\*\*(\s+[—–:]\s+)(.+)$/);
      if (boldPair) return promoteInlineBilingualTerms(`${boldPair[1]}[[${boldPair[2].trim()}]]${boldPair[3]}${boldPair[4]}`);
      const pair = line.match(/^(\s*[-*]\s+)([A-Za-z][^\n—–]{1,90}?)(\s+[—–]\s+)(.+)$/);
      if (pair) return promoteInlineBilingualTerms(`${pair[1]}[[${pair[2].trim()}]]${pair[3]}${pair[4]}`);
      const bracketSolo = line.match(/^(\s*[-*]\s+)\[([A-Za-z][^\n\]]{0,138}?)\]\s*$/);
      if (bracketSolo) return `${bracketSolo[1]}[[${bracketSolo[2].trim()}]]`;
      const solo = line.match(/^(\s*[-*]\s+)([A-Za-z][^\n]{1,140}?[.!?])\s*$/);
      if (solo) return `${solo[1]}[[${solo[2].trim()}]]`;
      const quote = line.match(/^(\s*>\s*)(.+)$/);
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
  const text = String(raw || "").trim();
  if (!final || !text || text.includes("[[")) return text;
  if (isHead) {
    const numPrefixMatch = text.match(/^(\d+[.)、]\s*)(.+)$/);
    const prefix = numPrefixMatch ? numPrefixMatch[1] : "";
    const body = (numPrefixMatch ? numPrefixMatch[2] : text).trim();
    const boldMatch = body.match(/^\*\*([A-Za-z][^*\n]{0,60}?)\*\*(.*)$/);
    if (boldMatch && !/[\u4e00-\u9fff]/.test(boldMatch[1])) {
      return `${prefix}[[${boldMatch[1].trim()}]]${boldMatch[2]}`;
    }
    const splitMatch = body.match(/^([A-Za-z][A-Za-z0-9'’\s-]{0,48}?)(?=\s*(?:[（(/—–]|[\u4e00-\u9fff]))(.*)$/);
    if (splitMatch && splitMatch[1].trim()) {
      return `${prefix}[[${splitMatch[1].trim()}]]${splitMatch[2]}`;
    }
    if (!/[\u4e00-\u9fff]/.test(body) && /^[A-Za-z"'“(]/.test(body)) {
      return `${prefix}[[${body.replace(/^\*\*|\*\*$/g, "").trim()}]]`;
    }
    return text;
  }
  const plain = text.replace(/^\*\*|\*\*$/g, "").replace(/^`|`$/g, "").trim();
  const words = plain.split(/\s+/).filter(Boolean);
  if (
    plain
    && !/[\u4e00-\u9fff]/.test(plain)
    && /^[A-Za-z]/.test(plain)
    && !/[.!?]$/.test(plain)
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
    const quoted = line.match(/^>\s?(.*)$/);
    if (quoted) {
      flushParagraph(); flushList();
      quote.push(inlineMarkup(quoted[1]));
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
