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
// Venda registrada pelo painel e edição com ajuste de estoque (PBI #362)
adminOrderRoutes.post("/", orderController.createAdmin);
adminOrderRoutes.put("/:id", orderController.update);
adminOrderRoutes.patch("/:id/confirm", orderController.confirm);
adminOrderRoutes.patch("/:id/cancel", orderController.cancel);
// Nome e telefone da cliente editáveis pela empresária (Task #321 — RNF06)
adminOrderRoutes.patch("/:id/customer", orderController.updateCustomer);

export { adminOrderRoutes, publicOrderRoutes };
