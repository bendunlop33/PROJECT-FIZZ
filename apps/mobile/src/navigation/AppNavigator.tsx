import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { DarkTheme, DefaultTheme, NavigationContainer, useNavigation, useNavigationContainerRef, type Theme as NavTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SymbolView } from 'expo-symbols';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { HISTORY_COPY, REST_TIMES_COPY, REST_WHEN_SHORT_COPY } from '@fizz/domain';
import type { WeightUnit } from '@fizz/schemas';

import { onNotificationTap } from '../alerts/notifier';
import { recordContainedError, setCurrentScreen } from '../diagnostics/crash-capture';
import { createGuardedLoader } from '../guide/guarded-load';

import { AddGymScreen } from '../screens/AddGymScreen';
import { BuilderSetupScreen } from '../screens/builder/BuilderSetupScreen';
import { BuilderWorkoutScreen } from '../screens/builder/BuilderWorkoutScreen';
import { BlockReviewScreen } from '../screens/library/BlockReviewScreen';
import { PlanSetupScreen } from '../screens/plan/PlanSetupScreen';
import { ChangesScreen, EarlierChangesScreen, EarlierWeekScreen } from '../screens/library/ChangesScreen';
import { PlanMusclesScreen } from '../screens/library/PlanMusclesScreen';
import { CapabilityProbeScreen } from '../screens/CapabilityProbeScreen';
import { DataBackupScreen } from '../screens/data/DataBackupScreen';
import { EquipmentEditorScreen } from '../screens/gym/EquipmentEditorScreen';
import { GymDetailScreen } from '../screens/gym/GymDetailScreen';
import { RestoreScreen } from '../screens/data/RestoreScreen';
import { DeleteMyDataScreen } from '../screens/data/DeleteMyDataScreen';
import { ExportScreen } from '../screens/data/ExportScreen';
import { ResetKnowledgeScreen } from '../screens/data/ResetKnowledgeScreen';
import { ImportChooseScreen } from '../screens/import/ImportChooseScreen';
import { ImportedWorkoutScreen } from '../screens/import/ImportedWorkoutScreen';
import { ImportHistoryScreen } from '../screens/import/ImportHistoryScreen';
import { ImportLayoutCheckScreen } from '../screens/import/ImportLayoutCheckScreen';
import { ImportLayoutQuestionScreen } from '../screens/import/ImportLayoutQuestionScreen';
import { ImportLayoutRoleScreen } from '../screens/import/ImportLayoutRoleScreen';
import { ImportNewLayoutScreen } from '../screens/import/ImportNewLayoutScreen';
import { ImportSentScreen } from '../screens/import/ImportSentScreen';
import { ImportValueChecksScreen } from '../screens/import/ImportValueChecksScreen';
import { SavedLayoutScreen, SavedLayoutsScreen } from '../screens/import/SavedLayoutsScreen';
import { ImportNamesScreen } from '../screens/import/ImportNamesScreen';
import { ImportPreviewScreen } from '../screens/import/ImportPreviewScreen';
import { ImportQuestionScreen } from '../screens/import/ImportQuestionScreen';
import { ImportResultsScreen } from '../screens/import/ImportResultsScreen';
import { ImportRowsScreen } from '../screens/import/ImportRowsScreen';
import { ImportRunScreen } from '../screens/import/ImportRunScreen';
import { PastImportsScreen } from '../screens/import/PastImportsScreen';
import { AppStatusScreen } from '../screens/profile/AppStatusScreen';
import { ChatGptSignInTestScreen } from '../screens/profile/ChatGptSignInTestScreen';
import { CoachConnectionScreen } from '../screens/profile/CoachConnectionScreen';
import { DeveloperScreen } from '../screens/profile/DeveloperScreen';
import { VoiceSettingsScreen } from '../screens/profile/VoiceSettingsScreen';
import { MorningReminderScreen } from '../screens/profile/MorningReminderScreen';
import { AppleHealthScreen } from '../screens/profile/AppleHealthScreen';
import { morningTapOpensToday } from '../reminders/morning';
import { PainFlagsScreen } from '../screens/profile/PainFlagsScreen';
import { ExercisePrefsScreen } from '../screens/profile/ExercisePrefsScreen';
import { EXERCISE_PREF_COPY } from '../services/exercise-prefs-service';
import { SplitScreen } from '../screens/profile/SplitScreen';
import { CheckInSettingsScreen } from '../screens/profile/CheckInSettingsScreen';
import { RestWhenShortScreen } from '../screens/profile/RestWhenShortScreen';
import { RestTimesScreen } from '../screens/profile/RestTimesScreen';
import { TrainingDetailsScreen } from '../screens/profile/TrainingDetailsScreen';
import { MemoryScreen } from '../screens/profile/MemoryScreen';
import { PlaybookScreen } from '../screens/profile/PlaybookScreen';
import { PainFlagSheet } from '../screens/workout/PainFlagSheet';
import { ProfileScreen } from '../screens/profile/ProfileScreen';
import { ExerciseInfoScreen } from '../screens/library/ExerciseInfoScreen';
import { PlanDayScreen } from '../screens/library/PlanDayScreen';
import { LibraryScreen } from '../screens/library/LibraryScreen';
import { ExerciseDetailScreen } from '../screens/progress/ExerciseDetailScreen';
import { BlockScreen, BlocksScreen, LiftBlockScreen } from '../screens/progress/BlockScreens';
import { MusclesScreen } from '../screens/progress/MusclesScreen';
import { ProgressScreen } from '../screens/progress/ProgressScreen';
import { PastWeeksScreen, ReviewDetailScreen } from '../screens/progress/ReviewDetailScreen';
import { HistoryScreen } from '../screens/history/HistoryScreen';
import { RecentlyDeletedScreen } from '../screens/repeat/RecentlyDeletedScreen';
import { RepeatScreen } from '../screens/repeat/RepeatScreen';
import { EditWorkoutScreen } from '../screens/builder/EditWorkoutScreen';
import { SetupScreen } from '../screens/setup/SetupScreen';
import { TodayScreen } from '../screens/TodayScreen';
import { CheckInScreen } from '../screens/workout/CheckInScreen';
import { EditSetScreen } from '../screens/workout/EditSetScreen';
import type { HowToScreen } from '../screens/workout/HowToScreen';
import { CoachSheetScreen } from '../screens/coach/CoachSheetScreen';
import { ExerciseFormScreen } from '../screens/library/ExerciseFormScreen';
import { PasteWorkoutScreen } from '../screens/workout/PasteWorkoutScreen';
import { SummaryScreen } from '../screens/workout/SummaryScreen';
import { WorkoutScreen } from '../screens/workout/WorkoutScreen';
import { withScreenBoundary } from '../shell/screen-boundary';
import type { SetupStep } from '../services/setup';
import { screenAnimation, useTheme } from '../theme';
import { AppText, MessageScreen, PrimaryButton, type SymbolName } from '../ui';
import { popToToday } from './actions';
import { initialRootState } from './initial-state';
import type { ImportQuestionKind, LibraryStackParams, ProfileStackParams, ProgressStackParams, RootStackParams, TabParams } from './types';

/** The workout (a full-screen modal) contains its own render errors, as the Summary does (hang fix, 27 Oct; `screen-boundary.tsx`). */
const GuardedWorkout = withScreenBoundary(WorkoutScreen, 'workout');
let guardedSummary: ReturnType<typeof withScreenBoundary> | null = null;

/**
 * Root screens load on first open, not at launch: Metro's `inlineRequires` (metro.config.js) turns each name below
 * into a require at the point of use, which `component={…}` would reach as soon as the root stack renders.
 */
const load = {
  AddGymScreen: () => AddGymScreen,
  BlockReviewScreen: () => BlockReviewScreen,
  BuilderSetupScreen: () => BuilderSetupScreen,
  BuilderWorkoutScreen: () => BuilderWorkoutScreen,
  CheckInScreen: () => CheckInScreen,
  CoachSheetScreen: () => CoachSheetScreen,
  EditSetScreen: () => EditSetScreen,
  EditWorkoutScreen: () => EditWorkoutScreen,
  ExerciseDetailScreen: () => ExerciseDetailScreen,
  ExerciseFormScreen: () => ExerciseFormScreen,
  ExerciseInfoScreen: () => ExerciseInfoScreen,
  HistoryScreen: () => HistoryScreen,
  PainFlagSheet: () => PainFlagSheet,
  PasteWorkoutScreen: () => PasteWorkoutScreen,
  PlanSetupScreen: () => PlanSetupScreen,
  RecentlyDeletedScreen: () => RecentlyDeletedScreen,
  RepeatScreen: () => RepeatScreen,
  GuardedSummary: () => (guardedSummary ??= withScreenBoundary(SummaryScreen, 'summary')),
};

/**
 * How to is required on first open, not at launch (review S1): it keeps the
 * guide code and its catalogue reads off the cold-start path, which is also the
 * force-close recovery path. Skia itself is loaded later still, behind a guard
 * (`guide/load-player.ts`).
 */
const howToModule = createGuardedLoader(() => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- deliberate lazy load
  return (require('../screens/workout/HowToScreen') as { HowToScreen: typeof HowToScreen }).HowToScreen;
});

/** How to's module failed to load: say so, never close the app (React Navigation calls `getComponent` while rendering). */
function HowToUnavailable() {
  const navigation = useNavigation();
  return (
    <MessageScreen title="How to couldn’t open" lines={['Something in this build failed to load it. Your workout is untouched.', 'Profile › App status › Last error has the details.']}>
      <PrimaryButton
        label="Done"
        onPress={() => {
          navigation.goBack();
        }}
      />
    </MessageScreen>
  );
}

function loadHowToScreen(): typeof HowToScreen {
  const loaded = howToModule();
  if (loaded.ok) return loaded.value;
  recordContainedError(loaded.error, 'how-to');
  return HowToUnavailable;
}

const RootStack = createNativeStackNavigator<RootStackParams>();
const TabNav = createBottomTabNavigator<TabParams>();
const ProfileStack = createNativeStackNavigator<ProfileStackParams>();
const ProgressStack = createNativeStackNavigator<ProgressStackParams>();
const LibraryStack = createNativeStackNavigator<LibraryStackParams>();

function useStackOptions() {
  const theme = useTheme();
  return {
    headerStyle: { backgroundColor: theme.colors['bg.canvas'] },
    headerTintColor: theme.colors.accent,
    headerTitleStyle: { color: theme.colors['text.primary'] },
    headerShadowVisible: false,
    contentStyle: { backgroundColor: theme.colors['bg.canvas'] },
  } as const;
}

function ProbeRoute({ navigation }: { navigation: { goBack: () => void } }) {
  // Developer spike screen; keeps its own light styling and Back button.
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#fff' }}>
      <CapabilityProbeScreen onBack={navigation.goBack} />
    </SafeAreaView>
  );
}

function ProgressNavigator() {
  const options = useStackOptions();
  return (
    <ProgressStack.Navigator screenOptions={options}>
      <ProgressStack.Screen name="ProgressHome" component={ProgressScreen} options={{ headerShown: false }} />
      <ProgressStack.Screen name="ProgressMuscles" component={MusclesScreen} options={{ title: 'Muscles' }} />
      <ProgressStack.Screen name="ProgressExercise" component={ExerciseDetailScreen} options={({ route }) => ({ title: route.params.name ?? '' })} />
      <ProgressStack.Screen name="ProgressExerciseInfo" component={ExerciseInfoScreen} options={({ route }) => ({ title: route.params.name ?? '' })} />
      <ProgressStack.Screen name="ProgressReview" component={ReviewDetailScreen} options={{ title: 'Review' }} />
      <ProgressStack.Screen name="ProgressPastWeeks" component={PastWeeksScreen} options={{ title: 'Past weeks' }} />
      {/* (Redesign v3 C6) All workouts, in this stack so back goes to Progress. */}
      <ProgressStack.Screen name="ProgressHistory" component={HistoryScreen} options={{ title: HISTORY_COPY.title, headerBackTitle: 'Progress' }} />
      {/* (Ben, 31 Oct) Block progress: a block's view, a lift's block detail, every block kept. */}
      <ProgressStack.Screen name="ProgressBlock" component={BlockScreen} options={{ title: '', headerBackTitle: 'Progress' }} />
      <ProgressStack.Screen name="ProgressLiftBlock" component={LiftBlockScreen} options={({ route }) => ({ title: route.params.name ?? '', headerBackTitle: 'Progress' })} />
      <ProgressStack.Screen name="ProgressBlocks" component={BlocksScreen} options={{ title: 'All blocks', headerBackTitle: 'Progress' }} />
    </ProgressStack.Navigator>
  );
}

/** The Library tab (exercise-library §9, EL10): Exercises · Workouts, and Exercise detail (and a plan day) pushed in the same stack. */
function LibraryNavigator() {
  const options = useStackOptions();
  return (
    <LibraryStack.Navigator screenOptions={options}>
      <LibraryStack.Screen name="LibraryHome" component={LibraryScreen} options={{ headerShown: false }} />
      <LibraryStack.Screen name="LibraryExercise" component={ExerciseInfoScreen} options={({ route }) => ({ title: route.params.name ?? '', headerBackTitle: 'Library' })} />
      {/* Your plan › a day (Ben, 19 Oct): the big title is in the page; back reads `Your plan`. */}
      <LibraryStack.Screen name="LibraryPlanDay" component={PlanDayScreen} options={{ title: '', headerBackTitle: 'Plan' }} />
      {/* (Redesign 27 Oct, D2) The coach's changes to come, moved here from Progress; earlier weeks under it. */}
      <LibraryStack.Screen name="LibraryChanges" component={ChangesScreen} options={{ title: 'Changes', headerBackTitle: 'Plan' }} />
      <LibraryStack.Screen name="LibraryEarlierChanges" component={EarlierChangesScreen} options={{ title: 'Earlier changes', headerBackTitle: 'Changes' }} />
      <LibraryStack.Screen name="LibraryEarlierWeek" component={EarlierWeekScreen} options={{ title: 'Changes', headerBackTitle: 'Earlier' }} />
      <LibraryStack.Screen name="LibraryPlanMuscles" component={PlanMusclesScreen} options={{ title: 'Muscles', headerBackTitle: 'Plan' }} />
    </LibraryStack.Navigator>
  );
}

function ProfileNavigator() {
  const options = useStackOptions();
  return (
    <ProfileStack.Navigator screenOptions={options}>
      <ProfileStack.Screen name="ProfileHome" component={ProfileScreen} options={{ title: 'Profile', headerLargeTitle: true }} />
      <ProfileStack.Screen name="DataBackup" component={DataBackupScreen} options={{ title: 'Data & backup' }} />
      <ProfileStack.Screen name="AppStatus" component={AppStatusScreen} options={{ title: 'App status' }} />
      <ProfileStack.Screen name="PainFlags" component={PainFlagsScreen} options={{ title: 'Pain flags' }} />
      <ProfileStack.Screen name="TrainingDetails" component={TrainingDetailsScreen} options={{ title: 'Training details' }} />
      <ProfileStack.Screen name="Split" component={SplitScreen} options={{ title: 'Split' }} />
      <ProfileStack.Screen name="CheckInSettings" component={CheckInSettingsScreen} options={{ title: 'Check-in' }} />
      <ProfileStack.Screen name="RestWhenShort" component={RestWhenShortScreen} options={{ title: REST_WHEN_SHORT_COPY.title }} />
      <ProfileStack.Screen name="RestTimes" component={RestTimesScreen} options={{ title: REST_TIMES_COPY.title }} />
      <ProfileStack.Screen name="ExercisePrefs" component={ExercisePrefsScreen} options={{ title: EXERCISE_PREF_COPY.title }} />
      <ProfileStack.Screen name="Memory" component={MemoryScreen} options={{ title: 'Memory' }} />
      <ProfileStack.Screen name="Playbook" component={PlaybookScreen} options={{ title: 'Playbook' }} />
      <ProfileStack.Screen name="CoachConnection" component={CoachConnectionScreen} options={{ title: 'Coach connection' }} />
      <ProfileStack.Screen name="GymDetail" component={GymDetailScreen} options={{ title: 'Gym' }} />
      <ProfileStack.Screen name="EquipmentEditor" component={EquipmentEditorScreen} options={{ title: 'Equipment' }} />
      <ProfileStack.Screen
        name="Restore"
        component={RestoreScreen}
        options={({ route }) => ({ title: route.params.mode === 'restore' ? 'Restore from a backup' : 'Check a backup' })}
      />
      <ProfileStack.Screen name="Export" component={ExportScreen} options={{ title: 'Export' }} />
      <ProfileStack.Screen name="DeleteMyData" component={DeleteMyDataScreen} options={{ title: 'Delete my data' }} />
      <ProfileStack.Screen name="ResetKnowledge" component={ResetKnowledgeScreen} options={{ title: 'Reset coaching knowledge' }} />
      <ProfileStack.Screen name="ImportPreview" component={ImportPreviewScreen} options={{ title: 'Import preview' }} />
      <ProfileStack.Screen name="ImportNames" component={ImportNamesScreen} options={{ title: 'Check exercise names' }} />
      <ProfileStack.Screen name="ImportChoose" component={ImportChooseScreen} options={({ route }) => ({ title: route.params.mode === 'new' ? 'Add new exercise' : 'Choose exercise' })} />
      <ProfileStack.Screen name="ImportQuestion" component={ImportQuestionScreen} options={({ route }) => ({ title: IMPORT_QUESTION_TITLES[route.params.question] })} />
      <ProfileStack.Screen name="ImportRows" component={ImportRowsScreen} options={{ title: 'Rows' }} />
      <ProfileStack.Screen name="ImportRun" component={ImportRunScreen} options={{ title: 'Import' }} />
      <ProfileStack.Screen name="ImportResults" component={ImportResultsScreen} options={{ title: 'Import results' }} />
      <ProfileStack.Screen name="ImportedWorkout" component={ImportedWorkoutScreen} options={{ title: 'Imported workout' }} />
      <ProfileStack.Screen name="PastImports" component={PastImportsScreen} options={{ title: 'Past imports' }} />
      <ProfileStack.Screen name="ImportHistory" component={ImportHistoryScreen} options={{ title: 'Import history' }} />
      <ProfileStack.Screen name="ImportNewLayout" component={ImportNewLayoutScreen} options={{ title: 'New file layout' }} />
      <ProfileStack.Screen name="ImportSent" component={ImportSentScreen} options={{ title: 'What’s sent', presentation: 'modal' }} />
      <ProfileStack.Screen name="ImportLayoutCheck" component={ImportLayoutCheckScreen} options={{ title: 'Check the layout' }} />
      <ProfileStack.Screen name="ImportLayoutRole" component={ImportLayoutRoleScreen} options={{ title: 'Column' }} />
      <ProfileStack.Screen name="ImportLayoutQuestion" component={ImportLayoutQuestionScreen} options={{ title: 'Question' }} />
      <ProfileStack.Screen name="ImportValueChecks" component={ImportValueChecksScreen} options={{ title: 'Values to check' }} />
      <ProfileStack.Screen name="SavedLayouts" component={SavedLayoutsScreen} options={{ title: 'Saved import layouts' }} />
      <ProfileStack.Screen name="SavedLayout" component={SavedLayoutScreen} options={{ title: 'Saved layout' }} />
      <ProfileStack.Screen name="Voice" component={VoiceSettingsScreen} options={{ title: 'Voice' }} />
      <ProfileStack.Screen name="MorningReminder" component={MorningReminderScreen} options={{ title: 'Morning reminder' }} />
      <ProfileStack.Screen name="AppleHealth" component={AppleHealthScreen} options={{ title: 'Apple Health' }} />
      <ProfileStack.Screen name="Developer" component={DeveloperScreen} options={{ title: 'Developer' }} />
      <ProfileStack.Screen name="CapabilityProbe" component={ProbeRoute} options={{ headerShown: false }} />
      <ProfileStack.Screen name="ChatGptSignInTest" component={ChatGptSignInTestScreen} options={{ title: 'ChatGPT sign-in test' }} />
    </ProfileStack.Navigator>
  );
}

const IMPORT_QUESTION_TITLES: Record<ImportQuestionKind, string> = {
  per_hand: 'Dumbbell weights',
  total: 'Barbell weights',
  bodyweight: 'Bodyweight exercise',
  unit: 'Weight unit',
  effort: 'Effort ratings',
  dates: 'Dates already in GymSmarter',
  gym: 'Where were these workouts?',
};

const TAB_ICONS: Record<keyof TabParams, [SymbolName, SymbolName]> = {
  Today: ['sun.max', 'sun.max.fill'],
  Library: ['dumbbell', 'dumbbell.fill'],
  Progress: ['chart.bar', 'chart.bar.fill'],
  Profile: ['person.crop.circle', 'person.crop.circle.fill'],
};

function TabsNavigator() {
  const theme = useTheme();
  return (
    <TabNav.Navigator
      screenOptions={({ route }) =>
        theme.components.barOnCanvas
          ? {
              // D (D-Today mockup): text-only tracked caps on the canvas, a hairline above.
              // The selected tab is also Semibold, never colour alone.
              headerShown: false,
              tabBarActiveTintColor: theme.colors['text.primary'],
              tabBarInactiveTintColor: theme.colors['text.tertiary'],
              tabBarStyle: { backgroundColor: theme.colors['bg.canvas'], borderTopColor: theme.colors['border.divider'], borderTopWidth: theme.dividerWidth },
              // The selected tab also changes shape (filled symbol), never colour alone.
              tabBarIcon: ({ focused, color, size }) => <SymbolView name={TAB_ICONS[route.name][focused ? 1 : 0]} tintColor={color} size={size} accessible={false} />,
              tabBarItemStyle: { justifyContent: 'center' },
              tabBarLabel: ({ focused, color }) => (
                <AppText variant="label" maxFontSizeMultiplier={1.4} style={{ color, fontSize: 11, lineHeight: 14, letterSpacing: 1, textTransform: 'uppercase', fontWeight: focused ? '600' : '400' }}>
                  {route.name}
                </AppText>
              ),
            }
          : {
              headerShown: false,
              tabBarActiveTintColor: theme.colors.accent,
              tabBarInactiveTintColor: theme.colors['text.secondary'],
              tabBarStyle: { backgroundColor: theme.colors['bg.surface'], borderTopColor: theme.colors['border.divider'], borderTopWidth: theme.dividerWidth },
              // The selected tab also changes shape (filled symbol), never colour alone.
              tabBarIcon: ({ focused, color, size }) => <SymbolView name={TAB_ICONS[route.name][focused ? 1 : 0]} tintColor={color} size={size} accessible={false} />,
            }
      }
    >
      <TabNav.Screen name="Today" component={TodayScreen} />
      <TabNav.Screen name="Library" component={LibraryNavigator} />
      <TabNav.Screen name="Progress" component={ProgressNavigator} />
      <TabNav.Screen name="Profile" component={ProfileNavigator} />
    </TabNav.Navigator>
  );
}

export interface AppNavigatorProps {
  setupStep: SetupStep;
  setupUnit: WeightUnit | null;
  /** Cold start with an unfinished workout under 6 h old opens straight into it (flow P6). */
  openWorkout: boolean;
}

export function AppNavigator({ setupStep, setupUnit, openWorkout }: AppNavigatorProps) {
  const theme = useTheme();
  const options = useStackOptions();
  const [setupDone, setSetupDone] = useState(setupStep === 'done');
  // Computed once: the launch stack (review S5). Later changes navigate normally.
  const [initialState] = useState(() => initialRootState(setupStep === 'done', openWorkout));
  // Crash capture records which screen an error happened on (route name only).
  const navRef = useNavigationContainerRef<RootStackParams>();
  const reportScreen = () => {
    setCurrentScreen(navRef.getCurrentRoute()?.name ?? null);
  };
  // A tap on the morning reminder opens Today (Ben, 20 Oct); a workout on screen stays where it is.
  useEffect(
    () =>
      onNotificationTap((identifier) => {
        const ready = navRef.isReady();
        if (morningTapOpensToday({ identifier, setupDone, navReady: ready, currentRoute: ready ? (navRef.getCurrentRoute()?.name ?? null) : null })) navRef.dispatch(popToToday());
      }),
    [navRef, setupDone],
  );
  const navTheme = useMemo<NavTheme>(() => {
    const base = theme.scheme === 'dark' ? DarkTheme : DefaultTheme;
    return {
      ...base,
      dark: theme.scheme === 'dark',
      colors: {
        ...base.colors,
        primary: theme.colors.accent,
        background: theme.colors['bg.canvas'],
        card: theme.colors['bg.surface'],
        text: theme.colors['text.primary'],
        border: theme.colors['border.divider'],
        notification: theme.colors['status.danger'],
      },
    };
  }, [theme]);

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors['bg.canvas'] }}>
      <NavigationContainer ref={navRef} theme={navTheme} initialState={initialState} onReady={reportScreen} onStateChange={reportScreen}>
        <RootStack.Navigator screenOptions={{ ...options, headerShown: false }}>
          {setupDone ? (
            <>
              <RootStack.Screen name="Tabs" component={TabsNavigator} />
              {/* Slides up; a fade under Reduce Motion (premium-feel §4.2). */}
              <RootStack.Screen name="Workout" component={GuardedWorkout} options={{ presentation: 'fullScreenModal', gestureEnabled: false, ...screenAnimation('Workout', theme.a11y.reduceMotion) }} />
              {/* Swipe-down = "not now": back to where Ben was, nothing started (check-in.md CI3). */}
              <RootStack.Screen
                name="CheckIn"
                getComponent={load.CheckInScreen}
                options={{ presentation: 'modal', contentStyle: { backgroundColor: theme.colors['bg.surface'] } }}
              />
              <RootStack.Screen name="HowTo" getComponent={loadHowToScreen} options={{ presentation: 'modal' }} />
              <RootStack.Screen
                name="EditSet"
                getComponent={load.EditSetScreen}
                options={{ presentation: 'modal', contentStyle: { backgroundColor: theme.colors['bg.surface'] } }}
              />
              {/* Medium detent; the workout keeps running underneath (active-workout §2.14.4). */}
              <RootStack.Screen
                name="PainFlag"
                getComponent={load.PainFlagSheet}
                options={{ presentation: 'formSheet', sheetAllowedDetents: [0.55, 1.0], sheetGrabberVisible: true, contentStyle: { backgroundColor: theme.colors['bg.surface'] } }}
              />
              {/* No back navigation into a finished workout; corrections go through Edit (workout-summary §2). */}
              {/* Workout → Summary replaces with a 200 ms fade (motion.screenFade). */}
              <RootStack.Screen name="Summary" getComponent={load.GuardedSummary} options={{ presentation: 'fullScreenModal', gestureEnabled: false, ...screenAnimation('Summary', theme.a11y.reduceMotion) }} />
              <RootStack.Screen name="AddGym" getComponent={load.AddGymScreen} options={{ presentation: 'modal' }} />
              <RootStack.Screen name="History" getComponent={load.HistoryScreen} options={{ headerShown: true, title: HISTORY_COPY.title }} />
              <RootStack.Screen name="RecentlyDeleted" getComponent={load.RecentlyDeletedScreen} options={{ headerShown: true, title: 'Recently deleted' }} />
              <RootStack.Screen name="Repeat" getComponent={load.RepeatScreen} options={{ headerShown: true, title: 'Repeat' }} />
              {/* (Ben, 23 Oct: one editor) A saved workout or plan day, New, Duplicate and Save-as are edited on Your workout's page (Cancel / Save), full-screen like it. */}
              <RootStack.Screen
                name="WorkoutEditor"
                getComponent={load.EditWorkoutScreen}
                options={{ presentation: 'fullScreenModal', gestureEnabled: false, contentStyle: { backgroundColor: theme.colors['bg.canvas'] }, ...screenAnimation('Workout', theme.a11y.reduceMotion) }}
              />
              {/* A side door, not a step: swipe down closes it and nothing in the workout waits for it (coach-sheet §1). */}
              {/* Exercise detail over a past workout's Summary or the Workout overview (`History`); swipe down or Done closes it. */}
              <RootStack.Screen name="ExerciseProgress" getComponent={load.ExerciseDetailScreen} options={({ route }) => ({ presentation: 'modal', headerShown: true, title: route.params.name ?? '' })} />
              {/* The editor's `⋯` → `Exercise info` (read-only): over the editor; swipe down or back closes it. */}
              <RootStack.Screen name="ExerciseInfo" getComponent={load.ExerciseInfoScreen} options={({ route }) => ({ presentation: 'modal', headerShown: true, title: route.params.name ?? '' })} />
              {/* (19 Oct) Ben's own exercise: New, Edit, or the coach card's Edit; over Library or the coach sheet. */}
              <RootStack.Screen name="ExerciseForm" getComponent={load.ExerciseFormScreen} options={{ presentation: 'modal', contentStyle: { backgroundColor: theme.colors['bg.canvas'] } }} />
              {/* (Ben, 11 Nov) `Paste` from Log a past workout: an Apple Notes workout, reviewed, then opened as a past log. */}
              <RootStack.Screen name="PasteWorkout" getComponent={load.PasteWorkoutScreen} options={{ presentation: 'modal', contentStyle: { backgroundColor: theme.colors['bg.canvas'] } }} />
              {/* The workout builder (workout-builder-v3 §2): Set up and Your workout, full-screen; the coach and the pop-ups are sheets over them. */}
              <RootStack.Screen name="BuilderSetup" getComponent={load.BuilderSetupScreen} options={{ presentation: 'fullScreenModal', contentStyle: { backgroundColor: theme.colors['bg.canvas'] }, ...screenAnimation('Workout', theme.a11y.reduceMotion) }} />
              <RootStack.Screen name="BuilderWorkout" getComponent={load.BuilderWorkoutScreen} options={{ presentation: 'fullScreenModal', gestureEnabled: false, contentStyle: { backgroundColor: theme.colors['bg.canvas'] }, ...screenAnimation('Workout', theme.a11y.reduceMotion) }} />
              {/* (Plan builder, 23 Oct) Gym goals → Your week → Your plan, full-screen with its own one back control (D7). */}
              <RootStack.Screen name="PlanSetup" getComponent={load.PlanSetupScreen} options={{ presentation: 'fullScreenModal', gestureEnabled: false, contentStyle: { backgroundColor: theme.colors['bg.canvas'] }, ...screenAnimation('Workout', theme.a11y.reduceMotion) }} />
              <RootStack.Screen name="BlockReview" getComponent={load.BlockReviewScreen} options={{ presentation: 'modal', contentStyle: { backgroundColor: theme.colors['bg.canvas'] } }} />
              <RootStack.Screen name="Coach" getComponent={load.CoachSheetScreen} options={{ presentation: 'modal', contentStyle: { backgroundColor: theme.colors['bg.canvas'] } }} />
            </>
          ) : (
            <>
              <RootStack.Screen name="Setup">
                {() => (
                  <SetupScreen
                    initialStep={setupStep === 'done' ? 'welcome' : setupStep}
                    initialUnit={setupUnit}
                    onDone={() => {
                      setSetupDone(true);
                    }}
                  />
                )}
              </RootStack.Screen>
              {/* Restore before setup (onboarding OB3); Done relaunches, and restored data with a profile skips setup. */}
              <RootStack.Screen name="WelcomeRestore" options={{ headerShown: true, title: 'Restore from a backup' }}>
                {() => <RestoreScreen mode="restore" fromWelcome />}
              </RootStack.Screen>
            </>
          )}
        </RootStack.Navigator>
      </NavigationContainer>
    </View>
  );
}
