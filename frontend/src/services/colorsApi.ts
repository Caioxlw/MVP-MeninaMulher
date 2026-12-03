export type ColorVisualType = "SOLID" | "BICOLOR" | "PATTERN";

function getAdminToken(): string | null {
  try {
    const direct = localStorage.getItem("menina_mulher_admin_token");
    if (direct) return direct;
    const rawSession = localStorage.getItem("menina_mulher_admin_session");
    if (rawSession) {
      const parsed = JSON.parse(rawSession) as { token?: string };
      if (typeof parsed.token === "string" && parsed.token) return parsed.token;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export interface ColorOption {
  id: string;
  name: string;
  slug: string;
  visualType: ColorVisualType;
  hexPrimary: string | null;
  hexSecondary: string | null;
  patternImageUrl: string | null;
}

export interface CreateColorInput {
  name: string;
  visualType: ColorVisualType;
  hexPrimary: string | null;
  hexSecondary: string | null;
  patternImageUrl: string | null;
}

const API_BASE_URL = (import.meta.env.VITE_API_URL ?? "http://localhost:3001").replace(/\/$/, "");

export const DEFAULT_COLOR_OPTIONS: ColorOption[] = [
  {
    id: "seed-preto",
    name: "Preto",
    slug: "preto",
    visualType: "SOLID",
    hexPrimary: "#23101B",
    hexSecondary: null,
    patternImageUrl: null,
  },
  {
    id: "seed-branco",
    name: "Branco",
    slug: "branco",
    visualType: "SOLID",
    hexPrimary: "#FFFFFF",
    hexSecondary: null,
    patternImageUrl: null,
  },
  {
    id: "seed-nude",
    name: "Nude",
    slug: "nude",
    visualType: "SOLID",
    hexPrimary: "#E5C3B5",
    hexSecondary: null,
    patternImageUrl: null,
  },
  {
    id: "seed-bege",
    name: "Bege",
    slug: "bege",
    visualType: "SOLID",
    hexPrimary: "#D9C3B0",
    hexSecondary: null,
    patternImageUrl: null,
  },
  {
    id: "seed-chocolate",
    name: "Chocolate",
    slug: "chocolate",
    visualType: "SOLID",
    hexPrimary: "#5C3A28",
    hexSecondary: null,
    patternImageUrl: null,
  },
  {
    id: "seed-vermelho-rubi",
    name: "Vermelho Rubi",
    slug: "vermelho-rubi",
    visualType: "SOLID",
    hexPrimary: "#B91C1C",
    hexSecondary: null,
    patternImageUrl: null,
  },
  {
    id: "seed-vinho",
    name: "Vinho",
    slug: "vinho",
    visualType: "SOLID",
    hexPrimary: "#520139",
    hexSecondary: null,
    patternImageUrl: null,
  },
  {
    id: "seed-marsala",
    name: "Marsala",
    slug: "marsala",
    visualType: "SOLID",
    hexPrimary: "#7C2D3A",
    hexSecondary: null,
    patternImageUrl: null,
  },
  {
    id: "seed-rosa",
    name: "Rosa",
    slug: "rosa",
    visualType: "SOLID",
    hexPrimary: "#F5CCD0",
    hexSecondary: null,
    patternImageUrl: null,
  },
  {
    id: "seed-rosa-petala",
    name: "Rosa Pétala",
    slug: "rosa-petala",
    visualType: "SOLID",
    hexPrimary: "#F4A9C1",
    hexSecondary: null,
    patternImageUrl: null,
  },
  {
    id: "seed-rose",
    name: "Rosé",
    slug: "rose",
    visualType: "SOLID",
    hexPrimary: "#E8B4B8",
    hexSecondary: null,
    patternImageUrl: null,
  },
  {
    id: "seed-lilas",
    name: "Lilás",
    slug: "lilas",
    visualType: "SOLID",
    hexPrimary: "#C084FC",
    hexSecondary: null,
    patternImageUrl: null,
  },
  {
    id: "seed-azul-royal",
    name: "Azul Royal",
    slug: "azul-royal",
    visualType: "SOLID",
    hexPrimary: "#1D4ED8",
    hexSecondary: null,
    patternImageUrl: null,
  },
  {
    id: "seed-azul-marinho",
    name: "Azul Marinho",
    slug: "azul-marinho",
    visualType: "SOLID",
    hexPrimary: "#1E3A8A",
    hexSecondary: null,
    patternImageUrl: null,
  },
  {
    id: "seed-verde-esmeralda",
    name: "Verde Esmeralda",
    slug: "verde-esmeralda",
    visualType: "SOLID",
    hexPrimary: "#047857",
    hexSecondary: null,
    patternImageUrl: null,
  },
  {
    id: "seed-amarelo-manteiga",
    name: "Amarelo Manteiga",
    slug: "amarelo-manteiga",
    visualType: "SOLID",
    hexPrimary: "#FDE68A",
    hexSecondary: null,
    patternImageUrl: null,
  },
  {
    id: "seed-grafite",
    name: "Grafite",
    slug: "grafite",
    visualType: "SOLID",
    hexPrimary: "#6F4F64",
    hexSecondary: null,
    patternImageUrl: null,
  },
  {
    id: "seed-preto-vermelho",
    name: "Preto + Vermelho",
    slug: "preto-vermelho",
    visualType: "BICOLOR",
    hexPrimary: "#23101B",
    hexSecondary: "#B91C1C",
    patternImageUrl: null,
  },
  {
    id: "seed-preto-nude",
    name: "Preto + Nude",
    slug: "preto-nude",
    visualType: "BICOLOR",
    hexPrimary: "#23101B",
    hexSecondary: "#E5C3B5",
    patternImageUrl: null,
  },
  {
    id: "seed-branco-rosa",
    name: "Branco + Rosa",
    slug: "branco-rosa",
    visualType: "BICOLOR",
    hexPrimary: "#FFFFFF",
    hexSecondary: "#F5CCD0",
    patternImageUrl: null,
  },
];

export function normalizeColorKey(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

let cachedColors: ColorOption[] = [...DEFAULT_COLOR_OPTIONS];

export function getCachedColors(): ColorOption[] {
  return cachedColors;
}

export function syncColorCache(colors: ColorOption[]): void {
  if (!colors.length) return;
  const bySlug = new Map<string, ColorOption>();
  for (const c of cachedColors) bySlug.set(c.slug, c);
  for (const c of colors) bySlug.set(c.slug, c);
  cachedColors = Array.from(bySlug.values()).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

export function resolveColorOption(
  colorName?: string | null,
  palette: ColorOption[] = cachedColors
): ColorOption | null {
  if (!colorName?.trim()) return null;
  const key = normalizeColorKey(colorName);
  return palette.find((c) => c.slug === key || normalizeColorKey(c.name) === key) ?? null;
}

export async function fetchColors(search?: string): Promise<ColorOption[]> {
  const query = search?.trim() ? `?search=${encodeURIComponent(search.trim())}` : "";
  try {
    const response = await fetch(`${API_BASE_URL}/api/colors${query}`, {
      headers: { Accept: "application/json" },
    });
    if (!response.ok) return cachedColors;
    const body = (await response.json()) as { data?: ColorOption[] };
    const list = Array.isArray(body.data) ? body.data : [];
    if (!search?.trim() && list.length > 0) {
      cachedColors = list;
    } else if (list.length > 0) {
      syncColorCache(list);
    }
    return list.length > 0 ? list : cachedColors;
  } catch {
    return cachedColors;
  }
}

export async function createColorOption(input: CreateColorInput): Promise<ColorOption> {
  const token = getAdminToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetch(`${API_BASE_URL}/api/admin/colors`, {
    method: "POST",
    headers,
    body: JSON.stringify(input),
  });

  const body = (await response.json().catch(() => ({}))) as { data?: ColorOption; error?: string };
  if (!response.ok || !body.data) {
    throw new Error(body.error ?? "Não foi possível cadastrar a cor.");
  }

  syncColorCache([body.data]);
  return body.data;
}

/**
 * Recorta/redimensiona uma imagem em 40x40px no navegador e envia via POST /api/upload.
 * Fallback: envia o arquivo original caso o ambiente não suporte canvas (ex.: jsdom).
 */
export async function uploadColorPatternSwatch(file: File): Promise<string> {
  const token = getAdminToken();
  let fileToUpload: Blob | File = file;
  try {
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    canvas.width = 40;
    canvas.height = 40;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      const side = Math.min(bitmap.width, bitmap.height);
      const sx = (bitmap.width - side) / 2;
      const sy = (bitmap.height - side) / 2;
      ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, 40, 40);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
      if (blob) fileToUpload = new File([blob], "swatch-40x40.png", { type: "image/png" });
    }
    bitmap.close?.();
  } catch {
    // shortcut: fallback para arquivo original quando createImageBitmap/canvas não está disponível
  }

  const formData = new FormData();
  formData.append("image", fileToUpload);

  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetch(`${API_BASE_URL}/api/upload`, {
    method: "POST",
    headers,
    body: formData,
  });

  const body = (await response.json().catch(() => ({}))) as {
    file?: { url?: string };
    message?: string;
    error?: string;
  };
  if (!response.ok || !body.file?.url) {
    throw new Error(body.message ?? body.error ?? "Não foi possível enviar a imagem da estampa.");
  }

  return body.file.url;
}
