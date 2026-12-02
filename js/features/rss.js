/* ============================================================
   talk. — RSS / Atom subscription service, XML parser & cache
   Supports RSS 2.0, Atom 1.0, RDF 1.0, Home editorial pin,
   and full-article feed aggregation for Intensive Reader.
   ============================================================ */

export const RSS_STORAGE_KEY = "talk.rss.v1";
const MAX_ITEMS_PER_FEED = 30;
const FETCH_TIMEOUT_MS = 15000;

const NAMED_ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  mdash: "—",
  ndash: "–",
  hellip: "…",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  middot: "·",
  copy: "©"
};

export function decodeHtmlEntities(input) {
  return String(input || "").replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, code) => {
    const lower = code.toLowerCase();
    if (lower[0] === "#") {
      const num = lower[1] === "x" ? parseInt(lower.slice(2), 16) : parseInt(lower.slice(1), 10);
      if (Number.isFinite(num) && num > 0 && num <= 0x10ffff) {
        try {
          return String.fromCodePoint(num);
        } catch (_) {
          return match;
        }
      }
      return match;
    }
    return Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, lower) ? NAMED_ENTITIES[lower] : match;
  });
}

export function cleanRssText(raw, { preserveParagraphs = false } = {}) {
  let text = String(raw || "");
  if (!text) return "";
  // Decode once before stripping in case RSS double-encoded HTML tags (&lt;p&gt;...&lt;/p&gt;).
  if (/&lt;\/?(?:p|div|br|a|span|img|h[1-6]|ul|ol|li|blockquote)\b/i.test(text)) {
    text = decodeHtmlEntities(text);
  }
  text = text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<(script|style|noscript|svg|iframe)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");

  if (preserveParagraphs) {
    text = text
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(?:p|div|section|article|blockquote|li|tr|h[1-6]|figure|figcaption)>/gi, "\n\n")
      .replace(/<(?:p|div|section|article|blockquote|li|h[1-6])\b[^>]*>/gi, "\n\n");
  } else {
    text = text.replace(/<\/?(?:p|div|br|li|h[1-6]|blockquote)\b[^>]*>/gi, " ");
  }

  text = decodeHtmlEntities(text.replace(/<[^>]+>/g, " "));

  if (preserveParagraphs) {
    return text
      .replace(/\r\n?/g, "\n")
      .replace(/[ \t\f\v]+/g, " ")
      .replace(/ *\n */g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }
  return text.replace(/\s+/g, " ").trim();
}

export function cleanRssAuthor(raw) {
  let text = cleanRssText(raw);
  if (!text) return "";
  // Handle RFC-822 "email@host.com (Author Name)" format.
  const parenMatch = text.match(/^[^\s@]+@[^\s@]+\s*\(([^)]+)\)$/);
  if (parenMatch) {
    text = parenMatch[1].trim();
  } else {
    // Handle "Author Name <email@host.com>" format.
    text = text.replace(/<[^>]+@[^>]+>/g, "").trim();
  }
  text = text.replace(/^by\s+/i, "").trim();
  return text.slice(0, 80);
}

export function feedHostOf(url) {
  try {
    return new URL(String(url || "")).hostname.replace(/^www\./i, "");
  } catch (_) {
    return String(url || "").replace(/^https?:\/\//i, "").split("/")[0] || "";
  }
}

export function normalizeFeedUrl(raw) {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
    return parsed.href;
  } catch (_) {
    return "";
  }
}

function resolveItemUrl(href, baseUrl) {
  const clean = String(href || "").trim();
  if (!clean) return "";
  try {
    return new URL(clean, baseUrl || undefined).href;
  } catch (_) {
    return /^https?:\/\//i.test(clean) ? clean : "";
  }
}

function parseDateMs(raw) {
  const text = String(raw || "").trim();
  if (!text) return 0;
  const parsed = Date.parse(text);
  return Number.isFinite(parsed) ? parsed : 0;
}

function makeSummary(contentText, fallbackDesc, maxLen = 200) {
  const source = cleanRssText(fallbackDesc || contentText || "", { preserveParagraphs: false });
  if (!source) return "";
  if (source.length <= maxLen) return source;
  return `${source.slice(0, maxLen - 1).replace(/\s+\S*$/, "").trim()}…`;
}

function makeItemId(guid, link, title, index) {
  const base = String(guid || link || title || `item-${index}`).trim();
  let hash = 2166136261;
  for (let i = 0; i < base.length; i += 1) {
    hash ^= base.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `art-${(hash >>> 0).toString(36)}`;
}

/* ---------- Browser DOMParser XML extractor ---------- */

function directChildText(parent, names) {
  if (!parent || !parent.children) return "";
  const wanted = new Set(names.map((n) => n.toLowerCase()));
  for (const child of Array.from(parent.children)) {
    const local = String(child.localName || child.nodeName || "").toLowerCase();
    const full = String(child.nodeName || "").toLowerCase();
    if (wanted.has(local) || wanted.has(full)) {
      const value = String(child.textContent || "").trim();
      if (value) return value;
    }
  }
  return "";
}

function directChild(parent, names) {
  if (!parent || !parent.children) return null;
  const wanted = new Set(names.map((n) => n.toLowerCase()));
  for (const child of Array.from(parent.children)) {
    const local = String(child.localName || child.nodeName || "").toLowerCase();
    const full = String(child.nodeName || "").toLowerCase();
    if (wanted.has(local) || wanted.has(full)) return child;
  }
  return null;
}

function atomLinkHref(parent) {
  if (!parent || !parent.children) return "";
  let fallback = "";
  for (const child of Array.from(parent.children)) {
    const local = String(child.localName || "").toLowerCase();
    if (local !== "link") continue;
    const href = child.getAttribute("href") || child.textContent || "";
    const rel = String(child.getAttribute("rel") || "alternate").toLowerCase();
    if (!href.trim()) continue;
    if (rel === "alternate" || !rel) return href.trim();
    if (!fallback) fallback = href.trim();
  }
  return fallback;
}

function parseWithDomParser(xmlText, feedUrl) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, "application/xml");
  if (!doc || doc.querySelector("parsererror")) {
    return null;
  }
  const root = doc.documentElement;
  if (!root) return null;
  const rootName = String(root.localName || root.nodeName || "").toLowerCase();

  // Atom 1.0 (<feed>)
  if (rootName === "feed") {
    const feedTitle = cleanRssText(directChildText(root, ["title"])) || feedHostOf(feedUrl) || "RSS 订阅";
    const siteUrl = resolveItemUrl(atomLinkHref(root), feedUrl);
    const entries = Array.from(root.children).filter((el) => String(el.localName || "").toLowerCase() === "entry");
    const items = entries.map((entry, idx) => {
      const title = cleanRssText(directChildText(entry, ["title"])) || "Untitled";
      const authorEl = directChild(entry, ["author"]);
      const rawAuthor = (authorEl && directChildText(authorEl, ["name"]))
        || directChildText(entry, ["dc:creator", "creator", "author"]);
      const author = cleanRssAuthor(rawAuthor);
      const link = resolveItemUrl(atomLinkHref(entry), siteUrl || feedUrl);
      const publishedAt = parseDateMs(directChildText(entry, ["published", "updated", "dc:date", "date"]));
      const rawContent = directChildText(entry, ["content", "content:encoded", "encoded"]);
      const rawSummary = directChildText(entry, ["summary", "description"]);
      const content = cleanRssText(rawContent || rawSummary, { preserveParagraphs: true });
      const summary = makeSummary(content, rawSummary || content);
      const guid = directChildText(entry, ["id"]);
      return {
        id: makeItemId(guid, link, title, idx),
        title,
        author,
        link,
        publishedAt,
        summary,
        content
      };
    }).filter((it) => it.title || it.content);
    return { title: feedTitle, siteUrl, items };
  }

  // RSS 2.0 (<rss><channel>) or RDF/RSS 1.0 (<rdf:RDF>)
  const channel = directChild(root, ["channel"]) || root;
  const feedTitle = cleanRssText(directChildText(channel, ["title"])) || feedHostOf(feedUrl) || "RSS 订阅";
  const siteUrl = resolveItemUrl(directChildText(channel, ["link"]) || atomLinkHref(channel), feedUrl);

  let itemNodes = Array.from(channel.children).filter((el) => String(el.localName || "").toLowerCase() === "item");
  if (!itemNodes.length && channel !== root) {
    itemNodes = Array.from(root.children).filter((el) => String(el.localName || "").toLowerCase() === "item");
  }
  const items = itemNodes.map((node, idx) => {
    const title = cleanRssText(directChildText(node, ["title"])) || "Untitled";
    const author = cleanRssAuthor(directChildText(node, ["dc:creator", "creator", "author"]));
    const link = resolveItemUrl(directChildText(node, ["link"]) || atomLinkHref(node), siteUrl || feedUrl);
    const publishedAt = parseDateMs(directChildText(node, ["pubdate", "dc:date", "date", "published", "updated"]));
    const rawContent = directChildText(node, ["content:encoded", "encoded", "content"]);
    const rawDesc = directChildText(node, ["description", "summary"]);
    const content = cleanRssText(rawContent || rawDesc, { preserveParagraphs: true });
    const summary = makeSummary(content, rawDesc || content);
    const guid = directChildText(node, ["guid", "id"]);
    return {
      id: makeItemId(guid, link, title, idx),
      title,
      author,
      link,
      publishedAt,
      summary,
      content
    };
  }).filter((it) => it.title || it.content);

  return { title: feedTitle, siteUrl, items };
}

/* ---------- Regex XML fallback (for Node unit tests & quirky XML) ---------- */

function unwrapCdata(raw) {
  return String(raw || "").replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, "$1").trim();
}

function matchTagText(xml, tagNames) {
  for (const name of tagNames) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, "i");
    const m = xml.match(re);
    if (m && m[1].trim()) return unwrapCdata(m[1]);
  }
  return "";
}

function matchAtomLink(xml) {
  const tags = xml.match(/<link\b[^>]*\/?>(?:<\/link>)?/gi) || [];
  let fallback = "";
  for (const tag of tags) {
    const hrefMatch = tag.match(/\bhref\s*=\s*["']([^"']+)["']/i);
    const relMatch = tag.match(/\brel\s*=\s*["']([^"']+)["']/i);
    const innerMatch = tag.match(/<link\b[^>]*>([\s\S]*?)<\/link>/i);
    const href = (hrefMatch && hrefMatch[1]) || (innerMatch && unwrapCdata(innerMatch[1])) || "";
    if (!href.trim()) continue;
    const rel = relMatch ? relMatch[1].toLowerCase() : "alternate";
    if (rel === "alternate") return decodeHtmlEntities(href.trim());
    if (!fallback) fallback = decodeHtmlEntities(href.trim());
  }
  return fallback;
}

function parseWithRegexFallback(xmlText, feedUrl) {
  const isAtom = /<feed\b/i.test(xmlText) && !/<rss\b/i.test(xmlText);
  if (isAtom) {
    const headXml = xmlText.split(/<entry\b/i)[0] || xmlText;
    const feedTitle = cleanRssText(matchTagText(headXml, ["title"])) || feedHostOf(feedUrl) || "RSS 订阅";
    const siteUrl = resolveItemUrl(matchAtomLink(headXml), feedUrl);
    const entryMatches = xmlText.match(/<entry\b[^>]*>[\s\S]*?<\/entry>/gi) || [];
    const items = entryMatches.map((entryXml, idx) => {
      const title = cleanRssText(matchTagText(entryXml, ["title"])) || "Untitled";
      const authorBlock = matchTagText(entryXml, ["author"]);
      const rawAuthor = (authorBlock && matchTagText(authorBlock, ["name"]))
        || matchTagText(entryXml, ["dc:creator", "author"]);
      const author = cleanRssAuthor(rawAuthor);
      const link = resolveItemUrl(matchAtomLink(entryXml), siteUrl || feedUrl);
      const publishedAt = parseDateMs(matchTagText(entryXml, ["published", "updated", "dc:date"]));
      const rawContent = matchTagText(entryXml, ["content", "content:encoded"]);
      const rawSummary = matchTagText(entryXml, ["summary", "description"]);
      const content = cleanRssText(rawContent || rawSummary, { preserveParagraphs: true });
      const summary = makeSummary(content, rawSummary || content);
      const guid = matchTagText(entryXml, ["id"]);
      return {
        id: makeItemId(guid, link, title, idx),
        title,
        author,
        link,
        publishedAt,
        summary,
        content
      };
    }).filter((it) => it.title || it.content);
    return { title: feedTitle, siteUrl, items };
  }

  const headXml = xmlText.split(/<item\b/i)[0] || xmlText;
  const feedTitle = cleanRssText(matchTagText(headXml, ["title"])) || feedHostOf(feedUrl) || "RSS 订阅";
  const siteUrl = resolveItemUrl(matchTagText(headXml, ["link"]) || matchAtomLink(headXml), feedUrl);
  const itemMatches = xmlText.match(/<item\b[^>]*>[\s\S]*?<\/item>/gi) || [];
  const items = itemMatches.map((itemXml, idx) => {
    const title = cleanRssText(matchTagText(itemXml, ["title"])) || "Untitled";
    const author = cleanRssAuthor(matchTagText(itemXml, ["dc:creator", "author"]));
    const link = resolveItemUrl(matchTagText(itemXml, ["link"]) || matchAtomLink(itemXml), siteUrl || feedUrl);
    const publishedAt = parseDateMs(matchTagText(itemXml, ["pubDate", "dc:date", "date", "published", "updated"]));
    const rawContent = matchTagText(itemXml, ["content:encoded", "content"]);
    const rawDesc = matchTagText(itemXml, ["description", "summary"]);
    const content = cleanRssText(rawContent || rawDesc, { preserveParagraphs: true });
    const summary = makeSummary(content, rawDesc || content);
    const guid = matchTagText(itemXml, ["guid", "id"]);
    return {
      id: makeItemId(guid, link, title, idx),
      title,
      author,
      link,
      publishedAt,
      summary,
      content
    };
  }).filter((it) => it.title || it.content);

  return { title: feedTitle, siteUrl, items };
}

export function parseRssFeedXml(xmlText, feedUrl = "") {
  const source = String(xmlText || "").trim();
  if (!source) throw new Error("订阅源返回内容为空");
  if (!/<(?:rss|feed|rdf:rdf|channel)\b/i.test(source)) {
    throw new Error("返回的不是有效的 RSS / Atom XML");
  }
  let parsed = null;
  if (typeof DOMParser !== "undefined") {
    parsed = parseWithDomParser(source, feedUrl);
  }
  if (!parsed) {
    parsed = parseWithRegexFallback(source, feedUrl);
  }
  // Keep newest-first ordering when timestamps exist; preserve source order otherwise.
  const decorated = (parsed.items || []).map((item, order) => ({ item, order }));
  decorated.sort((a, b) => {
    const da = a.item.publishedAt || 0;
    const db = b.item.publishedAt || 0;
    if (da !== db) return db - da;
    return a.order - b.order;
  });
  return {
    title: parsed.title || feedHostOf(feedUrl) || "RSS 订阅",
    siteUrl: parsed.siteUrl || "",
    items: decorated.slice(0, MAX_ITEMS_PER_FEED).map((d) => d.item)
  };
}

export function formatRssDate(ts, now = Date.now()) {
  const ms = Number(ts) || 0;
  if (!ms) return "";
  const diff = now - ms;
  if (diff >= 0 && diff < 60 * 60 * 1000) {
    const mins = Math.max(1, Math.floor(diff / 60000));
    return `${mins} 分钟前`;
  }
  if (diff >= 0 && diff < 24 * 60 * 60 * 1000) {
    return `${Math.floor(diff / 3600000)} 小时前`;
  }
  const d = new Date(ms);
  const curr = new Date(now);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  if (d.getFullYear() === curr.getFullYear()) {
    return `${mm}-${dd}`;
  }
  return `${d.getFullYear()}-${mm}-${dd}`;
}

export function buildRssRequestUrl(feedUrl, proxyUrl = "") {
  const proxy = String(proxyUrl || "").trim();
  if (!proxy) return feedUrl;
  if (proxy.includes("{url}")) {
    return proxy.replace(/\{url\}/g, encodeURIComponent(feedUrl));
  }
  return `${proxy}${encodeURIComponent(feedUrl)}`;
}

/* ---------- Full-Article Detection & HTML Readability Extractor ---------- */

const SUMMARY_ELLIPSIS_RE = /(?:\[\.\.\.\]|…|\.\.\.|read more|continue reading)\s*$/i;

export function isSummaryOnlyArticle(item) {
  if (!item || !item.link) return false;
  if (item.fullContent && String(item.fullContent).trim().length >= 250) return false;
  const text = String(item.content || item.summary || "").trim();
  if (!text) return true;
  const paras = text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const words = text.split(/\s+/).filter(Boolean).length;
  if (paras.length < 3 || words < 140 || text.length < 800) return true;
  if (SUMMARY_ELLIPSIS_RE.test(text) && words < 260) return true;
  return false;
}

const BOILERPLATE_LINE_RE =
  /^(?:share|save|copy link|subscribe|sign up|sign in|log in|read more|watch:?|listen:?|follow us|related topics|more on this story|top stories|most read|image source|image caption|media caption|getty images|reuters|associated press|copyright\s*©?|all rights reserved|advertisement|sponsored|newsletter|cookies?|privacy policy|terms of (?:use|service)|skip to (?:main )?content|back to top|comments?)\b/i;

const POSITIVE_CONTAINER_RE =
  /\b(?:article|story|post|entry|content|body|prose|essay|main|text|rich-text|markdown|editorial|longform)\b/i;

const NEGATIVE_CONTAINER_RE =
  /\b(?:nav|navbar|menu|sidebar|side-bar|aside|footer|header|comment|comments|related|recommend|recommended|promo|promotion|advert|ad-|ads|banner|share|social|cookie|consent|subscribe|newsletter|most-read|most_read|trending|popular|breadcrumb|tag-list|tags|links-block|card-list|rail|widget|modal|popup|paywall|signup|sign-up|copyright|meta-links|toolbar)\b/i;

function isUsefulParagraph(text) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (clean.length < 24) return false;
  if (BOILERPLATE_LINE_RE.test(clean) && clean.length < 90) return false;
  // Require at least a few real words (not bare timestamps or pipe-separated nav links).
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length < 4 && !/[\u4e00-\u9fff]{12,}/.test(clean)) return false;
  if ((clean.match(/\|/g) || []).length >= 3 && clean.length < 160) return false;
  return true;
}

function normalizeJsonLdParagraphs(body) {
  const raw = cleanRssText(body, { preserveParagraphs: true });
  if (!raw) return "";
  if (raw.includes("\n\n")) return raw;
  // Many JSON-LD articleBody strings flatten paragraphs into a single block;
  // group every ~3 sentences into clean readable paragraphs for Intensive Reading.
  const sentences = raw.split(/(?<=[.!?]["”']?)\s+(?=[A-Z“"'(])/).filter(Boolean);
  if (sentences.length <= 3) return raw;
  const groups = [];
  for (let i = 0; i < sentences.length; i += 3) {
    groups.push(sentences.slice(i, i + 3).join(" "));
  }
  return groups.join("\n\n");
}

function collectJsonLdNodes(parsed, out = []) {
  if (!parsed) return out;
  if (Array.isArray(parsed)) {
    for (const entry of parsed) collectJsonLdNodes(entry, out);
    return out;
  }
  if (typeof parsed === "object") {
    out.push(parsed);
    if (Array.isArray(parsed["@graph"])) collectJsonLdNodes(parsed["@graph"], out);
  }
  return out;
}

function extractJsonLdMeta(html) {
  const result = { title: "", author: "", articleBody: "" };
  const matches = String(html || "").matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  for (const m of matches) {
    const rawJson = String(m[1] || "").trim();
    if (!rawJson) continue;
    try {
      const nodes = collectJsonLdNodes(JSON.parse(rawJson));
      for (const node of nodes) {
        const types = Array.isArray(node["@type"]) ? node["@type"] : [node["@type"]];
        const isArticle = types.some((t) => /Article|NewsArticle|ReportageNewsArticle|BlogPosting|Posting/i.test(String(t || "")));
        if (!isArticle && !node.articleBody) continue;
        if (!result.title && (node.headline || node.name)) {
          result.title = cleanRssText(node.headline || node.name);
        }
        if (!result.author && node.author) {
          const authors = Array.isArray(node.author) ? node.author : [node.author];
          const names = authors
            .map((a) => (typeof a === "string" ? a : a?.name || ""))
            .map((n) => cleanRssAuthor(n))
            .filter(Boolean);
          if (names.length) result.author = names.slice(0, 3).join(", ");
        }
        if (typeof node.articleBody === "string" && node.articleBody.trim().length > result.articleBody.length) {
          result.articleBody = normalizeJsonLdParagraphs(node.articleBody);
        }
      }
    } catch (_) {
      // Ignore malformed JSON-LD blocks on third-party web pages.
    }
  }
  return result;
}

function linkTextDensity(el) {
  const total = String(el?.textContent || "").replace(/\s+/g, " ").trim().length;
  if (!total) return 1;
  let linkLen = 0;
  for (const a of Array.from(el.querySelectorAll("a"))) {
    linkLen += String(a.textContent || "").replace(/\s+/g, " ").trim().length;
  }
  return linkLen / total;
}

function extractBlocksFromContainer(container) {
  if (!container) return [];
  const blocks = [];
  const seen = new Set();
  const nodes = Array.from(container.querySelectorAll("h2, h3, p, blockquote"));
  for (const node of nodes) {
    // Skip nested <p> inside <blockquote> if we already capture the child <p>.
    if (node.tagName === "BLOCKQUOTE" && node.querySelector("p")) continue;
    const tag = node.tagName.toLowerCase();
    const text = String(node.textContent || "").replace(/\s+/g, " ").trim();
    if (!text) continue;
    if (tag === "h2" || tag === "h3") {
      if (text.length < 3 || text.length > 140 || BOILERPLATE_LINE_RE.test(text)) continue;
      const heading = `## ${text}`;
      if (!seen.has(heading)) {
        seen.add(heading);
        blocks.push(heading);
      }
      continue;
    }
    if (!isUsefulParagraph(text)) continue;
    if (linkTextDensity(node) > 0.65 && text.length < 180) continue;
    if (seen.has(text)) continue;
    seen.add(text);
    blocks.push(text);
  }
  // Drop trailing headings that have no following prose paragraph.
  while (blocks.length && blocks[blocks.length - 1].startsWith("## ")) {
    blocks.pop();
  }
  return blocks;
}

function extractWithDomParser(html, jsonLd) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, "text/html");
  if (!doc || !doc.body) return null;

  const metaContent = (sel) => cleanRssText(doc.querySelector(sel)?.getAttribute("content") || "");
  const title = cleanRssText(doc.querySelector("article h1, main h1, h1")?.textContent || "")
    || metaContent('meta[property="og:title"]')
    || jsonLd.title
    || cleanRssText(doc.title || "");

  const author = jsonLd.author
    || cleanRssAuthor(metaContent('meta[name="author"]'))
    || cleanRssAuthor(metaContent('meta[property="article:author"]'))
    || cleanRssAuthor(doc.querySelector('[data-testid="byline"], [rel="author"], .byline-name, .byline')?.textContent || "");

  // Strip non-content chrome before scoring.
  doc.querySelectorAll(
    "script, style, noscript, iframe, svg, canvas, template, form, button, input, select, textarea, nav, header, footer, aside, dialog, menu, figcaption, [aria-hidden='true']"
  ).forEach((el) => el.remove());

  // Strip known news-site related/promo/tag/share widgets (including BBC links-block & tag-list).
  doc.querySelectorAll(
    '[data-component="links-block"], [data-component="tag-list"], [data-component="related-internet-links"], [data-component="promo"], [data-component="advertisement"], [data-component="media-block"], [data-testid="links-block"], [data-testid="card-media"]'
  ).forEach((el) => el.remove());

  // Fast path 1: BBC News & component-block articles ([data-component="text-block"]).
  const bbcBlocks = Array.from(
    doc.querySelectorAll('[data-component="text-block"], [data-component="subheadline-block"]')
  );
  if (bbcBlocks.length >= 2) {
    const out = [];
    const seen = new Set();
    for (const block of bbcBlocks) {
      const isSub = block.getAttribute("data-component") === "subheadline-block";
      const children = Array.from(block.querySelectorAll(isSub ? "h2, h3, p" : "p, h2, h3"));
      for (const node of children) {
        const text = String(node.textContent || "").replace(/\s+/g, " ").trim();
        if (!text) continue;
        if (isSub || node.tagName === "H2" || node.tagName === "H3") {
          if (text.length >= 3 && text.length <= 140 && !BOILERPLATE_LINE_RE.test(text)) {
            const h = `## ${text}`;
            if (!seen.has(h)) { seen.add(h); out.push(h); }
          }
          continue;
        }
        if (!isUsefulParagraph(text)) continue;
        if (linkTextDensity(node) > 0.7 && text.length < 160) continue;
        if (!seen.has(text)) { seen.add(text); out.push(text); }
      }
    }
    while (out.length && out[out.length - 1].startsWith("## ")) out.pop();
    if (out.length >= 2) {
      return { title, author, content: out.join("\n\n"), paragraphs: out.length };
    }
  }

  // General Readability-style container scoring.
  const candidates = new Set();
  doc.querySelectorAll(
    'article, main, [role="main"], [itemprop="articleBody"], .article-body, .article__body, .story-body, .entry-content, .post-content, .prose'
  ).forEach((el) => candidates.add(el));
  doc.querySelectorAll("p").forEach((p) => {
    const len = String(p.textContent || "").trim().length;
    if (len < 40) return;
    if (p.parentElement) candidates.add(p.parentElement);
    if (p.parentElement?.parentElement) candidates.add(p.parentElement.parentElement);
  });

  let bestNode = null;
  let bestScore = 0;

  for (const el of candidates) {
    if (!el || el === doc.body || el === doc.documentElement) continue;
    const hint = `${el.id || ""} ${typeof el.className === "string" ? el.className : ""} ${el.getAttribute?.("role") || ""} ${el.getAttribute?.("itemprop") || ""}`;
    if (NEGATIVE_CONTAINER_RE.test(hint) && !POSITIVE_CONTAINER_RE.test(hint)) continue;

    let score = 0;
    let pCount = 0;
    const ps = Array.from(el.querySelectorAll("p"));
    for (const p of ps) {
      const text = String(p.textContent || "").replace(/\s+/g, " ").trim();
      if (!isUsefulParagraph(text)) continue;
      const ld = linkTextDensity(p);
      if (ld > 0.65 && text.length < 180) continue;
      pCount += 1;
      const punctBonus = (text.match(/[,.;:!?，。；：！？]/g) || []).length * 14;
      score += Math.min(text.length, 600) * (1 - ld * 0.6) + punctBonus;
    }
    if (pCount < 2 && score < 260) continue;

    const tag = el.tagName.toLowerCase();
    if (tag === "article" || el.getAttribute?.("itemprop") === "articleBody") score *= 1.25;
    else if (tag === "main" || el.getAttribute?.("role") === "main") score *= 1.15;
    if (POSITIVE_CONTAINER_RE.test(hint)) score *= 1.15;
    if (NEGATIVE_CONTAINER_RE.test(hint)) score *= 0.45;
    // Slight preference for tighter containers over giant page wrappers.
    const totalLinks = el.querySelectorAll("a").length;
    if (totalLinks > pCount * 5 + 20) score *= 0.65;

    if (score > bestScore) {
      bestScore = score;
      bestNode = el;
    }
  }

  const blocks = extractBlocksFromContainer(bestNode || doc.body);
  return {
    title,
    author,
    content: blocks.join("\n\n"),
    paragraphs: blocks.length
  };
}

function extractWithRegexFallback(html, jsonLd) {
  let clean = String(html || "")
    .replace(/<(script|style|noscript|svg|iframe|nav|header|footer|aside|form|menu|figcaption)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");

  const titleMatch = clean.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i) || clean.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const title = cleanRssText(titleMatch?.[1] || "") || jsonLd.title || "";
  const authorMeta = String(html || "").match(/<meta\b[^>]*name\s*=\s*["']author["'][^>]*content\s*=\s*["']([^"']+)["']/i)
    || String(html || "").match(/<meta\b[^>]*content\s*=\s*["']([^"']+)["'][^>]*name\s*=\s*["']author["']/i);
  const author = jsonLd.author || cleanRssAuthor(authorMeta?.[1] || "");

  // BBC component-block fallback in Node.
  const bbcChunks = clean.match(/<div\b[^>]*data-component\s*=\s*["'](?:text-block|subheadline-block)["'][^>]*>[\s\S]*?<\/div>/gi) || [];
  let scope = "";
  if (bbcChunks.length >= 2) {
    scope = bbcChunks.join("\n");
  } else {
    const articleMatch = clean.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)
      || clean.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
    scope = articleMatch ? articleMatch[1] : clean;
  }

  const blocks = [];
  const seen = new Set();
  const tagRe = /<(h2|h3|p)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let m;
  while ((m = tagRe.exec(scope)) !== null) {
    const tag = m[1].toLowerCase();
    const text = cleanRssText(m[2], { preserveParagraphs: false });
    if (!text) continue;
    if (tag === "h2" || tag === "h3") {
      if (text.length >= 3 && text.length <= 140 && !BOILERPLATE_LINE_RE.test(text)) {
        const h = `## ${text}`;
        if (!seen.has(h)) { seen.add(h); blocks.push(h); }
      }
      continue;
    }
    if (!isUsefulParagraph(text)) continue;
    if (!seen.has(text)) { seen.add(text); blocks.push(text); }
  }
  while (blocks.length && blocks[blocks.length - 1].startsWith("## ")) blocks.pop();

  return {
    title,
    author,
    content: blocks.join("\n\n"),
    paragraphs: blocks.length
  };
}

export function extractArticleFromHtml(html, pageUrl = "") {
  const source = String(html || "").trim();
  if (!source) return { title: "", author: "", content: "", paragraphs: 0 };
  const jsonLd = extractJsonLdMeta(source);
  const domRes = typeof DOMParser !== "undefined"
    ? extractWithDomParser(source, jsonLd)
    : extractWithRegexFallback(source, jsonLd);

  const domText = String(domRes?.content || "").trim();
  const ldText = String(jsonLd.articleBody || "").trim();
  const preferLd = ldText.length >= 120 && (domText.length < 220 || domText.length < ldText.length * 0.45);
  const content = preferLd ? ldText : domText;
  const paragraphs = content ? content.split(/\n{2,}/).filter(Boolean).length : 0;

  return {
    title: domRes?.title || jsonLd.title || "",
    author: domRes?.author || jsonLd.author || "",
    content,
    paragraphs,
    url: pageUrl
  };
}

async function fetchRemoteText(targetUrl, {
  proxyUrl = "",
  accept = "application/rss+xml, application/atom+xml, application/xml, text/xml, */*"
} = {}) {
  // Prefer native Capacitor HTTP on Android APK to bypass browser CORS restrictions.
  const capHttp = typeof window !== "undefined" ? window.Capacitor?.Plugins?.CapacitorHttp : null;
  if (capHttp?.get && !proxyUrl) {
    try {
      const res = await capHttp.get({
        url: targetUrl,
        headers: { Accept: accept },
        connectTimeout: FETCH_TIMEOUT_MS,
        readTimeout: FETCH_TIMEOUT_MS
      });
      if (res && res.status >= 200 && res.status < 300) {
        return typeof res.data === "string" ? res.data : String(res.data || "");
      }
      throw new Error(`HTTP ${res?.status || 0}`);
    } catch (err) {
      throw new Error(`拉取失败：${err?.message || "网络错误"}`, { cause: err });
    }
  }

  const requestUrl = buildRssRequestUrl(targetUrl, proxyUrl);
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(requestUrl, {
      method: "GET",
      headers: { Accept: accept },
      signal: ac.signal
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.text();
  } catch (err) {
    if (err?.name === "AbortError") {
      throw new Error("请求超时（15s），请稍后重试");
    }
    if (err instanceof TypeError) {
      throw new Error("无法直接拉取（受浏览器 CORS 限制，可在设置中配置代理前缀或在 Android App 端直连）");
    }
    throw new Error(err?.message || "网络请求失败");
  } finally {
    clearTimeout(timer);
  }
}

function emptyStore() {
  return {
    version: 1,
    pinnedFeedId: "",
    proxyUrl: "",
    autoFetchFull: true,
    feeds: []
  };
}

function sanitizeStore(raw) {
  if (!raw || typeof raw !== "object") return emptyStore();
  const feeds = Array.isArray(raw.feeds)
    ? raw.feeds
      .filter((f) => f && typeof f === "object" && f.url)
      .map((f, idx) => ({
        id: String(f.id || `rss-${idx + 1}`),
        url: String(f.url),
        title: String(f.title || feedHostOf(f.url) || "RSS 订阅"),
        customTitle: String(f.customTitle || ""),
        siteUrl: String(f.siteUrl || ""),
        fetchedAt: Number(f.fetchedAt) || 0,
        error: String(f.error || ""),
        items: Array.isArray(f.items)
          ? f.items
            .filter((it) => it && typeof it === "object" && (it.title || it.content))
            .slice(0, MAX_ITEMS_PER_FEED)
            .map((it, i) => ({
              id: String(it.id || `art-${i}`),
              title: String(it.title || "Untitled"),
              author: String(it.author || ""),
              link: String(it.link || ""),
              publishedAt: Number(it.publishedAt) || 0,
              summary: String(it.summary || ""),
              content: String(it.content || it.summary || ""),
              fullContent: String(it.fullContent || ""),
              fullFetchedAt: Number(it.fullFetchedAt) || 0
            }))
          : []
      }))
    : [];
  const pinnedFeedId = feeds.some((f) => f.id === raw.pinnedFeedId) ? String(raw.pinnedFeedId) : "";
  return {
    version: 1,
    pinnedFeedId,
    proxyUrl: String(raw.proxyUrl || "").trim(),
    autoFetchFull: raw.autoFetchFull !== false,
    feeds
  };
}

export function createRssService({ kvGet, kvSet, onChange = () => {} } = {}) {
  let store = emptyStore();
  const refreshing = new Set();

  function persist() {
    if (typeof kvSet === "function") {
      kvSet(RSS_STORAGE_KEY, store);
    }
  }

  function notify() {
    onChange(store);
  }

  function init() {
    const saved = typeof kvGet === "function" ? kvGet(RSS_STORAGE_KEY, null) : null;
    store = sanitizeStore(saved);
    return store;
  }

  function displayFeedTitle(feed) {
    return String(feed?.customTitle || feed?.title || feedHostOf(feed?.url) || "RSS 订阅").trim();
  }

  function getState() {
    return store;
  }

  function listFeeds() {
    return store.feeds.map((feed) => ({
      ...feed,
      displayTitle: displayFeedTitle(feed),
      host: feedHostOf(feed.siteUrl || feed.url),
      isPinned: store.pinnedFeedId === feed.id,
      isRefreshing: refreshing.has(feed.id)
    }));
  }

  function getPinnedLatest() {
    if (!store.pinnedFeedId) return null;
    const feed = store.feeds.find((f) => f.id === store.pinnedFeedId);
    if (!feed || !Array.isArray(feed.items) || !feed.items.length) return null;
    const item = feed.items[0];
    return {
      feed: {
        ...feed,
        displayTitle: displayFeedTitle(feed),
        host: feedHostOf(feed.siteUrl || feed.url)
      },
      item
    };
  }

  function getAllArticles({ feedId = "all" } = {}) {
    const out = [];
    for (const feed of store.feeds) {
      if (feedId && feedId !== "all" && feed.id !== feedId) continue;
      const feedTitle = displayFeedTitle(feed);
      const feedHost = feedHostOf(feed.siteUrl || feed.url);
      for (const item of feed.items || []) {
        out.push({
          ...item,
          feedId: feed.id,
          feedTitle,
          feedHost,
          feedUrl: feed.url
        });
      }
    }
    out.sort((a, b) => (b.publishedAt || 0) - (a.publishedAt || 0));
    return out;
  }

  function attachFeedMeta(feed, item) {
    return {
      ...item,
      feedId: feed.id,
      feedTitle: displayFeedTitle(feed),
      feedHost: feedHostOf(feed.siteUrl || feed.url),
      feedUrl: feed.url
    };
  }

  async function fetchArticleFullContent(feedId, articleId, { force = false } = {}) {
    const feed = store.feeds.find((f) => f.id === feedId);
    const item = feed?.items?.find((it) => it.id === articleId);
    if (!feed || !item) {
      return { ok: false, error: "未找到该篇文章", article: null };
    }
    if (!force && item.fullContent && item.fullContent.length >= 250) {
      return { ok: true, fromCache: true, article: attachFeedMeta(feed, item) };
    }
    if (!item.link) {
      return { ok: false, error: "该文章缺少原文链接", article: attachFeedMeta(feed, item) };
    }
    try {
      const html = await fetchRemoteText(item.link, {
        proxyUrl: store.proxyUrl,
        accept: "text/html, application/xhtml+xml, application/xml;q=0.9, */*;q=0.8"
      });
      const extracted = extractArticleFromHtml(html, item.link);
      const existingLen = String(item.content || "").trim().length;
      if (!extracted.content || (extracted.content.length <= existingLen && extracted.paragraphs < 2)) {
        return {
          ok: false,
          error: "网页未识别到更长的正文（可能是付费墙或动态渲染页面）",
          article: attachFeedMeta(feed, item)
        };
      }
      item.fullContent = extracted.content;
      item.fullFetchedAt = Date.now();
      if (!item.author && extracted.author) {
        item.author = extracted.author;
      }
      persist();
      notify();
      return { ok: true, extracted: true, article: attachFeedMeta(feed, item) };
    } catch (err) {
      return {
        ok: false,
        error: err?.message || "抓取网页正文失败",
        article: attachFeedMeta(feed, item)
      };
    }
  }

  async function refreshFeed(id) {
    const feed = store.feeds.find((f) => f.id === id);
    if (!feed) return { ok: false, error: "未找到该订阅源" };
    if (refreshing.has(id)) return { ok: false, error: "正在刷新中…" };
    refreshing.add(id);
    notify();
    try {
      const xml = await fetchRemoteText(feed.url, { proxyUrl: store.proxyUrl });
      const parsed = parseRssFeedXml(xml, feed.url);
      // Preserve previously fetched full web article bodies across RSS refreshes.
      const prevByKey = new Map();
      for (const oldItem of feed.items || []) {
        if (oldItem.fullContent) {
          if (oldItem.id) prevByKey.set(oldItem.id, oldItem);
          if (oldItem.link) prevByKey.set(oldItem.link, oldItem);
        }
      }
      feed.title = parsed.title || feed.title;
      feed.siteUrl = parsed.siteUrl || feed.siteUrl;
      feed.items = parsed.items.map((it) => {
        const prev = prevByKey.get(it.id) || (it.link ? prevByKey.get(it.link) : null);
        return {
          ...it,
          author: it.author || prev?.author || "",
          fullContent: prev?.fullContent || "",
          fullFetchedAt: prev?.fullFetchedAt || 0
        };
      });
      feed.fetchedAt = Date.now();
      feed.error = "";
      persist();
      return { ok: true, feed, count: parsed.items.length };
    } catch (err) {
      feed.error = err?.message || "刷新失败";
      persist();
      return { ok: false, feed, error: feed.error };
    } finally {
      refreshing.delete(id);
      notify();
    }
  }

  async function refreshAllFeeds() {
    const ids = store.feeds.map((f) => f.id);
    if (!ids.length) return { ok: 0, fail: 0 };
    let ok = 0;
    let fail = 0;
    let cursor = 0;
    const workers = Array.from({ length: Math.min(3, ids.length) }, async () => {
      while (cursor < ids.length) {
        const id = ids[cursor++];
        const res = await refreshFeed(id);
        if (res.ok) ok += 1;
        else fail += 1;
      }
    });
    await Promise.all(workers);
    return { ok, fail };
  }

  async function addFeed({ url, title = "" } = {}) {
    const normalized = normalizeFeedUrl(url);
    if (!normalized) {
      return { ok: false, error: "请输入有效的 http(s) RSS 订阅地址" };
    }
    const existing = store.feeds.find((f) => f.url.toLowerCase() === normalized.toLowerCase());
    if (existing) {
      const res = await refreshFeed(existing.id);
      return { ok: res.ok, feed: existing, duplicate: true, error: res.error || "" };
    }
    const customTitle = String(title || "").trim();
    const feed = {
      id: `rss-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      url: normalized,
      title: customTitle || feedHostOf(normalized) || "RSS 订阅",
      customTitle,
      siteUrl: "",
      fetchedAt: 0,
      error: "",
      items: []
    };
    store.feeds.unshift(feed);
    persist();
    notify();
    const res = await refreshFeed(feed.id);
    return { ok: res.ok, feed, count: res.count || 0, error: res.error || "" };
  }

  function removeFeed(id) {
    const idx = store.feeds.findIndex((f) => f.id === id);
    if (idx < 0) return false;
    store.feeds.splice(idx, 1);
    if (store.pinnedFeedId === id) {
      store.pinnedFeedId = "";
    }
    persist();
    notify();
    return true;
  }

  function togglePinFeed(id) {
    const exists = store.feeds.some((f) => f.id === id);
    if (!exists) return "";
    store.pinnedFeedId = store.pinnedFeedId === id ? "" : id;
    persist();
    notify();
    return store.pinnedFeedId;
  }

  function setProxyUrl(proxyUrl) {
    store.proxyUrl = String(proxyUrl || "").trim();
    persist();
    notify();
    return store.proxyUrl;
  }

  function setAutoFetchFull(enabled) {
    store.autoFetchFull = Boolean(enabled);
    persist();
    notify();
    return store.autoFetchFull;
  }

  async function refreshPinnedIfStale(maxAgeMs = 30 * 60 * 1000) {
    if (!store.pinnedFeedId) return null;
    const feed = store.feeds.find((f) => f.id === store.pinnedFeedId);
    if (!feed) return null;
    if (feed.items.length > 0 && Date.now() - (feed.fetchedAt || 0) < maxAgeMs) {
      return null;
    }
    return refreshFeed(feed.id);
  }

  return {
    init,
    getState,
    listFeeds,
    getPinnedLatest,
    getAllArticles,
    addFeed,
    removeFeed,
    togglePinFeed,
    setProxyUrl,
    setAutoFetchFull,
    fetchArticleFullContent,
    isSummaryOnlyArticle,
    refreshFeed,
    refreshAllFeeds,
    refreshPinnedIfStale
  };
}
