import { Request, Response, Router } from "express";
import { type RealtimeChannel, type RealtimeHub, realtimeHub } from "../lib/realtime";
import { requireAdminAuth } from "../middlewares/auth.middleware";

export function createSseStreamHandler(channel: RealtimeChannel, hub: RealtimeHub = realtimeHub) {
  return (req: Request, res: Response): void => {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.status(200);
    res.flushHeaders?.();
    res.write(": connected\n\n");

    const cleanup = hub.addClient(channel, res);
    req.on("close", cleanup);
    res.on("close", cleanup);
  };
}

const publicEventsRoutes = Router();
const adminEventsRoutes = Router();

publicEventsRoutes.get("/", createSseStreamHandler("public"));

adminEventsRoutes.use(requireAdminAuth);
adminEventsRoutes.get("/", createSseStreamHandler("admin"));

export { adminEventsRoutes, publicEventsRoutes };
