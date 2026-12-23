import { useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import { ReviewPoint, useOpenPoint } from './ReviewPoint';
import { localHourUtcMs } from '@fizz/domain';
import type { ReviewCompare } from '@fizz/schemas';

import { nowMs } from '../../clock';
import { haptic } from '../../device/haptics';
import { newUuid } from '../../device/runtime';
import { formatDayMonth, localDateKey } from '../../format/dates';
import { figureSide } from '../../today/planned-figure';
import { WorkoutFigure } from '../../history/WorkoutThumbnail';
import { useAx } from '../../progress/components';
import { useDataChanged, useServices } from '../../shell/context';
import { useTheme, type ColorToken } from '../../theme';
import { AppText, TextField, Trophy } from '../../ui';
import type { WorkoutReviewView } from '../workout-review-service';
import { BuiltIn, ChangeAsk, Pill, ReviewSection, TextTap } from './kit';

/**
 * (Ben, 21–22 Dec; build-22dec S3; prototype workout-review-21dec) The after-workout review at the top of the Summary:
 * the headline beside the muscles trained, then at most one comparison, one suggested change or one question. It never
 * waits: `Reviewing…`, or an honest line with `Try again`, over what the log already shows (rule 1). Figures and changes
 * are the review service's; nothing here computes one.
 */
/** `Push A · 65 min · 12 sets`, the headline and lead (or the state), the best set, and the figure. `onTitle`: what the title opens. */
export function WorkoutReviewHero({ view: v, record, gender, lines, onTitle, expanded, reload }: { view: WorkoutReviewView; /** The win's set is a real record (`isRecordSet`), not only better than last time. */ record: boolean; /** When and where, the effort chosen, the plan day. */ lines: readonly (string | null)[]; gender: 'male' | 'female' | undefined; onTitle: () => void; expanded: boolean; reload: () => void }) {
  const theme = useTheme();
  const ax = useAx();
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
  return (
    <View testID="workout-review" style={{ gap: theme.space['4'] }}>
      <AppText variant="callout" color="text.secondary" numeric>
        {[v.title, v.meta].filter((x) => x !== '').join(' · ')}
      </AppText>
      <View style={{ flexDirection: ax ? 'column' : 'row', alignItems: ax ? 'flex-start' : 'center', gap: theme.space['4'] }}>
        <View style={ax ? null : { flex: 1 }}>
          <Pressable testID="summary-title" accessibilityRole="button" accessibilityState={{ expanded }} accessibilityHint="Shows the exercises done" onPress={onTitle}>
            <AppText variant="title1">
              {v.headline}
              {v.by === 'code' && (v.state === 'done' || v.state === 'out_of_date') ? <BuiltIn /> : null}
            </AppText>
          </Pressable>
          {v.lead !== null ? (
            <AppText variant="callout" color="text.secondary" numeric style={{ marginTop: theme.space['3'] }}>
              {v.lead}
            </AppText>
          ) : null}
          {status !== null ? (
            <AppText variant="callout" color="text.secondary" accessibilityLiveRegion="polite" style={{ marginTop: theme.space['3'] }}>
              {status}
            </AppText>
          ) : null}
          {v.canRetry && !busy ? <TextTap label={v.state === 'none' ? 'Review now' : 'Try again'} strong onPress={retry} /> : null}
          {v.win !== null ? (
            <View accessible accessibilityLabel={`${v.win.name}, ${record ? `personal best, ${v.win.now}. ${v.win.before} last time` : `${v.win.now}, beat last time, ${v.win.before}`}.`} style={{ marginTop: theme.space['4'], gap: 2 }}>
              <AppText variant="callout" color="text.secondary">
                {v.win.name}
              </AppText>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['2'] }}>
                {record ? <Trophy size={18} /> : null}
                <AppText variant="title2" numeric color={record ? 'status.best' : 'status.done'} style={{ fontWeight: '500', flexShrink: 1 }}>
                  {v.win.now}
                </AppText>
              </View>
              <AppText variant="callout" color="text.secondary" numeric>
                {`${v.win.before} last time`}
              </AppText>
            </View>
          ) : null}
        </View>
        {v.map.muscles.some((m) => m.done > 0 || (m.planned ?? 0) > 0) ? (
          <View accessible accessibilityRole="image" accessibilityLabel={figureWords(v)}>
            <WorkoutFigure view={v.map} gender={gender} width={92} />
          </View>
        ) : null}
      </View>
      {lines.some((l) => l !== null && l !== '') ? (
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
    </View>
  );
}

/** The figure in words: the muscles it draws, and any the plan had more of. */
function figureWords(v: WorkoutReviewView): string {
  const said = v.map.muscles.filter((m) => m.done > 0 || (m.planned ?? 0) > 0).map((m) => `${m.group} ${String(m.done)}${m.planned !== null && m.planned > m.done ? ` of ${String(m.planned)}` : ''} sets`);
  return `Muscles worked, ${figureSide(v.map)}. ${said.join(', ')}`;
}

/** The one thing worth showing: the sets against last time, then a change to answer or a question. Nothing: no section. */
export function WorkoutReviewDetail({ view: v, reload }: { view: WorkoutReviewView; reload: () => void }) {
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
          change={pointed ? { ...s, why: s.lands ?? '' } : s}
          title={pointed}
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
    <ReviewSection title={pointed ? null : (s?.title ?? compareTitle)}>
      {v.points.length === 0 ? null : (
        <View>
          {v.points.map((p, i) => (
            <ReviewPoint key={p.id} statement={p.statement} line={p.line} more={p.more} picture={p.picture?.kind === 'sets' ? <CompareSets compare={p.picture.compare} /> : null} first={i === 0} open={points.isOpen(p.id)} onToggle={points.toggle(p.id)}>
              {p.change ? change : null}
            </ReviewPoint>
          ))}
        </View>
      )}
      {c === null ? null : (
        <>
          {s === null ? null : (
            <AppText variant="callout" color="text.secondary" numeric>
              {compareTitle}
            </AppText>
          )}
          <CompareSets compare={c} />
        </>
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
