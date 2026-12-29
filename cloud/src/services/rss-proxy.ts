import type { AppConfig } from "../config.js";
import type { LruCache } from "../cache/lru.js";
import { assertSafeUpstreamUrl } from "./ssrf.js";

export interface ExtractedRssItem {
  id: string;
  title: string;
  link: string;
  author: string;
  summary: string;
  publishedAt: number;
}

export interface ExtractedRssFeed {
  title: string;
  url: string;
  items: ExtractedRssItem[];
}

export interface ExtractedArticle {
  url: string;
  title: string;
  author: string;
  paragraphs: string[];
  text: string;
  cached?: boolean;
}

const FETCH_HEADERS = {
  "user-agent": "Mozilla/5.0 (compatible; TalkReader/1.0; +https://github.com/WunderMiku/talk)",
  accept: "application/rss+xml, application/atom+xml, application/xml, text/xml, text/html;q=0.9, */*;q=0.8"
};

function decodeEntities(input: string): string {
  return String(input || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, h) => String.fromCharCode(Number.parseInt(h, 16)));
}

function stripTags(html: string): string {
  return decodeEntities(html)
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function pickTag(block: string, tagNames: string[]): string {
  for (const name of tagNames) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, "i");
    const match = block.match(re);
    if (match && match[1]) return match[1].trim();
  }
  return "";
}

export function parseFeedXml(xml: string, feedUrl: string): ExtractedRssFeed {
  const channelTitle = stripTags(pickTag(xml, ["title"])) || feedUrl;
  const itemMatches = xml.match(/<(?:item|entry)(?:\s[^>]*)?>[\s\S]*?<\/(?:item|entry)>/gi) || [];

  const items: ExtractedRssItem[] = itemMatches.slice(0, 40).map((raw, idx) => {
    const title = stripTags(pickTag(raw, ["title"])) || "Untitled";
    let link = stripTags(pickTag(raw, ["link"]));
    if (!link) {
      const hrefMatch = raw.match(/<link[^>]*href=["']([^"']+)["'][^>]*\/?>/i);
      if (hrefMatch) link = decodeEntities(hrefMatch[1]).trim();
    }
    const author = stripTags(pickTag(raw, ["dc:creator", "author", "creator"])).replace(/^by\s+/i, "");
    const summaryRaw = pickTag(raw, ["content:encoded", "description", "summary", "content"]);
    const summary = stripTags(summaryRaw).slice(0, 600);
    const dateStr = stripTags(pickTag(raw, ["pubDate", "published", "updated", "dc:date"]));
    const parsedTs = dateStr ? Date.parse(dateStr) : NaN;
    const guid = stripTags(pickTag(raw, ["guid", "id"])) || link || `${feedUrl}#${idx}`;
    return {
      id: guid,
      title,
      link,
      author,
      summary,
      publishedAt: Number.isFinite(parsedTs) ? parsedTs : 0
    };
  });

  return { title: channelTitle, url: feedUrl, items };
}

export function extractReadableArticle(html: string, pageUrl: string): ExtractedArticle {
  // Try JSON-LD articleBody first for clean news extraction.
  let ldTitle = "";
  let ldAuthor = "";
  let ldBody = "";
  const ldMatches = html.match(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi) || [];
  for (const tag of ldMatches) {
    const jsonText = tag.replace(/^<script[^>]*>/i, "").replace(/<\/script>$/i, "").trim();
    try {
      const parsed = JSON.parse(jsonText);
      const list = Array.isArray(parsed) ? parsed : parsed?.["@graph"] ? parsed["@graph"] : [parsed];
      for (const node of list) {
        if (!node || typeof node !== "object") continue;
        if (!ldTitle && typeof node.headline === "string") ldTitle = stripTags(node.headline);
        if (!ldAuthor && node.author) {
          ldAuthor = Array.isArray(node.author)
            ? stripTags(String(node.author[0]?.name || node.author[0] || ""))
            : stripTags(String(node.author?.name || node.author || ""));
        }
        if (!ldBody && typeof node.articleBody === "string" && node.articleBody.length > 120) {
          ldBody = node.articleBody;
        }
      }
    } catch {
      // Ignore malformed JSON-LD blocks.
    }
  }

  const titleMatch = html.match(/<meta[^>]*property=["']og:title["'][^>]*content=["']([^"']+)["']/i) ||
    html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) ||
    html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = ldTitle || (titleMatch ? stripTags(titleMatch[1]) : "") || pageUrl;

  const authorMeta = html.match(/<meta[^>]*name=["']author["'][^>]*content=["']([^"']+)["']/i);
  const author = ldAuthor || (authorMeta ? stripTags(authorMeta[1]) : "");

  // Remove chrome/noise before extracting paragraphs.
  const cleaned = html
    .replace(/<(?:script|style|noscript|svg|header|footer|nav|aside|form|button)[\s\S]*?<\/(?:script|style|noscript|svg|header|footer|nav|aside|form|button)>/gi, " ");

  const scopeMatch = cleaned.match(/<article[^>]*>([\s\S]*?)<\/article>/i) ||
    cleaned.match(/<main[^>]*>([\s\S]*?)<\/main>/i);
  const scope = scopeMatch ? scopeMatch[1] : cleaned;

  const paragraphs: string[] = [];
  const pMatches = scope.match(/<(?:p|h2|h3)(?:\s[^>]*)?>[\s\S]*?<\/(?:p|h2|h3)>/gi) || [];
  for (const pRaw of pMatches) {
    const txt = stripTags(pRaw);
    if (txt.length < 32) continue;
    if (/^(copyright|©|related topics|read more|follow us|sign up)/i.test(txt)) continue;
    paragraphs.push(txt);
  }

  if (paragraphs.length < 2 && ldBody) {
    const ldParas = decodeEntities(ldBody)
      .split(/\n{2,}|\r\n\r\n/)
      .map((s) => s.replace(/\s+/g, " ").trim())
      .filter((s) => s.length >= 24);
    if (ldParas.length > paragraphs.length) {
      return {
        url: pageUrl,
        title,
        author,
        paragraphs: ldParas,
        text: ldParas.join("\n\n")
      };
    }
  }

  return {
    url: pageUrl,
    title,
    author,
    paragraphs,
    text: paragraphs.join("\n\n")
  };
}

export async function fetchRssFeed(
  rawUrl: string,
  config: AppConfig,
  xmlCache: LruCache<string>
): Promise<{ xml: string; feed: ExtractedRssFeed; cached: boolean }> {
  const safeUrl = assertSafeUpstreamUrl(rawUrl, config.allowPrivateUpstream);
  const key = `rss:${safeUrl.toString()}`;
  const { value: xml, cached } = await xmlCache.singleFlight(
    key,
    async () => {
      const res = await fetch(safeUrl.toString(), {
        headers: FETCH_HEADERS,
        redirect: "follow",
        signal: AbortSignal.timeout(15_000)
      });
      if (!res.ok) throw new Error(`Upstream RSS responded with HTTP ${res.status}`);
      const text = await res.text();
      if (text.length > 3 * 1024 * 1024) throw new Error("RSS feed exceeds 3 MB safety limit");
      return text;
    },
    config.rssCacheTtlMs
  );
  return { xml, feed: parseFeedXml(xml, safeUrl.toString()), cached };
}

export async function fetchArticleBody(
  rawUrl: string,
  config: AppConfig,
  articleCache: LruCache<ExtractedArticle>
): Promise<ExtractedArticle> {
  const safeUrl = assertSafeUpstreamUrl(rawUrl, config.allowPrivateUpstream);
  const key = `article:${safeUrl.toString()}`;
  const { value, cached } = await articleCache.singleFlight(
    key,
    async () => {
      const res = await fetch(safeUrl.toString(), {
        headers: FETCH_HEADERS,
        redirect: "follow",
        signal: AbortSignal.timeout(15_000)
      });
      if (!res.ok) throw new Error(`Upstream article responded with HTTP ${res.status}`);
      const html = await res.text();
      if (html.length > 4 * 1024 * 1024) throw new Error("Article HTML exceeds 4 MB safety limit");
      return extractReadableArticle(html, safeUrl.toString());
    },
    config.articleCacheTtlMs
  );
  return { ...value, cached };
}
