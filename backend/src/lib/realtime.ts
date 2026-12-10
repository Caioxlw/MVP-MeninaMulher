import { EventEmitter } from "node:events";
import type { Response } from "express";

export type RealtimeChannel = "public" | "admin";

export type RealtimeEventName =
  "catalog.updated" | "stock.updated" | "order.created" | "order.updated";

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
    "created" | "updated" | "deleted" | "order_created" | "order_confirmed" | "order_cancelled";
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

const DEFAULT_HEARTBEAT_MS = 25_000;

export function formatSseEvent<E extends RealtimeEventName>(
  eventName: E,
  payload: RealtimeEventMap[E]
): string {
  return `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
}

/**
 * Hub SSE nativo sem dependências externas, isolando o canal público (`public`)
 * do canal administrativo (`admin`) sobre um único `EventEmitter` por instância.
 */
export class RealtimeHub {
  private readonly emitter = new EventEmitter();
  private readonly clients: Record<RealtimeChannel, Set<Response>> = {
    public: new Set(),
    admin: new Set(),
  };
  private readonly heartbeatMs: number;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;

  constructor(heartbeatMs: number = DEFAULT_HEARTBEAT_MS) {
    this.heartbeatMs = heartbeatMs;
    this.emitter.on("public", (frame: string) => this.broadcast("public", frame));
    this.emitter.on("admin", (frame: string) => this.broadcast("admin", frame));
  }

  addClient(channel: RealtimeChannel, res: Response): () => void {
    this.clients[channel].add(res);
    this.ensureHeartbeat();

    let cleaned = false;
    return () => {
      if (cleaned) return;
      cleaned = true;
      this.clients[channel].delete(res);
      this.stopHeartbeatIfEmpty();
    };
  }

  publish<E extends RealtimeEventName>(
    channels: readonly RealtimeChannel[],
    eventName: E,
    payload: RealtimeEventMap[E]
  ): void {
    const frame = formatSseEvent(eventName, payload);
    for (const channel of channels) {
      this.emitter.emit(channel, frame);
    }
  }

  getClientCount(channel?: RealtimeChannel): number {
    if (channel) {
      return this.clients[channel].size;
    }
    return this.clients.public.size + this.clients.admin.size;
  }

  closeAll(): void {
    this.clients.public.clear();
    this.clients.admin.clear();
    this.stopHeartbeatIfEmpty();
  }

  private broadcast(channel: RealtimeChannel, frame: string): void {
    const channelClients = this.clients[channel];
    for (const res of channelClients) {
      if (res.writableEnded || res.destroyed) {
        channelClients.delete(res);
        continue;
      }

      try {
        res.write(frame);
      } catch {
        channelClients.delete(res);
      }
    }
    this.stopHeartbeatIfEmpty();
  }

  private ensureHeartbeat(): void {
    if (this.heartbeatTimer || this.getClientCount() === 0) {
      return;
    }

    this.heartbeatTimer = setInterval(() => {
      this.broadcast("public", ": ping\n\n");
      this.broadcast("admin", ": ping\n\n");
    }, this.heartbeatMs);
    this.heartbeatTimer.unref?.();
  }

  private stopHeartbeatIfEmpty(): void {
    if (this.heartbeatTimer && this.getClientCount() === 0) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }
}

export const realtimeHub = new RealtimeHub();

function safePublish<E extends RealtimeEventName>(
  channels: readonly RealtimeChannel[],
  eventName: E,
  payload: RealtimeEventMap[E]
): void {
  try {
    realtimeHub.publish(channels, eventName, {
      ...payload,
      timestamp: payload.timestamp ?? new Date().toISOString(),
    });
  } catch {
    // Falhas de I/O em SSE nunca devem interromper uma mutação de domínio
  }
}

export function emitCatalogUpdated(payload: CatalogUpdatedPayload): void {
  safePublish(["public", "admin"], "catalog.updated", payload);
}

export function emitStockUpdated(payload: StockUpdatedPayload): void {
  safePublish(["public", "admin"], "stock.updated", payload);
}

export function emitOrderCreated(payload: OrderCreatedPayload): void {
  safePublish(["admin"], "order.created", payload);
}

export function emitOrderUpdated(payload: OrderUpdatedPayload): void {
  safePublish(["admin"], "order.updated", payload);
}
