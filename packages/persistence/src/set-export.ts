import { workoutCsvHeader, workoutCsvRows, type CsvSetSource } from '@fizz/domain';
import { noYield, type Slicer } from './backup/slice';
import { inHistorySql } from './sql';
import type { SqlExecutor } from './driver';
import type { Store } from './store';

/** Workouts read at a time: each page is one short turn of the store queue, so logging never waits on an export. */
const PAGE = 100;

export interface WorkoutCsv {
  text: string;
  sets: number;
  workouts: number;
  /** Workouts whose stored records couldn't be read; they're not in the file and the screen says so. */
  unreadable: number;
}

/** Where a page's imported sets came from (`import_rows`, append-only), by set ID. */
async function sourcesOf(q: SqlExecutor, sessionIds: readonly string[]): Promise<Map<string, CsvSetSource>> {
  const out = new Map<string, CsvSetSource>();
  if (sessionIds.length === 0) return out;
  const rows = await q.getAll<{ set_id: string; row_number: number; exercise_name: string; cells: string; start_local: string | null; file_name: string | null; header: string | null }>(
    `SELECT r.set_id, r.row_number, r.exercise_name, r.cells, r.start_local, json_extract(j.data, '$.fileName') AS file_name, json_extract(j.data, '$.header') AS header
     FROM import_rows r LEFT JOIN import_jobs j ON j.id = r.job_id
     WHERE r.session_id IN (${sessionIds.map(() => '?').join(', ')}) AND r.set_id IS NOT NULL`,
    sessionIds,
  );
  for (const r of rows) {
    const cells: unknown = JSON.parse(r.cells);
    out.set(r.set_id, { fileName: r.file_name ?? '', header: r.header ?? '', row: r.row_number, exerciseName: r.exercise_name, cells: Array.isArray(cells) ? cells.map(String) : [], startLocal: r.start_local });
  }
  return out;
}

/**
 * Every logged set in history as one CSV text, oldest workout first (build-22dec S5; `workout-csv.ts` in the domain
 * has the columns). Deleted, reverted and unfinished workouts aren't in it. Local: no network.
 */
export async function buildWorkoutCsv(store: Pick<Store, 'db' | 'repos'>, slice: Slicer = noYield): Promise<WorkoutCsv> {
  const { ids, gymNames } = await store.db.read(async (q) => ({
    ids: (await q.getAll<{ id: string }>(`SELECT id FROM sessions WHERE ${inHistorySql()} ORDER BY started_at_utc, id`)).map((r) => r.id),
    gymNames: new Map((await q.getAll<{ id: string; name: string | null }>("SELECT id, json_extract(data, '$.name') AS name FROM gyms")).map((r) => [r.id, r.name ?? ''])),
  }));
  const parts = [workoutCsvHeader()];
  let sets = 0;
  let workouts = 0;
  let unreadable = 0;
  for (let i = 0; i < ids.length; i += PAGE) {
    const page = ids.slice(i, i + PAGE);
    const got = await store.repos.sessions.getMany(page);
    const sources = await store.db.read((q) => sourcesOf(q, page));
    for (const id of page) {
      const w = got.get(id);
      // Deleted while the export ran: not in history any more.
      if (w === undefined) continue;
      if (w instanceof Error) {
        unreadable += 1;
        continue;
      }
      const r = workoutCsvRows(w, { gymNames, sources });
      if (r.sets > 0) {
        parts.push(r.text);
        sets += r.sets;
        workouts += 1;
      }
      await slice();
    }
  }
  return { text: parts.join(''), sets, workouts, unreadable };
}
