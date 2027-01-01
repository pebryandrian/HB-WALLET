import type { SupabaseClientOfAction } from "./fake-supabase-types";

export type Row = Record<string, unknown>;

export interface FakeDbOptions {
  errors?: Array<{ table: string; op: "insert" | "update" | "delete"; code: string; message?: string }>;
  /** Simulate a database before migration 0006 (no transactions.description column). */
  missingDescriptionColumn?: boolean;
  /** Simulate a database before migration 0017 (no transactions.receipt_path column). */
  missingReceiptPathColumn?: boolean;
  /** Simulate a database before migration 0014 (no categories.bucket column). */
  missingBucketColumn?: boolean;
  /** Simulate a database before migration 0015 (no assets table). */
  missingAssetsTable?: boolean;
  /**
   * Handler RPC palsu per nama fungsi. Fungsi yang tidak terdaftar atau tidak
   * disediakan akan gagal seperti PostgREST saat migrasinya belum diterapkan.
   */
  rpc?: Record<
    string,
    (args: Record<string, unknown>, tables: Record<string, Row[]>) => { data?: unknown; error?: { code?: string; message?: string } | null }
  >;
}

const MISSING_DESCRIPTION_ERROR = {
  code: "42703",
  message: 'column transactions.description does not exist',
};

const MISSING_RECEIPT_PATH_ERROR = {
  code: "42703",
  message: 'column transactions.receipt_path does not exist',
};

const MISSING_BUCKET_ERROR = {
  code: "42703",
  message: 'column "bucket" does not exist',
};

type Filter = (row: Row) => boolean;

interface QueryState {
  table: string;
  op: "select" | "insert" | "update" | "delete";
  payload: Row | null;
  filters: Filter[];
  selectCols: string | null;
  countMode: boolean;
  head: boolean;
  limitCount: number | null;
}

/**
 * Minimal in-memory stand-in for the supabase-js query builder, covering the
 * chain shapes used by the server actions under test.
 */
export function createFakeSupabase(initial: Record<string, Row[]> = {}, options: FakeDbOptions = {}) {
  const tables: Record<string, Row[]> = {};
  for (const [key, rows] of Object.entries(initial)) {
    tables[key] = rows.map((r) => ({ ...r }));
  }
  const errors = [...(options.errors ?? [])];
  const missingDescriptionColumn = Boolean(options.missingDescriptionColumn);
  const missingReceiptPathColumn = Boolean(options.missingReceiptPathColumn);
  const missingBucketColumn = Boolean(options.missingBucketColumn);
  const missingAssetsTable = Boolean(options.missingAssetsTable);
  const rpcHandlers = options.rpc ?? {};
  const storageObjects = new Map<
    string,
    { bucket: string; path: string; contentType: string | null; body: unknown }
  >();
  let idCounter = 0;

  function table(name: string) {
    if (!tables[name]) tables[name] = [];
    return tables[name];
  }

  function consumeError(name: string, op: "insert" | "update" | "delete") {
    const idx = errors.findIndex((e) => e.table === name && e.op === op);
    if (idx === -1) return null;
    const [err] = errors.splice(idx, 1);
    return { code: err.code, message: err.message ?? "db error" };
  }

  function matches(row: Row, state: QueryState) {
    return state.filters.every((f) => f(row));
  }

  function execute(state: QueryState): { data: unknown; error: { code?: string; message?: string } | null; count: number | null } {
    const name = state.table;
    const rows = table(name);

    if (
      missingDescriptionColumn &&
      name === "transactions" &&
      ((state.op === "select" && state.selectCols?.includes("description")) ||
        ((state.op === "insert" || state.op === "update") && state.payload !== null && "description" in state.payload))
    ) {
      return { data: null, error: MISSING_DESCRIPTION_ERROR, count: null };
    }

    if (missingAssetsTable && name === "assets") {
      return {
        data: null,
        error: { code: "42P01", message: 'relation "public.assets" does not exist' },
        count: null,
      };
    }

    if (
      missingReceiptPathColumn &&
      name === "transactions" &&
      ((state.op === "select" &&
        state.selectCols
          ?.split(",")
          .map((c) => c.trim())
          .includes("receipt_path")) ||
        ((state.op === "insert" || state.op === "update") &&
          state.payload !== null &&
          "receipt_path" in state.payload))
    ) {
      return { data: null, error: MISSING_RECEIPT_PATH_ERROR, count: null };
    }

    if (
      missingBucketColumn &&
      name === "categories" &&
      ((state.op === "select" && state.selectCols?.split(",").map((c) => c.trim()).includes("bucket")) ||
        ((state.op === "insert" || state.op === "update") && state.payload !== null && "bucket" in state.payload))
    ) {
      return { data: null, error: MISSING_BUCKET_ERROR, count: null };
    }

    if (state.op === "insert") {
      const err = consumeError(name, "insert");
      if (err) return { data: null, error: err, count: null };
      const payloads = Array.isArray(state.payload) ? (state.payload as unknown as Row[]) : [state.payload ?? {}];
      const insertedRows: Row[] = [];
      for (const rawPayload of payloads) {
        const row: Row = {
          id: `00000000-0000-4000-8000-${String(++idCounter).padStart(12, "0")}`,
          ...rawPayload,
        };
        // Enforce the (recurring_id, date) unique index shape for tests.
        if (name === "transactions" && row.recurring_id) {
          const dup = rows.some((r) => r.recurring_id === row.recurring_id && r.date === row.date);
          if (dup) return { data: null, error: { code: "23505", message: "duplicate key" }, count: null };
        }
        // Enforce the UNIQUE(client_id) constraint on transactions.
        if (name === "transactions" && row.client_id) {
          const dup = rows.some((r) => r.client_id === row.client_id);
          if (dup) return { data: null, error: { code: "23505", message: "duplicate key value violates unique constraint" }, count: null };
        }
        // Enforce the composite PRIMARY KEY (budget_owner_id, member_id) on budget_members.
        if (name === "budget_members") {
          const dup = rows.some(
            (r) => r.budget_owner_id === row.budget_owner_id && r.member_id === row.member_id,
          );
          if (dup) return { data: null, error: { code: "23505", message: "duplicate key value violates unique constraint" }, count: null };
        }
        rows.push(row);
        insertedRows.push(row);
      }
      return {
        data: state.selectCols ? (state.head ? null : insertedRows.map((r) => pick(r, state.selectCols!))) : null,
        error: null,
        count: null,
      };
    }

    const target = rows.filter((row) => matches(row, state));

    if (state.op === "update") {
      const err = consumeError(name, "update");
      if (err) return { data: null, error: err, count: null };
      // Mirror Postgres CHECK constraints relevant to the tests.
      const checkError = validateRow(name, { ...state.payload });
      if (checkError) return { data: null, error: checkError, count: null };
      for (const row of target) Object.assign(row, state.payload);
      const selected = state.selectCols ? target.map((r) => pick(r, state.selectCols!)) : target;
      return { data: selected, error: null, count: target.length };
    }

    if (state.op === "delete") {
      const err = consumeError(name, "delete");
      if (err) return { data: null, error: err, count: null };
      const selected = state.selectCols ? target.map((r) => pick(r, state.selectCols!)) : target;
      tables[name] = rows.filter((row) => !target.includes(row));
      return { data: selected, error: null, count: target.length };
    }

    // select
    const limited = state.limitCount !== null ? target.slice(0, state.limitCount) : target;
    if (state.countMode) {
      return { data: null, error: null, count: target.length };
    }
    const data = state.selectCols ? limited.map((r) => pick(r, state.selectCols!)) : limited.map((r) => ({ ...r }));
    return { data, error: null, count: null };
  }

  function builder(initialState: QueryState): unknown {
    const state: QueryState = { ...initialState, filters: [] };
    const chain: Record<string, unknown> = {};

    chain.eq = (col: string, val: unknown) => {
      state.filters.push((r) => r[col] === val);
      return chain;
    };
    chain.is = (col: string, val: unknown) => {
      state.filters.push((r) => (r[col] ?? null) === val);
      return chain;
    };
    chain.not = (col: string, operator: string, val: unknown) => {
      if (operator === "is" && val === null) {
        state.filters.push((r) => (r[col] ?? null) !== null);
      }
      return chain;
    };
    chain.in = (col: string, vals: unknown[]) => {
      state.filters.push((r) => vals.includes(r[col]));
      return chain;
    };
    chain.gte = (col: string, val: unknown) => {
      state.filters.push((r) => String(r[col]) >= String(val));
      return chain;
    };
    chain.lte = (col: string, val: unknown) => {
      state.filters.push((r) => String(r[col]) <= String(val));
      return chain;
    };
    chain.or = (expr: string) => {
      const parts = expr.split(",").map((p) => p.trim());
      const predicates = parts.map((part) => {
        const match = /^([a-z_]+)\.eq\.(.+)$/.exec(part);
        return match ? { col: match[1], val: match[2] } : null;
      });
      state.filters.push((r) => predicates.some((p) => p !== null && r[p.col] === p.val));
      return chain;
    };
    chain.order = () => chain;
    chain.limit = (n: number) => {
      state.limitCount = n;
      return chain;
    };
    chain.select = (cols?: string, opts?: { count?: string; head?: boolean }) => {
      if (cols) state.selectCols = cols;
      if (opts?.count) state.countMode = true;
      if (opts?.head) state.head = true;
      return chain;
    };
    chain.single = () => {
      const result = execute(state);
      if (result.error) return Promise.resolve({ data: null, error: result.error });
      const arr = Array.isArray(result.data) ? result.data : result.data ? [result.data] : [];
      if (arr.length !== 1) {
        return Promise.resolve({ data: null, error: { code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned" } });
      }
      return Promise.resolve({ data: arr[0], error: null });
    };
    chain.maybeSingle = () => {
      const result = execute(state);
      if (result.error) return Promise.resolve({ data: null, error: result.error });
      const arr = Array.isArray(result.data) ? result.data : result.data ? [result.data] : [];
      return Promise.resolve({ data: arr[0] ?? null, error: null });
    };
    chain.then = (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) => {
      try {
        return Promise.resolve(execute(state)).then(resolve, reject);
      } catch (e) {
        return reject ? reject(e) : Promise.reject(e);
      }
    };
    return chain;
  }

  const supabase = {
    from(name: string) {
      return {
        select(cols?: string, opts?: { count?: string; head?: boolean }) {
          return builder({ table: name, op: "select", payload: null, filters: [], selectCols: cols ?? null, countMode: Boolean(opts?.count), head: Boolean(opts?.head), limitCount: null });
        },
        insert(payload: Row | Row[]) {
          return builder({ table: name, op: "insert", payload: payload as Row, filters: [], selectCols: null, countMode: false, head: false, limitCount: null });
        },
        update(payload: Row) {
          return builder({ table: name, op: "update", payload, filters: [], selectCols: null, countMode: false, head: false, limitCount: null });
        },
        delete() {
          return builder({ table: name, op: "delete", payload: null, filters: [], selectCols: null, countMode: false, head: false, limitCount: null });
        },
      };
    },
    rpc(name: string, args: Record<string, unknown> = {}) {
      const handler = rpcHandlers[name];
      const result = handler
        ? handler(args, tables)
        : { data: null, error: { code: "PGRST202", message: `Could not find the function public.${name} in the schema cache` } };
      return Promise.resolve({ data: result.data ?? null, error: result.error ?? null });
    },
    storage: {
      from(bucket: string) {
        return {
          async upload(
            path: string,
            fileBody: unknown,
            uploadOptions?: { contentType?: string; upsert?: boolean },
          ) {
            const key = `${bucket}/${path}`;
            if (!uploadOptions?.upsert && storageObjects.has(key)) {
              return { data: null, error: { message: "The resource already exists" } };
            }
            storageObjects.set(key, {
              bucket,
              path,
              contentType: uploadOptions?.contentType ?? null,
              body: fileBody,
            });
            return { data: { path, id: key, fullPath: key }, error: null };
          },
          async remove(paths: string[]) {
            for (const path of paths) storageObjects.delete(`${bucket}/${path}`);
            return {
              data: paths.map((path) => ({ name: path, id: `${bucket}/${path}` })),
              error: null,
            };
          },
          async createSignedUrl(path: string, expiresIn: number) {
            const key = `${bucket}/${path}`;
            if (!storageObjects.has(key)) {
              return { data: null, error: { message: "Object not found" } };
            }
            return {
              data: { signedUrl: `https://storage.test/${bucket}/${path}?expires=${expiresIn}` },
              error: null,
            };
          },
        };
      },
    },
  };

  return { supabase: supabase as unknown as SupabaseClientOfAction, tables, storage: storageObjects };
}

function pick(row: Row, cols: string): Row {
  if (cols.trim() === "*") return { ...row };
  const names = cols.split(",").map((c) => c.trim()).filter(Boolean);
  const out: Row = {};
  for (const n of names) out[n] = row[n] ?? null;
  return out;
}

function validateRow(tableName: string, payload: Row): { code: string; message: string } | null {
  if (tableName === "transactions") {
    if (payload.amount !== undefined && (typeof payload.amount !== "number" || payload.amount <= 0)) {
      return { code: "23514", message: "amount must be > 0" };
    }
    if (payload.description !== undefined && (typeof payload.description !== "string" || payload.description.length < 1 || payload.description.length > 200)) {
      return { code: "23514", message: "description length" };
    }
  }
  return null;
}
