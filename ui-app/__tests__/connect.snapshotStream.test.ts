import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getBootSequence,
  resetBootSequenceForTest,
  subscribeBootSequence,
  type BootPhaseId,
  type BootPhaseSnapshot,
} from '@cknerv/ui';

// The columnar decoder is real wire-format work; what this file is about is
// the streaming, the phase bracket and the fallback, so the two decode
// symbols are the only thing swapped out.
const decode = vi.hoisted(() => ({
  decodeCellsColumnar: vi.fn(),
  cellsSnapshotFromColumnar: vi.fn(),
}));

vi.mock('@cknerv/cache', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@cknerv/cache')>()),
  ...decode,
}));

import { fetchCellsSnapshot, fetchChainSnapshot, SNAPSHOT_RAW_LENGTH_HEADER } from '../src/connect';
import { bootPresentation } from '../src/boot-presentation';

const BIN_URL = '/api/projections/cells/snapshot.bin';
const JSON_URL = '/api/projections/cells/snapshot';
const JSON_BODY = '{"revision":12,"snapshot":{"cells":"json"}}';

function streamed(
  chunks: readonly Uint8Array[],
  options: { status?: number; length?: number | null; encoding?: string; rawLength?: string } = {},
): Response {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
  const headers = new Headers();
  const declared = options.length === undefined
    ? chunks.reduce((total, chunk) => total + chunk.byteLength, 0)
    : options.length;
  if (declared !== null) headers.set('content-length', String(declared));
  if (options.encoding) headers.set('content-encoding', options.encoding);
  if (options.rawLength !== undefined) headers.set(SNAPSHOT_RAW_LENGTH_HEADER, options.rawLength);
  return new Response(body, { status: options.status ?? 200, headers });
}

function jsonStreamed(text: string, status = 200): Response {
  return streamed([new TextEncoder().encode(text)], { status });
}

function phase(id: BootPhaseId): BootPhaseSnapshot {
  const found = getBootSequence().phases.find((entry) => entry.id === id);
  if (!found) throw new Error(`no ${id} phase`);
  return found;
}

/** Every cells-attempt reading the one request store published, in order. */
function recordProgress(): Array<{ attempt: number; received: number; total: number | null }> {
  const trail: Array<{ attempt: number; received: number; total: number | null }> = [];
  subscribeBootSequence(() => {
    const snapshot = getBootSequence().requests?.filter((request) => request.kind === 'cells').at(-1);
    if (!snapshot) return;
    const last = trail[trail.length - 1];
    const entry = {
      attempt: snapshot.attempt,
      received: snapshot.receivedBytes,
      total: snapshot.totalBytes ?? null,
    };
    if (last && last.attempt === entry.attempt && last.received === entry.received && last.total === entry.total) return;
    trail.push(entry);
  });
  return trail;
}

let warn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  resetBootSequenceForTest();
  decode.decodeCellsColumnar.mockReset();
  decode.cellsSnapshotFromColumnar.mockReset();
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  warn.mockRestore();
});

describe('fetchCellsSnapshot streaming', () => {
  it('reports exact byte progress and brackets the decode', async () => {
    const chunks = [new Uint8Array(400), new Uint8Array(600), new Uint8Array(24)];
    vi.stubGlobal('fetch', vi.fn(async () => streamed(chunks)));
    decode.decodeCellsColumnar.mockReturnValue({ revision: 91 });
    decode.cellsSnapshotFromColumnar.mockReturnValue({ cells: 'columnar' });
    const trail = recordProgress();

    const result = await fetchCellsSnapshot();

    expect(result).toEqual({ revision: 91, snapshot: { cells: 'columnar' } });
    expect(trail.map((entry) => [entry.received, entry.total])).toEqual([
      [0, null], [0, 1024], [400, 1024], [1000, 1024], [1024, 1024],
    ]);
    expect(phase('snapshot').state).toBe('done');
    expect(phase('decode').state).toBe('done');
    expect(getBootSequence().requests).toMatchObject([
      { kind: 'cells', transport: 'cells-binary', attempt: 1, state: 'done' },
    ]);
    // The decoder saw every byte, exactly once.
    const decoded = decode.decodeCellsColumnar.mock.calls[0][0] as ArrayBuffer;
    expect(decoded.byteLength).toBe(1024);
  });

  it('stays indeterminate when the response carries no length', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => streamed([new Uint8Array(8)], { length: null })));
    decode.decodeCellsColumnar.mockReturnValue({ revision: 1 });
    decode.cellsSnapshotFromColumnar.mockReturnValue({ cells: [] });
    const trail = recordProgress();

    await fetchCellsSnapshot();

    expect(trail.every((entry) => entry.total === null)).toBe(true);
    expect(trail[trail.length - 1].received).toBe(8);
  });

  it('reports once when the environment has no streaming body', async () => {
    const bytes = new Uint8Array([7, 7, 7, 7]);
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      status: 200,
      body: null,
      headers: new Headers({ 'content-length': '4' }),
      arrayBuffer: async () => bytes.buffer,
    } as unknown as Response)));
    decode.decodeCellsColumnar.mockReturnValue({ revision: 4 });
    decode.cellsSnapshotFromColumnar.mockReturnValue({ cells: [] });
    const trail = recordProgress();

    await fetchCellsSnapshot();

    expect(trail.map((entry) => [entry.received, entry.total])).toEqual([
      [0, null], [0, 4], [4, 4],
    ]);
    expect(phase('snapshot').state).toBe('done');
  });

  it('falls back to JSON when the columnar route is not served', async () => {
    const fetchMock = vi.fn(async (url: string) => (
      url === BIN_URL ? new Response(null, { status: 404 }) : jsonStreamed(JSON_BODY)
    ));
    vi.stubGlobal('fetch', fetchMock);
    const trail = recordProgress();

    const result = await fetchCellsSnapshot();

    expect(result).toEqual({ revision: 12, snapshot: { cells: 'json' } });
    expect(fetchMock.mock.calls.map((call) => call[0])).toEqual([BIN_URL, JSON_URL]);
    // A 404 is a served answer, not a fault: same silence as before.
    expect(warn).not.toHaveBeenCalled();
    // The JSON route is the bigger download of the two, so it reports too.
    const bytes = new TextEncoder().encode(JSON_BODY).byteLength;
    expect(trail.at(-1)).toEqual({ attempt: 2, received: bytes, total: bytes });
    expect(getBootSequence().requests).toMatchObject([
      { kind: 'cells', transport: 'cells-binary', attempt: 1, state: 'failed' },
      { kind: 'cells', transport: 'cells-json', attempt: 2, state: 'done' },
    ]);
    expect(phase('snapshot').state).toBe('done');
    expect(phase('decode').state).toBe('done');
  });

  it('falls back to JSON when the columnar bytes do not decode', async () => {
    const fetchMock = vi.fn(async (url: string) => (
      url === BIN_URL
        ? streamed([new Uint8Array(64)])
        : jsonStreamed('{"revision":3,"snapshot":{"cells":"json"}}')
    ));
    vi.stubGlobal('fetch', fetchMock);
    decode.decodeCellsColumnar.mockImplementation(() => {
      throw new Error('unknown columnar version');
    });
    const result = await fetchCellsSnapshot();

    expect(result).toEqual({ revision: 3, snapshot: { cells: 'json' } });
    expect(warn).toHaveBeenCalledOnce();
    // Snapshot completed on the columnar bytes and stays completed; decode
    // died mid-phase there and is closed by the route that succeeded.
    expect(phase('snapshot').state).toBe('done');
    expect(phase('decode').state).toBe('done');
  });

  it('faults the download when both routes are dead', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (
      url === BIN_URL
        ? new Response(null, { status: 500 })
        : new Response(null, { status: 503 })
    )));

    await expect(fetchCellsSnapshot()).rejects.toThrow('cells snapshot: 503');
    expect(phase('snapshot').state).toBe('failed');
    expect(phase('snapshot').detail).toBe('cells snapshot: 503');
    expect(getBootSequence().complete).toBe(false);
  });

  it('faults the parse when the fallback body is not JSON', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (
      url === BIN_URL
        ? new Response(null, { status: 404 })
        : jsonStreamed('<!doctype html>')
    )));

    await expect(fetchCellsSnapshot()).rejects.toThrow();
    expect(phase('snapshot').state).toBe('done');
    expect(phase('decode').state).toBe('failed');
    expect(phase('decode').detail).toBeTruthy();
  });

  it('does not trust a content length expressed in encoded bytes', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => streamed(
      [new Uint8Array(12)],
      { length: 4, encoding: 'gzip' },
    )));
    decode.decodeCellsColumnar.mockReturnValue({ revision: 2 });
    decode.cellsSnapshotFromColumnar.mockReturnValue({ cells: [] });

    await fetchCellsSnapshot();

    expect(getBootSequence().requests?.at(-1)).toMatchObject({
      receivedBytes: 12,
      totalBytes: null,
      state: 'done',
    });
  });

  describe('a gzip download, measured in the unit the reader counts (report E, E-9)', () => {
    // Every browser asks for gzip, so the snapshot always arrived encoded and
    // its `Content-Length` (bytes sent) was rightly refused — and the boot
    // mark never drew itself. The route names the decoded length beside it.
    const chunks = () => [new Uint8Array(400), new Uint8Array(600), new Uint8Array(24)];
    const decodeAnything = () => {
      decode.decodeCellsColumnar.mockReturnValue({ revision: 3 });
      decode.cellsSnapshotFromColumnar.mockReturnValue({ cells: [] });
    };

    it('draws it as a fraction of its decoded length, never of the bytes sent', async () => {
      vi.stubGlobal('fetch', vi.fn(async () => streamed(chunks(), {
        length: 300, encoding: 'gzip', rawLength: '1024',
      })));
      decodeAnything();
      const trail = recordProgress();
      const meshes: Array<{ progress: number | null; indeterminate: boolean }> = [];
      // From the response head on (before it, no response has said anything).
      const stop = subscribeBootSequence(() => {
        const sequence = getBootSequence();
        if (sequence.requests?.filter((request) => request.kind === 'cells').at(-1)?.state !== 'reading') return;
        const { cells } = bootPresentation(sequence, 0);
        const last = meshes.at(-1);
        if (last && last.progress === cells.progress && last.indeterminate === cells.indeterminate) return;
        meshes.push({ progress: cells.progress, indeterminate: cells.indeterminate });
      });

      await fetchCellsSnapshot();
      stop();

      expect(trail.map((entry) => [entry.received, entry.total])).toEqual([
        [0, null], [0, 1024], [400, 1024], [1000, 1024], [1024, 1024],
      ]);
      // The mark the shell paints: determinate, and moving.
      expect(meshes.every((mesh) => !mesh.indeterminate)).toBe(true);
      expect(meshes.map((mesh) => mesh.progress)).toEqual([0, 400 / 1024, 1000 / 1024, 1]);
      expect(getBootSequence().requests?.at(-1)).toMatchObject({ totalBytes: 1024, state: 'done' });
    });

    it.each([
      ['a proxy dropped the header', undefined],
      ['the header is not a count', 'many'],
      ['the header is zero', '0'],
      ['the header is negative', '-1024'],
    ])('stays indeterminate when %s — never the encoded length in its place', async (_why, rawLength) => {
      vi.stubGlobal('fetch', vi.fn(async () => streamed(chunks(), {
        length: 300, encoding: 'gzip', ...(rawLength === undefined ? {} : { rawLength }),
      })));
      decodeAnything();
      const trail = recordProgress();

      await fetchCellsSnapshot();

      expect(trail.every((entry) => entry.total === null)).toBe(true);
      expect(getBootSequence().requests?.at(-1)).toMatchObject({ receivedBytes: 1024, totalBytes: null });
    });

    it('drops a decoded length the completed body did not bear out', async () => {
      // A proxy that rewrote the body under the header: the fraction drawn on
      // the way was capped at whole, and the record keeps no false total.
      vi.stubGlobal('fetch', vi.fn(async () => streamed(chunks(), {
        length: 300, encoding: 'gzip', rawLength: '900',
      })));
      decodeAnything();

      await fetchCellsSnapshot();

      expect(getBootSequence().requests?.at(-1)).toMatchObject({ receivedBytes: 1024, totalBytes: null, state: 'done' });
    });

    it('reads Content-Length, not the decoded-length header, for an identity response', async () => {
      vi.stubGlobal('fetch', vi.fn(async () => streamed(chunks(), { rawLength: '9999' })));
      decodeAnything();
      const trail = recordProgress();

      await fetchCellsSnapshot();

      expect(trail.map((entry) => entry.total)).toContain(1024);
      expect(trail.map((entry) => entry.total)).not.toContain(9999);
    });
  });

  it('invalidates a declared length that does not match the completed body', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => streamed(
      [new Uint8Array(12)],
      { length: 20 },
    )));
    decode.decodeCellsColumnar.mockReturnValue({ revision: 2 });
    decode.cellsSnapshotFromColumnar.mockReturnValue({ cells: [] });

    await fetchCellsSnapshot();

    expect(getBootSequence().requests?.at(-1)?.totalBytes).toBeNull();
  });
});

describe('fetchChainSnapshot observation', () => {
  it('observes chain response and body independently from Cells', async () => {
    const body = '{"revision":4,"chain":{"tip":9}}';
    vi.stubGlobal('fetch', vi.fn(async () => jsonStreamed(body)));

    await expect(fetchChainSnapshot({ now: () => 42 })).resolves.toEqual({
      revision: 4,
      chain: { tip: 9 },
    });
    expect(getBootSequence().requests).toMatchObject([
      {
        kind: 'chain',
        transport: 'chain-json',
        attempt: 1,
        state: 'done',
        lastActivityAtMs: 42,
      },
    ]);
  });
});
