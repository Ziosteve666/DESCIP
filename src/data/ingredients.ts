import { IngredientCategory, IngredientMasterItem, Language } from '../types/domain';

export const INGREDIENT_CATEGORIES: {
  id: IngredientCategory;
  labelId: string;
  labelEn: string;
  accent: string;
}[] = [
  { id: 'meat', labelId: 'Daging & Unggas', labelEn: 'Meat & Poultry', accent: '#D87A65' },
  { id: 'seafood', labelId: 'Boga Bahari', labelEn: 'Seafood', accent: '#5A90A8' },
  { id: 'vegetables', labelId: 'Sayuran', labelEn: 'Vegetables', accent: '#73967B' },
  { id: 'fruits', labelId: 'Buah & Jeruk', labelEn: 'Fruits & Citrus', accent: '#E7B78A' },
  { id: 'spices', labelId: 'Rempah & Bumbu', labelEn: 'Spices & Aromatics', accent: '#C68B4B' },
  { id: 'sauces', labelId: 'Saus & Kecap', labelEn: 'Sauces & Pastes', accent: '#7B4E3A' },
  { id: 'eggs', labelId: 'Telur & Susu', labelEn: 'Eggs & Dairy', accent: '#E5B95C' },
  { id: 'carbs', labelId: 'Beras, Mi & Roti', labelEn: 'Grains & Carbs', accent: '#D4A86A' },
  { id: 'other', labelId: 'Tahu, Tempe & Lainnya', labelEn: 'Tofu, Tempeh & Pantry', accent: '#8C9B78' },
];

export const COMMON_UNITS = [
  'g',
  'kg',
  'ml',
  'l',
  'siung',
  'butir',
  'buah',
  'batang',
  'lembar',
  'sdm',
  'sdt',
  'pcs',
] as const;

export function formatUnitLabel(unit: string, lang: Language): string {
  const key = unit.toLowerCase();
  const idMap: Record<string, string> = {
    g: 'g',
    gram: 'g',
    kg: 'kg',
    ml: 'ml',
    l: 'l',
    siung: 'siung',
    clove: 'siung',
    cloves: 'siung',
    butir: 'butir',
    buah: 'buah',
    batang: 'batang',
    stalk: 'batang',
    stalks: 'batang',
    lembar: 'lembar',
    leaf: 'lembar',
    leaves: 'lembar',
    sdm: 'sdm',
    tbsp: 'sdm',
    sdt: 'sdt',
    tsp: 'sdt',
    pcs: 'bh',
  };
  const enMap: Record<string, string> = {
    g: 'g',
    gram: 'g',
    kg: 'kg',
    ml: 'ml',
    l: 'l',
    siung: 'cloves',
    clove: 'cloves',
    cloves: 'cloves',
    butir: 'pcs',
    buah: 'pcs',
    batang: 'stalks',
    stalk: 'stalks',
    stalks: 'stalks',
    lembar: 'leaves',
    leaf: 'leaves',
    leaves: 'leaves',
    sdm: 'tbsp',
    tbsp: 'tbsp',
    sdt: 'tsp',
    tsp: 'tsp',
    pcs: 'pcs',
  };
  return (lang === 'id' ? idMap[key] : enMap[key]) || unit;
}

export const INITIAL_INGREDIENTS: IngredientMasterItem[] = [
  // Meat & Poultry
  { id: 'ing_chicken', nameId: 'Daging Ayam', nameEn: 'Chicken', category: 'meat', defaultUnit: 'g', illustrationKey: 'chicken', accentHex: '#E7B78A', aliases: ['ayam', 'chicken breast', 'paha ayam'], substitutions: ['ing_tempeh', 'ing_tofu'] },
  { id: 'ing_duck', nameId: 'Daging Bebek', nameEn: 'Duck', category: 'meat', defaultUnit: 'g', illustrationKey: 'duck', accentHex: '#D88D6A', aliases: ['bebek'], substitutions: ['ing_chicken'] },
  { id: 'ing_beef', nameId: 'Daging Sapi', nameEn: 'Beef', category: 'meat', defaultUnit: 'g', illustrationKey: 'beef', accentHex: '#C96857', aliases: ['sapi', 'daging', 'sandung lamur'], substitutions: ['ing_chicken', 'ing_mushroom'] },
  { id: 'ing_lamb', nameId: 'Daging Kambing', nameEn: 'Lamb', category: 'meat', defaultUnit: 'g', illustrationKey: 'lamb', accentHex: '#B65E4D', aliases: ['kambing', 'domba'], substitutions: ['ing_beef'] },
  { id: 'ing_ground_beef', nameId: 'Daging Sapi Cincang', nameEn: 'Ground Beef', category: 'meat', defaultUnit: 'g', illustrationKey: 'minced_meat', accentHex: '#C86D5B', aliases: ['daging giling'], substitutions: ['ing_chicken', 'ing_tempeh'] },

  // Seafood
  { id: 'ing_shrimp', nameId: 'Udang Segar', nameEn: 'Prawns / Shrimp', category: 'seafood', defaultUnit: 'g', illustrationKey: 'shrimp', accentHex: '#E98A68', aliases: ['udang'], substitutions: ['ing_fish', 'ing_squid'], allergenTag: 'Shellfish' },
  { id: 'ing_fish', nameId: 'Ikan Kakap', nameEn: 'Red Snapper Fillet', category: 'seafood', defaultUnit: 'g', illustrationKey: 'fish', accentHex: '#6B9DB2', aliases: ['ikan', 'kakap', 'dori'], substitutions: ['ing_tofu', 'ing_shrimp'], allergenTag: 'Fish' },
  { id: 'ing_salmon', nameId: 'Ikan Salmon', nameEn: 'Salmon Fillet', category: 'seafood', defaultUnit: 'g', illustrationKey: 'salmon', accentHex: '#E5886A', aliases: ['salmon'], substitutions: ['ing_fish'], allergenTag: 'Fish' },
  { id: 'ing_mackerel', nameId: 'Ikan Kembung', nameEn: 'Mackerel', category: 'seafood', defaultUnit: 'g', illustrationKey: 'mackerel', accentHex: '#5A8499', aliases: ['kembung', 'tongkol', 'tuna'], substitutions: ['ing_fish'], allergenTag: 'Fish' },
  { id: 'ing_squid', nameId: 'Cumi-Cumi', nameEn: 'Squid', category: 'seafood', defaultUnit: 'g', illustrationKey: 'squid', accentHex: '#C78A9B', aliases: ['cumi', 'sotong'], substitutions: ['ing_shrimp'], allergenTag: 'Shellfish' },

  // Vegetables (separated clearly!)
  { id: 'ing_tomato', nameId: 'Tomat Merah', nameEn: 'Tomato', category: 'vegetables', defaultUnit: 'g', illustrationKey: 'tomato', accentHex: '#DF644F', aliases: ['tomat'], substitutions: ['ing_tamarind'] },
  { id: 'ing_spinach', nameId: 'Bayam Hijau', nameEn: 'Spinach', category: 'vegetables', defaultUnit: 'g', illustrationKey: 'spinach', accentHex: '#5D9166', aliases: ['bayam'], substitutions: ['ing_bokchoy', 'ing_kangkung'] },
  { id: 'ing_kangkung', nameId: 'Kangkung', nameEn: 'Water Spinach', category: 'vegetables', defaultUnit: 'g', illustrationKey: 'kangkung', accentHex: '#689C6D', aliases: ['kangkung', 'morning glory'], substitutions: ['ing_spinach', 'ing_bokchoy'] },
  { id: 'ing_bokchoy', nameId: 'Pakcoy', nameEn: 'Bok Choy', category: 'vegetables', defaultUnit: 'g', illustrationKey: 'bokchoy', accentHex: '#73967B', aliases: ['pakcoy', 'caisim', 'sawi hijau'], substitutions: ['ing_spinach', 'ing_cabbage'] },
  { id: 'ing_carrot', nameId: 'Wortel', nameEn: 'Carrot', category: 'vegetables', defaultUnit: 'g', illustrationKey: 'carrot', accentHex: '#E8884A', aliases: ['wortel'], substitutions: ['ing_corn'] },
  { id: 'ing_potato', nameId: 'Kentang', nameEn: 'Potato', category: 'vegetables', defaultUnit: 'g', illustrationKey: 'potato', accentHex: '#CFA876', aliases: ['kentang'], substitutions: ['ing_corn'] },
  { id: 'ing_cabbage', nameId: 'Kol / Kubis', nameEn: 'Cabbage', category: 'vegetables', defaultUnit: 'g', illustrationKey: 'cabbage', accentHex: '#8FB289', aliases: ['kol', 'kubis'], substitutions: ['ing_bokchoy'] },
  { id: 'ing_corn', nameId: 'Jagung Manis', nameEn: 'Sweet Corn', category: 'vegetables', defaultUnit: 'g', illustrationKey: 'corn', accentHex: '#EBC254', aliases: ['jagung'], substitutions: ['ing_carrot'] },
  { id: 'ing_eggplant', nameId: 'Terong Ungu', nameEn: 'Eggplant', category: 'vegetables', defaultUnit: 'g', illustrationKey: 'eggplant', accentHex: '#896699', aliases: ['terong'], substitutions: ['ing_zucchini'] },
  { id: 'ing_zucchini', nameId: 'Zukini', nameEn: 'Zucchini', category: 'vegetables', defaultUnit: 'g', illustrationKey: 'zucchini', accentHex: '#6E9A68', aliases: ['zukini', 'courgette'], substitutions: ['ing_chayote', 'ing_eggplant'] },
  { id: 'ing_chayote', nameId: 'Labu Siam', nameEn: 'Chayote', category: 'vegetables', defaultUnit: 'g', illustrationKey: 'chayote', accentHex: '#86AF77', aliases: ['labu siam', 'jipang'], substitutions: ['ing_zucchini'] },
  { id: 'ing_cucumber', nameId: 'Timun Segar', nameEn: 'Cucumber', category: 'vegetables', defaultUnit: 'g', illustrationKey: 'cucumber', accentHex: '#78A677', aliases: ['mentimun', 'timun'], substitutions: ['ing_zucchini'] },
  { id: 'ing_mushroom', nameId: 'Jamur Kancing', nameEn: 'Mushrooms', category: 'vegetables', defaultUnit: 'g', illustrationKey: 'mushroom', accentHex: '#A68E77', aliases: ['jamur', 'shiitake'], substitutions: ['ing_tofu'] },
  { id: 'ing_longbean', nameId: 'Kacang Panjang', nameEn: 'Long Beans', category: 'vegetables', defaultUnit: 'g', illustrationKey: 'longbean', accentHex: '#628F5E', aliases: ['kacang panjang'], substitutions: ['ing_greenbean', 'ing_spinach'] },
  { id: 'ing_greenbean', nameId: 'Buncis', nameEn: 'Green Beans', category: 'vegetables', defaultUnit: 'g', illustrationKey: 'greenbean', accentHex: '#76A26E', aliases: ['buncis'], substitutions: ['ing_longbean'] },
  { id: 'ing_bellpepper', nameId: 'Paprika', nameEn: 'Bell Pepper', category: 'vegetables', defaultUnit: 'g', illustrationKey: 'pepper', accentHex: '#DC654A', aliases: ['paprika'], substitutions: ['ing_tomato'] },

  // Fruits
  { id: 'ing_lime', nameId: 'Jeruk Nipis', nameEn: 'Lime', category: 'fruits', defaultUnit: 'buah', illustrationKey: 'lime', accentHex: '#88B45B', aliases: ['jeruk nipis', 'limau'], substitutions: ['ing_lemon', 'ing_tamarind'] },
  { id: 'ing_lemon', nameId: 'Lemon', nameEn: 'Lemon', category: 'fruits', defaultUnit: 'buah', illustrationKey: 'lemon', accentHex: '#ECC856', aliases: ['lemon'], substitutions: ['ing_lime'] },
  { id: 'ing_mango', nameId: 'Mangga Matang', nameEn: 'Ripe Mango', category: 'fruits', defaultUnit: 'g', illustrationKey: 'mango', accentHex: '#EEAB4E', aliases: ['mangga'], substitutions: ['ing_pineapple'] },
  { id: 'ing_pineapple', nameId: 'Nanas', nameEn: 'Pineapple', category: 'fruits', defaultUnit: 'g', illustrationKey: 'pineapple', accentHex: '#E6B84C', aliases: ['nanas'], substitutions: ['ing_mango'] },
  { id: 'ing_avocado', nameId: 'Alpukat', nameEn: 'Avocado', category: 'fruits', defaultUnit: 'buah', illustrationKey: 'avocado', accentHex: '#7B9E63', aliases: ['alpukat'], substitutions: [] },

  // Spices & Aromatics (separated clearly!)
  { id: 'ing_garlic', nameId: 'Bawang Putih', nameEn: 'Garlic', category: 'spices', defaultUnit: 'siung', illustrationKey: 'garlic', accentHex: '#DDD3C2', aliases: ['bawang putih'], substitutions: ['ing_shallot'] },
  { id: 'ing_shallot', nameId: 'Bawang Merah', nameEn: 'Shallots', category: 'spices', defaultUnit: 'siung', illustrationKey: 'shallot', accentHex: '#B66F81', aliases: ['bawang merah'], substitutions: ['ing_onion'] },
  { id: 'ing_onion', nameId: 'Bawang Bombay', nameEn: 'Onion', category: 'spices', defaultUnit: 'buah', illustrationKey: 'onion', accentHex: '#D7A86E', aliases: ['bombay'], substitutions: ['ing_shallot'] },
  { id: 'ing_chili', nameId: 'Cabai Merah', nameEn: 'Red Chili', category: 'spices', defaultUnit: 'buah', illustrationKey: 'chili', accentHex: '#D74D3C', aliases: ['cabai', 'cabe', 'rawit'], substitutions: ['ing_bellpepper'] },
  { id: 'ing_ginger', nameId: 'Jahe', nameEn: 'Ginger', category: 'spices', defaultUnit: 'g', illustrationKey: 'ginger', accentHex: '#D8B376', aliases: ['jahe'], substitutions: ['ing_galangal'] },
  { id: 'ing_galangal', nameId: 'Lengkuas', nameEn: 'Galangal', category: 'spices', defaultUnit: 'g', illustrationKey: 'galangal', accentHex: '#CCA777', aliases: ['lengkuas', 'laos'], substitutions: ['ing_ginger'] },
  { id: 'ing_turmeric', nameId: 'Kunyit', nameEn: 'Turmeric', category: 'spices', defaultUnit: 'g', illustrationKey: 'turmeric', accentHex: '#E09B2D', aliases: ['kunyit'], substitutions: [] },
  { id: 'ing_lemongrass', nameId: 'Serai', nameEn: 'Lemongrass', category: 'spices', defaultUnit: 'batang', illustrationKey: 'lemongrass', accentHex: '#9EB87E', aliases: ['serai', 'sereh'], substitutions: ['ing_lime'] },
  { id: 'ing_kaffirlime', nameId: 'Daun Jeruk', nameEn: 'Kaffir Lime Leaves', category: 'spices', defaultUnit: 'lembar', illustrationKey: 'kaffir_leaf', accentHex: '#598A5C', aliases: ['daun jeruk'], substitutions: ['ing_lime'] },
  { id: 'ing_bayleaf', nameId: 'Daun Salam', nameEn: 'Bay Leaves', category: 'spices', defaultUnit: 'lembar', illustrationKey: 'bay_leaf', accentHex: '#6B8E5C', aliases: ['daun salam'], substitutions: ['ing_kaffirlime'] },
  { id: 'ing_pandan', nameId: 'Daun Pandan', nameEn: 'Pandan Leaf', category: 'spices', defaultUnit: 'lembar', illustrationKey: 'pandan', accentHex: '#4E9455', aliases: ['pandan'], substitutions: [] },
  { id: 'ing_candlenut', nameId: 'Kemiri', nameEn: 'Candlenut', category: 'spices', defaultUnit: 'butir', illustrationKey: 'nut', accentHex: '#DFCAA8', aliases: ['kemiri'], substitutions: ['ing_peanut'], allergenTag: 'Tree Nut' },
  { id: 'ing_coriander', nameId: 'Ketumbar', nameEn: 'Coriander', category: 'spices', defaultUnit: 'sdt', illustrationKey: 'coriander', accentHex: '#B68652', aliases: ['ketumbar'], substitutions: ['ing_cumin'] },
  { id: 'ing_cumin', nameId: 'Jintan', nameEn: 'Cumin', category: 'spices', defaultUnit: 'sdt', illustrationKey: 'cumin', accentHex: '#996D3C', aliases: ['jintan', 'jinten'], substitutions: ['ing_coriander'] },

  // Sauces & Pastes
  { id: 'ing_kecap', nameId: 'Kecap Manis', nameEn: 'Sweet Soy Sauce', category: 'sauces', defaultUnit: 'sdm', illustrationKey: 'kecap', accentHex: '#523426', aliases: ['kecap manis'], substitutions: ['ing_soy_sauce', 'ing_palm_sugar'], allergenTag: 'Soy' },
  { id: 'ing_soy_sauce', nameId: 'Kecap Asin', nameEn: 'Soy Sauce', category: 'sauces', defaultUnit: 'sdm', illustrationKey: 'soy_sauce', accentHex: '#694433', aliases: ['kecap asin', 'shoyu'], substitutions: ['ing_kecap'], allergenTag: 'Soy' },
  { id: 'ing_coconut_milk', nameId: 'Santan Kelapa', nameEn: 'Coconut Milk', category: 'sauces', defaultUnit: 'ml', illustrationKey: 'coconut', accentHex: '#DFD9CA', aliases: ['santan'], substitutions: ['ing_milk'] },
  { id: 'ing_tamarind', nameId: 'Asam Jawa', nameEn: 'Tamarind Paste', category: 'sauces', defaultUnit: 'sdm', illustrationKey: 'tamarind', accentHex: '#7A4B34', aliases: ['asam jawa'], substitutions: ['ing_lime'] },
  { id: 'ing_terasi', nameId: 'Terasi Bakar', nameEn: 'Shrimp Paste', category: 'sauces', defaultUnit: 'sdt', illustrationKey: 'terasi', accentHex: '#7C4B48', aliases: ['terasi'], substitutions: ['ing_miso'], allergenTag: 'Shellfish' },
  { id: 'ing_miso', nameId: 'Pasta Miso', nameEn: 'Miso Paste', category: 'sauces', defaultUnit: 'sdm', illustrationKey: 'miso', accentHex: '#B98249', aliases: ['miso'], substitutions: ['ing_soy_sauce'], allergenTag: 'Soy' },
  { id: 'ing_fish_sauce', nameId: 'Saus Ikan', nameEn: 'Fish Sauce', category: 'sauces', defaultUnit: 'sdm', illustrationKey: 'fish_sauce', accentHex: '#9B6538', aliases: ['kecap ikan'], substitutions: ['ing_soy_sauce'], allergenTag: 'Fish' },
  { id: 'ing_tomato_paste', nameId: 'Saus Tomat', nameEn: 'Tomato Sauce', category: 'sauces', defaultUnit: 'ml', illustrationKey: 'tomato_paste', accentHex: '#C94E3E', aliases: ['pasta tomat', 'saus tomat'], substitutions: ['ing_tomato'] },

  // Eggs & Dairy
  { id: 'ing_egg', nameId: 'Telur Ayam', nameEn: 'Eggs', category: 'eggs', defaultUnit: 'butir', illustrationKey: 'egg', accentHex: '#F0D5A6', aliases: ['telur'], substitutions: ['ing_tofu'], allergenTag: 'Egg' },
  { id: 'ing_butter', nameId: 'Mentega', nameEn: 'Butter', category: 'eggs', defaultUnit: 'g', illustrationKey: 'butter', accentHex: '#F1D46C', aliases: ['mentega', 'butter'], substitutions: ['ing_coconut_milk'], allergenTag: 'Dairy' },
  { id: 'ing_milk', nameId: 'Susu / Krim', nameEn: 'Milk / Cream', category: 'eggs', defaultUnit: 'ml', illustrationKey: 'milk', accentHex: '#D8E3E8', aliases: ['susu', 'krim'], substitutions: ['ing_coconut_milk'], allergenTag: 'Dairy' },
  { id: 'ing_cheese', nameId: 'Keju', nameEn: 'Cheese', category: 'eggs', defaultUnit: 'g', illustrationKey: 'cheese', accentHex: '#E8C158', aliases: ['keju', 'parmesan'], substitutions: [], allergenTag: 'Dairy' },

  // Carbs
  { id: 'ing_rice', nameId: 'Beras Putih', nameEn: 'Jasmine Rice', category: 'carbs', defaultUnit: 'g', illustrationKey: 'rice', accentHex: '#DFD9C9', aliases: ['beras', 'nasi'], substitutions: ['ing_noodle'] },
  { id: 'ing_noodle', nameId: 'Mi Telur / Ramen', nameEn: 'Noodles', category: 'carbs', defaultUnit: 'g', illustrationKey: 'noodle', accentHex: '#E8CB80', aliases: ['mie', 'mi', 'ramen', 'kwetiau'], substitutions: ['ing_pasta', 'ing_rice'], allergenTag: 'Gluten' },
  { id: 'ing_pasta', nameId: 'Pasta / Spaghetti', nameEn: 'Pasta', category: 'carbs', defaultUnit: 'g', illustrationKey: 'pasta', accentHex: '#E4C373', aliases: ['pasta', 'spaghetti', 'tagliatelle'], substitutions: ['ing_noodle'], allergenTag: 'Gluten' },
  { id: 'ing_flour', nameId: 'Tepung Terigu', nameEn: 'Flour', category: 'carbs', defaultUnit: 'g', illustrationKey: 'flour', accentHex: '#DDD4C0', aliases: ['tepung'], substitutions: [], allergenTag: 'Gluten' },
  { id: 'ing_bread', nameId: 'Roti / Tortilla', nameEn: 'Bread / Tortilla', category: 'carbs', defaultUnit: 'buah', illustrationKey: 'bread', accentHex: '#D8AD71', aliases: ['roti', 'tortilla'], substitutions: ['ing_rice'], allergenTag: 'Gluten' },

  // Other
  { id: 'ing_tempeh', nameId: 'Tempe Kedelai', nameEn: 'Tempeh', category: 'other', defaultUnit: 'g', illustrationKey: 'tempeh', accentHex: '#DFC59B', aliases: ['tempe'], substitutions: ['ing_tofu'], allergenTag: 'Soy' },
  { id: 'ing_tofu', nameId: 'Tahu Putih', nameEn: 'Tofu', category: 'other', defaultUnit: 'g', illustrationKey: 'tofu', accentHex: '#DFD9CA', aliases: ['tahu'], substitutions: ['ing_tempeh'], allergenTag: 'Soy' },
  { id: 'ing_peanut', nameId: 'Kacang Tanah', nameEn: 'Peanuts', category: 'other', defaultUnit: 'g', illustrationKey: 'peanut', accentHex: '#C79B63', aliases: ['kacang tanah'], substitutions: ['ing_candlenut'], allergenTag: 'Peanut' },
  { id: 'ing_palm_sugar', nameId: 'Gula Merah', nameEn: 'Palm Sugar', category: 'other', defaultUnit: 'g', illustrationKey: 'sugar', accentHex: '#8E5331', aliases: ['gula merah', 'gula jawa', 'aren'], substitutions: ['ing_kecap'] },
  { id: 'ing_grated_coconut', nameId: 'Kelapa Parut', nameEn: 'Grated Coconut', category: 'other', defaultUnit: 'g', illustrationKey: 'coconut', accentHex: '#DFD9C9', aliases: ['kelapa parut'], substitutions: ['ing_coconut_milk'] },
];

export const INGREDIENT_MAP: Record<string, IngredientMasterItem> = Object.fromEntries(
  INITIAL_INGREDIENTS.map((item) => [item.id, item])
);
