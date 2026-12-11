import { Navigate, Route, Routes } from "react-router-dom";
import { StoreLayout } from "../components/layout/StoreLayout";
import { ToastProvider } from "../components/ui";
import { StoreProvider } from "../contexts/StoreContext";
import { AdminDashboardScreen } from "../pages/admin/AdminDashboardScreen";
import { AdminLoginScreen, ProtectedAdminRoute } from "../pages/admin/AdminLoginScreen";
import { AdminOrderFormScreen } from "../pages/admin/AdminOrderFormScreen";
import { AdminOrdersScreen } from "../pages/admin/AdminOrdersScreen";
import { AdminProductFormScreen } from "../pages/admin/AdminProductFormScreen";
import { AdminProductsScreen } from "../pages/admin/AdminProductsScreen";
import { AdminStockScreen } from "../pages/admin/AdminStockScreen";
import { StoreBagScreen } from "../pages/store/StoreBagScreen";
import { StoreCatalogScreen } from "../pages/store/StoreCatalogScreen";
import { StoreFavoritesScreen } from "../pages/store/StoreFavoritesScreen";
import { StoreHomeScreen } from "../pages/store/StoreHomeScreen";
import { StoreProductDetailScreen } from "../pages/store/StoreProductDetailScreen";
import { StoreSizeGuideScreen } from "../pages/store/StoreSizeGuideScreen";
import {
  ADMIN_ROUTE_DESCRIPTORS,
  ROUTES,
  STORE_ROUTE_DESCRIPTORS,
  type RouteDescriptor,
} from "./routes.config";

function findDescriptor(descriptors: RouteDescriptor[], path: string): RouteDescriptor {
  return descriptors.find((d) => d.path === path) ?? descriptors[0];
}

export function AppRoutes() {
  return (
    <Routes>
      {/* Rotas Públicas da Loja com StoreLayout, StoreProvider e ToastProvider */}
      <Route
        element={
          <StoreProvider>
            <ToastProvider>
              <StoreLayout />
            </ToastProvider>
          </StoreProvider>
        }
      >
        <Route
          path={ROUTES.store.home}
          element={
            <StoreHomeScreen
              descriptor={findDescriptor(STORE_ROUTE_DESCRIPTORS, ROUTES.store.home)}
            />
          }
        />
        <Route
          path={ROUTES.store.catalog}
          element={
            <StoreCatalogScreen
              descriptor={findDescriptor(STORE_ROUTE_DESCRIPTORS, ROUTES.store.catalog)}
            />
          }
        />
        <Route
          path={ROUTES.store.category}
          element={
            <StoreCatalogScreen
              descriptor={findDescriptor(STORE_ROUTE_DESCRIPTORS, ROUTES.store.category)}
            />
          }
        />
        <Route
          path={ROUTES.store.productDetail}
          element={
            <StoreProductDetailScreen
              descriptor={findDescriptor(STORE_ROUTE_DESCRIPTORS, ROUTES.store.productDetail)}
            />
          }
        />
        <Route
          path={ROUTES.store.bag}
          element={
            <StoreBagScreen
              descriptor={findDescriptor(STORE_ROUTE_DESCRIPTORS, ROUTES.store.bag)}
            />
          }
        />
        <Route
          path={ROUTES.store.favorites}
          element={
            <StoreFavoritesScreen
              descriptor={findDescriptor(STORE_ROUTE_DESCRIPTORS, ROUTES.store.favorites)}
            />
          }
        />
        <Route
          path={ROUTES.store.sizeGuide}
          element={
            <StoreSizeGuideScreen
              descriptor={findDescriptor(STORE_ROUTE_DESCRIPTORS, ROUTES.store.sizeGuide)}
            />
          }
        />
      </Route>

      {/* Rota Pública de Login da Empresária (/painel/login) */}
      <Route
        path={ROUTES.admin.login}
        element={
          <AdminLoginScreen
            descriptor={findDescriptor(ADMIN_ROUTE_DESCRIPTORS, ROUTES.admin.login)}
          />
        }
      />

      {/* Rotas Privadas do Painel da Empresária (/painel/*) protegidas por ProtectedAdminRoute */}
      <Route element={<ProtectedAdminRoute />}>
        <Route
          path={ROUTES.admin.root}
          element={
            <AdminDashboardScreen
              descriptor={findDescriptor(ADMIN_ROUTE_DESCRIPTORS, ROUTES.admin.root)}
            />
          }
        />
        <Route
          path={ROUTES.admin.orders}
          element={
            <AdminOrdersScreen
              descriptor={findDescriptor(ADMIN_ROUTE_DESCRIPTORS, ROUTES.admin.orders)}
            />
          }
        />
        <Route
          path={ROUTES.admin.newOrder}
          element={
            <AdminOrderFormScreen
              descriptor={findDescriptor(ADMIN_ROUTE_DESCRIPTORS, ROUTES.admin.newOrder)}
            />
          }
        />
        <Route
          path={ROUTES.admin.editOrder}
          element={
            <AdminOrderFormScreen
              descriptor={findDescriptor(ADMIN_ROUTE_DESCRIPTORS, ROUTES.admin.editOrder)}
            />
          }
        />
        <Route
          path={ROUTES.admin.products}
          element={
            <AdminProductsScreen
              descriptor={findDescriptor(ADMIN_ROUTE_DESCRIPTORS, ROUTES.admin.products)}
            />
          }
        />
        <Route
          path={ROUTES.admin.newProduct}
          element={
            <AdminProductFormScreen
              descriptor={findDescriptor(ADMIN_ROUTE_DESCRIPTORS, ROUTES.admin.newProduct)}
            />
          }
        />
        <Route
          path={ROUTES.admin.editProduct}
          element={
            <AdminProductFormScreen
              descriptor={findDescriptor(ADMIN_ROUTE_DESCRIPTORS, ROUTES.admin.editProduct)}
            />
          }
        />
        <Route
          path={ROUTES.admin.stock}
          element={
            <AdminStockScreen
              descriptor={findDescriptor(ADMIN_ROUTE_DESCRIPTORS, ROUTES.admin.stock)}
            />
          }
        />
      </Route>

      {/* Fallback para rotas não encontradas */}
      <Route path="*" element={<Navigate to={ROUTES.store.home} replace />} />
    </Routes>
  );
}
