import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearAdminSession, seedDemoAdminSession } from "../services/authApi";
import {
  disconnectAllRealtime,
  parseSseChunks,
  useRealtimeSubscription,
} from "../services/realtimeEvents";

class MockEventSource {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSED = 2;
  static instances: MockEventSource[] = [];

  readonly url: string;
  readyState = MockEventSource.OPEN;
  onerror: ((event: Event) => void) | null = null;
  private listeners = new Map<string, Set<(event: MessageEvent) => void>>();

  constructor(url: string) {
    this.url = url;
    MockEventSource.instances.push(this);
  }

  addEventListener(type: string, cb: (event: MessageEvent) => void): void {
    const set = this.listeners.get(type) ?? new Set();
    set.add(cb);
    this.listeners.set(type, set);
  }

  removeEventListener(type: string, cb: (event: MessageEvent) => void): void {
    this.listeners.get(type)?.delete(cb);
  }

  emit(type: string, payload: unknown): void {
    const event = new MessageEvent(type, { data: JSON.stringify(payload) });
    for (const cb of this.listeners.get(type) ?? []) {
      cb(event);
    }
  }

  close(): void {
    this.readyState = MockEventSource.CLOSED;
  }
}

function createSseStream(chunks: string[], keepOpen = false): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      if (!keepOpen) {
        controller.close();
      }
    },
  });
}

describe("realtimeEvents (Task #340)", () => {
  beforeEach(() => {
    MockEventSource.instances = [];
    vi.useFakeTimers();
    seedDemoAdminSession();
  });

  afterEach(() => {
    disconnectAllRealtime();
    clearAdminSession();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("parseSseChunks ignora comentários (: ping) e preserva frames parciais entre chunks", () => {
    const part1 = parseSseChunks(
      ': connected\n\n: ping\n\nevent: order.created\ndata: {"orderId":'
    );
    expect(part1.events).toEqual([]);
    expect(part1.rest).toBe('event: order.created\ndata: {"orderId":');

    const part2 = parseSseChunks(
      `${part1.rest}"ord-1","orderNumber":12}\n\nevent: stock.updated\ndata: {"stock":3}\n\n`
    );
    expect(part2.rest).toBe("");
    expect(part2.events).toEqual([
      { type: "order.created", data: '{"orderId":"ord-1","orderNumber":12}' },
      { type: "stock.updated", data: '{"stock":3}' },
    ]);
  });

  it("não lança erro nem dispara fetch quando EventSource não existe (jsdom)", () => {
    vi.stubGlobal("EventSource", undefined);
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const onEvent = vi.fn();

    const { unmount } = renderHook(() =>
      useRealtimeSubscription("admin", ["order.created"], onEvent)
    );

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(onEvent).not.toHaveBeenCalled();
    unmount();
  });

  it("conecta no canal público via EventSource singleton, aplica debounce e fecha ao desmontar", () => {
    vi.stubGlobal("EventSource", MockEventSource);
    const onEvent = vi.fn();

    const first = renderHook(() =>
      useRealtimeSubscription("public", ["catalog.updated"], onEvent, { debounceMs: 250 })
    );
    const second = renderHook(() =>
      useRealtimeSubscription("public", ["stock.updated"], onEvent, { debounceMs: 250 })
    );

    expect(MockEventSource.instances).toHaveLength(1);
    expect(MockEventSource.instances[0].url).toBe("/api/events");

    act(() => {
      MockEventSource.instances[0].emit("catalog.updated", {
        action: "updated",
        entity: "product",
      });
      MockEventSource.instances[0].emit("catalog.updated", {
        action: "created",
        entity: "product",
      });
    });

    expect(onEvent).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(onEvent).toHaveBeenCalledTimes(1);
    expect(onEvent.mock.calls[0][0].payload).toEqual({ action: "created", entity: "product" });

    first.unmount();
    expect(MockEventSource.instances[0].readyState).toBe(MockEventSource.OPEN);

    second.unmount();
    expect(MockEventSource.instances[0].readyState).toBe(MockEventSource.CLOSED);
  });

  it("conecta no canal admin via fetch + ReadableStream enviando token apenas no header Authorization", async () => {
    vi.stubGlobal("EventSource", MockEventSource);
    const stream = createSseStream(
      [
        ": connected\n\n",
        'event: order.created\ndata: {"orderId":"ord-9","orderNumber":9,"status":"PENDING","customerName":"Maria","totalAmount":99.9}\n\n',
      ],
      true
    );

    const fetchSpy = vi.fn(
      async () =>
        new Response(stream, {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        })
    );
    vi.stubGlobal("fetch", fetchSpy);

    const onEvent = vi.fn();
    const { unmount } = renderHook(() =>
      useRealtimeSubscription("admin", ["order.created"], onEvent, { debounceMs: 0 })
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/admin/events");
    expect(url).not.toContain("token");
    expect((init.headers as Record<string, string>).Authorization).toBe(
      "Bearer demo-jwt-token-menina-mulher"
    );
    expect(init.signal).toBeInstanceOf(AbortSignal);

    expect(onEvent).toHaveBeenCalledTimes(1);
    expect(onEvent.mock.calls[0][0]).toMatchObject({
      type: "order.created",
      payload: { orderId: "ord-9", orderNumber: 9, customerName: "Maria" },
    });

    unmount();
    expect((init.signal as AbortSignal).aborted).toBe(true);
  });

  it.each([401, 403])("interrompe reconexão se o canal admin retornar %i", async (status) => {
    vi.stubGlobal("EventSource", MockEventSource);
    const fetchSpy = vi.fn(async () => new Response(null, { status }));
    vi.stubGlobal("fetch", fetchSpy);

    const { unmount } = renderHook(() =>
      useRealtimeSubscription("admin", ["order.created"], vi.fn(), { debounceMs: 0 })
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    await act(async () => {
      vi.advanceTimersByTime(60_000);
      await Promise.resolve();
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    unmount();
  });

  it("reconecta no canal admin quando um stream 200 OK encerra (done: true)", async () => {
    vi.stubGlobal("EventSource", MockEventSource);
    const fetchSpy = vi.fn(
      async () =>
        new Response(createSseStream([": connected\n\n"], false), {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        })
    );
    vi.stubGlobal("fetch", fetchSpy);

    const { unmount } = renderHook(() =>
      useRealtimeSubscription("admin", ["order.created"], vi.fn(), { debounceMs: 0 })
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    await act(async () => {
      vi.advanceTimersByTime(1000);
      await Promise.resolve();
    });
    expect(fetchSpy).toHaveBeenCalledTimes(2);

    unmount();
  });

  it("aplica backoff exponencial em falhas de rede no canal admin", async () => {
    vi.stubGlobal("EventSource", MockEventSource);
    const fetchSpy = vi.fn(async () => {
      throw new Error("Network down");
    });
    vi.stubGlobal("fetch", fetchSpy);

    const { unmount } = renderHook(() =>
      useRealtimeSubscription("admin", ["order.created"], vi.fn(), { debounceMs: 0 })
    );

    await act(async () => {
      await Promise.resolve();
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    await act(async () => {
      vi.advanceTimersByTime(999);
      await Promise.resolve();
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    await act(async () => {
      vi.advanceTimersByTime(1);
      await Promise.resolve();
    });
    expect(fetchSpy).toHaveBeenCalledTimes(2);

    await act(async () => {
      vi.advanceTimersByTime(2000);
      await Promise.resolve();
    });
    expect(fetchSpy).toHaveBeenCalledTimes(3);

    unmount();
  });
});
