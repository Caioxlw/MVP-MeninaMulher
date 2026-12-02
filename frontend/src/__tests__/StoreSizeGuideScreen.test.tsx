import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { StoreSizeGuideScreen } from "../pages/store/StoreSizeGuideScreen";
import { ROUTES, type RouteDescriptor } from "../routes/routes.config";

const descriptor: RouteDescriptor = {
  path: ROUTES.store.sizeGuide,
  title: "Guia de Medidas e Tamanhos",
  subtitle: "Acerte o tamanho ideal de busto, tórax, cintura e quadril.",
  section: "store",
};

function renderSizeGuide() {
  return render(
    <MemoryRouter initialEntries={[ROUTES.store.sizeGuide]}>
      <StoreSizeGuideScreen descriptor={descriptor} />
    </MemoryRouter>
  );
}

describe("StoreSizeGuideScreen (Task #282 / PBI #28)", () => {
  afterEach(() => {
    cleanup();
  });

  it("deve renderizar descriptor.title no h1 e o subtítulo", () => {
    renderSizeGuide();

    const heading = screen.getByRole("heading", { level: 1, name: descriptor.title });
    expect(heading).toBeDefined();
    expect(screen.getByText(new RegExp(descriptor.subtitle))).toBeDefined();
  });

  it("deve exibir a tabela oficial de Sutiã/Top (P - 40 a XG - 48) com medidas de Busto e Tórax em cm", () => {
    renderSizeGuide();

    const braTable = screen.getByRole("table", { name: /sutiã\/top/i });
    const expectedRows = [
      { size: "P - 40", bust: "82 a 86 cm", thorax: "69 a 72 cm" },
      { size: "M - 42", bust: "87 a 91 cm", thorax: "73 a 77 cm" },
      { size: "G - 44", bust: "92 a 96 cm", thorax: "78 a 82 cm" },
      { size: "GG - 46", bust: "97 a 101 cm", thorax: "83 a 87 cm" },
      { size: "XG - 48", bust: "102 a 105 cm", thorax: "88 a 91 cm" },
    ];

    for (const row of expectedRows) {
      expect(within(braTable).getByText(row.size)).toBeDefined();
      expect(within(braTable).getByText(row.bust)).toBeDefined();
      expect(within(braTable).getByText(row.thorax)).toBeDefined();
    }
  });

  it("deve exibir a tabela oficial de Calcinha (P - 40 a XG - 48) com medidas de Cintura e Quadril em cm", () => {
    renderSizeGuide();

    const pantyTable = screen.getByRole("table", { name: /calcinha/i });
    const expectedRows = [
      { size: "P - 40", waist: "62 a 69 cm", hip: "83 a 92 cm" },
      { size: "M - 42", waist: "70 a 77 cm", hip: "93 a 100 cm" },
      { size: "G - 44", waist: "78 a 85 cm", hip: "101 a 108 cm" },
      { size: "GG - 46", waist: "86 a 93 cm", hip: "109 a 116 cm" },
      { size: "XG - 48", waist: "94 a 101 cm", hip: "117 a 124 cm" },
    ];

    for (const row of expectedRows) {
      expect(within(pantyTable).getByText(row.size)).toBeDefined();
      expect(within(pantyTable).getByText(row.waist)).toBeDefined();
      expect(within(pantyTable).getByText(row.hip)).toBeDefined();
    }
  });

  it("deve exibir a grade trabalhada na loja (P 38 a G3 52) com nota Plus Size (G1 a G3)", () => {
    renderSizeGuide();

    const storeSizes = ["P 38", "M 42", "G 44", "GG 46", "G1 48", "G2 50", "G3 52"];
    for (const label of storeSizes) {
      expect(screen.getByText(label)).toBeDefined();
    }

    expect(screen.getByText("Plus Size: G1 a G3")).toBeDefined();
    expect(screen.getByText("Plus Size (G1 a G3)")).toBeDefined();
  });

  it("deve exibir a regra oficial de troca e o link de WhatsApp da loja", () => {
    renderSizeGuide();

    expect(screen.getByText(/Trocamos com a etiqueta em até 7 dias\./)).toBeDefined();

    const whatsappLink = screen.getByRole("link", { name: /whatsapp/i });
    expect(whatsappLink.getAttribute("href")).toBe("https://wa.me/5581993720496");
  });
});
