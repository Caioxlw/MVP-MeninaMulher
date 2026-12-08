import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Checkbox } from "../components/ui";

function ControlledCheckbox() {
  const [checked, setChecked] = useState(false);
  return (
    <Checkbox checked={checked} onChange={() => setChecked(!checked)} label="Selecionar todos" />
  );
}

function visualBox(input: HTMLElement) {
  return input.parentElement!.querySelector('span[aria-hidden="true"]')!;
}

describe("Checkbox — caixa de seleção da marca (Task #322 / PBI #318)", () => {
  afterEach(() => {
    cleanup();
  });

  it("alterna ao clicar no texto e pinta a caixa com a cor da marca quando marcada", () => {
    render(<ControlledCheckbox />);
    const input = screen.getByRole("checkbox", { name: "Selecionar todos" }) as HTMLInputElement;

    expect(input.checked).toBe(false);
    expect(visualBox(input).className).toContain("bg-brand-surface");
    expect(visualBox(input).querySelector("svg")).toBeNull();

    fireEvent.click(screen.getByText("Selecionar todos"));

    expect(input.checked).toBe(true);
    expect(visualBox(input).className).toContain("bg-brand-primary");
    expect(visualBox(input).querySelector("svg")).not.toBeNull();
  });

  it("aplica o estado parcial (indeterminate) no input nativo", () => {
    const { rerender } = render(
      <Checkbox checked={false} indeterminate onChange={() => {}} aria-label="Selecionar todos" />
    );
    const input = screen.getByRole("checkbox", { name: "Selecionar todos" }) as HTMLInputElement;
    expect(input.indeterminate).toBe(true);
    expect(visualBox(input).className).toContain("bg-brand-primary");

    rerender(<Checkbox checked={false} onChange={() => {}} aria-label="Selecionar todos" />);
    expect(input.indeterminate).toBe(false);
  });

  it("mantém área de toque de 44px e respeita disabled", () => {
    const onChange = vi.fn();
    render(<Checkbox checked={false} disabled onChange={onChange} aria-label="Selecionar peça" />);
    const input = screen.getByRole("checkbox", { name: "Selecionar peça" }) as HTMLInputElement;

    expect(input.parentElement!.className).toContain("touch-target");
    expect(input.disabled).toBe(true);
    expect(input.parentElement!.className).toContain("cursor-not-allowed");
  });
});
