import { Plus, Search, Upload, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type ChangeEvent } from "react";
import {
  guessColorFromName,
  normalizeColorKey,
  uploadColorPatternSwatch,
  type ColorOption,
  type ColorVisualType,
  type CreateColorInput,
} from "../../services/colorsApi";
import { ColorSwatch } from "./ColorSwatch";

export interface ColorSelectComboboxProps {
  label?: string;
  value: string;
  options: ColorOption[];
  placeholder?: string;
  onChange: (colorName: string) => void;
  onCreateColor: (input: CreateColorInput) => Promise<ColorOption>;
}

export function ColorSelectCombobox({
  label = "Cor da Peça",
  value,
  options,
  placeholder = "Buscar cor (ex.: Nude, Azul Royal)...",
  onChange,
  onCreateColor,
}: ColorSelectComboboxProps) {
  const inputId = useId();
  const listboxId = useId();

  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const blurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Estado do mini-modal de Quick Add (+ Nova Cor)
  const [isQuickAddOpen, setIsQuickAddOpen] = useState(false);

  // Limpa timer de blur ao desmontar
  useEffect(() => {
    return () => {
      if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
    };
  }, []);

  // Intercepta Escape no Quick Add em fase de captura para não fechar o modal pai de Variação
  useEffect(() => {
    if (!isQuickAddOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setIsQuickAddOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [isQuickAddOpen]);
  const [newName, setNewName] = useState("");
  const [visualType, setVisualType] = useState<ColorVisualType>("SOLID");
  const [hexPrimary, setHexPrimary] = useState("#1D4ED8");
  const [hexSecondary, setHexSecondary] = useState("#B91C1C");
  const [hasCustomHex, setHasCustomHex] = useState(false);
  const [activeHexPicker, setActiveHexPicker] = useState<"primary" | "secondary" | null>(null);
  const [patternImageUrl, setPatternImageUrl] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [quickAddError, setQuickAddError] = useState<string | null>(null);

  const selectedOption = useMemo(() => {
    const key = normalizeColorKey(value);
    return options.find((c) => c.slug === key || normalizeColorKey(c.name) === key) ?? null;
  }, [options, value]);

  const filteredOptions = useMemo(() => {
    const normalizedQuery = normalizeColorKey(query);
    if (!normalizedQuery) return options;
    return options.filter(
      (c) => c.slug.includes(normalizedQuery) || normalizeColorKey(c.name).includes(normalizedQuery)
    );
  }, [options, query]);

  const solidOptions = useMemo(
    () => options.filter((c) => c.visualType === "SOLID" && Boolean(c.hexPrimary)),
    [options]
  );

  const displayValue = isOpen ? query : value;

  function openQuickAdd() {
    const initialName = query.trim();
    const guessed = guessColorFromName(initialName);
    setNewName(initialName);
    setVisualType(guessed?.visualType ?? "SOLID");
    setHexPrimary(guessed?.hexPrimary ?? "#1D4ED8");
    setHexSecondary(guessed?.hexSecondary ?? "#B91C1C");
    setHasCustomHex(false);
    setActiveHexPicker(null);
    setPatternImageUrl("");
    setQuickAddError(null);
    setIsOpen(false);
    setIsQuickAddOpen(true);
  }

  async function handlePatternFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setIsUploading(true);
    setQuickAddError(null);
    try {
      const url = await uploadColorPatternSwatch(file);
      setPatternImageUrl(url);
    } catch (err) {
      setQuickAddError(err instanceof Error ? err.message : "Erro ao enviar imagem da estampa.");
    } finally {
      setIsUploading(false);
    }
  }

  async function handleSaveQuickAdd() {
    setQuickAddError(null);
    const trimmedName = newName.trim();
    if (!trimmedName) {
      setQuickAddError("Informe o nome da cor.");
      return;
    }

    const payload: CreateColorInput = {
      name: trimmedName,
      visualType,
      hexPrimary: visualType === "PATTERN" ? null : hexPrimary.trim().toUpperCase(),
      hexSecondary: visualType === "BICOLOR" ? hexSecondary.trim().toUpperCase() : null,
      patternImageUrl: visualType === "PATTERN" ? patternImageUrl.trim() : null,
    };

    setIsSaving(true);
    try {
      const created = await onCreateColor(payload);
      onChange(created.name);
      setQuery("");
      setIsQuickAddOpen(false);
    } catch (err) {
      setQuickAddError(err instanceof Error ? err.message : "Não foi possível salvar a cor.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="relative">
      <label
        htmlFor={inputId}
        className="block text-xs font-bold uppercase tracking-wider text-brand-plum mb-1.5"
      >
        {label}
      </label>

      <div className="relative flex items-center">
        <span className="absolute left-3 pointer-events-none flex items-center">
          {selectedOption && !isOpen ? (
            <ColorSwatch color={selectedOption} size="sm" />
          ) : (
            <Search className="w-3.5 h-3.5 text-brand-muted" />
          )}
        </span>

        <input
          id={inputId}
          type="text"
          role="combobox"
          aria-expanded={isOpen}
          aria-controls={listboxId}
          aria-autocomplete="list"
          value={displayValue}
          placeholder={placeholder}
          onFocus={() => {
            if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
            setQuery(value);
            setIsOpen(true);
          }}
          onBlur={() => {
            blurTimerRef.current = setTimeout(() => setIsOpen(false), 120);
          }}
          onChange={(e) => {
            const nextQuery = e.target.value;
            setQuery(nextQuery);
            setIsOpen(true);
            if (!nextQuery.trim()) {
              onChange("");
              return;
            }
            const key = normalizeColorKey(nextQuery);
            const exact = key
              ? options.find((c) => c.slug === key || normalizeColorKey(c.name) === key)
              : undefined;
            if (exact) onChange(exact.name);
          }}
          className="w-full min-h-11 pl-9 pr-3.5 py-2.5 rounded-xl border border-brand-border bg-brand-surface text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
        />
      </div>

      {isOpen && (
        <div
          id={listboxId}
          role="listbox"
          className="absolute z-40 mt-1.5 w-full rounded-xl border border-brand-border bg-brand-surface shadow-lg overflow-hidden"
        >
          <div className="max-h-52 overflow-y-auto py-1">
            {filteredOptions.length === 0 ? (
              <p className="px-3 py-2 text-xs text-brand-muted">
                Nenhuma cor encontrada para &ldquo;{query}&rdquo;.
              </p>
            ) : (
              filteredOptions.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  role="option"
                  aria-selected={selectedOption?.id === option.id}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onChange(option.name);
                    setQuery("");
                    setIsOpen(false);
                  }}
                  className={`w-full px-3 py-2 text-left text-sm flex items-center gap-2.5 hover:bg-brand-soft cursor-pointer transition-colors ${
                    selectedOption?.id === option.id
                      ? "bg-brand-soft/80 font-bold text-brand-plum"
                      : "text-text-primary"
                  }`}
                >
                  <ColorSwatch color={option} size="sm" />
                  <span className="truncate">{option.name}</span>
                </button>
              ))
            )}
          </div>

          <div className="border-t border-brand-border bg-brand-soft/40 p-1.5">
            <button
              type="button"
              aria-label="+ Nova Cor"
              onMouseDown={(e) => e.preventDefault()}
              onClick={openQuickAdd}
              className="w-full px-2.5 py-2 rounded-lg text-xs font-bold text-brand-primary hover:bg-brand-surface inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Nova Cor
            </button>
          </div>
        </div>
      )}

      {/* Mini-modal de Quick Add (+ Nova Cor) */}
      {isQuickAddOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Cadastrar Nova Cor"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-brand-border bg-brand-surface p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-brand-primary">
                  PALETA DE CORES
                </p>
                <h3 className="text-base font-bold text-text-primary">Cadastrar Nova Cor</h3>
              </div>
              <button
                type="button"
                aria-label="Fechar cadastro de cor"
                onClick={() => setIsQuickAddOpen(false)}
                className="p-1.5 rounded-lg text-brand-muted hover:bg-brand-soft cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {quickAddError && (
              <p className="text-xs font-semibold text-status-danger bg-status-danger-bg px-3 py-2 rounded-lg">
                {quickAddError}
              </p>
            )}

            <div className="flex items-center gap-3 p-3 rounded-xl bg-brand-soft/60 border border-brand-border">
              <ColorSwatch
                size="lg"
                color={{
                  name: newName || "Prévia",
                  visualType,
                  hexPrimary: visualType === "PATTERN" ? null : hexPrimary,
                  hexSecondary: visualType === "BICOLOR" ? hexSecondary : null,
                  patternImageUrl: visualType === "PATTERN" ? patternImageUrl : null,
                }}
              />
              <div className="min-w-0">
                <p className="text-sm font-bold text-text-primary truncate">
                  {newName.trim() || "Prévia da cor"}
                </p>
                <p className="text-xs text-brand-muted">
                  {visualType === "SOLID"
                    ? "Cor Sólida"
                    : visualType === "BICOLOR"
                      ? "Bicolor Diagonal (135°)"
                      : "Estampa / Textura (40x40px)"}
                </p>
              </div>
            </div>

            <div>
              <label
                htmlFor="quick-add-color-name"
                className="block text-xs font-bold uppercase tracking-wider text-brand-plum mb-1"
              >
                Nome da Cor
              </label>
              <input
                id="quick-add-color-name"
                type="text"
                value={newName}
                onChange={(e) => {
                  const next = e.target.value;
                  setNewName(next);
                  if (!hasCustomHex && visualType !== "PATTERN") {
                    const guessed = guessColorFromName(next);
                    if (guessed?.hexPrimary) setHexPrimary(guessed.hexPrimary);
                    if (guessed?.hexSecondary) setHexSecondary(guessed.hexSecondary);
                    if (guessed?.visualType) setVisualType(guessed.visualType);
                  }
                }}
                placeholder="Ex.: Bege suave, Azul Royal, Preto + Dourado"
                className="w-full min-h-10 px-3 py-2 rounded-xl border border-brand-border bg-brand-surface text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
              />
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: "SOLID", label: "Sólida" },
                  { id: "BICOLOR", label: "Bicolor" },
                  { id: "PATTERN", label: "Estampa" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setVisualType(tab.id)}
                  className={`py-2 px-2 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                    visualType === tab.id
                      ? "bg-brand-primary text-white border-brand-primary"
                      : "bg-brand-soft text-brand-plum border-brand-border"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {(visualType === "SOLID" || visualType === "BICOLOR") && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="relative">
                  <label
                    htmlFor="quick-add-hex-primary"
                    className="block text-xs font-bold text-brand-plum mb-1"
                  >
                    Código Hex Principal
                  </label>
                  <div className="flex items-center gap-2">
                    <label
                      className="relative w-10 h-10 rounded-full border border-brand-border shrink-0 overflow-hidden cursor-pointer"
                      style={{
                        backgroundColor: /^#[0-9A-Fa-f]{6}$/.test(hexPrimary)
                          ? hexPrimary
                          : "#1D4ED8",
                      }}
                    >
                      <input
                        type="color"
                        aria-label="Seletor de cor principal"
                        value={/^#[0-9A-Fa-f]{6}$/.test(hexPrimary) ? hexPrimary : "#1D4ED8"}
                        onChange={(e) => {
                          setHasCustomHex(true);
                          setHexPrimary(e.target.value.toUpperCase());
                        }}
                        className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                      />
                    </label>
                    <input
                      id="quick-add-hex-primary"
                      type="text"
                      value={hexPrimary}
                      onFocus={() => visualType === "BICOLOR" && setActiveHexPicker("primary")}
                      onClick={() => visualType === "BICOLOR" && setActiveHexPicker("primary")}
                      onChange={(e) => {
                        setHasCustomHex(true);
                        setHexPrimary(e.target.value.toUpperCase());
                      }}
                      placeholder="#1D4ED8"
                      className="w-full min-h-10 px-2.5 py-1.5 rounded-xl border border-brand-border text-sm font-mono"
                    />
                  </div>

                  {visualType === "BICOLOR" &&
                    activeHexPicker === "primary" &&
                    solidOptions.length > 0 && (
                      <div
                        role="region"
                        aria-label="Cores existentes na paleta"
                        className="absolute z-20 left-0 right-0 mt-1.5 rounded-xl border border-brand-border bg-brand-surface p-2 shadow-lg space-y-1.5"
                      >
                        <div className="flex items-center justify-between text-[11px] font-bold text-brand-plum">
                          <span>Cores existentes</span>
                          <button
                            type="button"
                            onClick={() => setActiveHexPicker(null)}
                            className="text-brand-muted hover:text-brand-plum cursor-pointer"
                          >
                            Fechar
                          </button>
                        </div>
                        <div className="max-h-32 overflow-y-auto space-y-1">
                          {solidOptions.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => {
                                if (!c.hexPrimary) return;
                                setHasCustomHex(true);
                                setHexPrimary(c.hexPrimary);
                                setActiveHexPicker(null);
                              }}
                              className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg bg-brand-soft/40 hover:bg-brand-soft border border-brand-border/60 text-left cursor-pointer transition-colors"
                            >
                              <ColorSwatch color={c} size="xs" />
                              <span className="text-xs text-text-primary truncate flex-1">
                                {c.name}
                              </span>
                              <span className="text-[10px] font-mono text-brand-muted">
                                {c.hexPrimary}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                </div>

                {visualType === "BICOLOR" && (
                  <div className="relative">
                    <label
                      htmlFor="quick-add-hex-secondary"
                      className="block text-xs font-bold text-brand-plum mb-1"
                    >
                      Código Hex Secundário
                    </label>
                    <div className="flex items-center gap-2">
                      <label
                        className="relative w-10 h-10 rounded-full border border-brand-border shrink-0 overflow-hidden cursor-pointer"
                        style={{
                          backgroundColor: /^#[0-9A-Fa-f]{6}$/.test(hexSecondary)
                            ? hexSecondary
                            : "#B91C1C",
                        }}
                      >
                        <input
                          type="color"
                          aria-label="Seletor de cor secundária"
                          value={/^#[0-9A-Fa-f]{6}$/.test(hexSecondary) ? hexSecondary : "#B91C1C"}
                          onChange={(e) => {
                            setHasCustomHex(true);
                            setHexSecondary(e.target.value.toUpperCase());
                          }}
                          className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                        />
                      </label>
                      <input
                        id="quick-add-hex-secondary"
                        type="text"
                        value={hexSecondary}
                        onFocus={() => setActiveHexPicker("secondary")}
                        onClick={() => setActiveHexPicker("secondary")}
                        onChange={(e) => {
                          setHasCustomHex(true);
                          setHexSecondary(e.target.value.toUpperCase());
                        }}
                        placeholder="#B91C1C"
                        className="w-full min-h-10 px-2.5 py-1.5 rounded-xl border border-brand-border text-sm font-mono"
                      />
                    </div>

                    {activeHexPicker === "secondary" && solidOptions.length > 0 && (
                      <div
                        role="region"
                        aria-label="Cores existentes na paleta"
                        className="absolute z-20 left-0 right-0 mt-1.5 rounded-xl border border-brand-border bg-brand-surface p-2 shadow-lg space-y-1.5"
                      >
                        <div className="flex items-center justify-between text-[11px] font-bold text-brand-plum">
                          <span>Cores existentes</span>
                          <button
                            type="button"
                            onClick={() => setActiveHexPicker(null)}
                            className="text-brand-muted hover:text-brand-plum cursor-pointer"
                          >
                            Fechar
                          </button>
                        </div>
                        <div className="max-h-32 overflow-y-auto space-y-1">
                          {solidOptions.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => {
                                if (!c.hexPrimary) return;
                                setHasCustomHex(true);
                                setHexSecondary(c.hexPrimary);
                                setActiveHexPicker(null);
                              }}
                              className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg bg-brand-soft/40 hover:bg-brand-soft border border-brand-border/60 text-left cursor-pointer transition-colors"
                            >
                              <ColorSwatch color={c} size="xs" />
                              <span className="text-xs text-text-primary truncate flex-1">
                                {c.name}
                              </span>
                              <span className="text-[10px] font-mono text-brand-muted">
                                {c.hexPrimary}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {visualType === "PATTERN" && (
              <div className="space-y-2.5">
                <label className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-dashed border-brand-border bg-brand-soft/40 text-xs font-bold text-brand-plum cursor-pointer hover:bg-brand-soft">
                  <Upload className="w-4 h-4" />
                  {isUploading ? "Enviando estampa..." : "Enviar recorte de estampa (40x40px)"}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => void handlePatternFileChange(e)}
                    className="hidden"
                  />
                </label>

                <div>
                  <label
                    htmlFor="quick-add-pattern-url"
                    className="block text-xs font-bold text-brand-plum mb-1"
                  >
                    Ou URL da Estampa
                  </label>
                  <input
                    id="quick-add-pattern-url"
                    type="text"
                    value={patternImageUrl}
                    onChange={(e) => setPatternImageUrl(e.target.value)}
                    placeholder="https://... ou /uploads/..."
                    className="w-full min-h-10 px-3 py-2 rounded-xl border border-brand-border text-sm"
                  />
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsQuickAddOpen(false)}
                className="px-4 py-2 rounded-xl border border-brand-border text-xs font-bold text-brand-plum hover:bg-brand-soft cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isSaving || isUploading}
                onClick={() => void handleSaveQuickAdd()}
                className="px-4 py-2 rounded-xl bg-brand-primary text-white text-xs font-bold hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {isSaving ? "Salvando..." : "Salvar Cor"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
