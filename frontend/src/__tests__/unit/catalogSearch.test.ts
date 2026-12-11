import { describe, expect, it } from "vitest";
import { matchesCatalogSearchQuery } from "../../services/catalogApi";

describe("matchesCatalogSearchQuery", () => {
  const babyDoll = {
    name: "Baby Doll Cetim Noite",
    subtitle: "Toque macio com renda delicada",
    category: "Baby Doll",
  };

  const sexShop = {
    name: "Óleo Beijável Morango",
    subtitle: "Linha íntima sensorial",
    category: "Sex Shop",
  };

  it("retorna true quando a busca está vazia ou nula", () => {
    expect(matchesCatalogSearchQuery(babyDoll, "")).toBe(true);
    expect(matchesCatalogSearchQuery(babyDoll, "   ")).toBe(true);
    expect(matchesCatalogSearchQuery(babyDoll, null)).toBe(true);
    expect(matchesCatalogSearchQuery(babyDoll, undefined)).toBe(true);
  });

  it("encontra termos compostos sem espaço ou com hífen (ex: babydoll, baby-doll, sexshop)", () => {
    expect(matchesCatalogSearchQuery(babyDoll, "babydoll")).toBe(true);
    expect(matchesCatalogSearchQuery(babyDoll, "BabyDoll")).toBe(true);
    expect(matchesCatalogSearchQuery(babyDoll, "baby-doll")).toBe(true);
    expect(matchesCatalogSearchQuery(babyDoll, "baby doll")).toBe(true);
    expect(matchesCatalogSearchQuery(sexShop, "sexshop")).toBe(true);
    expect(matchesCatalogSearchQuery(sexShop, "sex-shop")).toBe(true);
  });

  it("ignora acentos e encontra múltiplas palavras em qualquer ordem", () => {
    expect(matchesCatalogSearchQuery(sexShop, "oleo morango")).toBe(true);
    expect(matchesCatalogSearchQuery(babyDoll, "noite baby")).toBe(true);
    expect(matchesCatalogSearchQuery(babyDoll, "babydoll cetim")).toBe(true);
    expect(matchesCatalogSearchQuery(babyDoll, "renda noite")).toBe(true);
  });

  it("não retorna falso positivo para termos diferentes ou apenas pontuação", () => {
    expect(matchesCatalogSearchQuery(babyDoll, "calcinha")).toBe(false);
    expect(matchesCatalogSearchQuery(babyDoll, "baby calcinha")).toBe(false);
    expect(matchesCatalogSearchQuery(babyDoll, "---")).toBe(false);
    expect(matchesCatalogSearchQuery(babyDoll, "!!!")).toBe(false);
  });
});
