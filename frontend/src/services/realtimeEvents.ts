import { useEffect, useRef } from "react";
import { getAdminSession } from "./authApi";

export type RealtimeChannel = "public" | "admin";

export type RealtimeEventName =
  | "catalog.updated"
  | "stock.updated"
  | "order.created"
  | "order.updated";

export interface CatalogUpdatedPayload {
  action: "created" | "updated" | "deleted";
  entity: "product" | "image" | "color";
  productId?: string;
  imageId?: string;
  colorId?: string;
  productName?: string;
  active?: boolean;
  timestamp?: string;
}

export interface StockUpdatedPayload {
  action:
    | "created"
    | "updated"
    | "deleted"
    | "order_created"
    | "order_confirmed"
    | "order_cancelled";
  productId?: string;
  variantId?: string;
  variantIds?: string[];
  orderId?: string;
  stock?: number;
  previousStock?: number;
  timestamp?: string;
}

export interface OrderCreatedPayload {
  orderId: string;
  orderNumber: number;
  status: string;
  customerName: string | null;
  totalAmount: string | number;
  timestamp?: string;
}

export interface OrderUpdatedPayload {
  orderId: string;
  orderNumber: number;
  previousStatus?: string;
  status: string;
  timestamp?: string;
}

export interface RealtimeEventMap {
  "catalog.updated": CatalogUpdatedPayload;
  "stock.updated": StockUpdatedPayload;
  "order.created": OrderCreatedPayload;
  "order.updated": OrderUpdatedPayload;
}

export interface RealtimeEvent<E extends RealtimeEventName = RealtimeEventName> {
  type: E;
  payload: RealtimeEventMap[E];
  receivedAt: number;
}

export interface UseRealtimeSubscriptionOptions {
  debounceMs?: number;
  enabled?: boolean;
}

export interface ParsedSseFrame {
  type: string;
  data: string;
}

type Listener = (event: RealtimeEvent) => void;

const PUBLIC_EVENTS: readonly RealtimeEventName[] = ["catalog.updated", "stock.updated"];
const ADMIN_EVENTS: readonly RealtimeEventName[] = [
  "order.created",
  "order.updated",
  "catalog.updated",
  "stock.updated",
];
const INITIAL_BACKOFF_MS = 1000;
const MAX_BACKOFF_MS = 30_000;
const DEFAULT_DEBOUNCE_MS = 300;

function canUseRealtimeTransport(channel: RealtimeChannel): boolean {
  if (typeof window === "undefined" || typeof EventSource === "undefined") {
    return false;
  }
  if (channel === "admin") {
    return typeof fetch === "function" && typeof AbortController !== "undefined";
  }
  return true;
}

function safeParseJson(raw: string): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function parseSseChunks(buffer: string): { events: ParsedSseFrame[]; rest: string } {
  const normalized = buffer.replace(/\r\n/g, "\n");
  const blocks = normalized.split("\n\n");
  const rest = blocks.pop() ?? "";
  const events: ParsedSseFrame[] = [];

  for (const block of blocks) {
    if (!block.trim()) continue;
    let eventType = "message";
    const dataLines: string[] = [];

    for (const line of block.split("\n")) {
      if (!line || line.startsWith(":")) continue;
      const colonIdx = line.indexOf(":");
      const field = colonIdx === -1 ? line : line.slice(0, colonIdx);
      const rawValue = colonIdx === -1 ? "" : line.slice(colonIdx + 1);
      const value = rawValue.startsWith(" ") ? rawValue.slice(1) : rawValue;

      if (field === "event") {
        eventType = value.trim() || "message";
      } else if (field === "data") {
        dataLines.push(value);
      }
    }

    if (dataLines.length > 0) {
      events.push({ type: eventType, data: dataLines.join("\n") });
    }
  }

  return { events, rest };
}

function isRealtimeEventName(name: string): name is RealtimeEventName {
  return (ADMIN_EVENTS as readonly string[]).includes(name);
}

class PublicChannelClient {
  private source: EventSource | null = null;
  private listeners = new Set<Listener>();
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private backoffMs = INITIAL_BACKOFF_MS;
  private readonly boundHandlers = new Map<RealtimeEventName, (event: Event) => void>();

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    if (this.listeners.size === 1) {
      this.connect();
    }

    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) {
        this.disconnect();
      }
    };
  }

  disconnect(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.source) {
      for (const [eventName, handler] of this.boundHandlers) {
        this.source.removeEventListener(eventName, handler);
      }
      this.boundHandlers.clear();
      this.source.close();
      this.source = null;
    }
    this.backoffMs = INITIAL_BACKOFF_MS;
  }

  private connect(): void {
    if (!canUseRealtimeTransport("public") || this.source || this.listeners.size === 0) {
      return;
    }

    const source = new EventSource("/api/events");
    this.source = source;

    for (const eventName of PUBLIC_EVENTS) {
      const handler = (rawEvent: Event) => {
        this.backoffMs = INITIAL_BACKOFF_MS;
        const messageEvent = rawEvent as MessageEvent<string>;
        const payload = safeParseJson(messageEvent.data) as unknown as RealtimeEventMap[typeof eventName];
        const event: RealtimeEvent = {
          type: eventName,
          payload,
          receivedAt: Date.now(),
        };
        for (const listener of this.listeners) {
          listener(event);
        }
      };
      this.boundHandlers.set(eventName, handler);
      source.addEventListener(eventName, handler);
    }

    source.onerror = () => {
      if (source.readyState === EventSource.CLOSED) {
        this.cleanupSourceOnly();
        this.scheduleReconnect();
      }
    };
  }

  private cleanupSourceOnly(): void {
    if (!this.source) return;
    for (const [eventName, handler] of this.boundHandlers) {
      this.source.removeEventListener(eventName, handler);
    }
    this.boundHandlers.clear();
    this.source.close();
    this.source = null;
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer || this.listeners.size === 0) return;
    const delay = this.backoffMs;
    this.backoffMs = Math.min(this.backoffMs * 2, MAX_BACKOFF_MS);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }
}

class AdminChannelClient {
  private listeners = new Set<Listener>();
  private abortController: AbortController | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private backoffMs = INITIAL_BACKOFF_MS;
  private connecting = false;

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    if (this.listeners.size === 1) {
      void this.connect();
    }

    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) {
        this.disconnect();
      }
    };
  }

  disconnect(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
    this.connecting = false;
    this.backoffMs = INITIAL_BACKOFF_MS;
  }

  private emit(frame: ParsedSseFrame): void {
    if (!isRealtimeEventName(frame.type)) return;
    const event: RealtimeEvent = {
      type: frame.type,
      payload: safeParseJson(frame.data) as unknown as RealtimeEventMap[typeof frame.type],
      receivedAt: Date.now(),
    };
    for (const listener of this.listeners) {
      listener(event);
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer || this.listeners.size === 0) return;
    const delay = this.backoffMs;
    this.backoffMs = Math.min(this.backoffMs * 2, MAX_BACKOFF_MS);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.connect();
    }, delay);
  }

  private async connect(): Promise<void> {
    if (!canUseRealtimeTransport("admin") || this.connecting || this.listeners.size === 0) {
      return;
    }

    const token = getAdminSession()?.token?.trim();
    if (!token) {
      return;
    }

    this.connecting = true;
    const controller = new AbortController();
    this.abortController = controller;

    try {
      const response = await fetch("/api/admin/events", {
        method: "GET",
        headers: {
          Accept: "text/event-stream",
          Authorization: `Bearer ${token}`,
        },
        signal: controller.signal,
      });

      if (response.status === 401 || response.status === 403) {
        return;
      }

      if (!response.ok || !response.body) {
        this.scheduleReconnect();
        return;
      }

      this.backoffMs = INITIAL_BACKOFF_MS;
      const reader = response.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let buffer = "";

      while (!controller.signal.aborted && this.listeners.size > 0) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parsed = parseSseChunks(buffer);
        buffer = parsed.rest;
        for (const frame of parsed.events) {
          this.emit(frame);
        }
      }

      if (!controller.signal.aborted && this.listeners.size > 0) {
        this.scheduleReconnect();
      }
    } catch {
      if (!controller.signal.aborted && this.listeners.size > 0) {
        this.scheduleReconnect();
      }
    } finally {
      this.connecting = false;
      if (this.abortController === controller) {
        this.abortController = null;
      }
    }
  }
}

const publicClient = new PublicChannelClient();
const adminClient = new AdminChannelClient();

export function subscribeRealtime(
  channel: RealtimeChannel,
  eventTypes: readonly RealtimeEventName[],
  onEvent: (event: RealtimeEvent) => void
): () => void {
  const allowed = new Set<RealtimeEventName>(eventTypes);
  const client = channel === "admin" ? adminClient : publicClient;

  return client.subscribe((event) => {
    if (allowed.has(event.type)) {
      onEvent(event);
    }
  });
}

export function disconnectAdminRealtime(): void {
  adminClient.disconnect();
}

export function disconnectAllRealtime(): void {
  publicClient.disconnect();
  adminClient.disconnect();
}

export function useRealtimeSubscription(
  channel: RealtimeChannel,
  eventTypes: readonly RealtimeEventName[],
  onEvent: (event: RealtimeEvent) => void,
  options: UseRealtimeSubscriptionOptions = {}
): void {
  const { debounceMs = DEFAULT_DEBOUNCE_MS, enabled = true } = options;
  const onEventRef = useRef(onEvent);

  useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);

  const eventKey = [...eventTypes].sort().join(",");

  useEffect(() => {
    if (!enabled || !eventKey || !canUseRealtimeTransport(channel)) {
      return;
    }

    let timer: ReturnType<typeof setTimeout> | null = null;
    const targetEvents = eventKey.split(",") as RealtimeEventName[];

    const unsubscribe = subscribeRealtime(channel, targetEvents, (event) => {
      if (debounceMs <= 0) {
        onEventRef.current(event);
        return;
      }

      if (timer) {
        clearTimeout(timer);
      }
      timer = setTimeout(() => {
        timer = null;
        onEventRef.current(event);
      }, debounceMs);
    });

    return () => {
      if (timer) {
        clearTimeout(timer);
      }
      unsubscribe();
    };
  }, [channel, eventKey, debounceMs, enabled]);
}
