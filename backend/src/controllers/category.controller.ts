import { Request, Response } from "express";
import { CategoryRepository } from "../repositories/category.repository";

function slugifyCategoryName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function parseCategoryName(rawName: unknown): { name: string; slug: string } {
  const name = typeof rawName === "string" ? rawName.trim() : "";
  if (name.length < 2 || name.length > 60) {
    throw new Error("O nome da categoria deve ter entre 2 e 60 caracteres.");
  }
  const slug = slugifyCategoryName(name);
  if (!slug) {
    throw new Error("Informe um nome válido para a categoria.");
  }
  return { name, slug };
}

/**
 * Controller HTTP de categorias (`/api/categories`).
 */
export class CategoryController {
  private readonly categoryRepository: CategoryRepository;

  constructor(categoryRepository: CategoryRepository = new CategoryRepository()) {
    this.categoryRepository = categoryRepository;
  }

  list = async (_req: Request, res: Response): Promise<void> => {
    try {
      const categories = await this.categoryRepository.findAll();
      res.status(200).json(categories);
    } catch {
      res.status(500).json({ error: "Erro ao listar categorias." });
    }
  };

  create = async (req: Request, res: Response): Promise<void> => {
    let parsed: { name: string; slug: string };
    try {
      parsed = parseCategoryName((req.body as { name?: unknown } | undefined)?.name);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Dados inválidos." });
      return;
    }

    try {
      const existing = await this.categoryRepository.findBySlug(parsed.slug);
      if (existing) {
        res.status(409).json({ error: `Já existe uma categoria com o nome "${existing.name}".` });
        return;
      }
      const created = await this.categoryRepository.create(parsed);
      res.status(201).json(created);
    } catch {
      res.status(500).json({ error: "Erro ao criar categoria." });
    }
  };

  update = async (req: Request, res: Response): Promise<void> => {
    const id = String(req.params?.id ?? "").trim();
    if (!id) {
      res.status(400).json({ error: "Identificador da categoria inválido." });
      return;
    }

    let parsed: { name: string; slug: string };
    try {
      parsed = parseCategoryName((req.body as { name?: unknown } | undefined)?.name);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Dados inválidos." });
      return;
    }

    try {
      const target = await this.categoryRepository.findById(id);
      if (!target) {
        res.status(404).json({ error: "Categoria não encontrada." });
        return;
      }

      const conflict = await this.categoryRepository.findBySlug(parsed.slug);
      if (conflict && conflict.id !== id) {
        res.status(409).json({ error: `Já existe uma categoria com o nome "${conflict.name}".` });
        return;
      }

      const updated = await this.categoryRepository.update(id, { name: parsed.name });
      res.status(200).json(updated);
    } catch {
      res.status(500).json({ error: "Erro ao atualizar categoria." });
    }
  };

  remove = async (req: Request, res: Response): Promise<void> => {
    const id = String(req.params?.id ?? "").trim();
    if (!id) {
      res.status(400).json({ error: "Identificador da categoria inválido." });
      return;
    }

    try {
      const target = await this.categoryRepository.findById(id);
      if (!target) {
        res.status(404).json({ error: "Categoria não encontrada." });
        return;
      }

      const linkedCount = await this.categoryRepository.countProducts(id);
      if (linkedCount > 0) {
        res.status(409).json({
          error: `Não é possível excluir "${target.name}" porque existem ${linkedCount} produto(s) vinculados a ela.`,
        });
        return;
      }

      await this.categoryRepository.delete(id);
      res.status(200).json({ message: "Categoria removida com sucesso." });
    } catch {
      res.status(500).json({ error: "Erro ao excluir categoria." });
    }
  };
}
