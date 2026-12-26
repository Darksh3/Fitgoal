// Reference data: NEPA/UNICAMP. Tabela Brasileira de Composição de Alimentos
// (TACO), 4th revised and expanded edition, Campinas, 2011, Table 1.
// Source: https://nepa.unicamp.br/tabela-brasileira-de-composicao-de-alimentos-4a-edicao/
// Values are per 100 g of edible portion in the preparation indicated.
// Labels are shortened for the FitGoal UI; row numbers identify exact entries.
// This intentionally small selection excludes records with missing core values.

export const FOOD_CATALOG_VERSION = "TACO-4-2011-fitgoal-v1"
type Category = "plant" | "dairy" | "egg" | "chicken" | "beef"
export type CatalogFood = {
  id: string
  name: string
  category: Category
  calories: number
  protein: number
  carbs: number
  fats: number
  row: number
}

function food(row: number, name: string, category: Category, calories: number, protein: number, carbs: number, fats: number): CatalogFood {
  return { id: `taco-${row}`, name, category, calories, protein, carbs, fats, row }
}

export const verifiedFoodCatalog: readonly CatalogFood[] = [
  food(1, "Arroz integral cozido", "plant", 124, 2.6, 25.8, 1.0),
  food(3, "Arroz branco tipo 1 cozido", "plant", 128, 2.5, 28.1, 0.2),
  food(7, "Aveia em flocos crua", "plant", 394, 13.9, 66.6, 8.5),
  food(88, "Batata-doce cozida", "plant", 77, 0.6, 18.4, 0.1),
  food(100, "Brócolis cozido", "plant", 25, 2.1, 4.4, 0.5),
  food(109, "Cenoura cozida", "plant", 30, 0.8, 6.7, 0.2),
  food(163, "Abacate cru", "plant", 96, 1.2, 6.0, 8.4),
  food(182, "Banana-prata crua", "plant", 98, 1.3, 26.0, 0.1),
  food(225, "Mamão Formosa cru", "plant", 45, 0.8, 11.6, 0.1),
  food(226, "Mamão papaia cru", "plant", 40, 0.5, 10.4, 0.1),
  food(371, "Músculo bovino sem gordura cozido", "beef", 194, 31.2, 0.0, 6.7),
  food(408, "Peito de frango sem pele cozido", "chicken", 163, 31.5, 0.0, 3.2),
  food(410, "Peito de frango sem pele grelhado", "chicken", 159, 32.0, 0.0, 2.5),
  food(448, "Iogurte natural", "dairy", 51, 4.1, 1.9, 3.0),
  food(449, "Iogurte natural desnatado", "dairy", 41, 3.8, 5.8, 0.3),
  food(461, "Queijo minas frescal", "dairy", 264, 17.4, 3.2, 20.2),
  food(486, "Clara de ovo cozida", "egg", 59, 13.4, 0.0, 0.1),
  food(488, "Ovo inteiro cozido", "egg", 146, 13.3, 0.6, 9.5),
  food(561, "Feijão-carioca cozido", "plant", 76, 4.8, 13.6, 0.5),
  food(577, "Lentilha cozida", "plant", 93, 6.3, 16.3, 0.5),
]

export function allowedFoodsForDiet(diet: unknown): readonly CatalogFood[] {
  // Unknown or medically restrictive diets require a separate review before adding foods.
  if (diet === "vegano") return verifiedFoodCatalog.filter(f => f.category === "plant")
  if (diet === "vegetariano") return verifiedFoodCatalog.filter(f => ["plant", "dairy", "egg"].includes(f.category))
  if (diet === "mediterraneo") return verifiedFoodCatalog.filter(f => f.category !== "beef")
  if (diet === "nao-sigo" || diet === "nenhuma" || diet === "nao" || diet === "normal") return verifiedFoodCatalog
  return []
}

export function foodFromCatalog(entry: CatalogFood, grams: number) {
  if (!Number.isSafeInteger(grams) || grams < 1 || grams > 500 ||
      (entry.row === 7 && grams > 60)) throw new Error("Quantidade fora dos limites de composição da refeição.")
  const factor = grams / 100
  const exact = (n: number) => Number((n * factor).toFixed(4))
  return {
    name: entry.name,
    quantity: `${grams}g`,
    calories: exact(entry.calories),
    protein: exact(entry.protein),
    carbs: exact(entry.carbs),
    fats: exact(entry.fats),
    source: `TACO 4ª edição (2011), alimento ${entry.row}`,
    catalogId: entry.id,
  }
}
