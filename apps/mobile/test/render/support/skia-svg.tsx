import { createElement, type ReactNode } from 'react';

import type { TestNode } from 'test-renderer';

/**
 * Dev only: a stand-in for Skia, so the real canvases (`TrendCanvas`, `ShapesCanvas`, `BodyMapCanvas`) render in a test
 * and `dump-html.ts` can show them as SVG. Use with `vi.mock('@shopify/react-native-skia', ...)`. Colours, positions and
 * dashes are the component's own; a radial gradient is its middle colour. Not a check of Skia itself.
 */
interface FakePath {
  d: string;
  moveTo: (x: number, y: number) => void;
  lineTo: (x: number, y: number) => void;
  close: () => void;
  getBounds: () => { x: number; y: number; width: number; height: number };
  contains: () => boolean;
}
const path = (from = ''): FakePath => {
  const p: FakePath = {
    d: from,
    moveTo: (x, y) => void (p.d += `M${String(x)} ${String(y)}`),
    lineTo: (x, y) => void (p.d += `L${String(x)} ${String(y)}`),
    close: () => void (p.d += 'Z'),
    getBounds: () => ({ x: 0, y: 0, width: 100, height: 100 }),
    contains: () => false,
  };
  return p;
};
const part = (name: string) => {
  const C = (props: { children?: ReactNode }) => createElement(`sk${name}`, props);
  C.displayName = `Sk${name}`;
  return C;
};
export const fakeSkia = {
  Skia: { Path: { Make: () => path(), MakeFromSVGString: (d: string) => path(d) } },
  vec: (x: number, y: number) => ({ x, y }),
  ...Object.fromEntries(['Canvas', 'Circle', 'DashPathEffect', 'Group', 'Line', 'LinearGradient', 'Path', 'RadialGradient', 'Rect', 'RoundedRect'].map((n) => [n, part(n)])),
};

interface Node {
  type: string;
  props: Record<string, unknown>;
  children: TestNode[];
}
const num = (v: unknown) => String(typeof v === 'number' ? v : 0);
const str = (v: unknown, or = 'none') => (typeof v === 'string' ? v : or);
let ids = 0;

export function skiaSvg(node: Node): string {
  const { type, props: p } = node;
  const kids = node.children.filter((c): c is Exclude<TestNode, string> => typeof c !== 'string') as unknown as Node[];
  const inner = () => kids.map(skiaSvg).join('');
  if (type === 'skCanvas') {
    const s = p.style as { width: number; height: number };
    return `<svg width="${num(s.width)}" height="${num(s.height)}" style="display:block;flex-shrink:0">${inner()}</svg>`;
  }
  if (type === 'skGroup') {
    const t = (p.transform as Record<string, number>[] | undefined) ?? [];
    return `<g transform="${t.map((x) => (x.scale !== undefined ? `scale(${num(x.scale)})` : `translate(${num(x.translateX)} ${num(x.translateY)})`)).join(' ')}">${inner()}</g>`;
  }
  const dash = kids.find((k) => k.type === 'skDashPathEffect');
  const line = ` stroke-width="${num(p.strokeWidth)}" stroke-linecap="${str(p.strokeCap, 'butt')}" stroke-linejoin="round"${dash === undefined ? '' : ` stroke-dasharray="${(dash.props.intervals as number[]).join(' ')}"`}`;
  const gradient = kids.find((k) => k.type.endsWith('Gradient'));
  let defs = '';
  let color = str(p.color, '#000');
  if (gradient !== undefined) {
    const colors = gradient.props.colors as string[];
    if (gradient.type === 'skRadialGradient') color = colors[1] ?? color;
    else {
      ids += 1;
      defs = `<defs><linearGradient id="sg${String(ids)}"><stop stop-color="${colors[0] ?? ''}"/><stop offset="1" stop-color="${colors[1] ?? ''}"/></linearGradient></defs>`;
      color = `url(#sg${String(ids)})`;
    }
  }
  const paint = `${p.style === 'stroke' ? ` fill="none" stroke="${color}"${line}` : ` fill="${color}"`} opacity="${String((p.opacity as number | undefined) ?? 1)}"`;
  if (type === 'skPath') return `${defs}<path d="${(p.path as FakePath).d}"${paint}/>`;
  if (type === 'skCircle') return `<circle cx="${num(p.cx)}" cy="${num(p.cy)}" r="${num(p.r)}"${paint}/>`;
  if (type === 'skRect' || type === 'skRoundedRect') return `<rect x="${num(p.x)}" y="${num(p.y)}" width="${num(p.width)}" height="${num(p.height)}" rx="${num(p.r)}"${paint}/>`;
  if (type === 'skLine') {
    const [a, b] = [p.p1, p.p2] as { x: number; y: number }[];
    return `<line x1="${num(a?.x)}" y1="${num(a?.y)}" x2="${num(b?.x)}" y2="${num(b?.y)}" stroke="${color}"${line}/>`;
  }
  return '';
}
