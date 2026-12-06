#!/usr/bin/env node
/**
 * Regenerates the "floor" region of css/native-app.css:
 *   1. font-size floor  — every rule that sets a UI font-size below 12px gets a
 *      `html.is-native-app` override raised to 12px (hand-held reading distance);
 *   2. shadow diet      — every box-shadow whose blur radius is >= 30px gets a
 *      lighter native override (smaller blur, shorter offset).
 *
 * The scan walks css/styles.css, css/theme.css, css/pure-en-serif.css and
 * css/themes/*.css (not print-reader.css, which only styles the PDF layout).
 * Everything is emitted under `html.is-native-app`, so web / PWA are untouched.
 *
 * Usage: node scripts/gen-native-floor.mjs        (rewrites the generated region)
 *        node scripts/gen-native-floor.mjs --check (exit 1 when the region is stale)
 */
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TARGET = path.join(ROOT, "css/native-app.css");
const START = "/* >>> generated:floor (scripts/gen-native-floor.mjs) */";
const END = "/* <<< generated:floor */";
const FONT_FLOOR = 12;
const BLUR_LIMIT = 30;
const BLUR_TARGET = 16;

const SOURCES = [
  "css/styles.css",
  "css/theme.css",
  "css/pure-en-serif.css",
  ...readdirSync(path.join(ROOT, "css/themes")).filter((f) => f.endsWith(".css")).sort().map((f) => `css/themes/${f}`)
];

function skipComment(s, i) {
  const j = s.indexOf("*/", i + 2);
  return j < 0 ? s.length : j + 2;
}

function skipString(s, i) {
  const q = s[i];
  i += 1;
  while (i < s.length && s[i] !== q) {
    if (s[i] === "\\") i += 1;
    i += 1;
  }
  return i + 1;
}

function preludeEnd(s, i) {
  let depth = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === "/" && s[i + 1] === "*") { i = skipComment(s, i); continue; }
    if (c === '"' || c === "'") { i = skipString(s, i); continue; }
    if (c === "(") depth += 1;
    else if (c === ")") depth -= 1;
    else if (depth === 0 && (c === "{" || c === ";" || c === "}")) return i;
    i += 1;
  }
  return s.length;
}

function blockEnd(s, i) {
  let depth = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === "/" && s[i + 1] === "*") { i = skipComment(s, i); continue; }
    if (c === '"' || c === "'") { i = skipString(s, i); continue; }
    if (c === "{") depth += 1;
    else if (c === "}") {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
    i += 1;
  }
  return s.length;
}

function splitTop(text, sep) {
  const parts = [];
  let depth = 0;
  let cur = "";
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (c === "(" || c === "[") depth += 1;
    else if (c === ")" || c === "]") depth -= 1;
    if (c === sep && depth === 0) { parts.push(cur); cur = ""; } else cur += c;
  }
  parts.push(cur);
  return parts;
}

function nativeSelector(selector) {
  const sel = selector.trim();
  if (!sel) return "";
  if (/^html(?![\w-])/.test(sel)) return sel.replace(/^html/, "html.is-native-app");
  if (/^:root/.test(sel)) return sel.replace(/^:root/, "html.is-native-app");
  return `html.is-native-app ${sel}`;
}

function blurOf(layer) {
  const flat = layer.replace(/(rgba?|hsla?|color-mix|var)\((?:[^()]|\([^()]*\))*\)/g, "C");
  const nums = [...flat.matchAll(/(-?\d*\.?\d+)px|(?<![\w.])(0)(?![\w.%])/g)].map((m) => Number(m[1] ?? m[2]));
  return nums.length >= 3 ? nums[2] : 0;
}

function dietLayer(layer) {
  const inset = /\binset\b/.test(layer);
  const colorMatch = layer.match(/(rgba?|hsla?|color-mix|var)\((?:[^()]|\([^()]*\))*\)|#[0-9a-f]{3,8}\b/i);
  const color = colorMatch ? colorMatch[0] : "rgba(23, 24, 19, 0.3)";
  const flat = layer.replace(color, "C");
  const nums = [...flat.matchAll(/(-?\d*\.?\d+)px|(?<![\w.])(0)(?![\w.%])/g)].map((m) => Number(m[1] ?? m[2]));
  if (nums.length < 3) return layer.trim();
  const [x, y, blur, spread = 0] = nums;
  if (blur < BLUR_LIMIT) return layer.trim();
  const ny = Math.round(y * 0.4);
  const nspread = spread < 0 ? Math.max(spread, -10) : spread;
  return `${inset ? "inset " : ""}${x}px ${ny}px ${BLUR_TARGET}px ${nspread}px ${color}`;
}

function collect(source, ctx, out) {
  let i = 0;
  while (i < source.length) {
    if (/\s/.test(source[i])) { i += 1; continue; }
    if (source[i] === "/" && source[i + 1] === "*") { i = skipComment(source, i); continue; }
    const pe = preludeEnd(source, i);
    const ch = source[pe];
    if (ch !== "{") { i = pe + 1; continue; }
    const prelude = source.slice(i, pe).trim();
    const be = blockEnd(source, pe);
    const body = source.slice(pe + 1, be - 1);
    if (prelude.startsWith("@")) {
      const name = (prelude.match(/^@([\w-]+)/) || [])[1]?.toLowerCase();
      if ((name === "media" || name === "supports") && !/\bprint\b/.test(prelude)) {
        collect(body, [...ctx, prelude], out);
      }
    } else {
      const selectors = splitTop(prelude, ",").map((s) => s.trim()).filter(Boolean);
      const fonts = [...body.matchAll(/(?:^|[;{\s])font-size\s*:\s*([\d.]+)px\s*(?:!important)?\s*(?:;|$)/g)]
        .map((m) => Number(m[1]))
        .filter((px) => px > 0 && px < FONT_FLOOR);
      const shadowMatch = body.match(/(?:^|[;{\s])box-shadow\s*:\s*([^;}]+)/);
      let shadow = "";
      if (shadowMatch) {
        const layers = splitTop(shadowMatch[1].trim(), ",");
        if (layers.some((l) => blurOf(l) >= BLUR_LIMIT)) shadow = layers.map(dietLayer).join(", ");
      }
      if (fonts.length || shadow) out.push({ ctx, selectors, font: fonts.length > 0, shadow });
    }
    i = be;
  }
}

function emit(rules) {
  const key = (ctx) => ctx.join(" >> ");
  const groups = new Map();
  for (const rule of rules) {
    const k = key(rule.ctx);
    if (!groups.has(k)) groups.set(k, { ctx: rule.ctx, rules: [] });
    groups.get(k).rules.push(rule);
  }
  const blocks = [];
  const render = (rule) => {
    const sels = [...new Set(rule.selectors.map(nativeSelector).filter(Boolean))].join(",\n");
    const decls = [];
    if (rule.font) decls.push(`  font-size: ${FONT_FLOOR}px;`);
    if (rule.shadow) decls.push(`  box-shadow: ${rule.shadow};`);
    return `${sels} {\n${decls.join("\n")}\n}`;
  };
  for (const { ctx, rules: list } of groups.values()) {
    const text = list.map(render).join("\n");
    if (!ctx.length) { blocks.push(text); continue; }
    const wrapped = ctx.reduceRight((inner, prelude) => `${prelude} {\n${inner}\n}`, text);
    blocks.push(wrapped);
  }
  return blocks.join("\n");
}

const rules = [];
for (const rel of SOURCES) {
  const text = readFileSync(path.join(ROOT, rel), "utf8").replace(/\r\n/g, "\n");
  const before = rules.length;
  collect(text, [], rules);
  rules.push({ marker: `/* ${rel}: ${rules.length - before} rule(s) */` });
}

const real = rules.filter((r) => !r.marker);
const generated = `${START}\n${emit(real)}\n${END}`;

let current = "";
try { current = readFileSync(TARGET, "utf8").replace(/\r\n/g, "\n"); } catch (_) { /* first run */ }
const hasRegion = current.includes(START) && current.includes(END);
const next = hasRegion
  ? current.slice(0, current.indexOf(START)) + generated + current.slice(current.indexOf(END) + END.length)
  : `${current.trimEnd()}\n\n${generated}\n`;

if (process.argv.includes("--check")) {
  if (next !== current) {
    console.error("css/native-app.css generated region is stale: run `node scripts/gen-native-floor.mjs`.");
    process.exit(1);
  }
  console.log("native-app floor region is up to date.");
} else {
  writeFileSync(TARGET, next, "utf8");
  console.log(`native-app floor: ${real.filter((r) => r.font).length} font-size + ${real.filter((r) => r.shadow).length} shadow override(s).`);
}
