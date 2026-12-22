import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { TestNode } from 'test-renderer';

import { directionById } from '../../../src/theme/tokens';
import type { Rendered } from '../render-screen';
import { skiaSvg } from './skia-svg';

/**
 * Dev only: a rendered screen as an HTML file, to look at in a browser. Off unless `FIZZ_DUMP_DIR` is set:
 *
 *   FIZZ_DUMP_DIR=/tmp/screens npx vitest run apps/mobile/test/render/screens-dump.test.tsx
 *
 * `FIZZ_DUMP_SCALE=1.8` draws it at that text size; `FIZZ_DUMP_LIGHT=1` in the look's light colours. An approximation
 * (browser flexbox and fonts, symbols as text), for layout, wording and colour; never a replacement for the phone.
 */
export const DUMP_DIR: string | null = (process.env.FIZZ_DUMP_DIR as string | undefined) ?? null;
const SCALE = Number(process.env.FIZZ_DUMP_SCALE ?? 1);
const LIGHT = process.env.FIZZ_DUMP_LIGHT === '1';

const GLYPH: Readonly<Record<string, string>> = { plus: '+', minus: '−', checkmark: '✓', xmark: '✕', ellipsis: '⋯', sparkles: '✦', 'mic.fill': '🎙', mic: '🎙', 'chevron.down': '⌄', 'chevron.up': '⌃', 'chevron.right': '›', 'chevron.left': '‹', 'exclamationmark.triangle': '⚠', 'info.circle': 'ⓘ', 'play.fill': '▶' };
const UNITLESS = new Set(['flex', 'flexGrow', 'flexShrink', 'opacity', 'fontWeight', 'zIndex', 'aspectRatio']);

type Style = Record<string, unknown>;
function flat(style: unknown): Style {
  if (Array.isArray(style)) return Object.assign({}, ...style.map(flat)) as Style;
  return style !== null && typeof style === 'object' ? (style as Style) : {};
}
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const px = (v: unknown): string | null => (typeof v === 'number' ? `${String(v)}px` : typeof v === 'string' ? v : null);

/** An animated value (the stub's `Animated.Value`) as the number it holds: animations don't run here, so a finished one's end value stands. */
function settled(v: unknown): unknown {
  if (v === null || typeof v !== 'object' || !('__getValue' in v)) return v;
  return (v as { __getValue: () => number }).__getValue();
}

function css(style: Style, fontScale: number): string {
  const out: string[] = [];
  const add = (k: string, v: string | null) => {
    if (v !== null) out.push(`${k}:${v}`);
  };
  const addBoth = (a: string, b: string, v: unknown) => {
    add(a, px(v));
    add(b, px(v));
  };
  for (const [k, raw] of Object.entries(style)) {
    const v = settled(raw);
    if (v === undefined || v === null) continue;
    if (k === 'transform' && Array.isArray(v)) {
      const t = (v as Record<string, unknown>[]).flatMap((x) => Object.entries(x)).flatMap(([n, x]) => [[n, settled(x)] as const]).flatMap(([n, a]) => (typeof a === 'number' ? [`${n}(${String(a)}${n.startsWith('translate') ? 'px' : ''})`] : typeof a === 'string' ? [`${n}(${a})`] : []));
      if (t.length > 0) add('transform', t.join(' '));
    } else if (k === 'paddingHorizontal') addBoth('padding-left', 'padding-right', v);
    else if (k === 'paddingVertical') addBoth('padding-top', 'padding-bottom', v);
    else if (k === 'marginHorizontal') addBoth('margin-left', 'margin-right', v);
    else if (k === 'marginVertical') addBoth('margin-top', 'margin-bottom', v);
    else if (k === 'fontSize' || k === 'lineHeight') add(k === 'fontSize' ? 'font-size' : 'line-height', px(Number(v) * fontScale));
    else if (k === 'fontVariant') add('font-variant-numeric', 'tabular-nums');
    else if (k === 'flex') add('flex', `${String(Number(v))} ${String(Number(v))} 0%`);
    else if (typeof v === 'number' || typeof v === 'string') {
      const name = k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
      if (/^border.*[Ww]idth$/.test(k)) add(name.replace('width', 'style'), 'solid');
      add(name, UNITLESS.has(k) ? String(v) : px(v));
    }
  }
  return out.join(';');
}

function html(node: TestNode, inText: boolean): string {
  if (typeof node === 'string') return esc(node);
  const { type, props } = node as unknown as { type: string; props: Record<string, unknown> };
  const kids = (text: boolean) => (node as { children: TestNode[] }).children.map((c) => html(c, text)).join('');
  const style = flat(props.style);
  const label = typeof props.accessibilityLabel === 'string' ? ` aria-label="${esc(props.accessibilityLabel)}"` : '';
  if (type === 'Text' || type === 'Animated.Text') {
    const scale = Math.min(SCALE, typeof props.maxFontSizeMultiplier === 'number' ? props.maxFontSizeMultiplier : SCALE);
    const clip = props.numberOfLines === 1 ? ';overflow:hidden;text-overflow:ellipsis;white-space:nowrap' : '';
    return inText ? `<span style="${css(style, scale)}">${kids(true)}</span>` : `<div class="t"${label} style="${css(style, scale)}${clip}">${kids(true)}</div>`;
  }
  // Drawn by Skia on the phone (the body figure, charts): a shaded box where it goes, so the space doesn't read as a gap.
  if (type === 'skCanvas') return skiaSvg(node as unknown as Parameters<typeof skiaSvg>[0]);
  if (type === 'Canvas') return `<div class="v" style="${css(style, 1)};background:currentColor;opacity:.12;border-radius:8px"></div>`;
  if (type === 'Modal') return `<div class="v modal">${kids(false)}</div>`;
  if (type === 'SymbolView') return `<div class="v" style="align-items:center;justify-content:center;color:${typeof props.tintColor === 'string' ? props.tintColor : 'inherit'};${css({ width: props.size, height: props.size, ...style }, 1)}"><span style="font-size:${String(typeof props.size === 'number' ? props.size : 16)}px;line-height:1">${GLYPH[String(props.name)] ?? '▢'}</span></div>`;
  if (type === 'TextInput') return `<div class="t" style="${css(style, SCALE)}">${esc(typeof props.value === 'string' && props.value !== '' ? props.value : typeof props.placeholder === 'string' ? props.placeholder : '')}</div>`;
  if (type.endsWith('ScrollView')) {
    const row = props.horizontal === true ? 'flex-direction:row;' : '';
    return `<div class="v scroll" style="${css(style, 1)}"><div class="v" style="flex-shrink:0;${row}${css(flat(props.contentContainerStyle), 1)}">${kids(false)}</div></div>`;
  }
  return `<div class="v"${label} data-type="${type}" style="${css(style, 1)}">${kids(false)}</div>`;
}

/** Writes `<name>.html`; does nothing without `FIZZ_DUMP_DIR`. */
export function dumpHtml(r: Rendered, name: string): void {
  if (DUMP_DIR === null) return;
  const { dark, light } = directionById(null).colors;
  let body = r.root.container.children.map((c) => html(c, false)).join('');
  if (LIGHT) for (const [k, v] of Object.entries(dark)) body = body.replaceAll(`:${v}`, `:${light[k as keyof typeof light]}`);
  const c = LIGHT ? light : dark;
  mkdirSync(DUMP_DIR, { recursive: true });
  writeFileSync(
    join(DUMP_DIR, `${name}.html`),
    `<!doctype html><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;font-family:-apple-system,Inter,"Helvetica Neue",Arial,sans-serif;background:${c['bg.canvas']};color:${c['text.primary']}}
.phone{width:393px;height:852px;position:relative;display:flex;flex-direction:column;overflow:hidden}.phone>.v:first-child{flex:1}.v{display:flex;flex-direction:column;align-items:stretch;position:relative;min-width:0;min-height:0;flex-shrink:0;border:0 solid}
.t{min-width:0;white-space:pre-wrap;overflow-wrap:break-word;position:relative}.scroll{flex-grow:1;flex-shrink:1;min-height:0;overflow:hidden}.phone>.v{min-height:0}.modal{position:fixed;inset:0;z-index:50}</style><div class="phone">${body}</div>`,
  );
}
