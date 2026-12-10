import { Router } from "express";
import { DashboardController } from "../controllers/dashboard.controller";
import { requireAdminAuth } from "../middlewares/auth.middleware";

const adminDashboardRoutes = Router();
const dashboardController = new DashboardController();

adminDashboardRoutes.use(requireAdminAuth);
adminDashboardRoutes.get("/", dashboardController.getSummary);

export { adminDashboardRoutes };
