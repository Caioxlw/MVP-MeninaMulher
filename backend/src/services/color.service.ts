import { ColorOption, ColorVisualType, Prisma } from "@prisma/client";
import { emitCatalogUpdated } from "../lib/realtime";
import { ColorRepository } from "../repositories/color.repository";

const HEX_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/;

export class ColorError extends Error {
  public readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "ColorError";
    this.statusCode = statusCode;
  }
}

export interface CreateColorInput {
  name?: unknown;
  visualType?: unknown;
  hexPrimary?: unknown;
  hexSecondary?: unknown;
  patternImageUrl?: unknown;
}

export function slugifyColorName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const SAFE_UPLOAD_PATH_REGEX = /^\/uploads\/[a-zA-Z0-9._-]+$/;

function isValidPatternUrl(url: string): boolean {
  if (url.length > 512 || /[\s"'()\\]/.test(url)) return false;
  if (SAFE_UPLOAD_PATH_REGEX.test(url)) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export class ColorService {
  private readonly colorRepo: ColorRepository;

  constructor(colorRepo: ColorRepository = new ColorRepository()) {
    this.colorRepo = colorRepo;
  }

  async listColors(search?: string): Promise<ColorOption[]> {
    return this.colorRepo.findAll(search);
  }

  async createColor(input: CreateColorInput): Promise<ColorOption> {
    const rawName = typeof input.name === "string" ? input.name.trim().replace(/\s+/g, " ") : "";
    if (!rawName || rawName.length < 2 || rawName.length > 60) {
      throw new ColorError("O nome da cor deve ter entre 2 e 60 caracteres.", 400);
    }

    const slug = slugifyColorName(rawName);
    if (!slug) {
      throw new ColorError("Nome de cor inválido.", 400);
    }

    const visualType = (input.visualType ?? "SOLID") as ColorVisualType;
    if (!["SOLID", "BICOLOR", "PATTERN"].includes(visualType)) {
      throw new ColorError("Tipo visual inválido. Use SOLID, BICOLOR ou PATTERN.", 400);
    }

    let hexPrimary: string | null = null;
    let hexSecondary: string | null = null;
    let patternImageUrl: string | null = null;

    if (visualType === "SOLID" || visualType === "BICOLOR") {
      const primary =
        typeof input.hexPrimary === "string" ? input.hexPrimary.trim().toUpperCase() : "";
      if (!HEX_COLOR_REGEX.test(primary)) {
        throw new ColorError("Informe um código hexadecimal principal válido (ex.: #1D4ED8).", 400);
      }
      hexPrimary = primary;
    }

    if (visualType === "BICOLOR") {
      const secondary =
        typeof input.hexSecondary === "string" ? input.hexSecondary.trim().toUpperCase() : "";
      if (!HEX_COLOR_REGEX.test(secondary)) {
        throw new ColorError(
          "Informe um código hexadecimal secundário válido para cor bicolor.",
          400
        );
      }
      hexSecondary = secondary;
    }

    if (visualType === "PATTERN") {
      const url = typeof input.patternImageUrl === "string" ? input.patternImageUrl.trim() : "";
      if (!url || !isValidPatternUrl(url)) {
        throw new ColorError("Informe uma imagem ou URL válida para a estampa.", 400);
      }
      patternImageUrl = url;
    }

    const existing = await this.colorRepo.findBySlug(slug);
    if (existing) {
      throw new ColorError(`A cor "${rawName}" já está cadastrada na paleta.`, 409);
    }

    try {
      const created = await this.colorRepo.create({
        name: rawName,
        slug,
        visualType,
        hexPrimary,
        hexSecondary,
        patternImageUrl,
      });
      emitCatalogUpdated({
        action: "created",
        entity: "color",
        colorId: created.id,
      });
      return created;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ColorError(`A cor "${rawName}" já está cadastrada na paleta.`, 409);
      }
      throw error;
    }
  }
}
