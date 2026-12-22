import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, PanResponder, View } from 'react-native';

import { haptic } from '../../device/haptics';
import { claimsPageSwipe, PAGE_SWIPE, pageOffset, settlePageSwipe } from '../../workout/round-view';

/**
 * The round page's sideways swipe (build-22dec S1): the page follows the finger, a long swipe slides to the next or
 * previous exercise (a superset is one page), a short one springs back. The rules are `round-view.ts` (tested); this
 * only moves the page. Vertical scrolling, a set row being dragged and iOS's back gesture (drags from the left edge)
 * keep their own touches. Reduce Motion: the page still follows the finger, then changes without a slide. VoiceOver
 * has the exercise header's `Next exercise` / `Previous exercise`. Needs a real iPhone check (feel, scroll hand-off).
 */
export function RoundSwiper({
  pageKey,
  width,
  canPrev,
  canNext,
  enabled,
  reduceMotion,
  onRound,
  children,
}: {
  /** The round on screen: when it changes after a swipe, the new page slides in from the side it came from. */
  pageKey: string;
  width: number;
  canPrev: boolean;
  canNext: boolean;
  /** Off while a set row is dragged. */
  enabled: boolean;
  reduceMotion: boolean;
  onRound: (d: 'prev' | 'next') => void;
  /** `swiping`: the page's vertical scroll holds still. */
  children: (swiping: boolean) => ReactNode;
}) {
  const x = useRef(new Animated.Value(0)).current;
  const [swiping, setSwiping] = useState(false);
  const latest = useRef({ width, canPrev, canNext, enabled, reduceMotion, onRound });
  latest.current = { width, canPrev, canNext, enabled, reduceMotion, onRound };
  /** A landed swipe waiting for its page to change. */
  const entering = useRef<'prev' | 'next' | null>(null);

  const back = () => {
    Animated.spring(x, { toValue: 0, bounciness: 0, useNativeDriver: true }).start();
  };

  useLayoutEffect(() => {
    const d = entering.current;
    entering.current = null;
    if (d === null || latest.current.reduceMotion) {
      x.stopAnimation();
      x.setValue(0);
      return;
    }
    x.setValue(d === 'next' ? latest.current.width : -latest.current.width);
    Animated.timing(x, { toValue: 0, duration: PAGE_SWIPE.slideMs, useNativeDriver: true }).start();
  }, [pageKey, x]);

  const responder = useMemo(() => {
    const release = (dx: number) => {
      setSwiping(false);
      const p = latest.current;
      const d = settlePageSwipe({ dx, width: p.width, canPrev: p.canPrev, canNext: p.canNext });
      if (d === null) {
        back();
        return;
      }
      haptic('step');
      const land = () => {
        entering.current = d;
        latest.current.onRound(d);
      };
      if (p.reduceMotion) {
        land();
        return;
      }
      Animated.timing(x, { toValue: d === 'next' ? -p.width : p.width, duration: PAGE_SWIPE.slideMs, useNativeDriver: true }).start(land);
    };
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) => latest.current.enabled && claimsPageSwipe({ startX: g.x0 > 0 ? g.x0 : g.moveX - g.dx, dx: g.dx, dy: g.dy }),
      onPanResponderGrant: () => {
        x.stopAnimation();
        setSwiping(true);
      },
      onPanResponderMove: (_e, g) => {
        const p = latest.current;
        x.setValue(pageOffset({ dx: g.dx, canPrev: p.canPrev, canNext: p.canNext }));
      },
      // Once it's a sideways swipe, the scroll view under it doesn't take it back half-way.
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: (_e, g) => {
        release(g.dx);
      },
      onPanResponderTerminate: () => {
        setSwiping(false);
        back();
      },
    });
  }, [x]);

  return (
    <View style={{ flex: 1, overflow: 'hidden' }} {...responder.panHandlers}>
      <Animated.View style={{ flex: 1, transform: [{ translateX: x }] }}>{children(swiping)}</Animated.View>
    </View>
  );
}
