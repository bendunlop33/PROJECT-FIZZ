import { useRef, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { ReviewPoint, useOpenPoint } from './ReviewPoint';
import { localHourUtcMs } from '@fizz/domain';
import type { ReviewCompare, WorkoutPicture } from '@fizz/schemas';

import { nowMs } from '../../clock';
import { haptic } from '../../device/haptics';
import { newUuid } from '../../device/runtime';
import { formatDayMonth, localDateKey } from '../../format/dates';
import { figureSide } from '../../today/planned-figure';
import { useAx } from '../../progress/components';
import { useDataChanged, useServices } from '../../shell/context';
import { useTheme, type ColorToken } from '../../theme';
import { AppText, TextField, Trophy } from '../../ui';
import type { WorkoutReviewView } from '../workout-review-service';
import { pointChangeTitle } from '../review-changes';
import { BuiltIn, ChangeAsk, Pill, ReviewSection, ReviewStatus, SmallBars, SmallBodies } from './kit';

/**
 * (Ben, 21–22 Dec; build-22dec S3; prototype workout-review-21dec) The after-workout review at the top of the Summary:
 * the headline beside the muscles trained, then at most one comparison, one suggested change or one question. It never
 * waits: `Reviewing…`, or an honest line with `Try again`, over what the log already shows (rule 1). Figures and changes
 * are the review service's; nothing here computes one.
 */
/** `Push A · 65 min · 12 sets`, the headline and lead (or the state), the best set, and the figure. `onTitle`: what the title opens. */
export function WorkoutReviewHero({ view: v, record, gender, effort, lines, onTitle, expanded, reload }: { view: WorkoutReviewView; /** The win's set is a real record (`isRecordSet`), not only better than last time. */ record: boolean; /** The effort chosen at Start (`Easier`); null: as planned. */ effort: string | null; /** When and where, the plan day. */ lines: readonly (string | null)[]; gender: 'male' | 'female' | undefined; onTitle: () => void; expanded: boolean; reload: () => void }) {
  const theme = useTheme();
  const services = useServices();
  const changed = useDataChanged();
  const [busy, setBusy] = useState(false);
  const retry = () => {
    if (busy) return;
    setBusy(true);
    void services.workoutReview
      .retry(v.sessionId)
      .catch(() => null)
      .finally(() => {
        setBusy(false);
        changed();
        reload();
      });
  };
  const status = busy ? 'Reviewing…' : v.statusText;
  const coached = v.by === 'coach' || v.state === 'done' || v.state === 'out_of_date';
  const older = v.points.length === 0;
  return (
    <View testID="workout-review" style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['3'] }}>
        <Pressable testID="summary-title" accessibilityRole="button" accessibilityState={{ expanded }} accessibilityHint="Shows the exercises done" onPress={onTitle} style={{ flex: 1, gap: 2 }}>
          <AppText variant="title1">{v.title}</AppText>
          <AppText variant="callout" color="text.secondary" numeric>
            {effort === null ? v.meta : `${v.meta}, ${effort}`}
          </AppText>
        </Pressable>
        {v.map.muscles.some((m) => m.done > 0 || (m.planned ?? 0) > 0) ? (
          <View accessible accessibilityRole="image" accessibilityLabel={figureWords(v)}>
            <SmallBodies width={84} gender={gender} muscles={v.map.muscles.map((m) => ({ group: m.group, step: m.fillStep, sets: null, range: null, accessibilityLabel: '', word: null }))} />
          </View>
        ) : null}
      </View>
      {expanded && lines.some((l) => l !== null && l !== '') ? (
        <View>
          {lines.map((l) =>
            l === null || l === '' ? null : (
              <AppText key={l} variant="callout" color="text.secondary" numeric>
                {l}
              </AppText>
            ),
          )}
        </View>
      ) : null}
      {coached || status !== null || v.canRetry ? (
        <View style={{ borderTopWidth: theme.dividerWidth, borderTopColor: theme.colors['border.divider'], paddingTop: 14, gap: theme.space['1'] }}>
          {coached ? (
            <AppText variant="title2" accessibilityRole="header">
              {v.headline}
              {v.by === 'code' ? <BuiltIn /> : null}
            </AppText>
          ) : null}
          {older && v.lead !== null ? (
            <AppText variant="callout" color="text.secondary" numeric>
              {v.lead}
            </AppText>
          ) : null}
          <ReviewStatus text={status} reason={busy ? null : v.reason} retryLabel={!v.canRetry || busy ? null : v.state === 'none' ? 'Review now' : 'Try again'} onRetry={retry} />
          {older && v.win !== null ? (
            <View accessible accessibilityLabel={`${v.win.name}, ${winWords(v.win, record)}.`} style={{ marginTop: theme.space['2'], gap: 2 }}>
              <AppText variant="callout" color="text.secondary">
                {v.win.name}
              </AppText>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['2'] }}>
                {record ? <Trophy size={18} /> : null}
                <AppText variant="headline" numeric color={record ? 'status.best' : 'status.done'} style={{ flexShrink: 1 }}>
                  {v.win.now}
                </AppText>
              </View>
              <AppText variant="callout" color="text.secondary" numeric>
                {`${v.win.before} last time`}
              </AppText>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const winWords = (w: { now: string; before: string }, record: boolean): string => (record ? `personal best, ${w.now}. ${w.before} last time` : `${w.now}, beat last time, ${w.before}`);

/** A point's picture on its row, and in full once opened. */
function picturesOf(p: WorkoutPicture | null, record: boolean): { small: ReactNode; full: ReactNode } {
  if (p === null) return { small: null, full: null };
  if (p.kind === 'sets') {
    const now = p.compare.rows.find((r) => r.today)?.values ?? [];
    return { small: now.length === 0 ? null : <SmallBars values={now.slice(0, 6)} color={NOW_TONE[p.compare.tone]} quiet={false} />, full: <CompareSets compare={p.compare} /> };
  }
  const up = p.now.value >= p.before.value;
  const color: ColorToken = record && up ? 'status.best' : up ? 'status.done' : 'status.warning';
  // A few kilos on a hundred can't be seen from zero: the gap is drawn four times over, the figures are in words.
  const top = Math.max(p.now.value, p.before.value, 1);
  const tall = (x: number): number => Math.max(0.3, 1 - 4 * (1 - x / top));
  return { small: <SmallBars values={[tall(p.before.value), tall(p.now.value)].map((x) => x * 100)} color={color} />, full: <LastToday picture={p} color={color} record={record} /> };
}

function LastToday({ picture: p, color, record }: { picture: Extract<WorkoutPicture, { kind: 'last_today' }>; color: ColorToken; record: boolean }) {
  const theme = useTheme();
  const row = (label: string, text: string, main: boolean) => (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: theme.space['3'] }}>
      <AppText variant="callout" color="text.secondary" numeric>
        {label}
      </AppText>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['2'] }}>
        {main && record ? <Trophy size={16} /> : null}
        <AppText variant="callout" numeric color={main ? color : 'text.primary'} style={{ fontWeight: main ? '600' : '400' }}>
          {text}
        </AppText>
      </View>
    </View>
  );
  return (
    <View accessible accessibilityLabel={`${p.name}, ${p.now.value >= p.before.value ? winWords({ now: p.now.text, before: p.before.text }, record) : `${p.now.text}, ${p.before.text} last time`}.`} style={{ gap: 6 }}>
      {row(formatDayMonth(localHourUtcMs(p.date, 12, 'UTC'), 'UTC'), p.before.text, false)}
      {row('This workout', p.now.text, true)}
    </View>
  );
}

/** The figure in words: the muscles it draws, and any the plan had more of. */
function figureWords(v: WorkoutReviewView): string {
  const said = v.map.muscles.filter((m) => m.done > 0 || (m.planned ?? 0) > 0).map((m) => `${m.group} ${String(m.done)}${m.planned !== null && m.planned > m.done ? ` of ${String(m.planned)}` : ''} sets`);
  return `Muscles worked, ${figureSide(v.map)}. ${said.join(', ')}`;
}

/** The one thing worth showing: the sets against last time, then a change to answer or a question. Nothing: no section. */
export function WorkoutReviewDetail({ view: v, record, reload }: { view: WorkoutReviewView; record: boolean; reload: () => void }) {
  const theme = useTheme();
  const services = useServices();
  const changed = useDataChanged();
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [reply, setReply] = useState<string | null>(null);
  const run = (act: () => Promise<string | null>) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage(null);
    void act()
      .catch(() => 'Couldn’t save. Try again.')
      .then(setMessage)
      .finally(() => {
        lock.current = false;
        setBusy(false);
        changed();
        reload();
      });
  };
  const points = useOpenPoint();
  const { compare: c, suggestion: s, question: q } = v;
  if (v.points.length === 0 && c === null && s === null && q === null) return null;
  // The change is under its point; with none (an older review) it has its own title.
  const pointed = v.points.some((p) => p.change);
  const compareTitle = c === null ? null : `${c.name}${c.loadText === null ? '' : `, ${c.loadText}`}`;
  const answer = (text: string) => {
    if (q === null || text.trim() === '') return;
    haptic('step');
    run(async () => ((await services.workoutReview.answer({ sessionId: v.sessionId, text: text.trim(), opId: newUuid() })) ? null : 'Couldn’t save. Try again.'));
    setReply(null);
  };
  const change = s === null ? null : (
        <ChangeAsk
          change={pointed ? { ...s, title: pointChangeTitle(s.title, s.lands), why: s.lands ?? '', evidence: [] } : s}
          busy={busy}
          message={message}
          onApply={() => {
            run(async () => {
              const o = await services.workoutReview.apply(v.sessionId);
              return o.ok ? null : o.message;
            });
          }}
          onSkip={() => {
            run(async () => ((await services.workoutReview.skip(v.sessionId)) ? null : 'Couldn’t save. Try again.'));
          }}
          onUndo={() => {
            run(async () => ((await services.workoutReview.undo(v.sessionId)) ? null : 'Couldn’t undo: changed since'));
          }}
        />
  );
  return (
    <ReviewSection title={compareTitle}>
      {v.points.length === 0 ? null : (
        <View>
          {v.points.map((p, i) => {
            const { small, full } = picturesOf(p.picture, record);
            return (
              <ReviewPoint key={p.id} statement={p.statement} line={p.line} more={p.more} evidence={p.change ? (s?.evidence ?? []) : []} small={small} full={full} first={i === 0} open={points.isOpen(p.id)} onToggle={points.toggle(p.id)}>
                {p.change ? change : null}
              </ReviewPoint>
            );
          })}
        </View>
      )}
      {c === null ? null : (
        <CompareSets compare={c} />
      )}
      {pointed ? null : change}
      {q === null ? null : (
        <View style={{ gap: theme.space['3'] }}>
          <AppText variant="callout" color="text.secondary">
            {q.text}
          </AppText>
          {q.answer !== null ? (
            <AppText variant="callout" accessibilityLabel={`You said ${q.answer}`}>{`“${q.answer}”`}</AppText>
          ) : reply === null ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space['2'] }}>
              {q.replies.map((r) => (
                <Pill
                  key={r}
                  label={r}
                  quiet
                  disabled={busy}
                  onPress={() => {
                    answer(r);
                  }}
                />
              ))}
              <Pill
                label="Reply"
                quiet
                disabled={busy}
                onPress={() => {
                  setReply('');
                }}
              />
            </View>
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['2'] }}>
              <TextField
                value={reply}
                autoFocus
                maxLength={500}
                returnKeyType="send"
                accessibilityLabel={q.text}
                style={{ flex: 1 }}
                onChangeText={setReply}
                onSubmitEditing={() => {
                  answer(reply);
                }}
              />
              <Pill
                label="Send"
                disabled={busy || reply.trim() === ''}
                onPress={() => {
                  answer(reply);
                }}
              />
            </View>
          )}
          {message !== null && s === null ? (
            <AppText variant="callout" color="text.secondary" accessibilityLiveRegion="polite">
              {message}
            </AppText>
          ) : null}
        </View>
      )}
    </ReviewSection>
  );
}

const ORDINAL = (n: number): string => `${String(n)}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;
const NOW_TONE: Readonly<Record<ReviewCompare['tone'], ColorToken>> = { up: 'status.done', down: 'status.warning', even: 'text.secondary' };

/** Set by set: an earlier workout over this one, each number with a bar against the best of them. */
function CompareSets({ compare: c }: { compare: ReviewCompare }) {
  const theme = useTheme();
  const ax = useAx();
  const max = Math.max(1, ...c.rows.flatMap((r) => r.values));
  const moved = new Set(c.rows.map((r) => r.position)).size > 1;
  const services = useServices();
  const today = localDateKey(nowMs(), services.now().tz);
  const cols = Math.max(...c.rows.map((r) => r.values.length));
  return (
    <View style={{ gap: theme.space['4'] }}>
      {c.rows.map((r) => {
        const label = r.today && r.date === today ? 'Today' : formatDayMonth(localHourUtcMs(r.date, 12, 'UTC'), 'UTC');
        return (
          <View key={r.date} accessible accessibilityLabel={`${label}${moved ? `, done ${ORDINAL(r.position)}` : ''}: ${r.values.join(', ')} ${c.unit === 's' ? 'seconds' : 'reps'}`} style={{ flexDirection: ax ? 'column' : 'row', alignItems: ax ? 'stretch' : 'flex-end', gap: theme.space['3'] }}>
            <View style={ax ? null : { width: 80 }}>
              <AppText variant="callout" numeric>
                {label}
              </AppText>
              {moved ? (
                <AppText variant="callout" color="text.secondary" numeric>
                  {`done ${ORDINAL(r.position)}`}
                </AppText>
              ) : null}
            </View>
            <View style={{ flex: ax ? undefined : 1, flexDirection: 'row', gap: theme.space['3'] }}>
              {Array.from({ length: cols }, (_, i) => {
                const value = r.values[i];
                return (
                  <View key={String(i)} style={{ flex: 1, gap: 8 }}>
                    <AppText variant="title2" numeric numberOfLines={1} maxFontSizeMultiplier={1.6} color={r.today ? 'text.primary' : 'text.secondary'} style={{ fontWeight: '500' }}>
                      {value === undefined ? '–' : String(value)}
                    </AppText>
                    <View style={{ height: 3, borderRadius: 2, backgroundColor: theme.colors['border.divider'] }}>
                      <View style={{ height: 3, borderRadius: 2, width: `${Math.round(((value ?? 0) / max) * 100)}%`, backgroundColor: theme.colors[r.today ? NOW_TONE[c.tone] : 'text.secondary'] }} />
                    </View>
                  </View>
                );
              })}
            </View>
          </View>
        );
      })}
    </View>
  );
}
