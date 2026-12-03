import { Request, Response } from "express";
import { ColorError, ColorService } from "../services/color.service";

export class ColorController {
  private readonly colorService: ColorService;

  constructor(colorService: ColorService = new ColorService()) {
    this.colorService = colorService;
  }

  list = async (req: Request, res: Response): Promise<void> => {
    try {
      const search = typeof req.query.search === "string" ? req.query.search : undefined;
      const colors = await this.colorService.listColors(search);
      res.status(200).json({ data: colors });
    } catch {
      res.status(500).json({ error: "Erro interno ao listar cores." });
    }
  };

  create = async (req: Request, res: Response): Promise<void> => {
    try {
      const created = await this.colorService.createColor(req.body ?? {});
      res.status(201).json({ data: created });
    } catch (error) {
      if (error instanceof ColorError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      res.status(500).json({ error: "Erro interno ao cadastrar cor." });
    }
  };
}
