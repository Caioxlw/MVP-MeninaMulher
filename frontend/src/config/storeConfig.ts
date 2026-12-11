export interface StoreCategoryConfig {
  readonly name: string;
  readonly slug: string;
}

export const STORE_INFO = {
  name: "Menina Mulher Lingerie",
  slogan: "💋 Para você se sentir mais linda e poderosa.",
  whatsappNumber: "5581993720496",
  whatsappDisplay: "(81) 99372-0496",
  whatsappUrl: "https://wa.me/5581993720496",
  instagram: "@meninamulherlingeriee",
  address: "R. Primeiro de Janeiro, 249, São Pedro — Belo Jardim/PE",
  hours: "Todos os dias até as 22h",
  paymentMethods: "Pix, dinheiro, todos os cartões de crédito e envio de link para pagamento",
} as const;

export const OFFICIAL_STORE_CATEGORIES: readonly StoreCategoryConfig[] = [
  { name: "Conjunto lingerie com bojo", slug: "conjunto-lingerie-com-bojo" },
  { name: "Conjunto lingerie sem bojo", slug: "conjunto-lingerie-sem-bojo" },
  { name: "Baby Doll", slug: "baby-doll" },
  { name: "Conjuntos ousados", slug: "conjuntos-ousados" },
  {
    name: "Calcinhas tradicionais, semi, fio duplo",
    slug: "calcinhas-tradicionais-semi-fio-duplo",
  },
  { name: "Conjunto plus (46,48,50 e 52)", slug: "conjunto-plus-46-48-50-e-52" },
  { name: "Baby Doll Plus", slug: "baby-doll-plus" },
  { name: "Conjuntos ousados plus", slug: "conjuntos-ousados-plus" },
  { name: "Sex Shop", slug: "sex-shop" },
] as const;
