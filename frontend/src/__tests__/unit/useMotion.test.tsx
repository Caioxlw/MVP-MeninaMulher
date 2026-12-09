import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Modal, ToastProvider, useToast } from "../../components/ui";
import {
  canAnimate,
  MOTION_EXIT_MS,
  pulse,
  usePresence,
  usePulseOnIncrease,
} from "../../hooks/useMotion";

/** Simula um navegador com (ou sem) "reduzir movimento" ligado. */
function mockMotionPreference(reduce: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: query.includes("no-preference") ? !reduce : reduce,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))
  );
}

describe("Task #323 — camada de motion (useMotion)", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("canAnimate só é verdadeiro com matchMedia e sem 'reduzir movimento'", () => {
    expect(canAnimate()).toBe(false); // jsdom não tem matchMedia
    mockMotionPreference(false);
    expect(canAnimate()).toBe(true);
    mockMotionPreference(true);
    expect(canAnimate()).toBe(false);
  });

  it("usePresence desmonta na hora quando não dá para animar", () => {
    const { result, rerender } = renderHook(({ open }) => usePresence(open), {
      initialProps: { open: true },
    });
    expect(result.current).toEqual({ isMounted: true, isClosing: false });

    rerender({ open: false });
    expect(result.current).toEqual({ isMounted: false, isClosing: false });
  });

  it("usePresence mantém montado durante a saída e cancela se reabrir", () => {
    vi.useFakeTimers();
    mockMotionPreference(false);
    const { result, rerender } = renderHook(({ open }) => usePresence(open), {
      initialProps: { open: true },
    });

    rerender({ open: false });
    expect(result.current).toEqual({ isMounted: true, isClosing: true });

    // Reabrir no meio da saída volta ao estado aberto, sem desmontar depois
    rerender({ open: true });
    act(() => {
      vi.advanceTimersByTime(MOTION_EXIT_MS * 2);
    });
    expect(result.current).toEqual({ isMounted: true, isClosing: false });

    rerender({ open: false });
    act(() => {
      vi.advanceTimersByTime(MOTION_EXIT_MS - 1);
    });
    expect(result.current.isMounted).toBe(true);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current).toEqual({ isMounted: false, isClosing: false });
  });

  it("pulse usa a Web Animations API só quando pode animar", () => {
    const element = document.createElement("span");
    const animate = vi.fn();
    Object.assign(element, { animate });

    pulse(element, "badge");
    expect(animate).not.toHaveBeenCalled();

    mockMotionPreference(true);
    pulse(element, "badge");
    expect(animate).not.toHaveBeenCalled();

    mockMotionPreference(false);
    pulse(element, "heart");
    expect(animate).toHaveBeenCalledTimes(1);
    const [keyframes, options] = animate.mock.calls[0];
    expect(keyframes).toEqual([
      { transform: "scale(0.92)" },
      { transform: "scale(1.08)" },
      { transform: "scale(1)" },
    ]);
    expect(options).toMatchObject({ duration: 180 });

    // Sem elemento ou sem suporte, não quebra
    expect(() => pulse(null, "badge")).not.toThrow();
    expect(() => pulse(document.createElement("div"), "badge")).not.toThrow();
  });

  it("usePulseOnIncrease pulsa quando o contador aumenta, não quando diminui", () => {
    mockMotionPreference(false);
    const element = document.createElement("span");
    const animate = vi.fn();
    Object.assign(element, { animate });
    const ref = { current: element };

    const { rerender } = renderHook(({ value }) => usePulseOnIncrease(ref, value), {
      initialProps: { value: 2 },
    });
    expect(animate).not.toHaveBeenCalled(); // valor inicial não pulsa

    rerender({ value: 3 });
    expect(animate).toHaveBeenCalledTimes(1);
    rerender({ value: 1 });
    expect(animate).toHaveBeenCalledTimes(1);
  });

  it("Modal anima a entrada e a saída de 120ms antes de sair da tela", () => {
    vi.useFakeTimers();
    mockMotionPreference(false);
    const { rerender } = render(
      <Modal isOpen onClose={() => {}} title="Teste">
        Conteúdo
      </Modal>
    );
    expect(screen.getByTestId("modal-backdrop").className).toContain("m-backdrop-in");

    rerender(
      <Modal isOpen={false} onClose={() => {}} title="Teste">
        Conteúdo
      </Modal>
    );
    const dialog = screen.getByRole("dialog", { name: "Teste" });
    expect(dialog.className).toContain("pointer-events-none");
    expect(screen.getByTestId("modal-backdrop").className).toContain("m-backdrop-out");

    act(() => {
      vi.advanceTimersByTime(MOTION_EXIT_MS);
    });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("toast faz a saída antes de sair da lista quando dá para animar", () => {
    vi.useFakeTimers();
    mockMotionPreference(false);
    function Trigger() {
      const { showToast } = useToast();
      return (
        <button type="button" onClick={() => showToast({ title: "Oi", duration: 0 })}>
          mostrar
        </button>
      );
    }
    render(
      <ToastProvider>
        <Trigger />
      </ToastProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: "mostrar" }));
    expect(screen.getByTestId("store-toast").className).toContain("m-toast-in");

    fireEvent.click(screen.getByRole("button", { name: "Fechar notificação" }));
    expect(screen.getByTestId("store-toast").className).toContain("m-toast-out");

    act(() => {
      vi.advanceTimersByTime(MOTION_EXIT_MS);
    });
    expect(screen.queryByTestId("store-toast")).toBeNull();
  });
});
