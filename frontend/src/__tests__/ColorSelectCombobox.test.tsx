import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ColorSelectCombobox } from "../components/ui/ColorSelectCombobox";
import { ColorSwatch } from "../components/ui/ColorSwatch";
import type { ColorOption } from "../services/colorsApi";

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
    fireEvent.mouseDown(option);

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

    fireEvent.mouseDown(screen.getByRole("button", { name: /\+ nova cor/i }));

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
});
