import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  connectEntityStream,
  emptyChainEntityCache,
} from '../src/entityStream';
import {
  connectCellsStream,
  connectSemanticsStream,
} from '../src/projectionStream';
import { emptyCellsCache, type CellGalaxyCache } from '../src/cellsReducer';
import { emptySemanticsCache } from '../src/semanticsReducer';
import type {
  Cell,
  CellSemanticRecord,
  ChainCensus,
  EnrichmentSourceStatus,
} from '@cknerv/types';
import type { StreamHealth } from '../src/streamHealth';

class MockWebSocket {
  static instances: MockWebSocket[] = [];

  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;

  constructor(readonly url: string) {
    MockWebSocket.instances.push(this);
  }

  open(): void {
    this.onopen?.({} as Event);
  }

  binaryType = 'blob';

  message(payload: unknown): void {
    this.onmessage?.({ data: JSON.stringify(payload) } as MessageEvent);
  }

  /** Verbatim text frame — the only way to model a server that emitted a
   *  truncated or non-object payload. */
  rawMessage(text: string): void {
    this.onmessage?.({ data: text } as MessageEvent);
  }

  binaryMessage(buffer: ArrayBuffer): void {
    this.onmessage?.({ data: buffer } as MessageEvent);
  }

  closeCalls = 0;

  close(): void {
    this.closeCalls += 1;
    this.onclose?.({} as CloseEvent);
  }
}

afterEach(() => {
  MockWebSocket.instances = [];
  vi.unstubAllGlobals();
});

function cell(id: number): Cell {
  return {
    id,
    born_at_ms: 1000 + id,
    death_at_ms: null,
    birth_block: 1,
    tag: null,
    pos_seed: [id, 0, 0],
    out_point: { tx_hash: `0x${id}`, index: 0 },
    capacity: 100,
    data_hex: '0x',
    data_bytes: 0,
    content_hash: `0x${'00'.repeat(32)}`,
    lock_shape_seed: [1, 2],
    type_shape_seed: null,
    data_shape_seed: [3, 4],
  };
}

describe('stream connector health frames', () => {
  it('treats an entity heartbeat as freshness without reducing cache data', () => {
    vi.stubGlobal('WebSocket', MockWebSocket);
    const changes = vi.fn();
    const health: StreamHealth[] = [];
    const handle = connectEntityStream(
      'ws://localhost/api/entities/chain/stream',
      emptyChainEntityCache(),
      changes,
      {
        now: () => 4_200,
        onHealth: (next) => health.push(next),
      },
    );
    const socket = MockWebSocket.instances[0];

    socket.open();
    expect(health.at(-1)?.phase).toBe('connecting');
    socket.message({ kind: 'heartbeat', revision: 0 });

    expect(health.at(-1)).toMatchObject({
      phase: 'live',
      lastMessageAtMs: 4_200,
    });
    expect(changes).not.toHaveBeenCalled();
    handle.disconnect();
  });

  it('treats a projection heartbeat as freshness without fabricating a delta', () => {
    vi.stubGlobal('WebSocket', MockWebSocket);
    const changes = vi.fn();
    const health: StreamHealth[] = [];
    const handle = connectCellsStream(
      'ws://localhost/api/projections/cells/stream',
      emptyCellsCache(),
      changes,
      {
        now: () => 8_400,
        onHealth: (next) => health.push(next),
      },
    );
    const socket = MockWebSocket.instances[0];

    socket.open();
    socket.message({ kind: 'heartbeat', revision: 0 });

    expect(health.at(-1)).toMatchObject({
      phase: 'live',
      lastMessageAtMs: 8_400,
    });
    expect(changes).not.toHaveBeenCalled();
    handle.disconnect();
  });

  it('coalesces live projection frames at one render boundary', () => {
    vi.stubGlobal('WebSocket', MockWebSocket);
    const scheduled: { flush?: FrameRequestCallback } = {};
    const requestFrame = vi.fn((callback: FrameRequestCallback) => {
      scheduled.flush = callback;
      return 7;
    });
    const cancelFrame = vi.fn();
    vi.stubGlobal('requestAnimationFrame', requestFrame);
    vi.stubGlobal('cancelAnimationFrame', cancelFrame);
    const changes = vi.fn();
    const handle = connectCellsStream(
      'ws://localhost/api/projections/cells/stream',
      emptyCellsCache(),
      changes,
    );
    const socket = MockWebSocket.instances[0];

    socket.message({
      kind: 'delta',
      revision: 1,
      deltas: [{ revision: 1, delta: { type: 'birth', cell: cell(1) } }],
    });
    socket.message({
      kind: 'delta',
      revision: 2,
      deltas: [{ revision: 2, delta: { type: 'birth', cell: cell(2) } }],
    });
    socket.message({
      kind: 'delta',
      revision: 3,
      deltas: [{ revision: 3, delta: { type: 'pulse', at_ms: 3000 } }],
    });

    expect(requestFrame).toHaveBeenCalledTimes(1);
    expect(changes).not.toHaveBeenCalled();
    expect(scheduled.flush).toBeDefined();
    if (!scheduled.flush) throw new Error('projection delta flush was not scheduled');
    scheduled.flush(16);

    expect(changes).toHaveBeenCalledTimes(1);
    expect(changes.mock.calls[0][0]).toMatchObject({
      revision: 3,
      lastPulseAtMs: 3000,
    });
    expect(changes.mock.calls[0][0].cells.size).toBe(2);
    expect(cancelFrame).toHaveBeenCalledWith(7);
    handle.disconnect();
  });

  it('a resync snapshot reuses retained Cell identities for unchanged records', () => {
    vi.stubGlobal('WebSocket', MockWebSocket);
    const scheduled: { flush?: FrameRequestCallback } = {};
    vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => {
      scheduled.flush = callback;
      return 3;
    }));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    const states: CellGalaxyCache[] = [];
    const handle = connectCellsStream(
      'ws://localhost/api/projections/cells/stream',
      emptyCellsCache(),
      (next) => states.push(next),
    );
    const socket = MockWebSocket.instances[0];

    socket.message({
      kind: 'delta',
      revision: 2,
      deltas: [
        { revision: 1, delta: { type: 'birth', cell: cell(1) } },
        { revision: 2, delta: { type: 'birth', cell: cell(2) } },
      ],
    });
    if (!scheduled.flush) throw new Error('delta flush was not scheduled');
    scheduled.flush(16);

    const live = states.at(-1);
    if (!live) throw new Error('no live cache published');
    const retained = live.cells.get(1);

    // Post-lag resync: the authoritative snapshot re-delivers cell 1
    // byte-identically and cell 2 with a real content change.
    socket.message({
      kind: 'snapshot',
      revision: 9,
      snapshot: {
        cells: [cell(1), { ...cell(2), capacity: 999 }],
        last_pulse_at_ms: 0,
      },
    });

    const resynced = states.at(-1);
    if (!resynced) throw new Error('no resynced cache published');
    expect(resynced.revision).toBe(9);
    expect(resynced.cells.get(1)).toBe(retained);
    expect(resynced.cells.get(2)).not.toBe(live.cells.get(2));
    expect(resynced.cells.get(2)?.capacity).toBe(999);
    expect(resynced.cellChanges.reset).toBe(true);
    handle.disconnect();
  });
});

describe('entity stream delta batching', () => {
  it('coalesces live entity frames at one render boundary and skips no-op frames', () => {
    vi.stubGlobal('WebSocket', MockWebSocket);
    const scheduled: { flush?: FrameRequestCallback } = {};
    const requestFrame = vi.fn((callback: FrameRequestCallback) => {
      scheduled.flush = callback;
      return 11;
    });
    vi.stubGlobal('requestAnimationFrame', requestFrame);
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    const changes = vi.fn();
    const initial = emptyChainEntityCache();
    initial.chainNodes = [
      { id: 'ckb:local', label: 'ckb-local', is_miner: false, version: '0.116.1', connections: 8 },
    ];
    const handle = connectEntityStream(
      'ws://localhost/api/entities/chain/stream',
      initial,
      changes,
    );
    const socket = MockWebSocket.instances[0];

    socket.message({
      kind: 'delta',
      revision: 1,
      mutations: [
        { revision: 1, mutation: { type: 'block_mined', number: 1, hash: '0xb1', tx_count: 0, at: 1000 } },
      ],
    });
    socket.message({
      kind: 'delta',
      revision: 2,
      mutations: [
        { revision: 2, mutation: { type: 'tx_landed', tx_hash: '0xt1', block: 1 } },
      ],
    });

    expect(requestFrame).toHaveBeenCalledTimes(1);
    expect(changes).not.toHaveBeenCalled();
    if (!scheduled.flush) throw new Error('entity delta flush was not scheduled');
    scheduled.flush(16);

    expect(changes).toHaveBeenCalledTimes(1);
    expect(changes.mock.calls[0][0]).toMatchObject({ revision: 2 });
    expect(changes.mock.calls[0][0].chain.tip).toBe(1);

    // An unchanged node-info poll re-broadcast advances only the revision
    // cursor; it must not reach React at all.
    scheduled.flush = undefined;
    socket.message({
      kind: 'delta',
      revision: 3,
      mutations: [
        { revision: 3, mutation: { type: 'chain_node_info_updated', id: 'ckb:local', version: '0.116.1', connections: 8 } },
      ],
    });
    const noopFlush = (scheduled as { flush?: FrameRequestCallback }).flush;
    if (!noopFlush) throw new Error('no-op delta flush was not scheduled');
    noopFlush(32);
    expect(changes).toHaveBeenCalledTimes(1);
    handle.disconnect();
  });
});

describe('close-handshake deadlock hardening', () => {
  /** A server under replay load may NEVER complete the close handshake:
   * close() here fires no events at all, like the live deadlock. */
  class SilentCloseWebSocket {
    static instances: SilentCloseWebSocket[] = [];
    onopen: ((event: Event) => void) | null = null;
    onmessage: ((event: MessageEvent) => void) | null = null;
    onclose: ((event: CloseEvent) => void) | null = null;
    onerror: ((event: Event) => void) | null = null;
    closeCalls = 0;

    constructor(readonly url: string) {
      SilentCloseWebSocket.instances.push(this);
    }

    open(): void {
      this.onopen?.({} as Event);
    }

    message(payload: unknown): void {
      this.onmessage?.({ data: JSON.stringify(payload) } as MessageEvent);
    }

    close(): void {
      this.closeCalls += 1;
    }
  }

  afterEach(() => {
    SilentCloseWebSocket.instances = [];
    vi.useRealTimers();
  });

  it('reconnects after a projection lagged frame even if onclose never fires', () => {
    vi.useFakeTimers();
    vi.stubGlobal('WebSocket', SilentCloseWebSocket);
    const handle = connectCellsStream(
      'ws://localhost/api/projections/cells/stream',
      emptyCellsCache(),
      () => {},
      {},
    );
    const first = SilentCloseWebSocket.instances[0];
    first.open();
    first.message({ kind: 'lagged', skipped: 3 });

    expect(first.closeCalls).toBeGreaterThan(0);
    // No close event ever arrives; the retry must be self-scheduled.
    vi.advanceTimersByTime(2100);
    expect(SilentCloseWebSocket.instances).toHaveLength(2);
    // The resync attempt starts from revision 0.
    expect(SilentCloseWebSocket.instances[1].url).toContain('since=0');
    // Late events from the detached first socket must be inert (no double
    // scheduling, no third socket).
    first.onclose?.({} as CloseEvent);
    vi.advanceTimersByTime(2100);
    expect(SilentCloseWebSocket.instances).toHaveLength(2);
    handle.disconnect();
  });

  it('reconnects after an entity lagged frame even if onclose never fires', () => {
    vi.useFakeTimers();
    vi.stubGlobal('WebSocket', SilentCloseWebSocket);
    const handle = connectEntityStream(
      'ws://localhost/api/entities/chain/stream',
      emptyChainEntityCache(),
      () => {},
      {},
    );
    const first = SilentCloseWebSocket.instances[0];
    first.open();
    first.message({ kind: 'lagged', skipped: 1 });

    vi.advanceTimersByTime(2100);
    expect(SilentCloseWebSocket.instances).toHaveLength(2);
    expect(SilentCloseWebSocket.instances[1].url).toContain('since=0');
    handle.disconnect();
  });

  it('stale watchdog forces the retry cycle without a close event', () => {
    vi.useFakeTimers();
    vi.stubGlobal('WebSocket', SilentCloseWebSocket);
    const handle = connectCellsStream(
      'ws://localhost/api/projections/cells/stream',
      emptyCellsCache(),
      () => {},
      { staleAfterMs: 5_000 },
    );
    const first = SilentCloseWebSocket.instances[0];
    first.open();
    // Total silence: the watchdog fires at 5s and must self-schedule the
    // retry even though close() completes nothing.
    vi.advanceTimersByTime(5_100);
    expect(first.closeCalls).toBeGreaterThan(0);
    vi.advanceTimersByTime(2_100);
    expect(SilentCloseWebSocket.instances.length).toBeGreaterThanOrEqual(2);
    handle.disconnect();
  });
});

describe('unusable text frames', () => {
  /** A text frame that will not parse used to be swallowed in silence: the
   *  cache then sat behind the server's revision for the rest of the
   *  session, because nothing but a `lagged` frame re-syncs it and the
   *  server has no reason to send one. Both streams now drop the socket the
   *  way the binary path does, and the reconnect asks again from the last
   *  revision that actually applied. */
  afterEach(() => {
    vi.useRealTimers();
  });

  it('a projection stream drops the socket and resyncs from the applied revision', () => {
    vi.useFakeTimers();
    vi.stubGlobal('WebSocket', MockWebSocket);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const states: CellGalaxyCache[] = [];
    const handle = connectCellsStream(
      'ws://localhost/api/projections/cells/stream',
      emptyCellsCache(),
      (next) => states.push(next),
    );
    const first = MockWebSocket.instances[0];
    first.open();
    first.message({
      kind: 'delta',
      revision: 1,
      deltas: [{ revision: 1, delta: { type: 'birth', cell: cell(1) } }],
    });
    first.rawMessage('{"kind":"delta","revision":2,"deltas":[');

    expect(warn).toHaveBeenCalled();
    expect(first.closeCalls).toBeGreaterThan(0);
    // Frames that arrived before the unusable one still commit.
    expect(states.at(-1)?.cells.size).toBe(1);

    vi.advanceTimersByTime(2100);
    expect(MockWebSocket.instances).toHaveLength(2);
    expect(MockWebSocket.instances[1].url).toContain('since=1');

    const second = MockWebSocket.instances[1];
    second.open();
    second.message({
      kind: 'snapshot',
      revision: 7,
      snapshot: { cells: [cell(1), cell(2)], last_pulse_at_ms: 0 },
    });
    expect(states.at(-1)?.revision).toBe(7);
    expect(states.at(-1)?.cells.size).toBe(2);

    handle.disconnect();
    warn.mockRestore();
  });

  it('an entity stream drops the socket and resyncs from the applied revision', () => {
    vi.useFakeTimers();
    vi.stubGlobal('WebSocket', MockWebSocket);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const changes = vi.fn();
    const handle = connectEntityStream(
      'ws://localhost/api/entities/chain/stream',
      emptyChainEntityCache(),
      changes,
    );
    const first = MockWebSocket.instances[0];
    first.open();
    first.message({
      kind: 'delta',
      revision: 4,
      mutations: [{
        revision: 4,
        mutation: { type: 'block_mined', number: 9, hash: '0xb9', tx_count: 0, at: 1000 },
      }],
    });
    first.rawMessage('{"kind":"heartbeat"');

    expect(warn).toHaveBeenCalled();
    expect(first.closeCalls).toBeGreaterThan(0);
    expect(changes.mock.calls.at(-1)?.[0].chain.tip).toBe(9);

    vi.advanceTimersByTime(2100);
    expect(MockWebSocket.instances).toHaveLength(2);
    expect(MockWebSocket.instances[1].url).toContain('since=4');

    const second = MockWebSocket.instances[1];
    second.open();
    second.message({
      kind: 'snapshot',
      revision: 11,
      entities: { chain: { tip: 11, blocks: [], transactions: [] }, chain_nodes: [], peers: [] },
    });
    expect(changes.mock.calls.at(-1)?.[0].revision).toBe(11);

    handle.disconnect();
    warn.mockRestore();
  });

  it('a text frame that parses to a non-object is unusable too', () => {
    vi.useFakeTimers();
    vi.stubGlobal('WebSocket', MockWebSocket);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const handle = connectCellsStream(
      'ws://localhost/api/projections/cells/stream',
      emptyCellsCache(),
      () => {},
    );
    const first = MockWebSocket.instances[0];
    first.open();
    // Valid JSON, no frame in it. An OBJECT with an unknown `kind` stays a
    // forward-compatible no-op — that case must NOT drop the socket.
    first.rawMessage('"lagged"');
    expect(first.closeCalls).toBeGreaterThan(0);
    vi.advanceTimersByTime(2100);
    expect(MockWebSocket.instances).toHaveLength(2);

    MockWebSocket.instances[1].open();
    MockWebSocket.instances[1].message({ kind: 'from_the_future', revision: 3 });
    expect(MockWebSocket.instances[1].closeCalls).toBe(0);
    vi.advanceTimersByTime(2100);
    expect(MockWebSocket.instances).toHaveLength(2);

    expect(warn).toHaveBeenCalledTimes(1);
    handle.disconnect();
    warn.mockRestore();
  });
});

describe('binary resync frames', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  /** The very bytes the Rust encoder produced — the same fixture the
   *  decoder tests read, so this exercises the real frame, not a mock of
   *  one. */
  function fixture(): ArrayBuffer {
    const bytes = readFileSync(
      fileURLToPath(new URL('../../../tests/fixtures/cells_columnar_v6.bin', import.meta.url)),
    );
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  }

  it('asks for binary, then rebuilds the cache from one', () => {
    vi.stubGlobal('WebSocket', MockWebSocket);
    let cache: CellGalaxyCache = emptyCellsCache();
    const handle = connectCellsStream('/api/projections/cells/stream', undefined, (next) => {
      cache = next;
    });
    const socket = MockWebSocket.instances[0];
    expect(socket.url).toContain('bin=1');
    expect(socket.binaryType).toBe('arraybuffer');

    socket.open();
    socket.binaryMessage(fixture());
    expect(cache.cells.size).toBe(3);
    expect(cache.displayMembers.size).toBe(3);
    expect(cache.displayResidents.size).toBe(1);
    expect(cache.displayBudget).toEqual({ cells: 12_000, nerveEdges: 8_000 });
    expect(cache.cells.get(1)?.out_point.tx_hash).toBe(`0x${(1).toString(16).padStart(64, '0')}`);
    // Script identity reaches the cache through the real frame path too. It
    // did not in v2, which made every lagged resync report each scripted cell
    // as content-changed and drop its retained object identity.
    expect(cache.cells.get(1)?.lock_script).toEqual({
      code_hash: '0x9bd7e06f3ecf4be0f2fcd2188b23f1b9fcc88e5d4b65a8637b17723bbda3cce8',
      hash_type: 'type',
    });
    expect(cache.cells.get(3)?.lock_script).toBeUndefined();
    handle.disconnect();
  });

  it('drops the socket on a frame it cannot read rather than a wrong cache', () => {
    vi.stubGlobal('WebSocket', MockWebSocket);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    let cache: CellGalaxyCache = emptyCellsCache();
    const handle = connectCellsStream('/api/projections/cells/stream', undefined, (next) => {
      cache = next;
    });
    const socket = MockWebSocket.instances[0];
    socket.open();
    socket.binaryMessage(new ArrayBuffer(16));
    expect(cache.cells.size).toBe(0);
    expect(warn).toHaveBeenCalled();
    handle.disconnect();
    warn.mockRestore();
  });

  /** A deploy moves the columnar format forward under a tab still running the
   *  previous SPA. Its decoder will never read the new frame — so re-asking
   *  for `bin=1` every 2s just re-downloaded multiple megabytes forever, and
   *  the tab never caught up. The failure retires binary for the session and
   *  the JSON snapshot, which the same server is always willing to send,
   *  brings the tab back. */
  it('retires binary for the session and catches up on JSON instead', () => {
    vi.useFakeTimers();
    vi.stubGlobal('WebSocket', MockWebSocket);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    let cache: CellGalaxyCache = emptyCellsCache();
    const handle = connectCellsStream('/api/projections/cells/stream', undefined, (next) => {
      cache = next;
    });
    const first = MockWebSocket.instances[0];
    expect(first.url).toContain('bin=1');
    first.open();
    first.binaryMessage(new ArrayBuffer(16));
    expect(warn).toHaveBeenCalledTimes(1);
    expect(first.closeCalls).toBeGreaterThan(0);

    vi.advanceTimersByTime(2100);
    expect(MockWebSocket.instances).toHaveLength(2);
    const second = MockWebSocket.instances[1];
    expect(second.url).not.toContain('bin=1');
    expect(second.binaryType).toBe('blob');

    second.open();
    second.message({
      kind: 'snapshot',
      revision: 5,
      snapshot: { cells: [cell(1), cell(2)], last_pulse_at_ms: 0 },
    });
    expect(cache.revision).toBe(5);
    expect(cache.cells.size).toBe(2);

    // The latch is one-way: an ordinary transport close later in the same
    // session must not re-arm the format this build already failed on.
    second.close();
    vi.advanceTimersByTime(2100);
    expect(MockWebSocket.instances).toHaveLength(3);
    expect(MockWebSocket.instances[2].url).not.toContain('bin=1');
    expect(MockWebSocket.instances[2].url).toContain('since=5');

    handle.disconnect();
    warn.mockRestore();
  });
});

describe('server frame envelopes', () => {
  /** Every envelope the two handlers can send, written by the Rust senders
   *  themselves (`crates/cknerv-server/src/ws.rs`, test
   *  `ws_frame_envelopes_are_authored_by_the_senders`). Reading them through
   *  the real connectors is the two-sided gate: a reshaped envelope fails
   *  here rather than in a browser. */
  const frames = JSON.parse(
    readFileSync(
      fileURLToPath(new URL('../../../tests/fixtures/ws_frames.json', import.meta.url)),
      'utf8',
    ),
  ) as {
    entity: Record<'snapshot' | 'delta' | 'lagged' | 'heartbeat', unknown>;
    projection: Record<'snapshot' | 'delta' | 'lagged' | 'heartbeat', unknown>;
  };

  /** Verbatim: the connector parses the committed bytes, not a re-encoding
   *  of a structure this test built. */
  function send(socket: MockWebSocket, frame: unknown): void {
    socket.rawMessage(JSON.stringify(frame));
  }

  function withFrameFlush(): { flush: () => void } {
    const scheduled: { callback?: FrameRequestCallback } = {};
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      scheduled.callback = callback;
      return 21;
    });
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    return {
      flush: () => {
        const callback = scheduled.callback;
        scheduled.callback = undefined;
        if (!callback) throw new Error('no delta flush was scheduled');
        callback(16);
      },
    };
  }

  afterEach(() => {
    vi.useRealTimers();
  });

  it('the entity stream accepts every one of its four kinds', () => {
    vi.useFakeTimers();
    vi.stubGlobal('WebSocket', MockWebSocket);
    const { flush } = withFrameFlush();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const states: { revision: number; chain: { tip: number } }[] = [];
    const health: StreamHealth[] = [];
    const handle = connectEntityStream(
      'ws://localhost/api/entities/chain/stream',
      emptyChainEntityCache(),
      (next) => states.push(next),
      { onHealth: (next) => health.push(next) },
    );
    const socket = MockWebSocket.instances[0];
    socket.open();

    send(socket, frames.entity.snapshot);
    expect(states.at(-1)?.chain.tip).toBe(100);
    expect(states.at(-1)?.revision).toBe(1);

    send(socket, frames.entity.heartbeat);
    expect(health.at(-1)?.phase).toBe('live');

    send(socket, frames.entity.delta);
    flush();
    expect(states.at(-1)?.chain.tip).toBe(100);

    send(socket, frames.entity.lagged);
    expect(health.at(-1)?.phase).toBe('resyncing');
    vi.advanceTimersByTime(2100);
    // A lag marker resnaps from zero — the entity cursor cannot be trusted
    // across a gap the ring could not cover.
    expect(MockWebSocket.instances[1].url).toContain('since=0');

    // Not one of these was unreadable.
    expect(warn).not.toHaveBeenCalled();
    handle.disconnect();
    warn.mockRestore();
  });

  it('the projection stream accepts every one of its four kinds', () => {
    vi.useFakeTimers();
    vi.stubGlobal('WebSocket', MockWebSocket);
    const { flush } = withFrameFlush();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const states: CellGalaxyCache[] = [];
    const health: StreamHealth[] = [];
    const handle = connectCellsStream(
      'ws://localhost/api/projections/cells/stream',
      emptyCellsCache(),
      (next) => states.push(next),
      { onHealth: (next) => health.push(next) },
    );
    const socket = MockWebSocket.instances[0];
    socket.open();

    send(socket, frames.projection.snapshot);
    expect(states.at(-1)?.revision).toBe(1);
    expect(states.at(-1)?.lastPulseAtMs).toBe(1_700_000_006_000);

    send(socket, frames.projection.heartbeat);
    expect(health.at(-1)?.phase).toBe('live');

    send(socket, frames.projection.delta);
    flush();
    expect(states.at(-1)?.lastPulseAtMs).toBe(1_700_000_006_000);

    send(socket, frames.projection.lagged);
    expect(health.at(-1)?.phase).toBe('resyncing');
    vi.advanceTimersByTime(2100);
    expect(MockWebSocket.instances[1].url).toContain('since=0');

    expect(warn).not.toHaveBeenCalled();
    handle.disconnect();
    warn.mockRestore();
  });

  /** The boot case, which the server answers with a heartbeat before anything
   *  else (`ws.rs`, `NothingToReplay`): the page holds an HTTP snapshot at
   *  revision N, subscribes with `since=N`, and the first frame vouches for
   *  exactly N. That frame is the whole of "connected" — it must end the
   *  CONNECTING phase at once, and it must not read as news: no state change,
   *  no resync, no second socket. */
  const bootChanges = vi.fn();
  const bootHealth: StreamHealth[] = [];
  it.each([
    ['entity', () => connectEntityStream(
      'ws://localhost/api/entities/chain/stream',
      { ...emptyChainEntityCache(), revision: 1 },
      bootChanges,
      { onHealth: (next) => bootHealth.push(next) },
    ), frames.entity.heartbeat],
    ['projection', () => connectCellsStream(
      'ws://localhost/api/projections/cells/stream',
      { ...emptyCellsCache(), revision: 1 },
      bootChanges,
      { onHealth: (next) => bootHealth.push(next) },
    ), frames.projection.heartbeat],
  ] as const)('the %s stream is live on the heartbeat that answers a caught-up boot', (_kind, connect, heartbeat) => {
    vi.useFakeTimers();
    vi.stubGlobal('WebSocket', MockWebSocket);
    bootChanges.mockClear();
    bootHealth.length = 0;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const handle = connect();
    const socket = MockWebSocket.instances[0];
    // The cursor the page boots with is the snapshot's revision, and the
    // fixture's heartbeat is the server vouching for that same revision.
    expect(socket.url).toContain('since=1');
    expect((heartbeat as { revision: number }).revision).toBe(1);

    socket.open();
    expect(bootHealth.at(-1)?.phase).toBe('connecting');
    send(socket, heartbeat);
    expect(bootHealth.at(-1)?.phase).toBe('live');

    // Proof of life, not a reading: nothing reduced, nothing resynced, and
    // the socket the page opened is the one it keeps.
    vi.advanceTimersByTime(4_000);
    expect(bootChanges).not.toHaveBeenCalled();
    expect(socket.closeCalls).toBe(0);
    expect(MockWebSocket.instances).toHaveLength(1);
    expect(bootHealth.at(-1)?.phase).toBe('live');
    expect(warn).not.toHaveBeenCalled();
    handle.disconnect();
    warn.mockRestore();
  });
});

describe('instrumented reducer apply', () => {
  it('runs each batch apply through the caller\'s wrapper exactly once and publishes what it returns', () => {
    vi.stubGlobal('WebSocket', MockWebSocket);
    const scheduled: { flush?: FrameRequestCallback } = {};
    vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => {
      scheduled.flush = callback;
      return 7;
    }));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    const flush = () => {
      const run = scheduled.flush;
      scheduled.flush = undefined;
      if (!run) throw new Error('projection delta flush was not scheduled');
      run(16);
    };
    // The dashboard hands in its CPU probe; here the wrapper only counts and
    // proves the connector neither drops nor double-runs the apply it is
    // handed, and publishes the cache that apply produced.
    const wrapped: number[] = [];
    const instrumentApply = <T>(apply: () => T): T => {
      wrapped.push(wrapped.length + 1);
      return apply();
    };
    const changes = vi.fn();
    const handle = connectCellsStream(
      'ws://localhost/api/projections/cells/stream',
      emptyCellsCache(),
      changes,
      { instrumentApply },
    );
    const socket = MockWebSocket.instances[0];

    socket.message({
      kind: 'delta',
      revision: 1,
      deltas: [{ revision: 1, delta: { type: 'birth', cell: cell(1) } }],
    });
    socket.message({
      kind: 'delta',
      revision: 2,
      deltas: [{ revision: 2, delta: { type: 'birth', cell: cell(2) } }],
    });
    // Two frames coalesce into one apply, so one wrapped call.
    expect(wrapped).toEqual([]);
    flush();
    expect(wrapped).toEqual([1]);
    expect(changes).toHaveBeenCalledTimes(1);
    expect(changes.mock.calls[0][0]).toMatchObject({ revision: 2 });
    expect(changes.mock.calls[0][0].cells.size).toBe(2);

    // A snapshot is not an apply: the wrapper never sees it.
    socket.message({
      kind: 'delta',
      revision: 3,
      deltas: [{ revision: 3, delta: { type: 'pulse', at_ms: 3000 } }],
    });
    flush();
    expect(wrapped).toEqual([1, 2]);
    expect(changes.mock.calls[1][0]).toMatchObject({ revision: 3, lastPulseAtMs: 3000 });
    handle.disconnect();
  });
});

describe('revision-only projection batches', () => {
  /** One scheduled flush at a time, driven by hand: the connector coalesces a
   *  frame's deltas behind requestAnimationFrame. */
  function frameStub(): () => void {
    const scheduled: { flush?: FrameRequestCallback } = {};
    vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => {
      scheduled.flush = callback;
      return 7;
    }));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    return () => {
      const flush = scheduled.flush;
      scheduled.flush = undefined;
      if (!flush) throw new Error('projection delta flush was not scheduled');
      flush(16);
    };
  }

  /** Let a `reconnectMs: 0` retry fire, so the next socket's `?since=` can
   *  be read as the cursor the connector actually kept. */
  const nextTick = () => new Promise<void>((resolve) => { setTimeout(resolve, 0); });

  it('keeps the cells cursor but skips the publish when a replayed birth changes nothing', async () => {
    vi.stubGlobal('WebSocket', MockWebSocket);
    const flush = frameStub();
    const changes = vi.fn();
    const handle = connectCellsStream(
      'ws://localhost/api/projections/cells/stream',
      emptyCellsCache(),
      changes,
      { reconnectMs: 0 },
    );
    const socket = MockWebSocket.instances[0];

    socket.message({
      kind: 'delta',
      revision: 1,
      deltas: [{ revision: 1, delta: { type: 'birth', cell: cell(1) } }],
    });
    flush();
    expect(changes).toHaveBeenCalledTimes(1);

    // Reconnect catch-up replays the birth this cache already retains. The
    // reducer moves only the revision, and React hears nothing about it.
    socket.message({
      kind: 'delta',
      revision: 2,
      deltas: [{ revision: 2, delta: { type: 'birth', cell: cell(1) } }],
    });
    flush();
    expect(changes).toHaveBeenCalledTimes(1);

    // …but the cursor did move: a retry asks the server from 2, not from 1,
    // so the skipped batch is never replayed a third time.
    socket.close();
    await nextTick();
    expect(MockWebSocket.instances[1].url).toContain('since=2');

    // A real change on top of the skipped one publishes, and publishes the
    // cache the skipped batch advanced — one Cell, revision 3.
    const resumed = MockWebSocket.instances[1];
    resumed.message({
      kind: 'delta',
      revision: 3,
      deltas: [{ revision: 3, delta: { type: 'pulse', at_ms: 3000 } }],
    });
    flush();
    expect(changes).toHaveBeenCalledTimes(2);
    expect(changes.mock.calls[1][0]).toMatchObject({ revision: 3, lastPulseAtMs: 3000 });
    expect(changes.mock.calls[1][0].cells.size).toBe(1);
    handle.disconnect();
  });

  it('keeps the semantics cursor but skips the publish when a refresh re-delivers retained records', async () => {
    const ready: EnrichmentSourceStatus = {
      source: 'ckbadger',
      status: 'ready',
      capabilities: ['cell_detail'],
      validated_anchor: { block: 10, hash: '0xblock10' },
    };
    const record = (block: number): CellSemanticRecord => ({
      out_point: { tx_hash: '0xa', index: 0 },
      source: 'ckbadger',
      as_of: { block, hash: `0xblock${block}` },
      observed_at_block: 10,
      updated_at_ms: block,
      facets: [],
    });
    const census: ChainCensus = {
      source: 'ckbadger',
      as_of: { block: 11, hash: '0xblock11' },
      updated_at_ms: 11,
      live_cells: 2_400_000,
      total_cells: 3_000_000,
      dead_cells: 600_000,
    };
    vi.stubGlobal('WebSocket', MockWebSocket);
    const flush = frameStub();
    const changes = vi.fn();
    const handle = connectSemanticsStream(
      'ws://localhost/api/projections/semantics/stream',
      emptySemanticsCache(),
      changes,
      { reconnectMs: 0 },
    );
    const socket = MockWebSocket.instances[0];

    socket.message({
      kind: 'snapshot',
      revision: 1,
      snapshot: { source: ready, cells: [record(10)], transactions: [] },
    });
    expect(changes).toHaveBeenCalledTimes(1);

    // The refresh loop re-emits the source status and re-upserts the record
    // with only its freshness anchors advanced: both arms are no-ops, the
    // cache is a fresh object with a newer revision, and nothing publishes.
    socket.message({
      kind: 'delta',
      revision: 3,
      deltas: [
        { revision: 2, delta: { type: 'source_status', source: { ...ready, capabilities: ['cell_detail'] } } },
        { revision: 3, delta: { type: 'cell_upsert', cell: record(12) } },
      ],
    });
    flush();
    expect(changes).toHaveBeenCalledTimes(1);

    socket.close();
    await nextTick();
    expect(MockWebSocket.instances[1].url).toContain('since=3');

    // A record replacement is content whichever anchor it carries.
    const resumed = MockWebSocket.instances[1];
    resumed.message({
      kind: 'delta',
      revision: 4,
      deltas: [{ revision: 4, delta: { type: 'census_replace', census } }],
    });
    flush();
    expect(changes).toHaveBeenCalledTimes(2);
    expect(changes.mock.calls[1][0]).toMatchObject({ revision: 4, census });
    handle.disconnect();
  });
});
