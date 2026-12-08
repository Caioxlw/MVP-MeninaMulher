import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_VISIBLE_TOASTS, ToastProvider, useToast, type ToastOptions } from "../components/ui";

function Trigger({ options }: { options: ToastOptions }) {
  const { showToast } = useToast();
  return (
    <button type="button" onClick={() => showToast(options)}>
      disparar
    </button>
  );
}

function renderWithToast(options: ToastOptions) {
  render(
    <ToastProvider>
      <Trigger options={options} />
    </ToastProvider>
  );
  fireEvent.click(screen.getByRole("button", { name: "disparar" }));
}

function region() {
  return within(screen.getByRole("region", { name: "Notificações" }));
}

describe("Toast — notificações rápidas da loja (Task #322 / PBI #318)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("mostra título e descrição com role status dentro da região aria-live", () => {
    renderWithToast({ title: "Adicionado à sacola", description: "Conjunto Aurora" });

    const toast = region().getByRole("status");
    expect(within(toast).getByText("Adicionado à sacola")).toBeDefined();
    expect(within(toast).getByText("Conjunto Aurora")).toBeDefined();
    expect(screen.getByRole("region", { name: "Notificações" }).getAttribute("aria-live")).toBe(
      "polite"
    );
  });

  it("usa role alert para a variante de erro", () => {
    renderWithToast({ title: "Falhou", variant: "error" });
    expect(region().getByRole("alert")).toBeDefined();
  });

  it("fecha sozinho após 4s (sem ação) e 6s (com ação)", () => {
    renderWithToast({ title: "Sem ação" });
    act(() => {
      vi.advanceTimersByTime(3999);
    });
    expect(region().queryByText("Sem ação")).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(region().queryByText("Sem ação")).toBeNull();

    cleanup();
    renderWithToast({ title: "Com ação", action: { label: "Ver", onClick: () => {} } });
    act(() => {
      vi.advanceTimersByTime(5999);
    });
    expect(region().queryByText("Com ação")).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(region().queryByText("Com ação")).toBeNull();
  });

  it("pausa o fechamento enquanto o mouse está sobre o toast", () => {
    renderWithToast({ title: "Pausável", duration: 1000 });
    const toast = screen.getByTestId("store-toast");

    fireEvent.mouseEnter(toast);
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(region().queryByText("Pausável")).not.toBeNull();

    fireEvent.mouseLeave(toast);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(region().queryByText("Pausável")).toBeNull();
  });

  it("executa a ação e fecha o toast; o botão Fechar também remove", () => {
    const onAction = vi.fn();
    renderWithToast({ title: "Removido", action: { label: "Desfazer", onClick: onAction } });

    fireEvent.click(region().getByRole("button", { name: "Desfazer" }));
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(region().queryByText("Removido")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "disparar" }));
    fireEvent.click(region().getByRole("button", { name: "Fechar notificação" }));
    expect(region().queryByText("Removido")).toBeNull();
  });

  it(`mantém no máximo ${MAX_VISIBLE_TOASTS} toasts visíveis, descartando os mais antigos`, () => {
    function Burst() {
      const { showToast } = useToast();
      return (
        <button
          type="button"
          onClick={() => {
            for (let i = 1; i <= MAX_VISIBLE_TOASTS + 1; i++) showToast({ title: `Toast ${i}` });
          }}
        >
          rajada
        </button>
      );
    }
    render(
      <ToastProvider>
        <Burst />
      </ToastProvider>
    );
    fireEvent.click(screen.getByRole("button", { name: "rajada" }));

    expect(screen.getAllByTestId("store-toast")).toHaveLength(MAX_VISIBLE_TOASTS);
    expect(region().queryByText("Toast 1")).toBeNull();
    expect(region().getByText(`Toast ${MAX_VISIBLE_TOASTS + 1}`)).toBeDefined();
  });

  it("useToast fora do provider não quebra (funções vazias)", () => {
    const { result } = renderHook(() => useToast());
    expect(result.current.showToast({ title: "x" })).toBe("");
    expect(() => result.current.dismissToast("x")).not.toThrow();
  });
});
