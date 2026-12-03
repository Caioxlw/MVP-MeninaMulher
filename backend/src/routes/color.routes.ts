import { Router } from "express";
import rateLimit from "express-rate-limit";
import { ColorController } from "../controllers/color.controller";
import { requireAdminAuth } from "../middlewares/auth.middleware";

const colorRoutes = Router();
const adminColorRoutes = Router();
const colorController = new ColorController();

const colorLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: process.env.NODE_ENV === "test" ? 10000 : 300,
  standardHeaders: true,
  legacyHeaders: false,
});

colorRoutes.use(colorLimiter);
colorRoutes.get("/", colorController.list);

adminColorRoutes.use(colorLimiter);
adminColorRoutes.use(requireAdminAuth);
adminColorRoutes.post("/", colorController.create);

export { adminColorRoutes, colorRoutes };
