import { Canvas, Group, Path, RadialGradient, Skia, vec, type SkPath } from '@shopify/react-native-skia';
import { useMemo } from 'react';
import { Pressable, View, type GestureResponderEvent } from 'react-native';

import { bodyMapFigure, type BodyMapSide } from '@fizz/catalogue';
import { FILL_COLOURS, type FillStep, type MapMuscle } from '@fizz/domain';

import { useTheme } from '../../theme';
import { AppText } from '../../ui';

/**
 * (Ben, 7 Dec; progress-visuals-7dec §3 item 4 and "Body-map artwork") The body map, drawn with Skia (ADR 0013): one
 * figure, 168 x 360 pt, three passes per figure (outline, body, muscles with each step's radial gradient). The colour
 * of a region comes from `MapMuscle.step` (domain); this file only draws and reports which muscle was tapped.
 * Gender follows Profile (`male` when unset). Not rendered or checked on a device from the build environment.
 */

export const MAP_SIZE = { width: 140, height: 300 } as const;
/** The plain silhouette (head, hands, feet, joints): darker than `none` (untrained muscle, `#6A635D`) so the two read apart. */
const SKIN = '#4B4641';
const HAIR = '#3F3A36';
const SEPARATION = 'rgba(20,18,16,.28)';

const cache = new Map<string, SkPath | null>();
function pathOf(d: string): SkPath | null {
  if (!cache.has(d)) cache.set(d, Skia.Path.MakeFromSVGString(d));
  return cache.get(d) ?? null;
}

interface Drawn {
  key: string;
  role: 'muscle' | 'skin' | 'hair';
  group: string | null;
  path: SkPath;
  bounds: { x: number; y: number; width: number; height: number };
}

export function BodyMap({ muscles, side, gender, onSelect }: { muscles: readonly MapMuscle[]; side: BodyMapSide; gender: 'male' | 'female' | undefined; onSelect: (group: MapMuscle['group']) => void }) {
  const theme = useTheme();
  const fig = bodyMapFigure(gender, side);
  const [minX, minY, maxX, maxY] = fig.bounds;
  const scale = Math.min(MAP_SIZE.width / (maxX - minX), MAP_SIZE.height / (maxY - minY));
  const offX = (MAP_SIZE.width - (maxX - minX) * scale) / 2 - minX * scale;
  const offY = (MAP_SIZE.height - (maxY - minY) * scale) / 2 - minY * scale;

  const drawn = useMemo<Drawn[]>(() => {
    const out: Drawn[] = [];
    for (const r of fig.regions)
      r.d.forEach((d, i) => {
        const p = pathOf(d);
        if (p !== null) out.push({ key: `${r.slug}:${String(i)}`, role: r.role, group: r.group, path: p, bounds: p.getBounds() });
      });
    fig.hands.forEach((d, i) => {
      const p = pathOf(d);
      if (p !== null) out.push({ key: `hand:${String(i)}`, role: 'skin', group: null, path: p, bounds: p.getBounds() });
    });
    return out;
  }, [fig]);

  const stepOf = (group: string | null): FillStep => (group === null ? 'none' : (muscles.find((m) => m.group === group)?.step ?? 'none'));
  const hit = (e: GestureResponderEvent) => {
    const x = (e.nativeEvent.locationX - offX) / scale;
    const y = (e.nativeEvent.locationY - offY) / scale;
    // Topmost muscle path under the finger; a tap on skin does nothing.
    for (let i = drawn.length - 1; i >= 0; i -= 1) {
      const d = drawn[i];
      if (d !== undefined && d.role === 'muscle' && d.group !== null && d.path.contains(x, y)) {
        const m = muscles.find((mm) => mm.group === d.group);
        if (m !== undefined) onSelect(m.group);
        return;
      }
    }
  };

  const ink = theme.colors['text.primary'];
  return (
    <Pressable
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={`Body map, ${side}`}
      accessibilityActions={muscles.map((m) => ({ name: m.group, label: m.accessibilityLabel }))}
      onAccessibilityAction={(e) => {
        const m = muscles.find((mm) => mm.group === e.nativeEvent.actionName);
        if (m !== undefined) onSelect(m.group);
      }}
      onPress={hit}
      style={{ width: MAP_SIZE.width, height: MAP_SIZE.height, alignSelf: 'center' }}
    >
      <Canvas style={{ width: MAP_SIZE.width, height: MAP_SIZE.height }} pointerEvents="none">
        <Group transform={[{ translateX: offX }, { translateY: offY }, { scale }]}>
          {/* 1. outline, 4 pt (strokes do not scale with the figure) */}
          {drawn.map((d) => (
            <Path key={`o:${d.key}`} path={d.path} style="stroke" strokeWidth={4 / scale} strokeJoin="round" color={ink} opacity={0.3} />
          ))}
          {/* 2. body: every path in skin grey, 2.5 pt, so the gaps close into one silhouette */}
          {drawn.map((d) => (
            <Path key={`b:${d.key}`} path={d.path} color={d.role === 'hair' ? HAIR : SKIN} />
          ))}
          {drawn.map((d) => (
            <Path key={`bs:${d.key}`} path={d.path} style="stroke" strokeWidth={2.5 / scale} strokeJoin="round" color={d.role === 'hair' ? HAIR : SKIN} />
          ))}
          {/* 3. muscles: the step's radial gradient over the path's bounds, soft separation lines */}
          {drawn
            .filter((d) => d.role === 'muscle')
            .map((d) => {
              const c = FILL_COLOURS[stepOf(d.group)];
              const b = d.bounds;
              return (
                <Group key={`m:${d.key}`}>
                  <Path path={d.path}>
                    <RadialGradient c={vec(b.x + b.width * 0.45, b.y + b.height * 0.4)} r={Math.max(b.width, b.height) * 0.75} colors={[c.centre, c.base, c.edge]} positions={[0, 0.55, 1]} />
                  </Path>
                  <Path path={d.path} style="stroke" strokeWidth={0.6 / scale} strokeJoin="round" color={SEPARATION} />
                </Group>
              );
            })}
        </Group>
      </Canvas>
    </Pressable>
  );
}

const LEGEND: readonly { step: FillStep; label: string | null }[] = [
  { step: 'far_below', label: null },
  { step: 'below', label: 'Below' },
  { step: 'bottom', label: null },
  { step: 'mid', label: 'In range' },
  { step: 'top', label: null },
  { step: 'over', label: 'Over' },
];

/** The stepped bar (decorative to VoiceOver) with `Below`, `In range`, `Over`, and `Not trained` with its grey swatch. */
export function BodyMapLegend() {
  const theme = useTheme();
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ alignItems: 'center', gap: theme.space['2'] }}>
      <View style={{ flexDirection: 'row', width: 300, maxWidth: '100%' }}>
        {LEGEND.map((l) => (
          <View key={l.step} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
            <View style={{ alignSelf: 'stretch', height: 14, backgroundColor: FILL_COLOURS[l.step].base }} />
            <AppText variant="callout" color="text.secondary" style={{ fontSize: 16, lineHeight: 20 }} numberOfLines={1}>
              {l.label ?? ' '}
            </AppText>
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['2'] }}>
        <View style={{ width: 14, height: 14, borderRadius: 3, backgroundColor: FILL_COLOURS.none.base }} />
        <AppText variant="callout" color="text.secondary" style={{ fontSize: 16, lineHeight: 20 }}>
          Not trained
        </AppText>
      </View>
    </View>
  );
}
