import { OFFICIAL_STORE_CATEGORIES } from "../config/storeConfig";
import { clearAdminSession, getAdminSession } from "./authApi";

/**
 * Cliente HTTP de produtos, categorias e galeria de fotos do painel (PBI #92 e PBI #17).
 *
 * Consome a API REST das PBIs #16 e #17. Quando a API está offline, o catálogo de
 * demonstração só é usado em desenvolvimento local (`import.meta.env.DEV`):
 * leituras retornam `demo: true` e mutações HTTP diretas lançam `DEMO_READ_ONLY`,
 * permitindo que a camada de interface aplique fallback explícito em memória
 * durante testes locais sem mascarar o estado offline da API.
 */

export interface Category {
  id: string;
  name: string;
  slug: string;
}

export interface ProductVariantSummary {
  id: string;
  size: string;
  color: string;
  stock: number;
}

export interface ProductImageSummary {
  id: string;
  url: string;
  altText: string | null;
  color?: string | null;
  position: number;
}

export interface Product {
  id: string;
  name: string;
  description: string | null;
  price: number;
  active: boolean;
  featured: boolean;
  categoryId: string | null;
  category: Category | null;
  images: ProductImageSummary[];
  variants: ProductVariantSummary[];
  createdAt?: string;
  updatedAt?: string;
}

export type ProductStatusFilter = "all" | "active" | "hidden" | "featured";

export interface ProductFilter {
  status?: ProductStatusFilter;
  search?: string;
}

export interface CreateProductDto {
  name: string;
  description?: string | null;
  price: number;
  categoryId: string;
  active?: boolean;
  featured?: boolean;
}

export type UpdateProductDto = Partial<CreateProductDto>;

export interface AddProductImageDto {
  url: string;
  altText?: string | null;
  color?: string | null;
  position?: number;
  isPrimary?: boolean;
}

export interface UpdateProductImageDto {
  altText?: string | null;
  color?: string | null;
  position?: number;
  isPrimary?: boolean;
}

export interface ApiResult<T> {
  data: T;
  /** `true` quando os dados vieram do catálogo de demonstração (API offline em dev). */
  demo: boolean;
}

export type ProductsApiErrorCode =
  | "UNAUTHORIZED"
  | "VALIDATION"
  | "NOT_FOUND"
  | "CONFLICT"
  | "OFFLINE"
  | "DEMO_READ_ONLY"
  | "UNKNOWN";

export class ProductsApiError extends Error {
  readonly code: ProductsApiErrorCode;
  readonly status: number | null;

  constructor(code: ProductsApiErrorCode, message: string, status: number | null = null) {
    super(message);
    this.name = "ProductsApiError";
    this.code = code;
    this.status = status;
  }
}

export const MAX_IMAGE_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB (PBI #17)
export const ALLOWED_IMAGE_MIME_TYPES = ["image/jpeg", "image/pjpeg", "image/png", "image/webp"];

const SESSION_EXPIRED_MESSAGE = "Sua sessão expirou. Entre novamente.";
const OFFLINE_MESSAGE =
  "Não foi possível conectar ao servidor. Verifique sua internet e tente de novo.";
const DEMO_READ_ONLY_MESSAGE =
  "Modo demonstração: a API está offline e as alterações não serão salvas.";
const DEMO_CONFLICT_MESSAGE =
  "Não é possível excluir fisicamente um produto que já possui pedidos vinculados. Utilize a desativação (active = false) para ocultá-lo do catálogo.";

export const DEMO_CATEGORIES: Category[] = OFFICIAL_STORE_CATEGORIES.map((category) => ({
  id: `demo-cat-${category.slug}`,
  name: category.name,
  slug: category.slug,
}));

function demoProduct(
  id: string,
  name: string,
  price: number,
  category: Category,
  options: { active?: boolean; featured?: boolean; stock?: number[] } = {}
): Product {
  const sizes = ["P", "M", "G"];
  return {
    id,
    name,
    description: null,
    price,
    active: options.active ?? true,
    featured: options.featured ?? false,
    categoryId: category.id,
    category,
    images: [],
    variants: (options.stock ?? []).map((stock, index) => ({
      id: `${id}-var-${index}`,
      size: sizes[index] ?? "ÚNICO",
      color: "Preto",
      stock,
    })),
  };
}

export const DEMO_PRODUCTS: Product[] = [
  demoProduct("demo-sutia-renda-noir", "Sutiã Renda Noir", 119.9, DEMO_CATEGORIES[1], {
    featured: true,
    stock: [3, 2, 0],
  }),
  demoProduct("demo-calcinha-algodao", "Calcinha Algodão Doce", 39.9, DEMO_CATEGORIES[4], {
    stock: [6, 7],
  }),
  demoProduct("demo-conjunto-microfibra", "Conjunto Microfibra Nude", 149.9, DEMO_CATEGORIES[0], {
    stock: [1, 1],
  }),
  demoProduct("demo-baby-doll-cetim", "Baby Doll Cetim Vinho", 129.9, DEMO_CATEGORIES[2], {
    active: false,
    featured: true,
    stock: [4],
  }),
];

/**
 * Peças do catálogo de demonstração que possuem pedidos vinculados para
 * simular a regra de negócio RN04 (`409 Conflict`) quando a API está offline.
 */
const DEMO_PRODUCTS_WITH_ORDERS = new Set<string>([
  "demo-sutia-renda-noir",
  "demo-conjunto-microfibra",
]);

function cloneDemoProducts(source: Product[]): Product[] {
  return source.map((item) => ({
    ...item,
    category: item.category ? { ...item.category } : null,
    images: item.images.map((img) => ({ ...img })),
    variants: item.variants.map((v) => ({ ...v })),
  }));
}

let demoProductsStore: Product[] = cloneDemoProducts(DEMO_PRODUCTS);

export function resetDemoProductsStore(): void {
  demoProductsStore = cloneDemoProducts(DEMO_PRODUCTS);
}

export function applyDemoCreateProduct(dto: CreateProductDto): Product {
  const normalized = normalizeDto(dto);
  const category =
    DEMO_CATEGORIES.find((cat) => cat.id === normalized.categoryId) ?? DEMO_CATEGORIES[0] ?? null;

  const created: Product = {
    id: `demo-prod-${Date.now()}`,
    name: normalized.name ?? dto.name.trim(),
    description: normalized.description ?? null,
    price: Number(normalized.price ?? dto.price),
    active: normalized.active ?? true,
    featured: normalized.featured ?? false,
    categoryId: category?.id ?? normalized.categoryId ?? null,
    category,
    images: [],
    variants: [],
  };

  demoProductsStore = [created, ...demoProductsStore];
  return created;
}

export function applyDemoUpdateProduct(id: string, dto: UpdateProductDto): Product {
  const normalized = normalizeDto(dto);
  const existing = demoProductsStore.find((item) => item.id === id);
  if (!existing) {
    throw new ProductsApiError("NOT_FOUND", "Produto não encontrado.", 404);
  }

  const nextCategoryId =
    normalized.categoryId !== undefined ? normalized.categoryId : existing.categoryId;
  const nextCategory =
    DEMO_CATEGORIES.find((cat) => cat.id === nextCategoryId) ?? existing.category;

  const updated: Product = {
    ...existing,
    ...(normalized.name !== undefined ? { name: normalized.name } : {}),
    ...(normalized.description !== undefined ? { description: normalized.description } : {}),
    ...(normalized.price !== undefined ? { price: Number(normalized.price) } : {}),
    ...(normalized.active !== undefined ? { active: normalized.active } : {}),
    ...(normalized.featured !== undefined ? { featured: normalized.featured } : {}),
    categoryId: nextCategoryId,
    category: nextCategory,
  };

  demoProductsStore = demoProductsStore.map((item) => (item.id === id ? updated : item));
  return updated;
}

export function applyDemoDeleteProduct(id: string): void {
  const existing = demoProductsStore.find((item) => item.id === id);
  if (!existing) {
    throw new ProductsApiError("NOT_FOUND", "Produto não encontrado.", 404);
  }
  if (DEMO_PRODUCTS_WITH_ORDERS.has(id)) {
    throw new ProductsApiError("CONFLICT", DEMO_CONFLICT_MESSAGE, 409);
  }
  demoProductsStore = demoProductsStore.filter((item) => item.id !== id);
}

export function applyDemoAddProductImage(
  productId: string,
  dto: AddProductImageDto
): ProductImageSummary {
  const existing = demoProductsStore.find((item) => item.id === productId);
  if (!existing) {
    throw new ProductsApiError("NOT_FOUND", "Produto não encontrado.", 404);
  }

  const trimmedUrl = dto.url.trim();
  if (!trimmedUrl) {
    throw new ProductsApiError("VALIDATION", "A URL ou arquivo da foto é obrigatório.", 400);
  }

  const altText = dto.altText?.trim() ? dto.altText.trim() : existing.name;
  const color = dto.color?.trim() ? dto.color.trim() : null;
  const wantsPrimary = dto.isPrimary === true || dto.position === 0;

  const newImage: ProductImageSummary = {
    id: `demo-img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    url: trimmedUrl,
    altText,
    color,
    position: wantsPrimary ? 0 : existing.images.length,
  };

  const nextImages = wantsPrimary
    ? [newImage, ...existing.images].map((img, idx) => ({ ...img, position: idx }))
    : [...existing.images, newImage].map((img, idx) => ({ ...img, position: idx }));

  demoProductsStore = demoProductsStore.map((item) =>
    item.id === productId ? { ...item, images: nextImages } : item
  );

  return nextImages.find((img) => img.id === newImage.id) ?? newImage;
}

export function applyDemoUpdateProductImage(
  productId: string,
  imageId: string,
  dto: UpdateProductImageDto
): ProductImageSummary {
  const existing = demoProductsStore.find((item) => item.id === productId);
  if (!existing) {
    throw new ProductsApiError("NOT_FOUND", "Produto não encontrado.", 404);
  }

  const target = existing.images.find((img) => img.id === imageId);
  if (!target) {
    throw new ProductsApiError("NOT_FOUND", "Foto não encontrada para este produto.", 404);
  }

  const nextAltText =
    dto.altText !== undefined
      ? dto.altText?.trim()
        ? dto.altText.trim()
        : existing.name
      : target.altText;

  const nextColor =
    dto.color !== undefined
      ? dto.color?.trim()
        ? dto.color.trim()
        : null
      : (target.color ?? null);

  const wantsPrimary = dto.isPrimary === true || dto.position === 0;
  let nextImages: ProductImageSummary[];

  if (wantsPrimary || dto.position !== undefined) {
    const desiredIndex = wantsPrimary ? 0 : Math.max(0, dto.position ?? 0);
    const others = existing.images.filter((img) => img.id !== imageId);
    const clampedIndex = Math.min(desiredIndex, others.length);
    const copy = [...others];
    copy.splice(clampedIndex, 0, { ...target, altText: nextAltText, color: nextColor });
    nextImages = copy.map((img, idx) => ({ ...img, position: idx }));
  } else {
    nextImages = existing.images.map((img) =>
      img.id === imageId ? { ...img, altText: nextAltText, color: nextColor } : img
    );
  }

  demoProductsStore = demoProductsStore.map((item) =>
    item.id === productId ? { ...item, images: nextImages } : item
  );

  return nextImages.find((img) => img.id === imageId)!;
}

export function applyDemoDeleteProductImage(productId: string, imageId: string): void {
  const existing = demoProductsStore.find((item) => item.id === productId);
  if (!existing) {
    throw new ProductsApiError("NOT_FOUND", "Produto não encontrado.", 404);
  }

  const hasImage = existing.images.some((img) => img.id === imageId);
  if (!hasImage) {
    throw new ProductsApiError("NOT_FOUND", "Foto não encontrada para este produto.", 404);
  }

  const nextImages = existing.images
    .filter((img) => img.id !== imageId)
    .map((img, idx) => ({ ...img, position: idx }));

  demoProductsStore = demoProductsStore.map((item) =>
    item.id === productId ? { ...item, images: nextImages } : item
  );
}

export function validateProductImageFile(file: Pick<File, "type" | "size" | "name">): void {
  if (!ALLOWED_IMAGE_MIME_TYPES.includes(file.type)) {
    throw new ProductsApiError(
      "VALIDATION",
      "Formato de arquivo inválido. Apenas JPG, PNG e WEBP são permitidos.",
      400
    );
  }
  if (file.size > MAX_IMAGE_FILE_SIZE_BYTES) {
    throw new ProductsApiError(
      "VALIDATION",
      "O arquivo excede o tamanho máximo permitido de 10 MB.",
      400
    );
  }
}

function isDemoFallbackEnabled(): boolean {
  return import.meta.env.DEV === true;
}

function buildHeaders(withBody: boolean): Record<string, string> {
  const headers: Record<string, string> = {};
  if (withBody) {
    headers["Content-Type"] = "application/json";
  }
  const token = getAdminSession()?.token;
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function readErrorMessage(response: Response): Promise<string | null> {
  const body = (await response.json().catch(() => null)) as {
    error?: unknown;
    message?: unknown;
  } | null;
  if (body && typeof body.error === "string" && body.error.trim()) {
    return body.error;
  }
  if (body && typeof body.message === "string" && body.message.trim()) {
    return body.message;
  }
  return null;
}

/** Erro de conexão: `fetch` rejeitou ou o proxy respondeu 5xx sem a mensagem JSON da API. */
class OfflineSignal extends Error {}

async function handleHttpResponse<T>(response: Response): Promise<T> {
  if (response.ok) {
    return (await response.json().catch(() => undefined)) as T;
  }

  const apiMessage = await readErrorMessage(response);

  if (response.status === 401 || response.status === 403) {
    clearAdminSession();
    throw new ProductsApiError("UNAUTHORIZED", SESSION_EXPIRED_MESSAGE, response.status);
  }
  if (response.status >= 500 && !apiMessage) {
    throw new OfflineSignal();
  }

  const fallbackMessage = "Não foi possível concluir a operação. Tente de novo.";
  const code: ProductsApiErrorCode =
    response.status === 400
      ? "VALIDATION"
      : response.status === 404
        ? "NOT_FOUND"
        : response.status === 409
          ? "CONFLICT"
          : "UNKNOWN";

  throw new ProductsApiError(code, apiMessage ?? fallbackMessage, response.status);
}

async function request<T>(
  path: string,
  init: { method?: string; body?: unknown } = {}
): Promise<T> {
  const hasBody = init.body !== undefined;
  let response: Response;

  try {
    response = await fetch(path, {
      method: init.method ?? "GET",
      headers: buildHeaders(hasBody),
      ...(hasBody ? { body: JSON.stringify(init.body) } : {}),
    });
  } catch {
    throw new OfflineSignal();
  }

  return handleHttpResponse<T>(response);
}

async function read<T>(path: string, demoData: () => T): Promise<ApiResult<T>> {
  try {
    return { data: await request<T>(path), demo: false };
  } catch (error) {
    if (error instanceof OfflineSignal) {
      if (isDemoFallbackEnabled()) {
        return { data: demoData(), demo: true };
      }
      throw new ProductsApiError("OFFLINE", OFFLINE_MESSAGE);
    }
    throw error;
  }
}

async function mutate<T>(path: string, method: string, body?: unknown): Promise<T> {
  try {
    return await request<T>(path, { method, body });
  } catch (error) {
    if (error instanceof OfflineSignal) {
      throw isDemoFallbackEnabled()
        ? new ProductsApiError("DEMO_READ_ONLY", DEMO_READ_ONLY_MESSAGE)
        : new ProductsApiError("OFFLINE", OFFLINE_MESSAGE);
    }
    throw error;
  }
}

type ApiProduct = Omit<Product, "price"> & { price: number | string };

function normalizeProduct(raw: ApiProduct): Product {
  return {
    ...raw,
    description: raw.description ?? null,
    price: Number(raw.price),
    categoryId: raw.categoryId ?? null,
    category: raw.category ?? null,
    images: [...(raw.images ?? [])]
      .sort((a, b) => a.position - b.position)
      .map((img) => ({ ...img, color: img.color ?? null })),
    variants: raw.variants ?? [],
  };
}

function normalizeDto(dto: UpdateProductDto): UpdateProductDto {
  const payload: UpdateProductDto = {};
  if (dto.name !== undefined) payload.name = dto.name.trim();
  if (dto.description !== undefined) {
    const description = dto.description?.trim() ?? "";
    payload.description = description ? description : null;
  }
  if (dto.price !== undefined) payload.price = dto.price;
  if (dto.categoryId !== undefined) payload.categoryId = dto.categoryId;
  if (dto.active !== undefined) payload.active = dto.active;
  if (dto.featured !== undefined) payload.featured = dto.featured;
  return payload;
}

const productPath = (id: string) => `/api/products/${encodeURIComponent(id)}`;
const productImagesPath = (productId: string) =>
  `/api/products/${encodeURIComponent(productId)}/images`;
const productImageItemPath = (productId: string, imageId: string) =>
  `/api/products/${encodeURIComponent(productId)}/images/${encodeURIComponent(imageId)}`;

export async function getAdminProducts(): Promise<ApiResult<Product[]>> {
  const result = await read<ApiProduct[]>("/api/admin/products", () => demoProductsStore);
  return {
    ...result,
    data: result.demo ? cloneDemoProducts(demoProductsStore) : result.data.map(normalizeProduct),
  };
}

export async function getAdminProductById(id: string): Promise<ApiResult<Product>> {
  const result = await read<ApiProduct | null>(
    `/api/admin/products/${encodeURIComponent(id)}`,
    () => demoProductsStore.find((p) => p.id === id) ?? null
  );
  if (!result.data) {
    throw new ProductsApiError("NOT_FOUND", "Produto não encontrado.", 404);
  }
  return { demo: result.demo, data: normalizeProduct(result.data) };
}

export async function getCategories(): Promise<ApiResult<Category[]>> {
  return read<Category[]>("/api/categories", () => DEMO_CATEGORIES);
}

export async function createCategory(name: string): Promise<Category> {
  return mutate<Category>("/api/categories", "POST", { name: name.trim() });
}

export async function updateCategory(id: string, name: string): Promise<Category> {
  return mutate<Category>(`/api/categories/${encodeURIComponent(id)}`, "PATCH", {
    name: name.trim(),
  });
}

export async function deleteCategory(id: string): Promise<void> {
  await mutate<unknown>(`/api/categories/${encodeURIComponent(id)}`, "DELETE");
}

export async function createProduct(dto: CreateProductDto): Promise<Product> {
  return normalizeProduct(await mutate<ApiProduct>("/api/products", "POST", normalizeDto(dto)));
}

export async function updateProduct(id: string, dto: UpdateProductDto): Promise<Product> {
  return normalizeProduct(await mutate<ApiProduct>(productPath(id), "PATCH", normalizeDto(dto)));
}

export async function toggleProductActive(id: string, active: boolean): Promise<Product> {
  return updateProduct(id, { active });
}

export async function deleteProduct(id: string): Promise<void> {
  await mutate<unknown>(productPath(id), "DELETE");
}

export async function uploadProductImageFile(
  productId: string,
  file: File,
  options: { altText?: string | null; color?: string | null; isPrimary?: boolean } = {}
): Promise<ProductImageSummary> {
  validateProductImageFile(file);

  const formData = new FormData();
  formData.append("image", file);
  if (options.altText && options.altText.trim()) {
    formData.append("altText", options.altText.trim());
  }
  if (options.color && options.color.trim()) {
    formData.append("color", options.color.trim());
  }
  if (options.isPrimary) {
    formData.append("isPrimary", "true");
  }

  let response: Response;
  try {
    response = await fetch(productImagesPath(productId), {
      method: "POST",
      headers: buildHeaders(false),
      body: formData,
    });
  } catch {
    throw isDemoFallbackEnabled()
      ? new ProductsApiError("DEMO_READ_ONLY", DEMO_READ_ONLY_MESSAGE)
      : new ProductsApiError("OFFLINE", OFFLINE_MESSAGE);
  }

  try {
    return await handleHttpResponse<ProductImageSummary>(response);
  } catch (error) {
    if (error instanceof OfflineSignal) {
      throw isDemoFallbackEnabled()
        ? new ProductsApiError("DEMO_READ_ONLY", DEMO_READ_ONLY_MESSAGE)
        : new ProductsApiError("OFFLINE", OFFLINE_MESSAGE);
    }
    throw error;
  }
}

export async function addProductImageByUrl(
  productId: string,
  dto: AddProductImageDto
): Promise<ProductImageSummary> {
  const trimmedUrl = dto.url.trim();
  if (!trimmedUrl) {
    throw new ProductsApiError("VALIDATION", "Informe uma URL válida para a foto.", 400);
  }
  return mutate<ProductImageSummary>(productImagesPath(productId), "POST", {
    url: trimmedUrl,
    ...(dto.altText !== undefined ? { altText: dto.altText } : {}),
    ...(dto.color !== undefined ? { color: dto.color } : {}),
    ...(dto.position !== undefined ? { position: dto.position } : {}),
    ...(dto.isPrimary !== undefined ? { isPrimary: dto.isPrimary } : {}),
  });
}

export async function updateProductImage(
  productId: string,
  imageId: string,
  dto: UpdateProductImageDto
): Promise<ProductImageSummary> {
  return mutate<ProductImageSummary>(productImageItemPath(productId, imageId), "PATCH", dto);
}

export async function deleteProductImage(productId: string, imageId: string): Promise<void> {
  await mutate<unknown>(productImageItemPath(productId, imageId), "DELETE");
}

/**
 * Converte o preço digitado pela empresária ("119,90", "R$ 1.234,56", "99.9")
 * para número. Retorna `NaN` quando o texto não é um preço válido.
 */
export function parsePriceInput(raw: string): number {
  let text = raw.replace(/R\$/i, "").replace(/\s/g, "");
  if (!text) return Number.NaN;
  if (text.includes(",")) {
    text = text.replace(/\./g, "").replace(",", ".");
  }
  return /^\d+(\.\d+)?$/.test(text) ? Number(text) : Number.NaN;
}

export function formatPriceBRL(value: number): string {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function getTotalStock(product: Pick<Product, "variants">): number {
  return product.variants.reduce((total, variant) => total + variant.stock, 0);
}

function matchesStatus(product: Product, status: ProductStatusFilter): boolean {
  if (status === "active") return product.active;
  if (status === "hidden") return !product.active;
  if (status === "featured") return product.featured;
  return true;
}

export function filterProducts(products: Product[], filter: ProductFilter = {}): Product[] {
  const status = filter.status ?? "all";
  const search = filter.search?.trim().toLocaleLowerCase("pt-BR") ?? "";
  return products.filter(
    (product) =>
      matchesStatus(product, status) &&
      (!search || product.name.toLocaleLowerCase("pt-BR").includes(search))
  );
}

export function countProductsByStatus(products: Product[]): Record<ProductStatusFilter, number> {
  return {
    all: products.length,
    active: products.filter((p) => p.active).length,
    hidden: products.filter((p) => !p.active).length,
    featured: products.filter((p) => p.featured).length,
  };
}
