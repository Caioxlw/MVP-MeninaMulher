import { ColorOption, ColorVisualType, PrismaClient } from "@prisma/client";
import { prisma } from "../lib/prisma";

export interface CreateColorData {
  name: string;
  slug: string;
  visualType: ColorVisualType;
  hexPrimary: string | null;
  hexSecondary: string | null;
  patternImageUrl: string | null;
}

export class ColorRepository {
  private readonly db: PrismaClient;

  constructor(dbClient: PrismaClient = prisma) {
    this.db = dbClient;
  }

  async findAll(search?: string): Promise<ColorOption[]> {
    const term = search?.trim();
    return this.db.colorOption.findMany({
      where: term
        ? {
            OR: [
              { name: { contains: term, mode: "insensitive" } },
              { slug: { contains: term.toLowerCase(), mode: "insensitive" } },
            ],
          }
        : undefined,
      orderBy: { name: "asc" },
    });
  }

  async findBySlug(slug: string): Promise<ColorOption | null> {
    return this.db.colorOption.findUnique({ where: { slug } });
  }

  async create(data: CreateColorData): Promise<ColorOption> {
    return this.db.colorOption.create({ data });
  }
}
