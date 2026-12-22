import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import { Alert, TextInput, View } from 'react-native';

import {
  applyEquipmentForm,
  BENCH_TYPE_LABEL,
  checkLoadText,
  dumbbellLoads,
  EQUIPMENT_KIND_LABEL,
  equipmentFormChanged,
  equipmentHeadline,
  formatNumber,
  formFromEquipment,
  fullPlateSet,
  gapLines,
  isAssumed,
  isFullPlateSet,
  loadPreviewLine,
  newEquipmentForm,
  plateRows,
  RACK_TYPE_LABEL,
  rangeValues,
  smallestPlate,
  smallestPlateChoices,
  stepBarMass,
  stepPlates,
  unbalancedPlateHints,
  type EquipmentForm,
  type RangeSpec,
} from '@fizz/domain';
import type { BenchType, EquipmentInstance, PlateCount, RackType, WeightUnit } from '@fizz/schemas';

import { haptic } from '../../device/haptics';
import type { ProfileStackParams } from '../../navigation/types';
import { useDataChanged, useServices } from '../../shell/context';
import { Segmented } from '../../progress/components';
import { useTheme } from '../../theme';
import { AppText, Chip, ChipRow, DangerTextButton, Group, InfoLine, KeyboardDoneAccessory, NumberAccessory, NUMBER_ACCESSORY_ID, PrimaryButton, Row, Screen, SectionHeader, StatusLine, TextButton, Toast } from '../../ui';
import { Stepper } from '../../ui/table-parts';
import { nextFieldText, parseNumber, rangeNextField } from '../../ui/number-text';

/**
 * Equipment editor (gym-editor.md §2.4; the look: build-22dec S5): enough for rule 4 to be true of Ben's real gym.
 * A bar or a plate-loaded machine: the bar's weight, `Full set` with its smallest plate, or `Limited` with pairs of
 * each size. Dumbbells and kettlebells: range, step, missing and single weights. Stacks: range and step as printed. A
 * bench or rack is its type only. `More`: name, unit, exact bar weight, max, and `Check a load`. Every number and line
 * comes from `@fizz/domain`; Save lights up only after a change and is one versioned, idempotent write; `Remove from
 * this gym` retires the item (done sets keep it). The unit can't change once a set was logged with the item.
 */
export function EquipmentEditorScreen() {
  const theme = useTheme();
  const services = useServices();
  const changed = useDataChanged();
  const navigation = useNavigation<NativeStackNavigationProp<ProfileStackParams>>();
  const { gymId, equipmentId, kind, isNew } = useRoute<RouteProp<ProfileStackParams, 'EquipmentEditor'>>().params;
  const [loaded, setLoaded] = useState<{ base: EquipmentInstance | null; unitLocked: boolean; unit: WeightUnit; ownerId: string } | null>(null);
  const [form, setForm] = useState<EquipmentForm | null>(null);
  /** The form as opened or last saved, for `Save` (lit only after a change). */
  const [saved, setSaved] = useState<EquipmentForm | null>(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null);
  const [check, setCheck] = useState('');

  useEffect(() => {
    void (async () => {
      const profile = await services.yourData.profile();
      const unit = profile?.preferredUnit ?? 'kg';
      if (isNew) {
        setLoaded({ base: null, unitLocked: false, unit, ownerId: profile?.id ?? '' });
        setForm(newEquipmentForm(kind, unit));
        setSaved(null);
        return;
      }
      const item = await services.gyms.item(equipmentId);
      if (!item) {
        setError('This item wasn’t found.');
        return;
      }
      setLoaded({ base: item.equipment, unitLocked: item.unitLocked, unit: item.equipment.unit, ownerId: item.equipment.ownerId });
      const opened = formFromEquipment(item.equipment);
      setForm(opened);
      setSaved(opened);
    })();
  }, [services, equipmentId, isNew, kind]);

  // The same validation Save runs, so the preview and `Fix n problems` never disagree with it.
  const result = useMemo(() => (form && loaded ? applyEquipmentForm(form, loaded.base, { id: equipmentId, ownerId: loaded.ownerId, gymId, atUtc: services.now().utc }) : null), [form, loaded, equipmentId, gymId, services]);

  if (error !== null && form === null) {
    return (
      <Screen quiet>
        <StatusLine icon="exclamationmark.triangle" tone="warning" text={error} />
      </Screen>
    );
  }
  if (form === null || loaded === null) return <Screen quiet>{null}</Screen>;
  const f = form;
  const u = f.unit;
  const set = (patch: Partial<EquipmentForm>) => {
    setForm({ ...f, ...patch } as EquipmentForm);
  };
  const problems = result && !result.ok ? result.problems : [];
  const dirty = saved === null || equipmentFormChanged(saved, f);

  async function save() {
    if (busy || problems.length > 0) return;
    setBusy(true);
    setError(null);
    const r = await services.gyms.save({ gymId, equipmentId, expectedVersion: loaded?.base?.version ?? null, form: f });
    setBusy(false);
    if (!r.ok) {
      setError(r.reason === 'invalid' ? r.problems.join(' ') : r.message);
      return;
    }
    haptic('commit');
    changed();
    setSaved(f);
    const prev = r.previous;
    setLoaded({ base: r.equipment, unitLocked: loaded?.unitLocked ?? false, unit: r.equipment.unit, ownerId: r.equipment.ownerId });
    setToast({
      text: 'Saved',
      ...(prev
        ? {
            undo: () => {
              void services.gyms.undoSave(r.equipment, prev).then((ok) => {
                setToast({ text: ok ? 'Change undone' : 'Can’t undo: it changed again.' });
                changed();
                if (ok) navigation.goBack();
              });
            },
          }
        : {}),
    });
    if (!prev) navigation.goBack();
  }

  /** Red, last, and always a confirm; the gym screen offers Undo. */
  function confirmRemove(base: EquipmentInstance) {
    Alert.alert(`Remove ${base.name}?`, undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          if (busy) return;
          setBusy(true);
          void services.gyms
            .removeItem({ gymId, equipmentId: base.id, expectedVersion: base.version })
            .then((r) => {
              if (!r.ok) {
                setError(r.message);
                return;
              }
              haptic('commit');
              changed();
              navigation.popTo('GymDetail', { gymId, removed: r.edit });
            })
            .finally(() => {
              setBusy(false);
            });
        },
      },
    ]);
  }

  const preview = result?.ok ? result.equipment : null;
  const base = loaded.base;
  return (
    <View style={{ flex: 1 }}>
      <NumberAccessory />
      <Screen
        quiet
        toast={toast ? <Toast text={toast.text} {...(toast.undo ? { action: 'Undo', onAction: toast.undo } : {})} /> : null}
        footer={
          <PrimaryButton
            label={busy ? 'Saving…' : problems.length === 0 ? 'Save' : `Fix ${String(problems.length)} ${problems.length === 1 ? 'problem' : 'problems'}`}
            disabled={problems.length > 0 || !dirty}
            busy={busy}
            onPress={() => void save()}
          />
        }
      >
        <View style={{ gap: theme.space['1'] }}>
          <AppText variant="title1" accessibilityRole="header">
            {f.name.trim() === '' ? EQUIPMENT_KIND_LABEL[f.kind] : f.name.trim()}
          </AppText>
          {preview ? (
            <AppText variant="callout" color="text.secondary" numeric>
              {equipmentHeadline(preview)}
            </AppText>
          ) : null}
        </View>
        {base !== null && isAssumed(base) && !dirty ? (
          <Group>
            <Row title="Assumed" trailing={<TextButton label="Confirm" accessibilityLabel={`Confirm ${base.name}`} disabled={busy} onPress={() => void save()} />} />
          </Group>
        ) : null}

        {f.kind === 'barbell' || f.kind === 'ez_bar' || f.kind === 'trap_bar' || f.kind === 'smith_machine' ? (
          <>
            <StepRow
              title={f.kind === 'smith_machine' ? 'Bar starting weight' : 'Bar'}
              valueText={f.barMass === null ? 'Not set' : `${formatNumber(f.barMass)} ${u}`}
              canMinus={stepBarMass(f.barMass, u, -1) !== null}
              canPlus={stepBarMass(f.barMass, u, 1) !== null}
              onStep={(d) => {
                const next = stepBarMass(f.barMass, u, d > 0 ? 1 : -1);
                if (next !== null) set({ barMass: next });
              }}
            />
            <PlatesEditor key={saved === null ? 'new' : 'saved'} plates={f.plates} unit={u} sides={2} onChange={(plates) => { set({ plates }); }} />
          </>
        ) : null}

        {f.kind === 'plate_loaded_machine' ? (
          <>
            <Labelled title="Plates go on">
              <Segmented
                label="Plates go on"
                options={[
                  { key: 2, label: 'Both sides' },
                  { key: 1, label: 'One horn' },
                ]}
                selected={f.loadingSides}
                onSelect={(k) => { set({ loadingSides: k === 1 ? 1 : 2 }); }}
              />
            </Labelled>
            <PlatesEditor plates={f.plates} unit={u} sides={f.loadingSides} onChange={(plates) => { set({ plates }); }} />
          </>
        ) : null}

        {f.kind === 'dumbbells' || f.kind === 'kettlebell' ? (
          <>
            <AppText variant="callout" color="text.secondary">
              {f.kind === 'kettlebell' ? 'Weights are per kettlebell.' : 'Weights are per dumbbell.'}
            </AppText>
            <RangeFields range={f.range} unit={u} onChange={(range) => { set({ range }); }} />
            <SectionHeader title="In the rack (tap any that are missing)" />
            <ChipRow>
              {rangeValues(f.range).map((v) => {
                const missing = f.missing.includes(v);
                return (
                  <Chip
                    key={v}
                    label={missing ? `${formatNumber(v)} missing` : formatNumber(v)}
                    accessibilityLabel={`${formatNumber(v)} ${u}, ${missing ? 'missing' : 'in the rack'}`}
                    selected={!missing}
                    onPress={() => {
                      set({ missing: missing ? f.missing.filter((m) => m !== v) : [...f.missing, v] });
                    }}
                  />
                );
              })}
              {f.extra.map((v) => (
                <Chip key={`x${String(v)}`} label={`${formatNumber(v)} (single)`} selected onPress={() => { set({ extra: f.extra.filter((x) => x !== v) }); }} accessibilityLabel={`${formatNumber(v)} ${u}, single weight. Tap to remove.`} />
              ))}
            </ChipRow>
            <AddValue label="Add a single weight" unit={u} onAdd={(v) => { set({ extra: [...f.extra, v] }); }} />
            <AppText variant="callout" color="text.secondary" numeric>{`${String(dumbbellLoads(f).length)} weights in the rack`}</AppText>
          </>
        ) : null}

        {f.kind === 'weight_stack' || f.kind === 'assisted_stack' ? (
          <>
            {/* Design pass 6.10: one short line; the assisted explanation behind ⓘ. */}
            <InfoLine text={f.kind === 'weight_stack' ? 'As printed on the stack' : 'Assistance, as printed'} variant="callout" {...(f.kind === 'assisted_stack' ? { info: 'More assistance is easier. In a workout, + adds assistance.', infoLabel: 'About assistance' } : {})} />
            {f.irregular ? (
              <StatusLine
                icon="info.circle"
                tone="info"
                text={`Uneven stack kept as saved: ${f.irregular.map(formatNumber).join(', ')} ${u}.`}
                detail="Edit the range below to replace it with an even one."
              />
            ) : null}
            <RangeFields range={f.range} unit={u} onChange={(range) => { set({ range, irregular: null }); }} />
          </>
        ) : null}

        {f.kind === 'bench' ? (
          <ChipRow>
            {(Object.keys(BENCH_TYPE_LABEL) as BenchType[]).map((t) => (
              <Chip key={t} label={BENCH_TYPE_LABEL[t]} selected={f.benchType === t} onPress={() => { set({ benchType: t }); }} />
            ))}
          </ChipRow>
        ) : null}

        {f.kind === 'rack' ? (
          <ChipRow>
            {(Object.keys(RACK_TYPE_LABEL) as RackType[]).map((t) => (
              <Chip key={t} label={RACK_TYPE_LABEL[t]} selected={f.rackType === t} onPress={() => { set({ rackType: t }); }} />
            ))}
          </ChipRow>
        ) : null}

        {f.kind === 'bodyweight_station' ? (
          <AppText variant="callout" color="text.secondary">
            Logged as bodyweight
          </AppText>
        ) : null}

        {preview
          ? gapLines(preview).map((g) => (
              <AppText key={g} variant="callout" color="text.secondary" numeric>
                {g}
              </AppText>
            ))
          : null}
        {'plates' in f
          ? unbalancedPlateHints(f.plates, f.kind === 'plate_loaded_machine' ? f.loadingSides : 2, u).map((hint) => (
              <AppText key={hint} variant="callout" color="text.secondary">
                {hint}
              </AppText>
            ))
          : null}

        <Group>
          <Row
            title="More"
            chevron={false}
            value={more ? 'Hide' : null}
            onPress={() => {
              setMore((m) => !m);
            }}
          />
        </Group>
        {more ? (
          <>
            <TextField label="Name" value={f.name} onChange={(name) => { set({ name }); }} />
            <View style={{ gap: theme.space['2'] }}>
              <AppText variant="label" color="text.secondary">
                Unit
              </AppText>
              <Segmented
                label="Unit"
                options={(['kg', 'lb'] as const).map((unit) => ({ key: unit, label: unit }))}
                selected={u}
                onSelect={(unit) => {
                  if (loaded.unitLocked && unit !== loaded.unit) {
                    Alert.alert('Unit is locked', `Has ${loaded.unit} sets. Add new equipment for ${unit}.`);
                    return;
                  }
                  set({ unit });
                }}
              />
              {loaded.unitLocked ? <AppText variant="callout" color="text.secondary">{`Has ${loaded.unit} sets. Add new equipment for ${loaded.unit === 'kg' ? 'lb' : 'kg'}.`}</AppText> : null}
            </View>
            {'barMass' in f ? <NumberField label={f.kind === 'smith_machine' ? 'Bar starting weight' : 'Bar weight'} unit={u} value={f.barMass} onChange={(barMass) => { set({ barMass }); }} /> : null}
            {'maxLoad' in f ? (
              <NumberField
                label={f.kind === 'smith_machine' || f.kind === 'plate_loaded_machine' ? 'Most plates it takes (optional)' : 'Heaviest you’ll load (optional)'}
                unit={f.kind === 'smith_machine' || f.kind === 'plate_loaded_machine' ? `${u} of plates` : u}
                value={f.maxLoad}
                onChange={(maxLoad) => { set({ maxLoad }); }}
              />
            ) : null}
            {preview ? (
              <AppText variant="callout" color="text.secondary" numeric>
                {loadPreviewLine(preview)}
              </AppText>
            ) : null}
            {preview && 'plates' in preview ? (
              <View style={{ gap: theme.space['1'] }}>
                <TextField label={`Check a load (${u})`} value={check} numeric onChange={setCheck} />
                {parseNumber(check) !== null ? (
                  <AppText variant="callout" numeric>
                    {checkLoadText(preview, parseNumber(check) ?? 0)}
                  </AppText>
                ) : null}
              </View>
            ) : null}
          </>
        ) : null}
        {problems.map((p) => (
          <StatusLine key={p} icon="exclamationmark.triangle" tone="warning" text={p} />
        ))}
        {error ? <StatusLine icon="exclamationmark.triangle" tone="warning" text={error} /> : null}
        {base !== null ? (
          <View style={{ borderTopWidth: theme.dividerWidth, borderTopColor: theme.colors['border.divider'], paddingTop: theme.space['2'] }}>
            <DangerTextButton label="Remove from this gym" disabled={busy} onPress={() => { confirmRemove(base); }} />
          </View>
        ) : null}
      </Screen>
    </View>
  );
}

function TextField({ label, value, onChange, numeric = false, inputRef, onFocus, accessoryId = NUMBER_ACCESSORY_ID }: { label: string; value: string; onChange: (v: string) => void; numeric?: boolean; inputRef?: Ref<TextInput>; onFocus?: () => void; accessoryId?: string }) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space['1'] }}>
      <AppText variant="label" color="text.secondary">
        {label}
      </AppText>
      <TextInput
        value={value}
        onChangeText={onChange}
        accessibilityLabel={label}
        maxLength={120}
        {...(numeric ? { keyboardType: 'decimal-pad' as const, inputAccessoryViewID: accessoryId } : {})}
        {...(inputRef ? { ref: inputRef } : {})}
        {...(onFocus ? { onFocus } : {})}
        maxFontSizeMultiplier={theme.type.body.maxFontSizeMultiplier}
        style={{
          minHeight: 52,
          paddingHorizontal: theme.space['3'],
          borderRadius: theme.radius.sm,
          borderWidth: 1,
          borderColor: theme.colors['border.control'],
          backgroundColor: theme.colors['bg.raised'],
          color: theme.colors['text.primary'],
          fontSize: theme.type.body.fontSize,
          fontVariant: ['tabular-nums'],
        }}
      />
    </View>
  );
}

/** A number field that keeps partial typing (`2.`) and shows the value otherwise. */
function NumberField({ label, unit, value, onChange, inputRef, onFocus, accessoryId }: { label: string; unit: string; value: number | null; onChange: (v: number | null) => void; inputRef?: Ref<TextInput>; onFocus?: () => void; accessoryId?: string }) {
  const [text, setText] = useState(value === null ? '' : String(value));
  useEffect(() => {
    setText((t) => nextFieldText(t, value));
  }, [value]);
  return (
    <TextField
      label={`${label} · ${unit}`}
      value={text}
      numeric
      {...(inputRef ? { inputRef } : {})}
      {...(onFocus ? { onFocus } : {})}
      {...(accessoryId ? { accessoryId } : {})}
      onChange={(t) => {
        setText(t);
        onChange(parseNumber(t));
      }}
    />
  );
}

/** The range's own `Next ›` bar (design pass 6.12): From → To → Every without the keypad dropping. */
const RANGE_ACCESSORY_ID = 'fizz-range-next';

function RangeFields({ range, unit, onChange }: { range: RangeSpec; unit: string; onChange: (r: RangeSpec) => void }) {
  const theme = useTheme();
  const refs = [useRef<TextInput>(null), useRef<TextInput>(null), useRef<TextInput>(null)] as const;
  const [focused, setFocused] = useState(0);
  const next = rangeNextField(focused);
  const field = (i: 0 | 1 | 2, label: string, value: number | null, set: (v: number | null) => void) => (
    <View style={{ flex: 1, minWidth: 90 }}>
      <NumberField label={label} unit={unit} value={value} inputRef={refs[i]} accessoryId={RANGE_ACCESSORY_ID} onFocus={() => { setFocused(i); }} onChange={set} />
    </View>
  );
  return (
    <View style={{ flexDirection: 'row', gap: theme.space['2'], flexWrap: 'wrap' }}>
      {field(0, 'From', range.from, (from) => { onChange({ ...range, from }); })}
      {field(1, 'To', range.to, (to) => { onChange({ ...range, to }); })}
      {field(2, 'Every', range.step, (step) => { onChange({ ...range, step }); })}
      <KeyboardDoneAccessory nativeID={RANGE_ACCESSORY_ID} onNext={next === null ? null : () => refs[next].current?.focus()} />
    </View>
  );
}

function AddValue({ label, unit, onAdd }: { label: string; unit: string; onAdd: (v: number) => void }) {
  const theme = useTheme();
  const [text, setText] = useState('');
  const v = parseNumber(text);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: theme.space['2'] }}>
      <View style={{ flex: 1 }}>
        <TextField label={`${label} (${unit})`} value={text} numeric onChange={setText} />
      </View>
      <TextButton
        label="Add"
        disabled={v === null || v <= 0}
        onPress={() => {
          if (v !== null && v > 0) onAdd(v);
          setText('');
        }}
      />
    </View>
  );
}

/** A heading with its one control under it (the settings look). */
function Labelled({ title, children }: { title: string; children: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space['2'] }}>
      <View accessibilityRole="header">
        <AppText variant="headline">{title}</AppText>
      </View>
      {children}
    </View>
  );
}

/** `Bar … − 20 kg +`: one VoiceOver adjustable; the control wraps under the name when text is large. */
function StepRow({ title, valueText, canMinus, canPlus, onStep, label = title }: { title: string; valueText: string; canMinus: boolean; canPlus: boolean; onStep: (delta: number) => void; label?: string }) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: theme.space['3'], minHeight: 60, paddingVertical: theme.space['2'] }}>
      <AppText variant="body" numeric accessible={false} style={{ flexShrink: 1 }}>
        {title}
      </AppText>
      <Stepper label={label} valueText={valueText} canMinus={canMinus} canPlus={canPlus} onStep={onStep} repeat />
    </View>
  );
}

/** `Full set` (plenty of every size, down to the smallest) or `Limited` (his own pairs of each; a horn counts plates). */
function PlatesEditor({ plates, unit, sides, onChange }: { plates: PlateCount[]; unit: WeightUnit; sides: 1 | 2; onChange: (p: PlateCount[]) => void }) {
  const [limited, setLimited] = useState(() => !isFullPlateSet(plates, unit));
  // His own counts, so trying `Full set` and going back loses nothing.
  const [own, setOwn] = useState<PlateCount[] | null>(null);
  const [adding, setAdding] = useState(false);
  const smallest = smallestPlate(plates);
  const choices = smallestPlateChoices(unit, plates);
  const standardSmallest = unit === 'kg' ? 1.25 : 2.5;
  return (
    <>
      <Labelled title="Plates">
        <Segmented
          label="Plates"
          options={[
            { key: 'full', label: 'Full set' },
            { key: 'limited', label: 'Limited' },
          ]}
          selected={limited ? 'limited' : 'full'}
          onSelect={(k) => {
            if (k === 'full') {
              setOwn(plates);
              onChange(fullPlateSet(plates, unit, smallest !== null && choices.includes(smallest) ? smallest : standardSmallest));
            } else if (own !== null) onChange(own);
            setLimited(k === 'limited');
          }}
        />
      </Labelled>
      {limited ? (
        <View>
          <SectionHeader title={sides === 2 ? 'Pairs' : 'Plates each'} />
          <View style={{ height: 12 }} />
          <Group>
            {plateRows(plates, unit).map((p) => (
              <StepRow
                key={p.mass}
                title={`${formatNumber(p.mass)} ${unit}`}
                label={`${formatNumber(p.mass)} ${unit} ${sides === 2 ? 'pairs' : 'plates'}`}
                valueText={String(sides === 2 ? Math.floor(p.count / 2) : p.count)}
                canMinus={p.count > 0}
                canPlus={p.count < 200}
                onStep={(d) => {
                  onChange(stepPlates(plates, unit, p.mass, d > 0 ? 1 : -1, sides));
                }}
              />
            ))}
            <Row
              title="Add plate size"
              chevron={false}
              onPress={() => {
                setAdding((a) => !a);
              }}
            />
          </Group>
          {adding ? (
            <AddValue
              label="Plate size"
              unit={unit}
              onAdd={(mass) => {
                if (!plates.some((p) => p.mass === mass && p.count > 0)) onChange([...plates.filter((p) => p.mass !== mass), { mass, count: 2 }]);
                setAdding(false);
              }}
            />
          ) : null}
        </View>
      ) : (
        <Labelled title="Smallest plate">
          <Segmented
            label="Smallest plate"
            options={choices.map((m) => ({ key: m, label: `${formatNumber(m)} ${unit}` }))}
            selected={smallest}
            onSelect={(m) => {
              onChange(fullPlateSet(plates, unit, m));
            }}
          />
        </Labelled>
      )}
    </>
  );
}
