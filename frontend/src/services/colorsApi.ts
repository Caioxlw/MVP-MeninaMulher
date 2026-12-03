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

const BASE_COLOR_GUESS_MAP: Record<string, string> = {
  preto: "#23101B",
  branco: "#FFFFFF",
  "off-white": "#FAF7F2",
  offwhite: "#FAF7F2",
  champagne: "#F3E5D8",
  creme: "#F5ECD9",
  marfim: "#FFFFF0",
  nude: "#E5C3B5",
  bege: "#D9C3B0",
  areia: "#DFC9B4",
  caramelo: "#B87333",
  terracota: "#C25E44",
  chocolate: "#5C3A28",
  marrom: "#6B4423",
  cafe: "#4B2E1E",
  vermelho: "#DC2626",
  rubi: "#B91C1C",
  cereja: "#C81E4A",
  vinho: "#520139",
  bordo: "#6B0F2B",
  marsala: "#7C2D3A",
  coral: "#F97362",
  salmao: "#FA9B8A",
  rosa: "#F472B6",
  rose: "#E8B4B8",
  petala: "#F4A9C1",
  fucsia: "#D946EF",
  magenta: "#D1025A",
  lilas: "#C084FC",
  lavanda: "#C4B5FD",
  roxo: "#7E22CE",
  uva: "#581C87",
  azul: "#2563EB",
  royal: "#1D4ED8",
  marinho: "#1E3A8A",
  tiffany: "#0D9488",
  turquesa: "#14B8A6",
  petroleo: "#0F4C5C",
  celeste: "#7DD3FC",
  verde: "#16A34A",
  esmeralda: "#047857",
  menta: "#6EE7B7",
  oliva: "#6B7B3A",
  militar: "#4B5320",
  amarelo: "#EAB308",
  manteiga: "#FDE68A",
  mostarda: "#CA8A04",
  dourado: "#D4AF37",
  ouro: "#D4AF37",
  laranja: "#EA580C",
  pessego: "#FDBA94",
  cinza: "#6B7280",
  grafite: "#4B5563",
  chumbo: "#374151",
  prata: "#C0C0C0",
};

function adjustHexTone(hex: string, lightDelta: number): string {
  if (lightDelta === 0) return hex;
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  let l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
  }

  l = Math.max(0.06, Math.min(0.95, l + lightDelta));
  const hue2rgb = (p: number, q: number, t: number) => {
    const tt = t < 0 ? t + 1 : t > 1 ? t - 1 : t;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const toHex = (v: number) =>
    Math.round(v * 255)
      .toString(16)
      .padStart(2, "0")
      .toUpperCase();

  return `#${toHex(hue2rgb(p, q, h + 1 / 3))}${toHex(hue2rgb(p, q, h))}${toHex(hue2rgb(p, q, h - 1 / 3))}`;
}

function guessSingleHex(part: string): string | null {
  const tokens = normalizeColorKey(part).split("-").filter(Boolean);
  if (!tokens.length) return null;

  let baseHex: string | null = null;
  for (const token of tokens) {
    if (BASE_COLOR_GUESS_MAP[token]) {
      baseHex = BASE_COLOR_GUESS_MAP[token];
      break;
    }
  }
  if (!baseHex) return null;

  let delta = 0;
  if (tokens.some((t) => ["suave", "claro", "clara", "bebe", "pastel", "leve"].includes(t))) {
    delta += 0.1;
  }
  if (tokens.some((t) => ["escuro", "escura", "profundo", "fechado", "intenso"].includes(t))) {
    delta -= 0.14;
  }
  return adjustHexTone(baseHex, delta);
}

export function guessColorFromName(rawName: string): {
  visualType?: "SOLID" | "BICOLOR";
  hexPrimary?: string;
  hexSecondary?: string;
} | null {
  const trimmed = rawName.trim();
  if (!trimmed) return null;

  const parts = trimmed.split(/\s*(?:\+|\/|\be\b)\s*/i).filter(Boolean);
  if (parts.length >= 2) {
    const primary = guessSingleHex(parts[0]);
    const secondary = guessSingleHex(parts[1]);
    if (primary && secondary) {
      return { visualType: "BICOLOR", hexPrimary: primary, hexSecondary: secondary };
    }
  }

  const single = guessSingleHex(trimmed);
  return single ? { visualType: "SOLID", hexPrimary: single } : null;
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
    if (!search?.trim()) {
      if (list.length > 0) cachedColors = list;
      return list.length > 0 ? list : cachedColors;
    }
    if (list.length > 0) syncColorCache(list);
    return list;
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
