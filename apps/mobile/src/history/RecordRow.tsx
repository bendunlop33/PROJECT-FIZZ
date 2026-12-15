import { useState } from 'react';

import type { FeedItem } from '@fizz/domain';

import { Group, Row } from '../ui';

/**
 * (progress-visuals-7dec §7) A feed `record` card: a workout's `New best`s, from the existing tracked-lift PR
 * detector (`newBestClaims`) only. One claim opens that lift's Progress directly; several collapse into "N
 * records" that expands in place to list each one (48 pt rows, no truncation).
 */
export function RecordRow({ item, onOpen }: { item: Extract<FeedItem, { kind: 'record' }>; onOpen: (exerciseId: string) => void }) {
  const [open, setOpen] = useState(false);
  const single = item.records.length === 1 ? item.records[0] : undefined;
  if (single !== undefined) {
    return (
      <Row
        icon="trophy"
        title={single.name}
        subtitle={single.text}
        onPress={() => {
          onOpen(single.exerciseId);
        }}
      />
    );
  }
  return (
    <>
      <Row
        icon="trophy"
        title={item.title}
        subtitle={item.value}
        onPress={() => {
          setOpen((o) => !o);
        }}
      />
      {open ? (
        <Group>
          {item.records.map((r) => (
            <Row
              key={r.exerciseId}
              title={r.name}
              subtitle={r.text}
              onPress={() => {
                onOpen(r.exerciseId);
              }}
            />
          ))}
        </Group>
      ) : null}
    </>
  );
}
