import { Canvas, Circle, DashPathEffect, Line, LinearGradient, Path, Skia, vec, type SkPath } from '@shopify/react-native-skia';

import type { Pt, Shapes } from './review-chart-layout';

/** Draws `Shapes` with Skia (ADR 0013). No text, no motion; hidden from VoiceOver (the wrapping view says the figures). */
export interface ShapesCanvasProps {
  shapes: Shapes;
  /** `#RRGGBB`. */
  main: string;
  faint: string;
  rule: string;
  surface: string;
}

function pathOf(pts: readonly Pt[], close = false): SkPath {
  const p = Skia.Path.Make();
  pts.forEach((pt, i) => (i === 0 ? p.moveTo(pt.x, pt.y) : p.lineTo(pt.x, pt.y)));
  if (close) p.close();
  return p;
}

export function ShapesCanvas({ shapes: s, main, faint, rule, surface }: ShapesCanvasProps) {
  const from = s.wedge?.[0];
  const to = s.wedge?.[1];
  return (
    <Canvas style={{ width: s.width, height: s.height }} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {s.baseline !== null ? <Line p1={vec(0, s.baseline)} p2={vec(s.width, s.baseline)} color={rule} strokeWidth={1} /> : null}
      {s.wedge !== null && from !== undefined && to !== undefined ? (
        <Path path={pathOf(s.wedge, true)}>
          <LinearGradient start={vec(from.x, 0)} end={vec(to.x, 0)} colors={[`${main}61`, `${main}0F`]} />
        </Path>
      ) : null}
      {s.lines.map((l, i) => (
        <Path key={String(i)} path={pathOf(l.pts)} style="stroke" strokeWidth={l.tone === 'main' ? 2 : 1} strokeJoin="round" strokeCap={l.dotted ? 'butt' : 'round'} color={l.tone === 'main' ? main : faint}>
          {l.dotted ? <DashPathEffect intervals={[2, 5]} /> : null}
        </Path>
      ))}
      {s.dots.map((d, i) => [
        <Circle key={`g${String(i)}`} cx={d.x} cy={d.y} r={d.r + 1.5} color={surface} />,
        <Circle key={`d${String(i)}`} cx={d.x} cy={d.y} r={d.r} color={d.tone === 'main' ? main : faint} />,
      ])}
    </Canvas>
  );
}
