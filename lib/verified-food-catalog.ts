// Reference data: NEPA/UNICAMP. Tabela Brasileira de Composição de Alimentos
// (TACO), 4th revised and expanded edition, Campinas, 2011, Table 1.
// Source: https://nepa.unicamp.br/tabela-brasileira-de-composicao-de-alimentos-4a-edicao/
// Values are per 100 g of edible portion in the preparation indicated.
// Labels are shortened for the FitGoal UI; row numbers identify exact entries.
// The selection excludes records with missing core values. For pure oils,
// TACO lists lipids as 100g and protein/carbohydrate as not applicable;
// represent the latter as zero only for these pure oils.

export const FOOD_CATALOG_VERSION = "TACO-4-2011-fitgoal-v3"
type Category = "plant" | "dairy" | "egg" | "chicken" | "beef" | "fish" | "pork" | "mixed"
export type CatalogFood = {
  id: string
  name: string
  category: Category
  calories: number
  protein: number
  carbs: number
  fats: number
  row: number
  maxGrams?: number
}

function food(row: number, name: string, category: Category, calories: number, protein: number, carbs: number, fats: number, maxGrams?: number): CatalogFood {
  return { id: `taco-${row}`, name, category, calories, protein, carbs, fats, row, maxGrams }
}

export const verifiedFoodCatalog: readonly CatalogFood[] = [
  food(1, "Arroz integral cozido", "plant", 124, 2.6, 25.8, 1.0),
  food(3, "Arroz branco tipo 1 cozido", "plant", 128, 2.5, 28.1, 0.2),
  food(7, "Aveia em flocos crua", "plant", 394, 13.9, 66.6, 8.5, 60),
  food(533, "Cuscuz de milho cozido com sal", "plant", 113, 2.2, 25.3, 0.7),
  food(587, "Amêndoa torrada salgada", "plant", 581, 18.6, 29.5, 47.3),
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
  food(37, "Massa fresca de lasanha cozida", "mixed", 164, 5.8, 32.5, 1.2),
  food(45, "Milho verde enlatado drenado", "plant", 98, 3.2, 17.1, 2.4),
  food(48, "Pão de forma de aveia", "mixed", 343, 12.4, 59.6, 5.7, 70),
  food(52, "Pão de forma integral de trigo", "mixed", 253, 9.4, 49.9, 3.7, 70),
  food(53, "Pão francês", "mixed", 300, 8, 58.6, 3.1, 70),
  food(54, "Pão sovado", "mixed", 311, 8.4, 61.5, 2.8, 70),
  food(62, "Polenta pré-cozida", "plant", 103, 2.3, 23.3, 0.3),
  food(64, "Abóbora cabotiá cozida", "plant", 48, 1.4, 10.8, 0.7),
  food(68, "Abóbora moranga refogada", "plant", 29, 0.4, 6, 0.8),
  food(70, "Abobrinha italiana cozida", "plant", 15, 1.1, 3, 0.2),
  food(72, "Abobrinha italiana refogada", "plant", 24, 1.1, 4.2, 0.8),
  food(74, "Acelga crua", "plant", 21, 1.4, 4.6, 0.1),
  food(75, "Agrião cru", "plant", 17, 2.7, 2.3, 0.2),
  food(77, "Alface americana crua", "plant", 9, 0.6, 1.7, 0.1),
  food(78, "Alface crespa crua", "plant", 11, 1.3, 1.7, 0.2),
  food(79, "Alface lisa crua", "plant", 14, 1.7, 2.4, 0.1),
  food(86, "Batata-baroa cozida", "plant", 80, 0.9, 18.9, 0.2),
  food(102, "Cará cozido", "plant", 78, 1.5, 18.9, 0.1),
  food(111, "Chicória crua", "plant", 14, 1.1, 2.9, 0.1),
  food(115, "Couve manteiga crua", "plant", 27, 2.9, 4.3, 0.5),
  food(116, "Couve manteiga refogada", "plant", 90, 1.7, 8.7, 6.6),
  food(119, "Espinafre Nova Zelândia cru", "plant", 16, 2, 2.6, 0.2),
  food(129, "Mandioca cozida", "plant", 125, 0.6, 30.1, 0.3),
  food(136, "Nhoque de batata cozido", "mixed", 181, 5.9, 36.8, 1.9),
  food(143, "Pimentão amarelo cru", "plant", 28, 1.2, 6, 0.4),
  food(149, "Repolho branco cru", "plant", 17, 0.9, 3.9, 0.1),
  food(150, "Repolho roxo cru", "plant", 31, 1.9, 7.2, 0.1),
  food(151, "Repolho roxo refogado", "plant", 42, 1.8, 7.6, 1.2),
  food(154, "Seleta de legumes enlatada", "plant", 57, 3.4, 12.7, 0.4),
  food(157, "Tomate com semente cru", "plant", 15, 1.1, 3.1, 0.2),
  food(164, "Abacaxi cru", "plant", 48, 0.9, 12.3, 0.1),
  food(169, "Acerola crua", "plant", 33, 0.9, 8, 0.2),
  food(175, "Banana-da-terra crua", "plant", 128, 1.4, 33.7, 0.2),
  food(178, "Banana-maçã crua", "plant", 87, 1.8, 22.3, 0.1),
  food(179, "Banana-nanica crua", "plant", 92, 1.4, 23.8, 0.1),
  food(186, "Caju cru", "plant", 43, 1, 10.3, 0.3),
  food(221, "Maçã argentina com casca crua", "plant", 63, 0.2, 16.6, 0.2),
  food(228, "Manga Haden crua", "plant", 64, 0.4, 16.7, 0.3),
  food(229, "Manga Palmer crua", "plant", 72, 0.4, 19.4, 0.2),
  food(231, "Manga Tommy Atkins crua", "plant", 51, 0.9, 12.8, 0.2),
  food(232, "Maracujá cru", "plant", 68, 2, 12.3, 2.1),
  food(239, "Morango cru", "plant", 30, 0.9, 6.8, 0.3),
  food(242, "Pera Park crua", "plant", 61, 0.2, 16.1, 0.2),
  food(243, "Pera Williams crua", "plant", 53, 0.6, 14, 0.1),
  food(251, "Tangerina Poncã crua", "plant", 38, 0.8, 9.6, 0.1),
  food(256, "Uva Itália crua", "plant", 53, 0.7, 13.6, 0.2),
  food(257, "Uva Rubi crua", "plant", 49, 0.6, 12.7, 0.2),
  food(260, "Azeite de oliva extravirgem", "plant", 884, 0, 0, 100),
  food(262, "Manteiga sem sal", "dairy", 758, 0.4, 0, 86),
  food(268, "Óleo de canola", "plant", 884, 0, 0, 100),
  food(272, "Óleo de soja", "plant", 884, 0, 0, 100),
  food(277, "Atum em conserva em óleo", "fish", 166, 26.2, 0, 6),
  food(293, "Corvina grande assada", "fish", 147, 26.8, 0, 3.6),
  food(301, "Filé de merluza assado", "fish", 122, 26.6, 0, 0.9),
  food(374, "Paleta bovina sem gordura cozida", "beef", 194, 29.7, 0, 7.4),
  food(377, "Patinho bovino sem gordura grelhado", "beef", 219, 35.9, 0, 7.3),
  food(413, "Sobrecoxa de frango sem pele assada", "chicken", 233, 29.2, 0, 12),
  food(435, "Pernil suíno assado", "pork", 262, 32.1, 0, 13.9),
  food(456, "Leite de vaca desnatado em pó", "dairy", 362, 34.7, 53, 0.9),
  food(459, "Leite de vaca integral em pó", "dairy", 497, 25.4, 39.2, 26.9),
  food(463, "Queijo muçarela", "dairy", 330, 22.6, 3, 25.2),
  food(468, "Requeijão cremoso", "dairy", 257, 9.6, 2.4, 23.4),
  food(469, "Ricota", "dairy", 140, 12.6, 3.8, 8.1),
  food(490, "Ovo inteiro frito", "egg", 240, 15.6, 1.2, 18.6),
  food(557, "Amendoim cru", "plant", 544, 27.2, 20.3, 43.9),
  food(558, "Amendoim torrado salgado", "plant", 606, 22.5, 18.7, 54),
  food(560, "Ervilha enlatada drenada", "plant", 74, 4.6, 13.4, 0.4),
  food(563, "Feijão-fradinho cozido", "plant", 78, 5.1, 13.5, 0.6),
  food(567, "Feijão-preto cozido", "plant", 77, 4.5, 14, 0.5),
  food(569, "Feijão-rajado cozido", "plant", 85, 5.5, 15.3, 0.4),
  food(571, "Feijão-rosinha cozido", "plant", 68, 4.5, 11.8, 0.5),
  food(573, "Feijão-roxo cozido", "plant", 77, 5.7, 12.9, 0.5),
]

export function allowedFoodsForDiet(diet: unknown): readonly CatalogFood[] {
  // Unknown or medically restrictive diets require a separate review before adding foods.
  if (diet === "vegano") return verifiedFoodCatalog.filter(f => f.category === "plant")
  if (diet === "vegetariano") return verifiedFoodCatalog.filter(f => ["plant", "dairy", "egg"].includes(f.category))
  if (diet === "mediterraneo") return verifiedFoodCatalog.filter(f => !["beef", "pork", "mixed"].includes(f.category))
  if (diet === "nao-sigo" || diet === "nenhuma" || diet === "nao" || diet === "normal") return verifiedFoodCatalog
  return []
}

export function foodFromCatalog(entry: CatalogFood, grams: number) {
  if (!Number.isSafeInteger(grams) || grams < 1 || grams > (entry.maxGrams ?? 500)) throw new Error("Quantidade fora dos limites de composição da refeição.")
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
