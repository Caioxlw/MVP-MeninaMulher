import { Router } from "express";
import { OrderController } from "../controllers/order.controller";
import { requireAdminAuth } from "../middlewares/auth.middleware";

const publicOrderRoutes = Router();
const adminOrderRoutes = Router();
const orderController = new OrderController();

// Rota pública de criação de pedido em /api/orders (RF07, RNF05)
publicOrderRoutes.post("/", orderController.create);

adminOrderRoutes.use(requireAdminAuth);

// Rotas administrativas de pedidos em /api/admin/orders (PBI #31 - RF14, RF15, RNF05)
adminOrderRoutes.get("/", orderController.list);
adminOrderRoutes.get("/:id", orderController.getById);
adminOrderRoutes.patch("/:id/confirm", orderController.confirm);
adminOrderRoutes.patch("/:id/cancel", orderController.cancel);

export { adminOrderRoutes, publicOrderRoutes };
