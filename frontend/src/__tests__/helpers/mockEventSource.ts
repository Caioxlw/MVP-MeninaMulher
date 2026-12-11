/** EventSource falso para testes: `emit` dispara um evento SSE nomeado nos listeners registrados. */
export class MockEventSource {
  static instances: MockEventSource[] = [];
  private listeners = new Map<string, Set<(e: MessageEvent) => void>>();

  constructor(public url: string) {
    MockEventSource.instances.push(this);
  }

  addEventListener(type: string, cb: (e: MessageEvent) => void) {
    const set = this.listeners.get(type) ?? new Set();
    set.add(cb);
    this.listeners.set(type, set);
  }

  removeEventListener(type: string, cb: (e: MessageEvent) => void) {
    this.listeners.get(type)?.delete(cb);
  }

  emit(type: string, payload: unknown) {
    const ev = new MessageEvent(type, { data: JSON.stringify(payload) });
    for (const cb of this.listeners.get(type) ?? []) cb(ev);
  }

  close() {}
}

/** Observa o DOM e lembra se `query` retornou algum elemento em qualquer momento (prova "sem skeleton" durante a recarga). */
export function trackAppearance(query: () => unknown) {
  let seen = false;
  const observer = new MutationObserver(() => {
    if (query()) seen = true;
  });
  observer.observe(document.body, { childList: true, subtree: true });
  return {
    wasSeen: () => seen,
    stop: () => observer.disconnect(),
  };
}
