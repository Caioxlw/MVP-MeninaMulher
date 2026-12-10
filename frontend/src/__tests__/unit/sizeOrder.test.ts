import { describe, expect, it } from "vitest";
import {
  getSizesAvailabilityForColor,
  type StoreProductVariant,
} from "../../services/availability";
import { compareSizes, sortSizes } from "../../services/sizeOrder";

describe("Ordem dos tamanhos na loja (Task #349)", () => {
  it("ordena as letras do menor para o maior, independente da ordem de cadastro", () => {
    expect(sortSizes(["M", "P"])).toEqual(["P", "M"]);
    expect(sortSizes(["GG", "G", "PP", "M", "P"])).toEqual(["PP", "P", "M", "G", "GG"]);
    expect(sortSizes([" g ", "p"])).toEqual(["p", " g "]);
  });

  it("coloca os numéricos depois das letras, em ordem crescente, e outros textos por último", () => {
    expect(sortSizes(["52", "G", "46", "Único", "P", "48"])).toEqual([
      "P",
      "G",
      "46",
      "48",
      "52",
      "Único",
    ]);
  });

  it("não altera a lista original", () => {
    const original = ["G", "P"];
    sortSizes(original);
    expect(original).toEqual(["G", "P"]);
    expect(compareSizes("P", "P")).toBe(0);
  });

  it("os tamanhos de uma cor saem em ordem na página do produto", () => {
    const variants: StoreProductVariant[] = [
      { id: "v-m", size: "M", color: "Vermelho Rubi", colorHex: "#9E1B46", stock: 2 },
      { id: "v-g", size: "G", color: "Preto", colorHex: "#23101B", stock: 0 },
      { id: "v-p", size: "P", color: "Vermelho Rubi", colorHex: "#9E1B46", stock: 8 },
    ];
    expect(getSizesAvailabilityForColor(variants, "Vermelho Rubi").map((s) => s.size)).toEqual([
      "P",
      "M",
    ]);
  });
});
