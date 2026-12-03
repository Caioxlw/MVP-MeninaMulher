import crypto from "crypto";
import { ColorVisualType, OrderStatus, PrismaClient, Role } from "@prisma/client";
import { prisma as defaultPrisma } from "../src/lib/prisma";

function createDeterministicPasswordHash(plainPassword: string): string {
  const salt = "menina_mulher_seed_salt";
  const derived = crypto.scryptSync(plainPassword, salt, 32).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export async function seedDatabase(client: PrismaClient = defaultPrisma): Promise<void> {
  // 1. Usuária Administradora (Empresária - RF11, RNF05)
  await client.user.upsert({
    where: { email: "joana@meninamulher.com" },
    update: {
      name: "Joana Santos",
      role: Role.ADMIN,
      active: true,
    },
    create: {
      name: "Joana Santos",
      email: "joana@meninamulher.com",
      passwordHash: createDeterministicPasswordHash("MeninaMulher@2026"),
      role: Role.ADMIN,
      active: true,
    },
  });

  // 2. Categorias oficiais da loja (RF03, US02)
  const categoriesData = [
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
  ];

  const categoriesBySlug: Record<string, { id: string }> = {};
  for (const cat of categoriesData) {
    const saved = await client.category.upsert({
      where: { slug: cat.slug },
      update: { name: cat.name },
      create: cat,
    });
    categoriesBySlug[cat.slug] = saved;
  }

  // 2.5. Paleta fechada de cores clássicas de moda íntima (RF04, RF13, Task #262)
  const colorsData: Array<{
    name: string;
    slug: string;
    visualType: ColorVisualType;
    hexPrimary: string | null;
    hexSecondary: string | null;
    patternImageUrl: string | null;
  }> = [
    {
      name: "Preto",
      slug: "preto",
      visualType: ColorVisualType.SOLID,
      hexPrimary: "#23101B",
      hexSecondary: null,
      patternImageUrl: null,
    },
    {
      name: "Branco",
      slug: "branco",
      visualType: ColorVisualType.SOLID,
      hexPrimary: "#FFFFFF",
      hexSecondary: null,
      patternImageUrl: null,
    },
    {
      name: "Nude",
      slug: "nude",
      visualType: ColorVisualType.SOLID,
      hexPrimary: "#E5C3B5",
      hexSecondary: null,
      patternImageUrl: null,
    },
    {
      name: "Bege",
      slug: "bege",
      visualType: ColorVisualType.SOLID,
      hexPrimary: "#D9C3B0",
      hexSecondary: null,
      patternImageUrl: null,
    },
    {
      name: "Chocolate",
      slug: "chocolate",
      visualType: ColorVisualType.SOLID,
      hexPrimary: "#5C3A28",
      hexSecondary: null,
      patternImageUrl: null,
    },
    {
      name: "Vermelho Rubi",
      slug: "vermelho-rubi",
      visualType: ColorVisualType.SOLID,
      hexPrimary: "#B91C1C",
      hexSecondary: null,
      patternImageUrl: null,
    },
    {
      name: "Vinho",
      slug: "vinho",
      visualType: ColorVisualType.SOLID,
      hexPrimary: "#520139",
      hexSecondary: null,
      patternImageUrl: null,
    },
    {
      name: "Marsala",
      slug: "marsala",
      visualType: ColorVisualType.SOLID,
      hexPrimary: "#7C2D3A",
      hexSecondary: null,
      patternImageUrl: null,
    },
    {
      name: "Rosa",
      slug: "rosa",
      visualType: ColorVisualType.SOLID,
      hexPrimary: "#F5CCD0",
      hexSecondary: null,
      patternImageUrl: null,
    },
    {
      name: "Rosa Pétala",
      slug: "rosa-petala",
      visualType: ColorVisualType.SOLID,
      hexPrimary: "#F4A9C1",
      hexSecondary: null,
      patternImageUrl: null,
    },
    {
      name: "Rosé",
      slug: "rose",
      visualType: ColorVisualType.SOLID,
      hexPrimary: "#E8B4B8",
      hexSecondary: null,
      patternImageUrl: null,
    },
    {
      name: "Lilás",
      slug: "lilas",
      visualType: ColorVisualType.SOLID,
      hexPrimary: "#C084FC",
      hexSecondary: null,
      patternImageUrl: null,
    },
    {
      name: "Azul Royal",
      slug: "azul-royal",
      visualType: ColorVisualType.SOLID,
      hexPrimary: "#1D4ED8",
      hexSecondary: null,
      patternImageUrl: null,
    },
    {
      name: "Azul Marinho",
      slug: "azul-marinho",
      visualType: ColorVisualType.SOLID,
      hexPrimary: "#1E3A8A",
      hexSecondary: null,
      patternImageUrl: null,
    },
    {
      name: "Verde Esmeralda",
      slug: "verde-esmeralda",
      visualType: ColorVisualType.SOLID,
      hexPrimary: "#047857",
      hexSecondary: null,
      patternImageUrl: null,
    },
    {
      name: "Amarelo Manteiga",
      slug: "amarelo-manteiga",
      visualType: ColorVisualType.SOLID,
      hexPrimary: "#FDE68A",
      hexSecondary: null,
      patternImageUrl: null,
    },
    {
      name: "Grafite",
      slug: "grafite",
      visualType: ColorVisualType.SOLID,
      hexPrimary: "#6F4F64",
      hexSecondary: null,
      patternImageUrl: null,
    },
    {
      name: "Preto + Vermelho",
      slug: "preto-vermelho",
      visualType: ColorVisualType.BICOLOR,
      hexPrimary: "#23101B",
      hexSecondary: "#B91C1C",
      patternImageUrl: null,
    },
    {
      name: "Preto + Nude",
      slug: "preto-nude",
      visualType: ColorVisualType.BICOLOR,
      hexPrimary: "#23101B",
      hexSecondary: "#E5C3B5",
      patternImageUrl: null,
    },
    {
      name: "Branco + Rosa",
      slug: "branco-rosa",
      visualType: ColorVisualType.BICOLOR,
      hexPrimary: "#FFFFFF",
      hexSecondary: "#F5CCD0",
      patternImageUrl: null,
    },
  ];

  for (const color of colorsData) {
    await client.colorOption.upsert({
      where: { slug: color.slug },
      update: {
        name: color.name,
        visualType: color.visualType,
        hexPrimary: color.hexPrimary,
        hexSecondary: color.hexSecondary,
        patternImageUrl: color.patternImageUrl,
      },
      create: color,
    });
  }

  // 3. Produtos, Imagens e Variações com cenários de estoque: disponível, últimas unidades e esgotado
  const productsSeed = [
    {
      id: "00000000-0000-4000-8000-000000000001",
      name: "Conjunto Renda Aurora",
      description: "Conjunto em renda floral macia com bojo estruturado e calcinha fio duplo.",
      price: "89.90",
      active: true,
      featured: true,
      categoryId: categoriesBySlug["conjunto-lingerie-com-bojo"].id,
      images: [
        {
          url: "https://images.unsplash.com/photo-1582533561751-ef6f6ab93a2e?auto=format&fit=crop&w=800&q=80",
          altText: "Conjunto Renda Aurora Vermelho Rubi - Frente",
          position: 0,
        },
        {
          url: "https://images.unsplash.com/photo-1596484552834-6a58f850e0a1?auto=format&fit=crop&w=800&q=80",
          altText: "Conjunto Renda Aurora Vermelho Rubi - Detalhe Renda",
          position: 1,
        },
      ],
      variants: [
        { size: "P", color: "Vermelho Rubi", stock: 8 }, // Disponível
        { size: "M", color: "Vermelho Rubi", stock: 2 }, // Últimas unidades
        { size: "G", color: "Preto", stock: 0 }, // Esgotado
      ],
    },
    {
      id: "00000000-0000-4000-8000-000000000002",
      name: "Sutiã Push-Up Pérola",
      description: "Sutiã em microfibra com alças ajustáveis e acabamento acetinado.",
      price: "59.90",
      active: true,
      featured: true,
      categoryId: categoriesBySlug["conjunto-lingerie-sem-bojo"].id,
      images: [
        {
          url: "https://images.unsplash.com/photo-1616150638538-ffb0679a3fc4?auto=format&fit=crop&w=800&q=80",
          altText: "Sutiã Push-Up Pérola Branco",
          position: 0,
        },
      ],
      variants: [
        { size: "M", color: "Branco", stock: 6 }, // Disponível
        { size: "G", color: "Nude", stock: 1 }, // Últimas unidades
      ],
    },
    {
      id: "00000000-0000-4000-8000-000000000003",
      name: "Baby Doll Cetim Noite",
      description: "Conjunto curto de cetim com toque sedoso e detalhes em renda no decote.",
      price: "74.90",
      active: true,
      featured: false,
      categoryId: categoriesBySlug["baby-doll"].id,
      images: [
        {
          url: "https://images.unsplash.com/photo-1620799140408-edc6dcb6d633?auto=format&fit=crop&w=800&q=80",
          altText: "Baby Doll Cetim Noite Rosa Chá",
          position: 0,
        },
      ],
      variants: [
        { size: "P", color: "Rosa Chá", stock: 5 }, // Disponível
        { size: "M", color: "Rosa Chá", stock: 0 }, // Esgotado
      ],
    },
    {
      id: "00000000-0000-4000-8000-000000000004",
      name: "Calcinha Fio Conforto (Coleção Anterior)",
      description: "Modelo em algodão egípcio atualmente oculto do catálogo público.",
      price: "29.90",
      active: false, // Oculto (RF12, US11)
      featured: false,
      categoryId: categoriesBySlug["calcinhas-tradicionais-semi-fio-duplo"].id,
      images: [
        {
          url: "https://images.unsplash.com/photo-1583846783214-7229a91b20ed?auto=format&fit=crop&w=800&q=80",
          altText: "Calcinha Fio Conforto Preta",
          position: 0,
        },
      ],
      variants: [{ size: "M", color: "Preto", stock: 4 }],
    },
  ];

  for (const prod of productsSeed) {
    await client.product.upsert({
      where: { id: prod.id },
      update: {
        name: prod.name,
        description: prod.description,
        price: prod.price,
        active: prod.active,
        featured: prod.featured,
        categoryId: prod.categoryId,
      },
      create: {
        id: prod.id,
        name: prod.name,
        description: prod.description,
        price: prod.price,
        active: prod.active,
        featured: prod.featured,
        categoryId: prod.categoryId,
      },
    });

    await client.productImage.deleteMany({ where: { productId: prod.id } });
    await client.productImage.createMany({
      data: prod.images.map((img) => ({
        productId: prod.id,
        url: img.url,
        altText: img.altText,
        position: img.position,
      })),
    });

    for (const v of prod.variants) {
      await client.productVariant.upsert({
        where: {
          productId_size_color: {
            productId: prod.id,
            size: v.size,
            color: v.color,
          },
        },
        update: { stock: v.stock },
        create: {
          productId: prod.id,
          size: v.size,
          color: v.color,
          stock: v.stock,
        },
      });
    }
  }

  // 4. Pedidos iniciais de exemplo (PENDING, CONFIRMED, CANCELLED) - idempotente por ID fixo
  const variantAuroraP = await client.productVariant.findUniqueOrThrow({
    where: {
      productId_size_color: {
        productId: "00000000-0000-4000-8000-000000000001",
        size: "P",
        color: "Vermelho Rubi",
      },
    },
  });

  const variantPerolaM = await client.productVariant.findUniqueOrThrow({
    where: {
      productId_size_color: {
        productId: "00000000-0000-4000-8000-000000000002",
        size: "M",
        color: "Branco",
      },
    },
  });

  const ordersSeed = [
    {
      id: "00000000-0000-4000-9000-000000000001",
      status: OrderStatus.PENDING,
      totalAmount: "149.80",
      items: [
        { variantId: variantAuroraP.id, quantity: 1, unitPrice: "89.90" },
        { variantId: variantPerolaM.id, quantity: 1, unitPrice: "59.90" },
      ],
    },
    {
      id: "00000000-0000-4000-9000-000000000002",
      status: OrderStatus.CONFIRMED,
      totalAmount: "89.90",
      items: [{ variantId: variantAuroraP.id, quantity: 1, unitPrice: "89.90" }],
    },
    {
      id: "00000000-0000-4000-9000-000000000003",
      status: OrderStatus.CANCELLED,
      totalAmount: "59.90",
      items: [{ variantId: variantPerolaM.id, quantity: 1, unitPrice: "59.90" }],
    },
  ];

  for (const ord of ordersSeed) {
    await client.order.upsert({
      where: { id: ord.id },
      update: {
        status: ord.status,
        totalAmount: ord.totalAmount,
      },
      create: {
        id: ord.id,
        status: ord.status,
        totalAmount: ord.totalAmount,
      },
    });

    await client.orderItem.deleteMany({ where: { orderId: ord.id } });
    await client.orderItem.createMany({
      data: ord.items.map((item) => ({
        orderId: ord.id,
        variantId: item.variantId,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
      })),
    });
  }
}

if (require.main === module) {
  seedDatabase()
    .then(async () => {
      console.log("🌱 Seed do banco de dados Menina Mulher concluído com sucesso!");
      await defaultPrisma.$disconnect();
    })
    .catch(async (error) => {
      console.error("❌ Erro ao executar seed do banco de dados:", error);
      await defaultPrisma.$disconnect();
      process.exit(1);
    });
}
