/**
 * Ordem de exibição dos tamanhos na loja (Task #349): letras do menor para o maior
 * (PP, P, M, G, GG...), depois os numéricos em ordem crescente (46, 48, 50...) e, por
 * último, qualquer outro texto (ex.: "Único") em ordem alfabética.
 */
const LETTER_SIZE_ORDER = [
  "PP",
  "P",
  "M",
  "G",
  "GG",
  "XG",
  "XGG",
  "EG",
  "EGG",
  "G1",
  "G2",
  "G3",
  "G4",
];

type SizeRank = [group: number, value: number, text: string];

function rankSize(size: string): SizeRank {
  const text = size.trim().toUpperCase();
  const letterIndex = LETTER_SIZE_ORDER.indexOf(text);
  if (letterIndex >= 0) return [0, letterIndex, text];

  const numeric = Number(text.replace(",", "."));
  if (text !== "" && Number.isFinite(numeric)) return [1, numeric, text];

  return [2, 0, text];
}

export function compareSizes(a: string, b: string): number {
  const [groupA, valueA, textA] = rankSize(a);
  const [groupB, valueB, textB] = rankSize(b);
  if (groupA !== groupB) return groupA - groupB;
  if (valueA !== valueB) return valueA - valueB;
  return textA.localeCompare(textB, "pt-BR");
}

export function sortSizes(sizes: readonly string[]): string[] {
  return [...sizes].sort(compareSizes);
}
