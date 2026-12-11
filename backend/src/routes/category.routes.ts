import { Router } from "express";
import rateLimit from "express-rate-limit";
import { CategoryController } from "../controllers/category.controller";
import { requireAdminAuth } from "../middlewares/auth.middleware";

const categoryRoutes = Router();
const categoryController = new CategoryController();

const categoryLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: process.env.NODE_ENV === "test" ? 10000 : 300,
  standardHeaders: true,
  legacyHeaders: false,
});

categoryRoutes.use(categoryLimiter);

// Rota pública para listagem de categorias (RF03, US02)
categoryRoutes.get("/", categoryLimiter, categoryController.list);

// Rotas administrativas para criar, renomear e excluir categorias
categoryRoutes.post("/", categoryLimiter, requireAdminAuth, categoryController.create);
categoryRoutes.patch("/:id", categoryLimiter, requireAdminAuth, categoryController.update);
categoryRoutes.delete("/:id", categoryLimiter, requireAdminAuth, categoryController.remove);

export { categoryRoutes };
