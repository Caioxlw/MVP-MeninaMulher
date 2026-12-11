import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ColorSelectCombobox } from "../components/ui/ColorSelectCombobox";
import { ColorSwatch } from "../components/ui/ColorSwatch";
import { clearAdminSession, saveAdminSession } from "../services/authApi";
import { createColorOption, fetchColors, type ColorOption } from "../services/colorsApi";

const SAMPLE_COLORS: ColorOption[] = [
  {
    id: "c-nude",
    name: "Nude",
    slug: "nude",
    visualType: "SOLID",
    hexPrimary: "#E5C3B5",
    hexSecondary: null,
    patternImageUrl: null,
  },
  {
    id: "c-azul",
    name: "Azul Royal",
    slug: "azul-royal",
    visualType: "SOLID",
    hexPrimary: "#1D4ED8",
    hexSecondary: null,
    patternImageUrl: null,
  },
  {
    id: "c-bicolor",
    name: "Preto + Vermelho",
    slug: "preto-vermelho",
    visualType: "BICOLOR",
    hexPrimary: "#23101B",
    hexSecondary: "#B91C1C",
    patternImageUrl: null,
  },
  {
    id: "c-pattern",
    name: "Onça Clássica",
    slug: "onca-classica",
    visualType: "PATTERN",
    hexPrimary: null,
    hexSecondary: null,
    patternImageUrl: "https://cdn.meninamulher.com/swatches/onca-40x40.png",
  },
];

describe("ColorSwatch & ColorSelectCombobox (Task #262)", () => {
  afterEach(() => cleanup());
  it("renderiza corretamente os 3 tipos visuais no ColorSwatch (SOLID, BICOLOR, PATTERN)", () => {
    const { container } = render(
      <div>
        <ColorSwatch color={SAMPLE_COLORS[1]} />
        <ColorSwatch color={SAMPLE_COLORS[2]} />
        <ColorSwatch color={SAMPLE_COLORS[3]} />
      </div>
    );

    const swatches = container.querySelectorAll("[data-testid='color-swatch']");
    expect(swatches).toHaveLength(3);
    expect((swatches[0] as HTMLElement).style.backgroundColor).toBe("rgb(29, 78, 216)");
    expect((swatches[1] as HTMLElement).style.background).toContain("linear-gradient(135deg");
    expect((swatches[2] as HTMLElement).style.backgroundImage).toContain("onca-40x40.png");
  });

  it("filtra opções ao digitar 'Nu' ou 'Azul Royal' e seleciona a cor real", () => {
    const onChange = vi.fn();

    render(
      <ColorSelectCombobox
        label="Cor da Peça"
        value=""
        options={SAMPLE_COLORS}
        onChange={onChange}
        onCreateColor={vi.fn()}
      />
    );

    const input = screen.getByRole("combobox", { name: /cor da peça/i });
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "Nu" } });

    expect(screen.getByText("Nude")).toBeTruthy();
    expect(screen.queryByText("Azul Royal")).toBeNull();

    fireEvent.change(input, { target: { value: "Azul Royal" } });
    const option = screen.getByRole("option", { name: /azul royal/i });
    fireEvent.click(option);

    expect(onChange).toHaveBeenCalledWith("Azul Royal");
  });

  it("permite cadastrar uma nova cor via '+ Nova Cor' (Quick Add) e a seleciona automaticamente", async () => {
    const onChange = vi.fn();
    const onCreateColor = vi.fn().mockResolvedValue({
      id: "c-verde",
      name: "Verde Esmeralda",
      slug: "verde-esmeralda",
      visualType: "SOLID",
      hexPrimary: "#047857",
      hexSecondary: null,
      patternImageUrl: null,
    } satisfies ColorOption);

    render(
      <ColorSelectCombobox
        label="Cor da Peça"
        value=""
        options={SAMPLE_COLORS}
        onChange={onChange}
        onCreateColor={onCreateColor}
      />
    );

    const input = screen.getByRole("combobox", { name: /cor da peça/i });
    fireEvent.focus(input);

    fireEvent.click(screen.getByRole("button", { name: /\+ nova cor/i }));

    const nameInput = screen.getByLabelText(/nome da cor/i);
    fireEvent.change(nameInput, { target: { value: "Verde Esmeralda" } });

    const hexInput = screen.getByLabelText(/código hex principal/i);
    fireEvent.change(hexInput, { target: { value: "#047857" } });

    fireEvent.click(screen.getByRole("button", { name: /salvar cor/i }));

    await waitFor(() => {
      expect(onCreateColor).toHaveBeenCalledWith({
        name: "Verde Esmeralda",
        visualType: "SOLID",
        hexPrimary: "#047857",
        hexSecondary: null,
        patternImageUrl: null,
      });
    });

    expect(onChange).toHaveBeenCalledWith("Verde Esmeralda");
  });

  it("detecta automaticamente o hex e tipo bicolor ao digitar o nome da cor no Quick Add", () => {
    render(
      <ColorSelectCombobox
        label="Cor da Peça"
        value=""
        options={SAMPLE_COLORS}
        onChange={vi.fn()}
        onCreateColor={vi.fn()}
      />
    );

    const input = screen.getByRole("combobox", { name: /cor da peça/i });
    fireEvent.focus(input);
    fireEvent.click(screen.getByRole("button", { name: /\+ nova cor/i }));

    const nameInput = screen.getByLabelText(/nome da cor/i);
    const hexPrimaryInput = screen.getByLabelText(/código hex principal/i) as HTMLInputElement;

    fireEvent.change(nameInput, { target: { value: "Bege suave" } });
    expect(hexPrimaryInput.value).not.toBe("#1D4ED8");

    fireEvent.change(nameInput, { target: { value: "Preto + Vermelho" } });
    expect(hexPrimaryInput.value).toBe("#23101B");
    const hexSecondaryInput = screen.getByLabelText(/código hex secundário/i) as HTMLInputElement;
    expect(hexSecondaryInput.value).toBe("#DC2626");

    // Ao clicar no campo de hex no modo bicolor, exibe as cores sólidas existentes com nome e hex
    fireEvent.focus(hexSecondaryInput);
    expect(screen.getByText("#1D4ED8")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /azul royal.*#1d4ed8/i }));
    expect(hexSecondaryInput.value).toBe("#1D4ED8");
  });

  it("envia o token da sessão admin (mm_admin_session) ao cadastrar nova cor", async () => {
    saveAdminSession({
      token: "jwt-admin-123",
      user: { id: "u1", name: "Admin", email: "admin@meninamulher.com", role: "ADMIN" },
    });

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          id: "c-multi",
          name: "Multicolor",
          slug: "multicolor",
          visualType: "BICOLOR",
          hexPrimary: "#FFFFFF",
          hexSecondary: "#994005",
          patternImageUrl: null,
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    try {
      await createColorOption({
        name: "Multicolor",
        visualType: "BICOLOR",
        hexPrimary: "#FFFFFF",
        hexSecondary: "#994005",
      });

      const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect((init.headers as Record<string, string>).Authorization).toBe("Bearer jwt-admin-123");
    } finally {
      clearAdminSession();
      vi.unstubAllGlobals();
    }
  });

  it("preserva as cores padrão ao mesclar cores customizadas retornadas por GET /api/colors", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          data: [
            {
              id: "c-custom-1",
              name: "Multicolor",
              slug: "multicolor",
              visualType: "BICOLOR",
              hexPrimary: "#FFFFFF",
              hexSecondary: "#D9C3B0",
              patternImageUrl: null,
            },
          ],
        }),
      })
    );

    try {
      const merged = await fetchColors();
      expect(merged.some((c) => c.name === "Multicolor")).toBe(true);
      expect(merged.some((c) => c.name === "Preto")).toBe(true);
      expect(merged.some((c) => c.name === "Branco")).toBe(true);
      expect(merged.some((c) => c.name === "Bege")).toBe(true);
      expect(merged.some((c) => c.name === "Azul Royal")).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
