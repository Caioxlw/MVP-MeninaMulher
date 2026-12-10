import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RealtimeToast } from "../components/ui/RealtimeToast";

describe("RealtimeToast (Task #340)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("não renderiza quando visible=false", () => {
    render(
      <RealtimeToast
        visible={false}
        title="Novo pedido recebido"
        message="Pedido #0042"
        onClose={vi.fn()}
      />
    );

    expect(screen.queryByRole("status")).toBeNull();
  });

  it("renderiza título, mensagem, botão de ação e fecha ao clicar no botão de fechar", () => {
    const onClose = vi.fn();
    const onAction = vi.fn();

    render(
      <RealtimeToast
        visible
        title="Novo pedido recebido"
        message="O pedido #0042 acabou de chegar."
        actionLabel="Ver pedidos"
        onAction={onAction}
        onClose={onClose}
        autoDismissMs={0}
      />
    );

    const toast = screen.getByRole("status");
    expect(toast.textContent).toContain("Novo pedido recebido");
    expect(toast.textContent).toContain("O pedido #0042 acabou de chegar.");

    fireEvent.click(screen.getByRole("button", { name: "Ver pedidos" }));
    expect(onAction).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Fechar notificação" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("dispara onClose automaticamente após autoDismissMs", () => {
    const onClose = vi.fn();

    render(
      <RealtimeToast
        visible
        title="Novo pedido recebido"
        autoDismissMs={4000}
        onClose={onClose}
      />
    );

    act(() => {
      vi.advanceTimersByTime(3999);
    });
    expect(onClose).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
