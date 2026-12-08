import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { QuantityStepper } from "../components/ui";

function Controlled({ initial = 1, min, max }: { initial?: number; min?: number; max?: number }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <QuantityStepper value={value} min={min} max={max} itemLabel="Sutiã" onChange={setValue} />
      <span data-testid="value">{value}</span>
    </>
  );
}

function input() {
  return screen.getByLabelText("Quantidade de Sutiã") as HTMLInputElement;
}

describe("QuantityStepper — quantidade digitável com − / + (Task #321 / PBI #318)", () => {
  afterEach(() => {
    cleanup();
  });

  it("botões − e + alteram a quantidade e respeitam mínimo e máximo", () => {
    render(<Controlled initial={1} min={1} max={2} />);
    const minus = screen.getByRole("button", { name: "Diminuir quantidade de Sutiã" });
    const plus = screen.getByRole("button", { name: "Aumentar quantidade de Sutiã" });

    expect((minus as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(plus);
    expect(screen.getByTestId("value").textContent).toBe("2");
    expect((plus as HTMLButtonElement).disabled).toBe(true);
    expect(minus.className).toContain("touch-target");
  });

  it("aplica a digitação só ao confirmar e ajusta acima do máximo", () => {
    render(<Controlled initial={1} max={5} />);

    fireEvent.change(input(), { target: { value: "3" } });
    expect(screen.getByTestId("value").textContent).toBe("1");
    fireEvent.keyDown(input(), { key: "Enter" });
    expect(screen.getByTestId("value").textContent).toBe("3");

    fireEvent.change(input(), { target: { value: "99" } });
    fireEvent.blur(input());
    expect(screen.getByTestId("value").textContent).toBe("5");
    expect(input().value).toBe("5");
  });

  it("Escape e entrada vazia voltam ao valor atual; aceita no máximo 3 dígitos", () => {
    render(<Controlled initial={2} />);

    fireEvent.change(input(), { target: { value: "7" } });
    fireEvent.keyDown(input(), { key: "Escape" });
    expect(input().value).toBe("2");

    fireEvent.change(input(), { target: { value: "" } });
    fireEvent.blur(input());
    expect(input().value).toBe("2");

    fireEvent.change(input(), { target: { value: "12345" } });
    expect(input().value).toBe("123");
  });

  it("repassa 0 ao pai sem aplicar sozinho (o pai decide confirmar)", () => {
    const onChange = vi.fn();
    render(<QuantityStepper value={1} itemLabel="Sutiã" onChange={onChange} />);

    fireEvent.change(input(), { target: { value: "0" } });
    fireEvent.blur(input());
    expect(onChange).toHaveBeenCalledWith(0);
    // Pai não mudou o valor: o campo volta a mostrar 1
    expect(input().value).toBe("1");
  });

  it("disabled bloqueia botões e campo", () => {
    render(<QuantityStepper value={1} itemLabel="Sutiã" disabled onChange={() => {}} />);
    expect(input().disabled).toBe(true);
    expect(
      (screen.getByRole("button", { name: "Aumentar quantidade de Sutiã" }) as HTMLButtonElement)
        .disabled
    ).toBe(true);
  });
});
