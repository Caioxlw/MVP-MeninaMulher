import type { Request, Response } from "express";
import { DashboardService } from "../services/dashboard.service";

/**
 * Controller HTTP administrativo do dashboard (`GET /api/admin/dashboard`).
 */
export class DashboardController {
  private readonly dashboardService: Pick<DashboardService, "getSummary">;

  constructor(dashboardService: Pick<DashboardService, "getSummary"> = new DashboardService()) {
    this.dashboardService = dashboardService;
  }

  getSummary = async (_req: Request, res: Response): Promise<void> => {
    try {
      const summary = await this.dashboardService.getSummary();
      res.status(200).json(summary);
    } catch (error) {
      console.error("[DashboardController.getSummary]", error);
      res.status(500).json({ error: "Erro interno ao carregar o dashboard." });
    }
  };
}
