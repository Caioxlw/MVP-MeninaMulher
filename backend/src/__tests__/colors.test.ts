import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { signJwt } from "../lib/security";
import { app, prisma } from "../server";

describe("Integração HTTP — Paleta de Cores (Task #262)", () => {
  let adminToken: string;

  beforeAll(() => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || "test-jwt-secret-menina-mulher";
  });

  beforeEach(async () => {
    await (prisma as any).colorOption?.deleteMany?.();
    await prisma.user.deleteMany();

    const admin = await prisma.user.create({
      data: {
        name: "Admin Cores",
        email: "admin.cores@meninamulher.com",
        passwordHash: "hash-nao-usado-direto",
        role: "ADMIN",
      },
    });

    adminToken = signJwt({
      sub: admin.id,
      email: admin.email,
      role: admin.role,
    });
  });

  it("GET /api/colors retorna a lista pública de cores e permite busca por termo", async () => {
    await (prisma as any).colorOption.createMany({
      data: [
        {
          name: "Azul Royal",
          slug: "azul-royal",
          visualType: "SOLID",
          hexPrimary: "#1D4ED8",
        },
        {
          name: "Nude",
          slug: "nude",
          visualType: "SOLID",
          hexPrimary: "#E5C3B5",
        },
      ],
    });

    const allRes = await request(app).get("/api/colors");
    expect(allRes.status).toBe(200);
    expect(allRes.body.data).toHaveLength(2);

    const searchRes = await request(app).get("/api/colors?search=Nu");
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data).toHaveLength(1);
    expect(searchRes.body.data[0].name).toBe("Nude");
    expect(searchRes.body.data[0].hexPrimary).toBe("#E5C3B5");
  });

  it("POST /api/admin/colors exige autenticação de administradora (401)", async () => {
    const res = await request(app).post("/api/admin/colors").send({
      name: "Azul Royal",
      visualType: "SOLID",
      hexPrimary: "#1D4ED8",
    });

    expect(res.status).toBe(401);
  });

  it("POST /api/admin/colors cria cores SOLID, BICOLOR e PATTERN", async () => {
    const solidRes = await request(app)
      .post("/api/admin/colors")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        name: "Azul Royal",
        visualType: "SOLID",
        hexPrimary: "#1D4ED8",
      });

    expect(solidRes.status).toBe(201);
    expect(solidRes.body.data).toMatchObject({
      name: "Azul Royal",
      slug: "azul-royal",
      visualType: "SOLID",
      hexPrimary: "#1D4ED8",
    });

    const bicolorRes = await request(app)
      .post("/api/admin/colors")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        name: "Preto + Vermelho",
        visualType: "BICOLOR",
        hexPrimary: "#23101B",
        hexSecondary: "#B91C1C",
      });

    expect(bicolorRes.status).toBe(201);
    expect(bicolorRes.body.data).toMatchObject({
      name: "Preto + Vermelho",
      visualType: "BICOLOR",
      hexPrimary: "#23101B",
      hexSecondary: "#B91C1C",
    });

    const patternRes = await request(app)
      .post("/api/admin/colors")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        name: "Onça Clássica",
        visualType: "PATTERN",
        patternImageUrl: "https://cdn.meninamulher.com/swatches/onca-40x40.png",
      });

    expect(patternRes.status).toBe(201);
    expect(patternRes.body.data).toMatchObject({
      name: "Onça Clássica",
      visualType: "PATTERN",
      patternImageUrl: "https://cdn.meninamulher.com/swatches/onca-40x40.png",
    });
  });

  it("POST /api/admin/colors bloqueia cor duplicada (409) e hex inválido (400)", async () => {
    await request(app).post("/api/admin/colors").set("Authorization", `Bearer ${adminToken}`).send({
      name: "Nude",
      visualType: "SOLID",
      hexPrimary: "#E5C3B5",
    });

    const dupRes = await request(app)
      .post("/api/admin/colors")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        name: "nude",
        visualType: "SOLID",
        hexPrimary: "#E5C3B5",
      });
    expect(dupRes.status).toBe(409);

    const invalidHexRes = await request(app)
      .post("/api/admin/colors")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        name: "Cor Inválida",
        visualType: "SOLID",
        hexPrimary: "azul",
      });
    expect(invalidHexRes.status).toBe(400);
  });
});
