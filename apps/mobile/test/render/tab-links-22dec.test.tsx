/** (Ben, 22 Dec) A review opened from Today, with Progress never opened, sits on Progress's home; without `initial: false` it was the whole tab. */
import { BaseNavigationContainer, createNavigationContainerRef, createNavigatorFactory, StackRouter, TabRouter, useNavigationBuilder } from '@react-navigation/core';
import { act, createElement, type ReactNode } from 'react';
import { createRoot } from 'test-renderer';
import { describe, expect, it } from 'vitest';

/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return -- bare navigators, untyped on purpose */
const navigator = (router: any): any => {
  // As the app's tab bar: only the tab in view is mounted.
  function Nav({ children }: { children: ReactNode }) {
    const { state, descriptors, NavigationContent } = useNavigationBuilder(router, { children } as any) as any;
    return createElement(NavigationContent, null, descriptors[state.routes[state.index].key].render());
  }
  return createNavigatorFactory(Nav as any)();
};
const Empty = () => null;

async function openReview(initial: boolean | undefined): Promise<string[]> {
  const Tabs = navigator(TabRouter);
  const Progress = navigator(StackRouter);
  const ProgressTab = () =>
    createElement(Progress.Navigator, null, createElement(Progress.Screen, { name: 'ProgressHome', component: Empty }), createElement(Progress.Screen, { name: 'ProgressReview', component: Empty }));
  const ref = createNavigationContainerRef<any>();
  const root = createRoot();
  await act(async () => {
    root.render(
      createElement(
        BaseNavigationContainer,
        { ref } as any,
        createElement(Tabs.Navigator, null, createElement(Tabs.Screen, { name: 'Today', component: Empty }), createElement(Tabs.Screen, { name: 'Progress', component: ProgressTab })),
      ),
    );
    await Promise.resolve();
  });
  await act(async () => {
    (ref as any).navigate('Progress', { screen: 'ProgressReview', ...(initial === undefined ? {} : { initial }) });
    await Promise.resolve();
  });
  const names = (ref as any).getRootState().routes[1].state.routes.map((r: any) => r.name) as string[];
  await act(async () => {
    root.unmount();
    await Promise.resolve();
  });
  return names;
}

describe('a review opened before Progress', () => {
  it('has Progress under it', async () => {
    expect(await openReview(false)).toEqual(['ProgressHome', 'ProgressReview']);
  });
  it('the bug: without `initial: false` it is alone', async () => {
    expect(await openReview(undefined)).toEqual(['ProgressReview']);
  });
});
