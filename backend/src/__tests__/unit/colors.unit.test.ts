import { describe, expect, it, vi } from "vitest";
import { ColorError, ColorService } from "../../services/color.service";

describe("ColorService — Unit (Task #262)", () => {
  const createRepoMock = () => ({
    findAll: vi.fn(),
    findBySlug: vi.fn(),
    create: vi.fn(),
  });

  it("valida cor SOLID com hexPrimary válido e gera slug sem acento", async () => {
    const repo = createRepoMock();
    repo.findBySlug.mockResolvedValue(null);
    repo.create.mockImplementation(async (data) => ({ id: "c1", ...data }));

    const service = new ColorService(repo as any);
    const created = await service.createColor({
      name: "  Azul   Pétala ",
      visualType: "SOLID",
      hexPrimary: "#1d4ed8",
    });

    expect(created.name).toBe("Azul Pétala");
    expect(created.slug).toBe("azul-petala");
    expect(created.hexPrimary).toBe("#1D4ED8");
    expect(created.hexSecondary).toBeNull();
    expect(created.patternImageUrl).toBeNull();
  });

  it("rejeita BICOLOR sem hexSecondary", async () => {
    const repo = createRepoMock();
    const service = new ColorService(repo as any);

    await expect(
      service.createColor({
        name: "Preto + Vermelho",
        visualType: "BICOLOR",
        hexPrimary: "#23101B",
      })
    ).rejects.toThrow(ColorError);
  });

  it("rejeita PATTERN sem patternImageUrl válida", async () => {
    const repo = createRepoMock();
    const service = new ColorService(repo as any);

    await expect(
      service.createColor({
        name: "Poá",
        visualType: "PATTERN",
        patternImageUrl: "javascript:alert(1)",
      })
    ).rejects.toThrow(ColorError);
  });

  it("rejeita cor duplicada com status 409", async () => {
    const repo = createRepoMock();
    repo.findBySlug.mockResolvedValue({ id: "existing", name: "Nude", slug: "nude" });
    const service = new ColorService(repo as any);

    await expect(
      service.createColor({
        name: "Nude",
        visualType: "SOLID",
        hexPrimary: "#E5C3B5",
      })
    ).rejects.toMatchObject({ statusCode: 409 });
  });
});
