import { INGREDIENT_MAP } from '../data/ingredients';
import { excludedForAllergies, recommendable } from './allergens';
import {
  KitchenMatchResult,
  MealStyle,
  PantryItem,
  Recipe,
  RecipeIngredient,
  ShoppingListItem,
  TasteProfile,
} from '../types/domain';

const HERO_IMG = '/src/assets/images/hero_garden_kitchen_1796958127204.jpg';
const RENDANG_IMG = '/src/assets/images/dish_rendang_spiced_1796958126442.jpg';
const NOODLE_IMG = '/src/assets/images/dish_noodle_artisan_1796958126002.jpg';
const SEAFOOD_IMG = '/src/assets/images/dish_seafood_soto_1796958126799.jpg';
const PASTRY_IMG = '/src/assets/images/dish_pastry_pandan_1796958126201.jpg';
const BOWL_IMG = '/src/assets/images/dish_garden_bowl_1796958127061.jpg';
const AYAM_BAKAR_IMG = '/src/assets/images/dish_ayam_bakar_char_1796967627915.jpg';
const PASTA_IMG = '/src/assets/images/dish_italian_pasta_herb_1796967628410.jpg';
const TACO_IMG = '/src/assets/images/dish_taco_avocado_feast_1796967628310.jpg';
const TAGINE_IMG = '/src/assets/images/dish_tagine_lamb_spiced_1796967628975.jpg';
const FRITTERS_IMG = '/src/assets/images/dish_bakwan_fritters_platter_1796967628862.jpg';
const MANGO_RICE_IMG = '/src/assets/images/dish_mango_sticky_rice_1796967629487.jpg';

export const MEDIA_LIBRARY_ASSETS = [
  { id: 'med_1', title: 'Garden Table Feast', url: HERO_IMG, category: 'Indonesian Spread' },
  { id: 'med_2', title: 'Caramelized Rendang Bowl', url: RENDANG_IMG, category: 'Spiced Mains' },
  { id: 'med_3', title: 'Artisan Miso Ramen', url: NOODLE_IMG, category: 'Noodles & Broth' },
  { id: 'med_4', title: 'Golden Soto & Grilled Prawns', url: SEAFOOD_IMG, category: 'Seafood & Soups' },
  { id: 'med_5', title: 'Pandan Cake & Klepon', url: PASTRY_IMG, category: 'Pastry & Sweets' },
  { id: 'med_6', title: 'Tempeh Harvest Garden Bowl', url: BOWL_IMG, category: 'Bowls & Salads' },
  { id: 'med_7', title: 'Honey Lime-Leaf Grilled Chicken', url: AYAM_BAKAR_IMG, category: 'Grilled Mains' },
  { id: 'med_8', title: 'Herb & Tomato Spaghetti', url: PASTA_IMG, category: 'Noodles & Broth' },
  { id: 'med_9', title: 'Charred Chicken Pineapple Tacos', url: TACO_IMG, category: 'Grilled Mains' },
  { id: 'med_10', title: 'Spiced Lamb Tagine', url: TAGINE_IMG, category: 'Spiced Mains' },
  { id: 'med_11', title: 'Crispy Corn Fritters & Tempeh', url: FRITTERS_IMG, category: 'Sides & Fritters' },
  { id: 'med_12', title: 'Thai Mango Sticky Rice', url: MANGO_RICE_IMG, category: 'Pastry & Sweets' },
];

export interface RecipeSeedSpec {
  id: string;
  titleId: string;
  titleEn: string;
  subtitleId: string;
  subtitleEn: string;
  imageUrl: string;
  country: string;
  cuisine: string;
  category: string;
  durationMinutes: number;
  prepMinutes: number;
  difficulty: 'easy' | 'medium' | 'hard';
  servings: number;
  rating: number;
  ratingCount: number;
  caloriesPerServing: number;
  flavors: string[];
  dietaryTags: string[];
  allergens: string[];
  equipment: string[];
  tableRole?: 'main' | 'soup' | 'side' | 'sambal' | 'staple' | 'drink';
  pairedDishIds?: string[];
  ings: [string, number, string, boolean?][]; // [ingredientId, qty, unit, optional]
  steps: {
    titleId: string;
    titleEn: string;
    instructionId: string;
    instructionEn: string;
    timerSeconds?: number;
    isPrep?: boolean;
    animationType?: 'steam' | 'sizzle' | 'prep' | 'plate';
  }[];
  tipsId: string[];
  tipsEn: string[];
}

function buildRecipe(spec: RecipeSeedSpec): Recipe {
  const ingredients: RecipeIngredient[] = spec.ings.map(([ingId, qty, unit, optional]) => {
    const master = INGREDIENT_MAP[ingId];
    const subId = master?.substitutions[0];
    const subMaster = subId ? INGREDIENT_MAP[subId] : undefined;
    return {
      ingredientId: ingId,
      nameId: master ? master.nameId : ingId,
      nameEn: master ? master.nameEn : ingId,
      quantity: qty,
      unit,
      optional: !!optional,
      substituteHintId: subMaster ? `Gunakan ${subMaster.nameId}` : undefined,
      substituteHintEn: subMaster ? `Swap with ${subMaster.nameEn}` : undefined,
    };
  });

  const alternativesId = ingredients
    .filter((i) => i.substituteHintId)
    .slice(0, 3)
    .map((i) => `${i.nameId}: ${i.substituteHintId}`);

  const alternativesEn = ingredients
    .filter((i) => i.substituteHintEn)
    .slice(0, 3)
    .map((i) => `${i.nameEn}: ${i.substituteHintEn}`);

  return {
    id: spec.id,
    slug: spec.id.replace(/^rec_/, '').replace(/_/g, '-'),
    titleId: spec.titleId,
    titleEn: spec.titleEn,
    subtitleId: spec.subtitleId,
    subtitleEn: spec.subtitleEn,
    imageUrl: spec.imageUrl,
    country: spec.country,
    cuisine: spec.cuisine,
    category: spec.category,
    durationMinutes: spec.durationMinutes,
    prepMinutes: spec.prepMinutes,
    difficulty: spec.difficulty,
    servings: spec.servings,
    rating: spec.rating,
    ratingCount: spec.ratingCount,
    caloriesPerServing: spec.caloriesPerServing,
    flavors: spec.flavors,
    dietaryTags: spec.dietaryTags,
    allergens: spec.allergens,
    equipment: spec.equipment,
    ingredients,
    steps: spec.steps.map((s, idx) => ({
      id: `${spec.id}_step_${idx + 1}`,
      ...s,
    })),
    tipsId: spec.tipsId,
    tipsEn: spec.tipsEn,
    alternativesId: alternativesId.length ? alternativesId : ['Sesuaikan tingkat pedas dan keasaman sesuai selera keluarga.'],
    alternativesEn: alternativesEn.length ? alternativesEn : ['Adjust heat and citrus acidity to suit your household palate.'],
    pairedDishIds: spec.pairedDishIds,
    tableRole: spec.tableRole,
    source: 'official',
    status: 'published',
    authorId: 'usr_owner_1',
    authorName: 'Descip Kitchen',
    createdAt: '2026-10-01T08:00:00Z',
    updatedAt: '2026-11-15T08:00:00Z',
  };
}

const CORE_SPECS: RecipeSeedSpec[] = [
  {
    id: 'rec_ayam_bakar_taliwang',
    titleId: 'Ayam Bakar Madu Daun Jeruk',
    titleEn: 'Honey Lime-Leaf Grilled Chicken',
    subtitleId: 'Ayam panggang karamel kecap dengan aroma daun jeruk dan perasan jeruk nipis segar.',
    subtitleEn: 'Caramelized sweet soy glazed chicken infused with fragrant kaffir lime leaves and fresh lime.',
    imageUrl: AYAM_BAKAR_IMG,
    country: 'Indonesia',
    cuisine: 'Indonesian',
    category: 'Main Dish',
    durationMinutes: 45,
    prepMinutes: 15,
    difficulty: 'medium',
    servings: 4,
    rating: 4.9,
    ratingCount: 128,
    caloriesPerServing: 420,
    flavors: ['Savory', 'Sweet', 'Herbaceous'],
    dietaryTags: ['Halal', 'Dairy-Free'],
    allergens: ['Soy'],
    equipment: ['Wajan / Panci Ungkep', 'Panggangan / Grill Pan', 'Ulekan / Blender'],
    tableRole: 'main',
    pairedDishIds: ['rec_sayur_asem', 'rec_sambal_terasi', 'rec_tempe_mendoan', 'rec_nasi_uduk'],
    ings: [
      ['ing_chicken', 800, 'g'],
      ['ing_shallot', 6, 'siung'],
      ['ing_garlic', 4, 'siung'],
      ['ing_candlenut', 3, 'butir'],
      ['ing_coriander', 1, 'sdt'],
      ['ing_kecap', 4, 'sdm'],
      ['ing_kaffirlime', 4, 'lembar'],
      ['ing_lime', 1, 'buah'],
    ],
    steps: [
      {
        titleId: 'Persiapan & Haluskan Bumbu',
        titleEn: 'Prep & Blend Aromatics',
        instructionId: 'Cuci bersih ayam, lumuri perasan jeruk nipis. Haluskan bawang merah, bawang putih, kemiri, dan ketumbar.',
        instructionEn: 'Pat chicken dry and coat with lime juice. Pound shallots, garlic, candlenuts, and coriander into a fragrant paste.',
        timerSeconds: 300,
        isPrep: true,
        animationType: 'prep',
      },
      {
        titleId: 'Ungkep Ayam Berbumbu',
        titleEn: 'Braise Chicken Gently',
        instructionId: 'Tumis bumbu halus bersama daun jeruk hingga harum, masukkan ayam dan kecap manis. Ungkep dengan api kecil sampai meresap.',
        instructionEn: 'Sauté spice paste with kaffir lime leaves until fragrant, add chicken and sweet soy sauce, and simmer covered.',
        timerSeconds: 900,
        animationType: 'steam',
      },
      {
        titleId: 'Bakar Hingga Karamel',
        titleEn: 'Char & Caramelize',
        instructionId: 'Bakar ayam di atas panggangan sambil sesekali dioles sisa bumbu kecap hingga permukaan kecokelatan dan beraroma asap.',
        instructionEn: 'Grill over medium heat, basting with remaining glaze until edges blister and caramelize.',
        timerSeconds: 480,
        animationType: 'sizzle',
      },
      {
        titleId: 'Sajikan Hangat',
        titleEn: 'Plate & Garnish',
        instructionId: 'Tata di atas daun pisang bersama irisan tomat, timun, dan jeruk nipis segar.',
        instructionEn: 'Serve on banana leaf alongside cucumber slices, tomatoes, and fresh lime wedges.',
        animationType: 'plate',
      },
    ],
    tipsId: ['Gunakan paha atas agar daging tetap juicy saat dibakar.', 'Jangan membakar dengan api terlalu besar agar kecap manis tidak cepat gosong.'],
    tipsEn: ['Bone-in thighs stay juicier during grilling.', 'Keep grill heat moderate so sweet soy glaze caramelizes without burning.'],
  },
  {
    id: 'rec_rendang_padang',
    titleId: 'Rendang Daging Sapi Klasik',
    titleEn: 'Slow-Caramelized Beef Rendang',
    subtitleId: 'Daging sapi empuk dimasak perlahan dalam santan kelapa dan rempah Minang.',
    subtitleEn: 'Tender beef braised gently in spiced coconut milk until dark, rich, and aromatic.',
    imageUrl: RENDANG_IMG,
    country: 'Indonesia',
    cuisine: 'Indonesian',
    category: 'Main Dish',
    durationMinutes: 150,
    prepMinutes: 25,
    difficulty: 'hard',
    servings: 6,
    rating: 4.95,
    ratingCount: 214,
    caloriesPerServing: 540,
    flavors: ['Savory', 'Spicy', 'Rich'],
    dietaryTags: ['Halal', 'Gluten-Free', 'Dairy-Free'],
    allergens: ['Tree Nut'],
    equipment: ['Wajan Tebal / Dutch Oven', 'Ulekan / Food Processor', 'Spatula Kayu'],
    tableRole: 'main',
    pairedDishIds: ['rec_sayur_asem', 'rec_sambal_ijo', 'rec_nasi_uduk'],
    ings: [
      ['ing_beef', 1000, 'g'],
      ['ing_coconut_milk', 800, 'ml'],
      ['ing_shallot', 10, 'siung'],
      ['ing_garlic', 6, 'siung'],
      ['ing_chili', 8, 'buah'],
      ['ing_ginger', 30, 'g'],
      ['ing_galangal', 40, 'g'],
      ['ing_lemongrass', 2, 'batang'],
      ['ing_kaffirlime', 5, 'lembar'],
    ],
    steps: [
      {
        titleId: 'Siapkan Potongan Daging & Bumbu',
        titleEn: 'Cube Beef & Grind Paste',
        instructionId: 'Potong daging sapi melawan serat ukuran 4 cm. Haluskan bawang, cabai, jahe, dan lengkuas.',
        instructionEn: 'Cut beef against the grain into 4 cm cubes. Blend shallots, chilies, ginger, and galangal.',
        timerSeconds: 420,
        isPrep: true,
        animationType: 'prep',
      },
      {
        titleId: 'Didihkan Santan & Rempah',
        titleEn: 'Simmer Spiced Coconut Milk',
        instructionId: 'Masak santan bersama bumbu halus, serai memar, dan daun jeruk sambil diaduk agar santan tidak pecah.',
        instructionEn: 'Bring coconut milk, spice paste, bruised lemongrass, and lime leaves to a gentle simmer while stirring.',
        timerSeconds: 900,
        animationType: 'steam',
      },
      {
        titleId: 'Masak Perlahan Hingga Menggelap',
        titleEn: 'Slow-Reduce to Dark Caramel',
        instructionId: 'Masukkan daging sapi, kecilkan api, dan masak sambil sesekali diaduk hingga kuah menyusut dan berminyak.',
        instructionEn: 'Add beef, lower heat, and simmer slowly until coconut milk reduces into a dark aromatic coating.',
        timerSeconds: 3600,
        animationType: 'sizzle',
      },
    ],
    tipsId: ['Rendang terasa lebih nikmat keesokan harinya setelah bumbu meresap sempurna.'],
    tipsEn: ['Rendang deepens in flavor when rested overnight and gently reheated.'],
  },
  {
    id: 'rec_sayur_asem',
    titleId: 'Sayur Asem Kebun Segar',
    titleEn: 'Fresh Garden Tamarind Vegetable Soup',
    subtitleId: 'Kuah bening asam segar berisi jagung manis, kacang panjang, dan labu siam.',
    subtitleEn: 'Bright tamarind-infused vegetable broth brimming with sweet corn, long beans, and chayote.',
    imageUrl: '',
    country: 'Indonesia',
    cuisine: 'Indonesian',
    category: 'Soup & Soto',
    durationMinutes: 25,
    prepMinutes: 10,
    difficulty: 'easy',
    servings: 4,
    rating: 4.8,
    ratingCount: 92,
    caloriesPerServing: 135,
    flavors: ['Fresh', 'Tangy', 'Savory'],
    dietaryTags: ['Halal', 'Vegetarian', 'Gluten-Free', 'Dairy-Free'],
    allergens: ['Peanut'],
    equipment: ['Panci Sup', 'Ulekan'],
    tableRole: 'soup',
    ings: [
      ['ing_corn', 250, 'g'],
      ['ing_longbean', 150, 'g'],
      ['ing_chayote', 200, 'g'],
      ['ing_peanut', 50, 'g'],
      ['ing_tamarind', 2, 'sdm'],
      ['ing_shallot', 5, 'siung'],
      ['ing_chili', 2, 'buah'],
      ['ing_palm_sugar', 15, 'g'],
    ],
    steps: [
      {
        titleId: 'Potong Sayuran & Seduh Asam',
        titleEn: 'Chop Garden Produce',
        instructionId: 'Potong jagung manis, kacang panjang, dan labu siam. Larutkan asam jawa dengan sedikit air hangat.',
        instructionEn: 'Cut sweet corn, long beans, and chayote. Steep tamarind paste in warm water.',
        timerSeconds: 240,
        isPrep: true,
        animationType: 'prep',
      },
      {
        titleId: 'Rebus Jagung & Kacang Tanah',
        titleEn: 'Simmer Corn & Peanuts',
        instructionId: 'Didihkan air bersama bumbu halus dan kacang tanah serta jagung hingga empuk.',
        instructionEn: 'Boil water with blended shallots, chilies, peanuts, and corn until tender.',
        timerSeconds: 600,
        animationType: 'steam',
      },
      {
        titleId: 'Masukkan Sayuran & Asam Jawa',
        titleEn: 'Finish with Greens & Tamarind',
        instructionId: 'Tambahkan labu siam, kacang panjang, air asam jawa, dan gula merah. Masak singkat agar tetap renyah.',
        instructionEn: 'Add chayote, long beans, tamarind water, and palm sugar; simmer briefly to keep greens crisp.',
        timerSeconds: 300,
        animationType: 'steam',
      },
    ],
    tipsId: ['Jangan terlalu lama memasak kacang panjang agar warnanya tetap hijau cerah.'],
    tipsEn: ['Add green beans last so they retain their bright garden crunch.'],
  },
  {
    id: 'rec_sambal_terasi',
    titleId: 'Sambal Terasi Ulek Tomat',
    titleEn: 'Stone-Ground Shrimp Paste Chili Sambal',
    subtitleId: 'Sambal cobek klasik dengan tomat panggang, terasi bakar, dan perasan limau.',
    subtitleEn: 'Classic mortar-ground chili relish balanced with charred tomatoes, toasted shrimp paste, and lime.',
    imageUrl: '',
    country: 'Indonesia',
    cuisine: 'Indonesian',
    category: 'Side & Sambal',
    durationMinutes: 15,
    prepMinutes: 5,
    difficulty: 'easy',
    servings: 6,
    rating: 4.9,
    ratingCount: 165,
    caloriesPerServing: 65,
    flavors: ['Spicy', 'Umami', 'Fresh'],
    dietaryTags: ['Halal', 'Gluten-Free', 'Dairy-Free'],
    allergens: ['Shellfish'],
    equipment: ['Cobek & Ulekan', 'Wajan Kecil'],
    tableRole: 'sambal',
    ings: [
      ['ing_chili', 10, 'buah'],
      ['ing_tomato', 150, 'g'],
      ['ing_shallot', 6, 'siung'],
      ['ing_garlic', 2, 'siung'],
      ['ing_terasi', 2, 'sdt'],
      ['ing_lime', 1, 'buah'],
      ['ing_palm_sugar', 10, 'g'],
    ],
    steps: [
      {
        titleId: 'Tumis Bahan Sambal',
        titleEn: 'Blister Tomatoes & Chilies',
        instructionId: 'Tumis cabai, bawang merah, bawang putih, dan tomat hingga layu dan harum bersama terasi bakar.',
        instructionEn: 'Pan-sear chilies, shallots, garlic, tomatoes, and toasted shrimp paste until blistered.',
        timerSeconds: 300,
        animationType: 'sizzle',
      },
      {
        titleId: 'Ulek & Beri Limau',
        titleEn: 'Grind & Finish with Lime',
        instructionId: 'Ulek kasar di cobek bersama gula merah dan garam, lalu kucuri jeruk limau segar.',
        instructionEn: 'Crush coarsely in a stone mortar with palm sugar and salt, then squeeze fresh lime.',
        timerSeconds: 180,
        animationType: 'plate',
      },
    ],
    tipsId: ['Gunakan ulekan batu untuk tekstur sambal yang lebih sedap dibanding blender.'],
    tipsEn: ['A stone mortar releases aromatic oils without over-pureeing the chilies.'],
  },
  {
    id: 'rec_tempe_mendoan',
    titleId: 'Tempe Goreng Tepung Ketumbar',
    titleEn: 'Crispy Coriander-Spiced Tempeh',
    subtitleId: 'Tempe berbumbu ketumbar kunyit renyah keemasan dengan cocolan kecap rawit.',
    subtitleEn: 'Golden coriander-turmeric tempeh fritters served with sweet soy chili dip.',
    imageUrl: FRITTERS_IMG,
    country: 'Indonesia',
    cuisine: 'Indonesian',
    category: 'Side & Sambal',
    durationMinutes: 20,
    prepMinutes: 10,
    difficulty: 'easy',
    servings: 4,
    rating: 4.85,
    ratingCount: 112,
    caloriesPerServing: 210,
    flavors: ['Savory', 'Crispy', 'Herbaceous'],
    dietaryTags: ['Halal', 'Vegetarian'],
    allergens: ['Soy', 'Gluten'],
    equipment: ['Wajan Penggorengan', 'Mangkuk Adonan'],
    tableRole: 'side',
    ings: [
      ['ing_tempeh', 300, 'g'],
      ['ing_flour', 100, 'g'],
      ['ing_garlic', 3, 'siung'],
      ['ing_coriander', 1, 'sdt'],
      ['ing_turmeric', 10, 'g'],
      ['ing_kecap', 2, 'sdm'],
    ],
    steps: [
      {
        titleId: 'Siapkan Adonan Bumbu',
        titleEn: 'Whisk Spiced Batter',
        instructionId: 'Iris tipis tempe. Campurkan tepung, bawang putih halus, ketumbar, kunyit, dan air secukupnya.',
        instructionEn: 'Slice tempeh thinly. Whisk flour with crushed garlic, coriander, turmeric, and water.',
        timerSeconds: 240,
        isPrep: true,
        animationType: 'prep',
      },
      {
        titleId: 'Goreng Hingga Keemasan',
        titleEn: 'Fry Until Golden',
        instructionId: 'Celupkan tempe ke adonan lalu goreng dalam minyak panas hingga garing keemasan.',
        instructionEn: 'Dip tempeh slices into batter and fry in hot oil until crisp and golden.',
        timerSeconds: 360,
        animationType: 'sizzle',
      },
    ],
    tipsId: ['Sajikan segera dengan sambal kecap irisan cabai rawit.'],
    tipsEn: ['Best served warm with sliced chili sweet soy sauce.'],
  },
  {
    id: 'rec_nasi_uduk',
    titleId: 'Nasi Uduk Pandan Serai',
    titleEn: 'Fragrant Coconut Pandan Rice',
    subtitleId: 'Nasi pulen harum santan, serai, dan daun pandan yang lembut di setiap suapan.',
    subtitleEn: 'Fluffy jasmine rice steamed in coconut milk, lemongrass, and knotted pandan leaves.',
    imageUrl: '',
    country: 'Indonesia',
    cuisine: 'Indonesian',
    category: 'Side & Sambal',
    durationMinutes: 35,
    prepMinutes: 10,
    difficulty: 'easy',
    servings: 4,
    rating: 4.8,
    ratingCount: 84,
    caloriesPerServing: 310,
    flavors: ['Savory', 'Herbaceous', 'Rich'],
    dietaryTags: ['Halal', 'Vegetarian', 'Gluten-Free', 'Dairy-Free'],
    allergens: [],
    equipment: ['Rice Cooker / Kukusan'],
    tableRole: 'staple',
    ings: [
      ['ing_rice', 400, 'g'],
      ['ing_coconut_milk', 250, 'ml'],
      ['ing_lemongrass', 2, 'batang'],
      ['ing_pandan', 2, 'lembar'],
      ['ing_bayleaf', 2, 'lembar'],
    ],
    steps: [
      {
        titleId: 'Cuci Beras & Ikat Pandan',
        titleEn: 'Rinse Rice & Tie Pandan',
        instructionId: 'Cuci beras hingga jernih, simpulkan daun pandan dan memarkan batang serai.',
        instructionEn: 'Rinse jasmine rice thoroughly, knot pandan leaves, and bruise lemongrass.',
        timerSeconds: 180,
        isPrep: true,
        animationType: 'prep',
      },
      {
        titleId: 'Masak dengan Santan',
        titleEn: 'Steam in Coconut Broth',
        instructionId: 'Masak beras bersama santan, air, serai, pandan, daun salam, dan sejumput garam hingga tanak.',
        instructionEn: 'Cook rice with coconut milk, water, aromatics, and salt until fluffy and aromatic.',
        timerSeconds: 1200,
        animationType: 'steam',
      },
    ],
    tipsId: ['Aduk nasi perlahan begitu matang agar uap keluar merata.'],
    tipsEn: ['Fluff gently with a wooden paddle right after steaming.'],
  },
  {
    id: 'rec_miso_ramen',
    titleId: 'Hokkaido Roasted Corn Miso Ramen',
    titleEn: 'Hokkaido Roasted Corn Miso Ramen',
    subtitleId: 'Kaldu miso hangat gurih dengan telur setengah matang, jagung panggang, dan mi kenyal.',
    subtitleEn: 'Rich umami miso broth crowned with jammy soy eggs, charred sweet corn, and springy noodles.',
    imageUrl: NOODLE_IMG,
    country: 'Japan',
    cuisine: 'Japanese',
    category: 'Noodles & Pasta',
    durationMinutes: 35,
    prepMinutes: 15,
    difficulty: 'medium',
    servings: 2,
    rating: 4.9,
    ratingCount: 141,
    caloriesPerServing: 490,
    flavors: ['Umami', 'Savory', 'Rich'],
    dietaryTags: ['Halal'],
    allergens: ['Soy', 'Egg', 'Gluten'],
    equipment: ['Panci Kaldu', 'Wajan Kecil', 'Saringan Mi'],
    tableRole: 'main',
    pairedDishIds: ['rec_cucumber_sunomono', 'rec_pan_seared_tofu'],
    ings: [
      ['ing_noodle', 240, 'g'],
      ['ing_miso', 3, 'sdm'],
      ['ing_egg', 2, 'pcs'],
      ['ing_corn', 120, 'g'],
      ['ing_butter', 15, 'g'],
      ['ing_garlic', 3, 'pcs'],
      ['ing_ginger', 15, 'g'],
      ['ing_bokchoy', 100, 'g'],
    ],
    steps: [
      {
        titleId: 'Rebus Telur Setengah Matang',
        titleEn: 'Soft-Boil Jammy Eggs',
        instructionId: 'Rebus telur dalam air mendidih tepat 6 menit 30 detik lalu rendam di air es.',
        instructionEn: 'Boil eggs for exactly 6 minutes 30 seconds then plunge into an ice bath.',
        timerSeconds: 390,
        isPrep: true,
        animationType: 'steam',
      },
      {
        titleId: 'Tumis Jagung & Aromatik',
        titleEn: 'Char Corn & Aromatics',
        instructionId: 'Tumis bawang putih, jahe, dan jagung manis dengan mentega hingga sedikit terkaramel.',
        instructionEn: 'Sear garlic, ginger, and sweet corn in butter until lightly blistered.',
        timerSeconds: 240,
        animationType: 'sizzle',
      },
      {
        titleId: 'Larutkan Kaldu Miso & Rebus Mi',
        titleEn: 'Whisk Miso Broth & Cook Noodles',
        instructionId: 'Tuang kaldu panas, matikan api kecil saat melarutkan pasta miso agar aromanya terjaga. Rebus mi terpisah.',
        instructionEn: 'Add hot stock, whisk in miso off the boil to preserve enzymes, and boil noodles separately.',
        timerSeconds: 240,
        animationType: 'steam',
      },
    ],
    tipsId: ['Jangan merebus pasta miso terlalu lama agar rasa umaminya tetap segar.'],
    tipsEn: ['Never boil miso vigorously—whisk it in at a gentle simmer.'],
  },
  {
    id: 'rec_soto_seafood',
    titleId: 'Soto Seafood Kunyit Segar',
    titleEn: 'Golden Turmeric Seafood Soto',
    subtitleId: 'Kuah kuning aromatik dengan udang, cumi, telur rebus, dan perasan jeruk nipis.',
    subtitleEn: 'Fragrant golden turmeric broth loaded with prawns, tender squid, soft egg, and crisp lime.',
    imageUrl: SEAFOOD_IMG,
    country: 'Indonesia',
    cuisine: 'Indonesian',
    category: 'Soup & Soto',
    durationMinutes: 35,
    prepMinutes: 15,
    difficulty: 'medium',
    servings: 4,
    rating: 4.85,
    ratingCount: 98,
    caloriesPerServing: 360,
    flavors: ['Fresh', 'Herbaceous', 'Savory'],
    dietaryTags: ['Halal', 'Gluten-Free', 'Dairy-Free'],
    allergens: ['Shellfish', 'Egg'],
    equipment: ['Panci Sup', 'Blender Bumbu'],
    tableRole: 'main',
    pairedDishIds: ['rec_tempe_mendoan', 'rec_sambal_terasi', 'rec_nasi_uduk'],
    ings: [
      ['ing_shrimp', 250, 'g'],
      ['ing_squid', 200, 'g'],
      ['ing_turmeric', 20, 'g'],
      ['ing_lemongrass', 2, 'pcs'],
      ['ing_shallot', 6, 'pcs'],
      ['ing_garlic', 4, 'pcs'],
      ['ing_tomato', 150, 'g'],
      ['ing_lime', 2, 'pcs'],
      ['ing_egg', 2, 'pcs'],
    ],
    steps: [
      {
        titleId: 'Bersihkan Seafood & Haluskan Kunyit',
        titleEn: 'Clean Seafood & Blend Spice Paste',
        instructionId: 'Kupas udang, kerat cumi. Haluskan kunyit bakar, bawang merah, dan bawang putih.',
        instructionEn: 'Devein prawns and score squid. Blend roasted turmeric, shallots, and garlic.',
        timerSeconds: 360,
        isPrep: true,
        animationType: 'prep',
      },
      {
        titleId: 'Tumis Bumbu & Didihkan Kaldu',
        titleEn: 'Simmer Golden Broth',
        instructionId: 'Tumis bumbu kuning bersama serai hingga harum, tuang air kaldu dan didihkan 10 menit.',
        instructionEn: 'Sauté yellow paste with lemongrass until aromatic, pour stock, and simmer 10 minutes.',
        timerSeconds: 600,
        animationType: 'steam',
      },
      {
        titleId: 'Masukkan Udang & Cumi Singkat',
        titleEn: 'Poach Seafood Briefly',
        instructionId: 'Masukkan udang, cumi, dan tomat. Masak 3 menit saja agar boga bahari tetap empuk.',
        instructionEn: 'Poach prawns, squid, and tomatoes for just 3 minutes so seafood stays tender.',
        timerSeconds: 180,
        animationType: 'steam',
      },
    ],
    tipsId: ['Membakar kunyit sebentar sebelum dihaluskan menghilangkan bau langu.'],
    tipsEn: ['Lightly charring turmeric before blending removes any raw earthiness.'],
  },
  {
    id: 'rec_klepon_pandan',
    titleId: 'Kue Klepon & Bolu Pandan Kelapa',
    titleEn: 'Pandan Klepon & Coconut Sponge Cake',
    subtitleId: 'Kue tradisional kenyal isi gula merah cair berbalut kelapa parut dan wangi pandan.',
    subtitleEn: 'Aromatic pandan rice pearls bursting with molten palm sugar and rolled in fresh grated coconut.',
    imageUrl: PASTRY_IMG,
    country: 'Indonesia',
    cuisine: 'Indonesian',
    category: 'Dessert & Pastry',
    durationMinutes: 40,
    prepMinutes: 20,
    difficulty: 'medium',
    servings: 6,
    rating: 4.9,
    ratingCount: 134,
    caloriesPerServing: 245,
    flavors: ['Sweet', 'Herbaceous'],
    dietaryTags: ['Halal', 'Vegetarian', 'Gluten-Free', 'Dairy-Free'],
    allergens: [],
    equipment: ['Panci Rebus', 'Kukusan Kelapa'],
    tableRole: 'drink',
    ings: [
      ['ing_flour', 250, 'g'],
      ['ing_pandan', 5, 'pcs'],
      ['ing_palm_sugar', 120, 'g'],
      ['ing_grated_coconut', 150, 'g'],
    ],
    steps: [
      {
        titleId: 'Kukus Kelapa Parut & Sari Pandan',
        titleEn: 'Steam Coconut & Blend Pandan',
        instructionId: 'Kukus kelapa parut dengan sejumput garam 10 menit agar tidak cepat basi. Haluskan daun pandan dengan air.',
        instructionEn: 'Steam grated coconut with a pinch of salt for 10 minutes. Blend pandan leaves with water.',
        timerSeconds: 600,
        isPrep: true,
        animationType: 'steam',
      },
      {
        titleId: 'Bentuk Bola & Isi Gula Merah',
        titleEn: 'Fill Pearls with Palm Sugar',
        instructionId: 'Uleni tepung dengan air pandan hingga kalis, pipihkan, isi potongan gula merah, bulatkan rapi.',
        instructionEn: 'Knead flour with pandan extract, flatten small discs, tuck in palm sugar cubes, and roll smoothly.',
        timerSeconds: 420,
        animationType: 'prep',
      },
      {
        titleId: 'Rebus Hingga Mengapung',
        titleEn: 'Boil Until Floating',
        instructionId: 'Rebus bola klepon dalam air mendidih hingga mengapung, angkat dan gulingkan di kelapa parut.',
        instructionEn: 'Drop into boiling water until pearls float to the surface, lift, and coat generously in coconut.',
        timerSeconds: 300,
        animationType: 'steam',
      },
    ],
    tipsId: ['Sisir gula merah tipis agar cepat meleleh sempurna di dalam klepon.'],
    tipsEn: ['Finely chop palm sugar so it melts completely into a warm syrup inside.'],
  },
  {
    id: 'rec_garden_tempeh_bowl',
    titleId: 'Tempeh Harvest Garden Bowl',
    titleEn: 'Caramelized Tempeh Harvest Bowl',
    subtitleId: 'Mangkuk sehat tempe panggang kecap manis dengan wortel panggang, alpukat, dan saus wijen.',
    subtitleEn: 'Nourishing grain bowl with sweet-soy glazed tempeh, roasted carrots, avocado, and herb drizzle.',
    imageUrl: BOWL_IMG,
    country: 'Indonesia',
    cuisine: 'Fusion',
    category: 'Garden Bowl',
    durationMinutes: 25,
    prepMinutes: 10,
    difficulty: 'easy',
    servings: 2,
    rating: 4.85,
    ratingCount: 77,
    caloriesPerServing: 430,
    flavors: ['Fresh', 'Savory', 'Sweet'],
    dietaryTags: ['Halal', 'Vegetarian', 'Dairy-Free'],
    allergens: ['Soy'],
    equipment: ['Wajan Anti Lengket', 'Oven / Air Fryer'],
    tableRole: 'main',
    pairedDishIds: ['rec_cucumber_sunomono', 'rec_sayur_asem'],
    ings: [
      ['ing_tempeh', 250, 'g'],
      ['ing_carrot', 150, 'g'],
      ['ing_avocado', 1, 'pcs'],
      ['ing_tomato', 100, 'g'],
      ['ing_rice', 200, 'g'],
      ['ing_kecap', 2, 'sdm'],
      ['ing_lime', 1, 'pcs'],
    ],
    steps: [
      {
        titleId: 'Panggang Wortel & Potong Sayur',
        titleEn: 'Roast Carrots & Prep Greens',
        instructionId: 'Panggang wortel berbumbu garam 15 menit hingga manis. Iris alpukat dan tomat ceri.',
        instructionEn: 'Roast carrots with olive oil and salt for 15 minutes. Slice avocado and cherry tomatoes.',
        timerSeconds: 900,
        isPrep: true,
        animationType: 'prep',
      },
      {
        titleId: 'Glaze Tempe dengan Kecap Manis',
        titleEn: 'Glaze Tempeh Cubes',
        instructionId: 'Tumis dadu tempe hingga kecokelatan lalu masukkan kecap manis dan perasan jeruk nipis.',
        instructionEn: 'Pan-sear tempeh cubes until crisp, then toss with sweet soy sauce and fresh lime.',
        timerSeconds: 300,
        animationType: 'sizzle',
      },
      {
        titleId: 'Tata Mangkuk Kebun',
        titleEn: 'Assemble Harvest Bowl',
        instructionId: 'Susun nasi hangat, tempe karamel, wortel panggang, alpukat, dan tomat di mangkuk saji.',
        instructionEn: 'Arrange warm grains, glazed tempeh, roasted carrots, avocado, and tomatoes in a ceramic bowl.',
        animationType: 'plate',
      },
    ],
    tipsId: ['Tambahkan bawang merah acar cepat untuk rasa segar yang kontras.'],
    tipsEn: ['Quick-pickled shallots add bright acidity against the sweet tempeh glaze.'],
  },
];

// Additional 38 complete multi-country recipes to deliver 48 total curated demo recipes
const EXTRA_SPECS: RecipeSeedSpec[] = [
  {
    id: 'rec_nasi_goreng_kampung',
    titleId: 'Nasi Goreng Kampung Terasi',
    titleEn: 'Village Style Wok Fried Rice',
    subtitleId: 'Nasi goreng gurih beraroma bawang merah, terasi bakar, dan telur mata sapi.',
    subtitleEn: 'Smoky wok-tossed fried rice with shallots, shrimp paste, and crispy fried egg.',
    imageUrl: '', country: 'Indonesia', cuisine: 'Indonesian', category: 'Main Dish',
    durationMinutes: 20, prepMinutes: 10, difficulty: 'easy', servings: 2, rating: 4.9, ratingCount: 180, caloriesPerServing: 470,
    flavors: ['Savory', 'Umami', 'Spicy'], dietaryTags: ['Halal'], allergens: ['Egg', 'Shellfish', 'Soy'],
    equipment: ['Wajan Besi / Wok', 'Cobek'], tableRole: 'main', pairedDishIds: ['rec_tempe_mendoan', 'rec_sambal_terasi'],
    ings: [['ing_rice', 350, 'g'], ['ing_egg', 2, 'butir'], ['ing_shallot', 5, 'siung'], ['ing_garlic', 3, 'siung'], ['ing_chili', 3, 'buah'], ['ing_terasi', 1, 'sdt'], ['ing_kecap', 2, 'sdm'], ['ing_cucumber', 80, 'g']],
    steps: [
      { titleId: 'Ulek Bumbu Kampung', titleEn: 'Crush Aromatics', instructionId: 'Ulek kasar bawang merah, bawang putih, cabai, dan terasi.', instructionEn: 'Coarsely pound shallots, garlic, chilies, and shrimp paste.', timerSeconds: 180, isPrep: true, animationType: 'prep' },
      { titleId: 'Tumis & Besarkan Api', titleEn: 'Wok Toss on High Heat', instructionId: 'Tumis bumbu hingga harum, orak-arik telur, lalu masukkan nasi dingin dan kecap manis. Aduk cepat dengan api besar.', instructionEn: 'Stir-fry paste until fragrant, scramble eggs, add day-old rice and sweet soy on high flame.', timerSeconds: 360, animationType: 'sizzle' },
    ],
    tipsId: ['Gunakan nasi dingin semalaman agar butiran nasi tidak menggumpal.'], tipsEn: ['Day-old chilled rice creates separated, smoky grains.'],
  },
  {
    id: 'rec_soto_betawi',
    titleId: 'Soto Betawi Kuah Susu Santan',
    titleEn: 'Jakarta Spiced Beef & Milk Soto',
    subtitleId: 'Soto daging sapi berkuah lembut perpaduan santan, susu, kayu manis, dan kentang goreng.',
    subtitleEn: 'Velvety Jakarta beef soup simmered with coconut milk, milk, warm spices, and crisp potatoes.',
    imageUrl: '', country: 'Indonesia', cuisine: 'Indonesian', category: 'Soup & Soto',
    durationMinutes: 65, prepMinutes: 20, difficulty: 'medium', servings: 4, rating: 4.85, ratingCount: 95, caloriesPerServing: 510,
    flavors: ['Rich', 'Savory', 'Herbaceous'], dietaryTags: ['Halal', 'Gluten-Free'], allergens: ['Dairy'],
    equipment: ['Panci Sup', 'Wajan Tumis'], tableRole: 'main', pairedDishIds: ['rec_sambal_terasi', 'rec_nasi_uduk'],
    ings: [['ing_beef', 500, 'g'], ['ing_coconut_milk', 250, 'ml'], ['ing_milk', 200, 'ml'], ['ing_potato', 200, 'g'], ['ing_tomato', 120, 'g'], ['ing_lemongrass', 2, 'batang'], ['ing_shallot', 6, 'siung'], ['ing_garlic', 4, 'siung'], ['ing_lime', 1, 'buah']],
    steps: [
      { titleId: 'Rebus Daging Empuk', titleEn: 'Simmer Beef Until Tender', instructionId: 'Rebus daging sapi dengan serai dan daun salam hingga empuk, potong dadu.', instructionEn: 'Simmer beef with lemongrass and bay leaves until tender, then cube.', timerSeconds: 1800, animationType: 'steam' },
      { titleId: 'Campur Kuah Susu & Santan', titleEn: 'Finish Creamy Broth', instructionId: 'Tumis bumbu halus, masukkan ke kaldu bersama santan dan susu sambil diaduk perlahan.', instructionEn: 'Add sautéed aromatics, coconut milk, and milk to the broth over gentle heat.', timerSeconds: 600, animationType: 'steam' },
    ],
    tipsId: ['Tambahkan tomat segar dan perasan jeruk limau saat menyajikan.'], tipsEn: ['Finish with fresh tomato wedges and lime juice right before serving.'],
  },
  {
    id: 'rec_gado_gado',
    titleId: 'Gado-Gado Bumbu Kacang Mede',
    titleEn: 'Indonesian Garden Salad with Peanut Dressing',
    subtitleId: 'Sayuran rebus segar, tahu tempe, dan telur dengan saus kacang gurih jeruk limau.',
    subtitleEn: 'Blanched garden greens, tofu, tempeh, and soft eggs tossed in creamy spiced peanut dressing.',
    imageUrl: BOWL_IMG, country: 'Indonesia', cuisine: 'Indonesian', category: 'Garden Bowl',
    durationMinutes: 30, prepMinutes: 15, difficulty: 'easy', servings: 4, rating: 4.8, ratingCount: 109, caloriesPerServing: 390,
    flavors: ['Savory', 'Sweet', 'Fresh'], dietaryTags: ['Halal', 'Vegetarian'], allergens: ['Peanut', 'Soy', 'Egg'],
    equipment: ['Panci Kukus', 'Cobek Besar'], tableRole: 'main', pairedDishIds: ['rec_nasi_uduk', 'rec_tempe_mendoan'],
    ings: [['ing_peanut', 150, 'g'], ['ing_spinach', 150, 'g'], ['ing_longbean', 100, 'g'], ['ing_cabbage', 100, 'g'], ['ing_tofu', 150, 'g'], ['ing_tempeh', 150, 'g'], ['ing_egg', 2, 'butir'], ['ing_palm_sugar', 25, 'g'], ['ing_lime', 1, 'buah']],
    steps: [
      { titleId: 'Blansir Sayur & Goreng Tahu Tempe', titleEn: 'Blanch Greens & Crisp Tofu', instructionId: 'Rebus singkat bayam, kacang panjang, dan kol. Goreng tahu dan tempe hingga keemasan.', instructionEn: 'Blanch greens briefly to keep vibrant color; pan-fry tofu and tempeh.', timerSeconds: 480, animationType: 'steam' },
      { titleId: 'Ulek Saus Kacang', titleEn: 'Emulsify Peanut Sauce', instructionId: 'Haluskan kacang tanah goreng dengan cabai, gula merah, asam jawa, dan air hangat hingga kental.', instructionEn: 'Grind roasted peanuts with chili, palm sugar, tamarind, and warm water until velvety.', timerSeconds: 240, animationType: 'prep' },
    ],
    tipsId: ['Rendam sayuran di air es setelah direbus agar warnanya tetap hijau segar.'], tipsEn: ['Shock blanched vegetables in ice water to lock in vibrant color.'],
  },
  {
    id: 'rec_sambal_ijo',
    titleId: 'Sambal Hijau Padang',
    titleEn: 'Padang Charred Green Chili Sambal',
    subtitleId: 'Sambal cabai hijau kukus yang gurih tanpa rasa langu, cocok untuk rendang.',
    subtitleEn: 'Steamed and coarsely crushed green chili relish designed to balance rich braised meats.',
    imageUrl: '', country: 'Indonesia', cuisine: 'Indonesian', category: 'Side & Sambal',
    durationMinutes: 20, prepMinutes: 10, difficulty: 'easy', servings: 6, rating: 4.85, ratingCount: 88, caloriesPerServing: 70,
    flavors: ['Spicy', 'Fresh', 'Savory'], dietaryTags: ['Halal', 'Vegetarian', 'Gluten-Free', 'Dairy-Free'], allergens: [],
    equipment: ['Kukusan', 'Cobek', 'Wajan'], tableRole: 'sambal',
    ings: [['ing_chili', 12, 'buah'], ['ing_shallot', 8, 'siung'], ['ing_tomato', 100, 'g'], ['ing_lime', 1, 'buah']],
    steps: [
      { titleId: 'Kukus Bahan Hijau', titleEn: 'Steam Chilies & Shallots', instructionId: 'Kukus cabai hijau, bawang merah, dan tomat hijau selama 7 menit lalu ulek kasar.', instructionEn: 'Steam green chilies, shallots, and tomatoes for 7 minutes, then crush coarsely.', timerSeconds: 420, animationType: 'steam' },
      { titleId: 'Tumis dengan Jeruk Nipis', titleEn: 'Sauté with Lime', instructionId: 'Tumis sambal sebentar dengan sedikit minyak panas dan kucuran jeruk nipis.', instructionEn: 'Briefly sauté in warm oil with fresh lime juice to brighten the flavor.', timerSeconds: 180, animationType: 'sizzle' },
    ],
    tipsId: ['Mengukus bahan sebelum menumis menjaga warna hijau tetap cantik.'], tipsEn: ['Steaming before sautéing preserves the bright emerald hue.'],
  },
  {
    id: 'rec_ikan_bakar_jimbaran',
    titleId: 'Ikan Bakar Bumbu Jimbaran',
    titleEn: 'Balinese Jimbaran Spiced Grilled Fish',
    subtitleId: 'Ikan kakap bakar olesan bumbu kuning manis gurih dan sambal matah.',
    subtitleEn: 'Charred snapper fillets brushed with sweet caramelized Balinese spice glaze.',
    imageUrl: SEAFOOD_IMG, country: 'Indonesia', cuisine: 'Indonesian', category: 'Main Dish',
    durationMinutes: 35, prepMinutes: 15, difficulty: 'medium', servings: 3, rating: 4.9, ratingCount: 91, caloriesPerServing: 340,
    flavors: ['Savory', 'Herbaceous', 'Sweet'], dietaryTags: ['Halal', 'Gluten-Free', 'Dairy-Free'], allergens: ['Fish', 'Soy'],
    equipment: ['Panggangan / Grill', 'Blender'], tableRole: 'main', pairedDishIds: ['rec_sayur_asem', 'rec_sambal_terasi', 'rec_nasi_uduk'],
    ings: [['ing_fish', 600, 'g'], ['ing_turmeric', 15, 'g'], ['ing_garlic', 4, 'siung'], ['ing_shallot', 6, 'siung'], ['ing_kecap', 3, 'sdm'], ['ing_lime', 2, 'buah']],
    steps: [
      { titleId: 'Marinasi Ikan Bumbu Kuning', titleEn: 'Marinate Fish', instructionId: 'Lumuri ikan dengan perasan jeruk nipis dan bumbu kuning halus selama 15 menit.', instructionEn: 'Coat fish in lime juice and blended golden spice paste for 15 minutes.', timerSeconds: 900, isPrep: true, animationType: 'prep' },
      { titleId: 'Bakar & Oles Kecap', titleEn: 'Grill & Glaze', instructionId: 'Bakar ikan hingga matang sambil dioles kecap manis.', instructionEn: 'Grill fish until flaky, brushing with sweet soy glaze.', timerSeconds: 600, animationType: 'sizzle' },
    ],
    tipsId: ['Olesi kisi panggangan dengan minyak agar kulit ikan tidak lengket.'], tipsEn: ['Oil the grill grates well so the delicate fish skin releases cleanly.'],
  },
  {
    id: 'rec_tumis_kangkung',
    titleId: 'Tumis Kangkung Bawang Putih Tauco',
    titleEn: 'Wok-Charred Water Spinach with Garlic',
    subtitleId: 'Sayur hijau renyah tumis api besar dalam waktu kurang dari 10 menit.',
    subtitleEn: 'Crisp-tender morning glory flash-seared with aromatic garlic and chili.',
    imageUrl: '', country: 'Indonesia', cuisine: 'Indonesian', category: 'Side & Sambal',
    durationMinutes: 12, prepMinutes: 5, difficulty: 'easy', servings: 3, rating: 4.7, ratingCount: 74, caloriesPerServing: 110,
    flavors: ['Savory', 'Fresh'], dietaryTags: ['Halal', 'Vegetarian', 'Dairy-Free'], allergens: ['Soy'],
    equipment: ['Wajan Besar'], tableRole: 'side',
    ings: [['ing_kangkung', 300, 'g'], ['ing_garlic', 4, 'siung'], ['ing_chili', 2, 'buah'], ['ing_soy_sauce', 1, 'sdm']],
    steps: [
      { titleId: 'Siangi Kangkung & Iris Bawang', titleEn: 'Trim Greens & Slice Garlic', instructionId: 'Petik daun dan batang muda kangkung, iris bawang putih dan cabai.', instructionEn: 'Trim tender stems and leaves; slice garlic and chilies.', timerSeconds: 180, isPrep: true, animationType: 'prep' },
      { titleId: 'Tumis Api Besar', titleEn: 'Flash Sear', instructionId: 'Tumis bawang hingga harum, masukkan kangkung dan kecap asin, aduk cepat 2 menit.', instructionEn: 'Sauté garlic, toss greens and soy sauce over high flame for 2 minutes.', timerSeconds: 120, animationType: 'sizzle' },
    ],
    tipsId: ['Gunakan api terbesar kompor agar sayur matang cepat tanpa mengeluarkan banyak air.'], tipsEn: ['High heat keeps the greens crisp rather than steamed.'],
  },
  {
    id: 'rec_pad_thai',
    titleId: 'Pad Thai Udang Asam Jawa',
    titleEn: 'Tamarind Prawn Pad Thai',
    subtitleId: 'Kwetiau goreng Thailand dengan saus asam jawa, udang segar, telur, dan kacang sangrai.',
    subtitleEn: 'Tangy-sweet Thai stir-fried rice noodles with seared prawns, egg, and crushed peanuts.',
    imageUrl: NOODLE_IMG, country: 'Thailand', cuisine: 'Thai', category: 'Noodles & Pasta',
    durationMinutes: 25, prepMinutes: 10, difficulty: 'medium', servings: 2, rating: 4.9, ratingCount: 152, caloriesPerServing: 520,
    flavors: ['Sweet', 'Tangy', 'Umami'], dietaryTags: ['Halal', 'Gluten-Free', 'Dairy-Free'], allergens: ['Shellfish', 'Egg', 'Peanut', 'Fish'],
    equipment: ['Wok / Wajan Lebar'], tableRole: 'main', pairedDishIds: ['rec_cucumber_sunomono'],
    ings: [['ing_noodle', 220, 'g'], ['ing_shrimp', 200, 'g'], ['ing_egg', 2, 'butir'], ['ing_tamarind', 2, 'sdm'], ['ing_fish_sauce', 2, 'sdm'], ['ing_palm_sugar', 20, 'g'], ['ing_peanut', 40, 'g'], ['ing_lime', 1, 'buah']],
    steps: [
      { titleId: 'Rendam Mi Beras & Racik Saus', titleEn: 'Soak Noodles & Mix Tamarind Glaze', instructionId: 'Rendam mi beras dalam air hangat. Campur asam jawa, saus ikan, dan gula merah.', instructionEn: 'Soak rice noodles in warm water until pliable. Whisk tamarind, fish sauce, and palm sugar.', timerSeconds: 300, isPrep: true, animationType: 'prep' },
      { titleId: 'Tumis Udang, Telur & Mi', titleEn: 'Toss Prawns, Egg & Noodles', instructionId: 'Masak udang hingga kemerahan, geser ke tepi wajan, orak-arik telur, lalu masukkan mi dan saus.', instructionEn: 'Sear prawns, push aside to scramble eggs, then toss noodles with tamarind sauce.', timerSeconds: 300, animationType: 'sizzle' },
    ],
    tipsId: ['Taburi kacang tanah tumbuk dan kucuri jeruk nipis tepat sebelum disantap.'], tipsEn: ['Top with roasted crushed peanuts and fresh lime juice right before eating.'],
  },
  {
    id: 'rec_thai_green_curry',
    titleId: 'Kari Hijau Ayam Thailand',
    titleEn: 'Aromatic Thai Green Curry',
    subtitleId: 'Kari santan harum serai dan daun jeruk dengan ayam lembut serta terong.',
    subtitleEn: 'Velvety coconut green curry simmered with lemongrass, kaffir lime, chicken, and eggplant.',
    imageUrl: '', country: 'Thailand', cuisine: 'Thai', category: 'Main Dish',
    durationMinutes: 30, prepMinutes: 10, difficulty: 'easy', servings: 4, rating: 4.85, ratingCount: 118, caloriesPerServing: 440,
    flavors: ['Herbaceous', 'Spicy', 'Rich'], dietaryTags: ['Halal', 'Gluten-Free', 'Dairy-Free'], allergens: ['Fish'],
    equipment: ['Panci / Wajan Dalam'], tableRole: 'main', pairedDishIds: ['rec_nasi_uduk', 'rec_cucumber_sunomono'],
    ings: [['ing_chicken', 500, 'g'], ['ing_coconut_milk', 400, 'ml'], ['ing_eggplant', 150, 'g'], ['ing_lemongrass', 1, 'batang'], ['ing_kaffirlime', 4, 'lembar'], ['ing_chili', 4, 'buah'], ['ing_garlic', 3, 'siung'], ['ing_fish_sauce', 2, 'sdm']],
    steps: [
      { titleId: 'Pecahkan Minyak Santan', titleEn: 'Bloom Green Aromatics', instructionId: 'Masak sebagian santan kental hingga berminyak lalu tumis bumbu hijau dan serai.', instructionEn: 'Simmer thick coconut cream until oil separates, then bloom chili, garlic, and lemongrass.', timerSeconds: 240, animationType: 'sizzle' },
      { titleId: 'Masak Ayam & Terong', titleEn: 'Simmer Chicken & Eggplant', instructionId: 'Masukkan ayam, sisa santan, terong, dan daun jeruk hingga matang empuk.', instructionEn: 'Add chicken, remaining coconut milk, eggplant, and lime leaves until tender.', timerSeconds: 720, animationType: 'steam' },
    ],
    tipsId: ['Cocok disajikan dengan nasi melati hangat.'], tipsEn: ['Serve alongside steamed jasmine rice to soak up the fragrant broth.'],
  },
  {
    id: 'rec_japanese_teriyaki_salmon',
    titleId: 'Salmon Teriyaki Wijen Panggang',
    titleEn: 'Glazed Sesame Teriyaki Salmon',
    subtitleId: 'Fillet salmon berkulit renyah dibalut saus kecap asin jahe manis mengkilap.',
    subtitleEn: 'Crisp-skinned salmon fillets lacquered in homemade ginger-soy glaze.',
    imageUrl: '', country: 'Japan', cuisine: 'Japanese', category: 'Main Dish',
    durationMinutes: 20, prepMinutes: 8, difficulty: 'easy', servings: 2, rating: 4.9, ratingCount: 143, caloriesPerServing: 460,
    flavors: ['Umami', 'Sweet', 'Savory'], dietaryTags: ['Halal', 'Dairy-Free'], allergens: ['Fish', 'Soy'],
    equipment: ['Wajan Anti Lengket'], tableRole: 'main', pairedDishIds: ['rec_cucumber_sunomono', 'rec_nasi_uduk'],
    ings: [['ing_salmon', 360, 'g'], ['ing_soy_sauce', 3, 'sdm'], ['ing_ginger', 15, 'g'], ['ing_garlic', 2, 'siung'], ['ing_palm_sugar', 15, 'g'], ['ing_bokchoy', 150, 'g']],
    steps: [
      { titleId: 'Panggang Sisi Kulit Salmon', titleEn: 'Crisp Salmon Skin', instructionId: 'Masak salmon dengan sisi kulit menghadap ke bawah selama 4 menit tanpa digeser.', instructionEn: 'Sear salmon skin-side down for 4 minutes untouched until crisp.', timerSeconds: 240, animationType: 'sizzle' },
      { titleId: 'Siram Glaze Teriyaki', titleEn: 'Baste with Glaze', instructionId: 'Balik salmon, tuang campuran kecap asin, jahe parut, dan gula hingga mengental mengkilap.', instructionEn: 'Flip fillets, pour soy-ginger glaze, and baste until glossy.', timerSeconds: 180, animationType: 'sizzle' },
    ],
    tipsId: ['Keringkan permukaan salmon dengan tisu dapur sebelum dipanggang agar kulitnya renyah.'], tipsEn: ['Pat salmon thoroughly dry before searing for crackling skin.'],
  },
  {
    id: 'rec_cucumber_sunomono',
    titleId: 'Salad Timun Segar Sunomono',
    titleEn: 'Crisp Ginger Lime Cucumber Salad',
    subtitleId: 'Acar timun iris tipis yang renyah dan menyegarkan sebagai penetral hidangan gurih.',
    subtitleEn: 'Paper-thin chilled cucumber ribbons tossed in bright citrus-ginger dressing.',
    imageUrl: '', country: 'Japan', cuisine: 'Japanese', category: 'Side & Sambal',
    durationMinutes: 10, prepMinutes: 10, difficulty: 'easy', servings: 2, rating: 4.7, ratingCount: 64, caloriesPerServing: 55,
    flavors: ['Fresh', 'Tangy'], dietaryTags: ['Halal', 'Vegetarian', 'Dairy-Free'], allergens: ['Soy'],
    equipment: ['Pisau Tajam / Mandoline', 'Mangkuk'], tableRole: 'side',
    ings: [['ing_cucumber', 250, 'g'], ['ing_lime', 1, 'buah'], ['ing_soy_sauce', 1, 'sdm'], ['ing_ginger', 5, 'g']],
    steps: [
      { titleId: 'Iris Tipis & Remas Garam', titleEn: 'Slice & Quick-Salt', instructionId: 'Iris timun setipis mungkin, taburi sedikit garam 5 menit lalu peras perlahan.', instructionEn: 'Slice cucumber paper-thin, salt lightly for 5 minutes, and gently squeeze dry.', timerSeconds: 300, isPrep: true, animationType: 'prep' },
      { titleId: 'Aduk Saus Segar', titleEn: 'Dress & Chill', instructionId: 'Aduk dengan perasan jeruk nipis, kecap asin, dan jahe parut.', instructionEn: 'Toss with fresh lime juice, soy sauce, and grated ginger.', timerSeconds: 60, animationType: 'plate' },
    ],
    tipsId: ['Sajikan dingin untuk kontras suhu yang menyegarkan.'], tipsEn: ['Serve chilled as a palate cleanser alongside hot main courses.'],
  },
  {
    id: 'rec_pan_seared_tofu',
    titleId: 'Tahu Sutra Saus Jamur Jahe',
    titleEn: 'Silken Tofu with Ginger Mushroom Glaze',
    subtitleId: 'Tahu panggang lembut disiram tumisan jamur shiitake dan kecap asin aromatik.',
    subtitleEn: 'Golden-seared tofu topped with savory seared mushrooms and warm ginger soy.',
    imageUrl: '', country: 'Japan', cuisine: 'Japanese', category: 'Side & Sambal',
    durationMinutes: 18, prepMinutes: 6, difficulty: 'easy', servings: 2, rating: 4.8, ratingCount: 73, caloriesPerServing: 210,
    flavors: ['Umami', 'Savory'], dietaryTags: ['Halal', 'Vegetarian', 'Dairy-Free'], allergens: ['Soy'],
    equipment: ['Wajan Anti Lengket'], tableRole: 'side',
    ings: [['ing_tofu', 300, 'g'], ['ing_mushroom', 150, 'g'], ['ing_soy_sauce', 2, 'sdm'], ['ing_ginger', 10, 'g'], ['ing_garlic', 2, 'siung']],
    steps: [
      { titleId: 'Panggang Tahu Keemasan', titleEn: 'Sear Tofu Slabs', instructionId: 'Panggang potongan tahu hingga kedua sisinya keemasan.', instructionEn: 'Pan-sear tofu slabs until golden on both faces.', timerSeconds: 300, animationType: 'sizzle' },
      { titleId: 'Tumis Saus Jamur', titleEn: 'Simmer Mushroom Topping', instructionId: 'Tumis jamur, jahe, bawang putih, dan kecap asin lalu siram di atas tahu.', instructionEn: 'Sauté mushrooms, ginger, garlic, and soy sauce, then spoon over tofu.', timerSeconds: 240, animationType: 'sizzle' },
    ],
    tipsId: ['Tekan tahu perlahan dengan tisu agar tidak meletup saat digoreng.'], tipsEn: ['Blot tofu with a clean towel before searing for an even crust.'],
  },
  {
    id: 'rec_italian_carbonara',
    titleId: 'Spaghetti Herb Carbonara Klasik',
    titleEn: 'Classic Herb & Parmesan Spaghetti',
    subtitleId: 'Pasta lembut berlapis emulsi kuning telur dan keju parmesan yang creamy tanpa krim.',
    subtitleEn: 'Silky pasta emulsified purely with egg yolks, aged cheese, and cracked pepper.',
    imageUrl: PASTA_IMG, country: 'Italy', cuisine: 'Italian', category: 'Noodles & Pasta',
    durationMinutes: 22, prepMinutes: 8, difficulty: 'medium', servings: 2, rating: 4.85, ratingCount: 138, caloriesPerServing: 560,
    flavors: ['Rich', 'Savory', 'Umami'], dietaryTags: ['Halal', 'Vegetarian'], allergens: ['Gluten', 'Egg', 'Dairy'],
    equipment: ['Panci Pasta', 'Mangkuk Tahan Panas'], tableRole: 'main', pairedDishIds: ['rec_caprese_garden'],
    ings: [['ing_pasta', 220, 'g'], ['ing_egg', 3, 'butir'], ['ing_cheese', 60, 'g'], ['ing_butter', 20, 'g'], ['ing_garlic', 2, 'siung']],
    steps: [
      { titleId: 'Rebus Pasta Al Dente', titleEn: 'Boil Pasta Al Dente', instructionId: 'Rebus pasta dalam air garam mendidih sambil menyisihkan setengah cangkir air rebusan pasta.', instructionEn: 'Cook pasta in salted boiling water, reserving half a cup of starchy pasta water.', timerSeconds: 540, animationType: 'steam' },
      { titleId: 'Emulsi Saus Telur & Keju', titleEn: 'Emulsify Off Heat', instructionId: 'Angkat wajan dari api, aduk cepat pasta bersama kocokan telur, keju parut, dan air pasta hingga creamy.', instructionEn: 'Off the heat, toss hot pasta with whisked eggs, cheese, and splashes of pasta water until glossy.', timerSeconds: 180, animationType: 'plate' },
    ],
    tipsId: ['Selalu matikan api kompor saat mencampur kocokan telur agar tidak menjadi orak-arik.'], tipsEn: ['Always remove the pan from direct flame before adding eggs so the sauce stays silky.'],
  },
  {
    id: 'rec_margherita_skillet',
    titleId: 'Tomato Basil Garlic Pasta',
    titleEn: 'Sun-Ripened Tomato & Garlic Pasta',
    subtitleId: 'Saus tomat segar dimasak perlahan dengan bawang putih dan keju meleleh.',
    subtitleEn: 'Sweet burst cherry tomatoes simmered with garlic butter and folded through pasta.',
    imageUrl: PASTA_IMG, country: 'Italy', cuisine: 'Italian', category: 'Noodles & Pasta',
    durationMinutes: 25, prepMinutes: 8, difficulty: 'easy', servings: 3, rating: 4.8, ratingCount: 92, caloriesPerServing: 420,
    flavors: ['Fresh', 'Savory'], dietaryTags: ['Halal', 'Vegetarian'], allergens: ['Gluten', 'Dairy'],
    equipment: ['Wajan Dalam', 'Panci Pasta'], tableRole: 'main', pairedDishIds: ['rec_caprese_garden'],
    ings: [['ing_pasta', 250, 'g'], ['ing_tomato', 350, 'g'], ['ing_garlic', 4, 'siung'], ['ing_butter', 20, 'g'], ['ing_cheese', 50, 'g']],
    steps: [
      { titleId: 'Masak Saus Tomat Segar', titleEn: 'Simmer Tomato Sauce', instructionId: 'Tumis bawang putih dengan mentega lalu masukkan tomat cincang hingga melunak menjadi saus.', instructionEn: 'Sauté garlic in butter, then crush simmered tomatoes into a rich sauce.', timerSeconds: 600, animationType: 'steam' },
      { titleId: 'Aduk dengan Pasta', titleEn: 'Fold with Pasta & Cheese', instructionId: 'Campurkan pasta matang dan keju parut.', instructionEn: 'Toss cooked pasta with sauce and grated cheese.', timerSeconds: 120, animationType: 'plate' },
    ],
    tipsId: ['Tambahkan sejumput gula jika tomat terasa terlalu asam.'], tipsEn: ['A tiny pinch of sugar balances tart winter tomatoes.'],
  },
  {
    id: 'rec_caprese_garden',
    titleId: 'Salad Tomat Alpukat Kebun',
    titleEn: 'Garden Tomato & Avocado Caprese',
    subtitleId: 'Irisan tomat matang, alpukat lembut, dan percikan jeruk lemon.',
    subtitleEn: 'Heirloom tomatoes layered with creamy avocado, cheese, and lemon brightness.',
    imageUrl: BOWL_IMG, country: 'Italy', cuisine: 'Italian', category: 'Garden Bowl',
    durationMinutes: 10, prepMinutes: 10, difficulty: 'easy', servings: 2, rating: 4.75, ratingCount: 54, caloriesPerServing: 230,
    flavors: ['Fresh'], dietaryTags: ['Halal', 'Vegetarian', 'Gluten-Free'], allergens: ['Dairy'],
    equipment: ['Piring Saji'], tableRole: 'side',
    ings: [['ing_tomato', 250, 'g'], ['ing_avocado', 1, 'buah'], ['ing_cheese', 40, 'g'], ['ing_lemon', 1, 'buah']],
    steps: [
      { titleId: 'Iris & Tata Rapi', titleEn: 'Slice & Layer', instructionId: 'Iris tomat dan alpukat, tata berselang-seling dengan taburan keju dan perasan lemon.', instructionEn: 'Arrange sliced tomatoes and avocado, top with cheese and fresh lemon juice.', timerSeconds: 180, isPrep: true, animationType: 'plate' },
    ],
    tipsId: ['Gunakan tomat bersuhu ruang agar rasa manis alaminya maksimal.'], tipsEn: ['Room-temperature tomatoes taste noticeably sweeter than chilled ones.'],
  },
  {
    id: 'rec_korean_bibimbap',
    titleId: 'Bibimbap Sayur & Daging Sapi',
    titleEn: 'Garden Vegetable & Beef Bibimbap',
    subtitleId: 'Nasi hangat dengan tumisan bayam, wortel, jamur, daging gurih, dan telur mata sapi.',
    subtitleEn: 'Warm rice bowl crowned with sautéed spinach, carrots, mushrooms, savory beef, and fried egg.',
    imageUrl: BOWL_IMG, country: 'South Korea', cuisine: 'Korean', category: 'Garden Bowl',
    durationMinutes: 35, prepMinutes: 15, difficulty: 'medium', servings: 2, rating: 4.9, ratingCount: 127, caloriesPerServing: 530,
    flavors: ['Savory', 'Umami', 'Fresh'], dietaryTags: ['Halal', 'Dairy-Free'], allergens: ['Egg', 'Soy'],
    equipment: ['Wajan Anti Lengket', 'Mangkuk Batu / Keramik'], tableRole: 'main', pairedDishIds: ['rec_cucumber_sunomono'],
    ings: [['ing_rice', 250, 'g'], ['ing_beef', 200, 'g'], ['ing_spinach', 120, 'g'], ['ing_carrot', 100, 'g'], ['ing_mushroom', 100, 'g'], ['ing_egg', 2, 'butir'], ['ing_soy_sauce', 2, 'sdm'], ['ing_garlic', 3, 'siung']],
    steps: [
      { titleId: 'Tumis Masing-Masing Topping', titleEn: 'Sauté Each Topping Separately', instructionId: 'Tumis wortel, jamur, dan bayam berbumbu bawang putih secara terpisah agar warna tetap cerah.', instructionEn: 'Quickly sauté carrots, mushrooms, and spinach separately with garlic.', timerSeconds: 480, animationType: 'sizzle' },
      { titleId: 'Masak Daging & Telur', titleEn: 'Sear Beef & Fry Eggs', instructionId: 'Tumis daging sapi iris tipis dengan kecap asin, lalu goreng telur setengah matang.', instructionEn: 'Sear thinly sliced beef with soy sauce, then fry sunny-side eggs.', timerSeconds: 300, animationType: 'sizzle' },
    ],
    tipsId: ['Tata setiap sayuran secara melingkar sebelum diaduk saat menyantap.'], tipsEn: ['Arrange toppings in neat color wedges before mixing together at the table.'],
  },
  {
    id: 'rec_korean_soondubu',
    titleId: 'Sup Tahu Pedas Hangat (Soondubu)',
    titleEn: 'Spicy Silken Tofu Stew',
    subtitleId: 'Sup tahu sutera hangat berkuah pedas gurih dengan jamur dan telur.',
    subtitleEn: 'Bubbling Korean chili broth brimming with pillowy silken tofu, mushrooms, and poached egg.',
    imageUrl: '', country: 'South Korea', cuisine: 'Korean', category: 'Soup & Soto',
    durationMinutes: 22, prepMinutes: 8, difficulty: 'easy', servings: 2, rating: 4.85, ratingCount: 96, caloriesPerServing: 290,
    flavors: ['Spicy', 'Umami', 'Rich'], dietaryTags: ['Halal'], allergens: ['Soy', 'Egg'],
    equipment: ['Panci Keramik / Sup'], tableRole: 'soup',
    ings: [['ing_tofu', 300, 'g'], ['ing_mushroom', 120, 'g'], ['ing_chili', 3, 'buah'], ['ing_garlic', 3, 'siung'], ['ing_onion', 1, 'buah'], ['ing_egg', 2, 'butir'], ['ing_soy_sauce', 2, 'sdm']],
    steps: [
      { titleId: 'Buat Dasar Kaldu Pedas', titleEn: 'Build Chili Broth', instructionId: 'Tumis bawang bombay, bawang putih, cabai, dan jamur, lalu tuang air dan kecap asin.', instructionEn: 'Sauté onion, garlic, chili, and mushrooms, then pour stock and soy sauce.', timerSeconds: 420, animationType: 'steam' },
      { titleId: 'Masukkan Tahu Sutera & Telur', titleEn: 'Simmer Tofu & Egg', instructionId: 'Sendokkan tahu sutera ke kuah mendidih lalu pecahkan telur di atasnya.', instructionEn: 'Spoon in silken tofu gently and crack an egg into the bubbling pot.', timerSeconds: 240, animationType: 'steam' },
    ],
    tipsId: ['Jangan mengaduk terlalu keras setelah tahu masuk agar potongannya tetap lembut utuh.'], tipsEn: ['Avoid vigorous stirring once tofu enters so large custardy curds remain intact.'],
  },
  {
    id: 'rec_vietnamese_pho',
    titleId: 'Pho Kaldu Sapi Rempah Bening',
    titleEn: 'Aromatic Spiced Beef Pho',
    subtitleId: 'Mi beras dalam kaldu sapi bening harum jahe bakar dan jeruk nipis.',
    subtitleEn: 'Clear charred-ginger beef broth ladled over rice noodles, tender beef, and fresh herbs.',
    imageUrl: NOODLE_IMG, country: 'Vietnam', cuisine: 'Vietnamese', category: 'Soup & Soto',
    durationMinutes: 55, prepMinutes: 15, difficulty: 'medium', servings: 4, rating: 4.9, ratingCount: 115, caloriesPerServing: 430,
    flavors: ['Herbaceous', 'Fresh', 'Umami'], dietaryTags: ['Halal', 'Gluten-Free', 'Dairy-Free'], allergens: ['Fish'],
    equipment: ['Panci Kaldu Besar', 'Wajan Bakar'], tableRole: 'main', pairedDishIds: ['rec_cucumber_sunomono'],
    ings: [['ing_beef', 450, 'g'], ['ing_noodle', 300, 'g'], ['ing_ginger', 35, 'g'], ['ing_onion', 1, 'buah'], ['ing_fish_sauce', 3, 'sdm'], ['ing_lime', 2, 'buah'], ['ing_chili', 2, 'buah']],
    steps: [
      { titleId: 'Bakar Jahe & Bawang', titleEn: 'Char Ginger & Onion', instructionId: 'Panggang irisan jahe dan bawang bombay di wajan kering hingga harum kecokelatan.', instructionEn: 'Dry-char halved onion and ginger directly in a skillet until fragrant and smoky.', timerSeconds: 300, animationType: 'sizzle' },
      { titleId: 'Rebus Kaldu Bening', titleEn: 'Simmer Aromatic Broth', instructionId: 'Rebus kaldu bersama jahe, bawang, dan saus ikan 35 menit. Siram panas di atas mi beras dan irisan daging.', instructionEn: 'Simmer broth with aromatics and fish sauce for 35 minutes, then ladle boiling hot over noodles and sliced beef.', timerSeconds: 2100, animationType: 'steam' },
    ],
    tipsId: ['Iris daging sapi setipis mungkin saat setengah beku agar matang seketika saat disiram kuah panas.'], tipsEn: ['Slice beef paper-thin while slightly chilled so hot broth poaches it instantly.'],
  },
  {
    id: 'rec_indian_butter_chicken',
    titleId: 'Ayam Mentega Rempah (Butter Chicken)',
    titleEn: 'Velvety Spiced Butter Chicken',
    subtitleId: 'Ayam panggang bumbu hangat dalam saus tomat mentega lembut penuh rempah.',
    subtitleEn: 'Tender spiced chicken simmered in a velvety tomato, butter, and warm coriander sauce.',
    imageUrl: '', country: 'India', cuisine: 'Indian', category: 'Main Dish',
    durationMinutes: 45, prepMinutes: 15, difficulty: 'medium', servings: 4, rating: 4.9, ratingCount: 164, caloriesPerServing: 520,
    flavors: ['Rich', 'Savory', 'Warm'], dietaryTags: ['Halal', 'Gluten-Free'], allergens: ['Dairy'],
    equipment: ['Wajan Dalam', 'Blender'], tableRole: 'main', pairedDishIds: ['rec_nasi_uduk', 'rec_cucumber_sunomono'],
    ings: [['ing_chicken', 600, 'g'], ['ing_tomato_paste', 250, 'ml'], ['ing_butter', 45, 'g'], ['ing_milk', 120, 'ml'], ['ing_garlic', 4, 'siung'], ['ing_ginger', 20, 'g'], ['ing_coriander', 2, 'sdt'], ['ing_cumin', 1, 'sdt'], ['ing_turmeric', 10, 'g']],
    steps: [
      { titleId: 'Panggang Ayam Berbumbu', titleEn: 'Sear Spiced Chicken', instructionId: 'Tumis potongan ayam berbumbu kunyit, ketumbar, jintan, jahe, dan bawang putih hingga kecokelatan.', instructionEn: 'Sear chicken chunks seasoned with turmeric, coriander, cumin, ginger, and garlic.', timerSeconds: 420, animationType: 'sizzle' },
      { titleId: 'Masak Saus Tomat Mentega', titleEn: 'Simmer Velvety Tomato Sauce', instructionId: 'Masukkan saus tomat, mentega, dan krim susu; didihkan perlahan hingga mengental lembut.', instructionEn: 'Add tomato puree, butter, and cream; simmer gently until silky.', timerSeconds: 720, animationType: 'steam' },
    ],
    tipsId: ['Sajikan bersama nasi hangat atau roti pipih panggang.'], tipsEn: ['Pair with warm flatbread or steamed basmati/jasmine rice.'],
  },
  {
    id: 'rec_mexican_tacos',
    titleId: 'Taco Ayam Panggang Nanas Segar',
    titleEn: 'Charred Chicken & Pineapple Tacos',
    subtitleId: 'Tortilla hangat berisi ayam bumbu, salsa nanas, tomat, alpukat, dan jeruk nipis.',
    subtitleEn: 'Warm tortillas piled with spiced seared chicken, fresh pineapple-tomato salsa, and avocado.',
    imageUrl: TACO_IMG, country: 'Mexico', cuisine: 'Mexican', category: 'Main Dish',
    durationMinutes: 25, prepMinutes: 12, difficulty: 'easy', servings: 3, rating: 4.85, ratingCount: 103, caloriesPerServing: 410,
    flavors: ['Fresh', 'Tangy', 'Spicy'], dietaryTags: ['Halal', 'Dairy-Free'], allergens: ['Gluten'],
    equipment: ['Wajan Panggang', 'Mangkuk Salsa'], tableRole: 'main', pairedDishIds: ['rec_caprese_garden'],
    ings: [['ing_bread', 6, 'buah'], ['ing_chicken', 400, 'g'], ['ing_pineapple', 150, 'g'], ['ing_tomato', 120, 'g'], ['ing_avocado', 1, 'buah'], ['ing_chili', 2, 'buah'], ['ing_lime', 2, 'buah'], ['ing_cumin', 1, 'sdt']],
    steps: [
      { titleId: 'Buat Salsa Nanas Segar', titleEn: 'Dice Fresh Pineapple Salsa', instructionId: 'Campur dadu nanas, tomat, bawang, cabai, dan perasan jeruk nipis.', instructionEn: 'Toss diced pineapple, tomato, chili, and fresh lime juice.', timerSeconds: 240, isPrep: true, animationType: 'prep' },
      { titleId: 'Panggang Ayam & Hangatkan Tortilla', titleEn: 'Sear Chicken & Warm Tortillas', instructionId: 'Tumis ayam bumbu jintan hingga matang kecokelatan, hangatkan tortilla di wajan.', instructionEn: 'Sear spiced chicken strips until charred; warm tortillas briefly on a dry skillet.', timerSeconds: 480, animationType: 'sizzle' },
    ],
    tipsId: ['Hangatkan tortilla tepat sebelum disajikan agar tetap lentur.'], tipsEn: ['Warm tortillas right before assembly so they stay soft and foldable.'],
  },
  {
    id: 'rec_shakshuka_garden',
    titleId: 'Shakshuka Tomat Paprika Telur',
    titleEn: 'Garden Tomato & Pepper Shakshuka',
    subtitleId: 'Telur rebus langsung dalam saus tomat paprika berbumbu jintan hangat.',
    subtitleEn: 'Poached eggs nestled into a bubbling spiced tomato, bell pepper, and garlic skillet.',
    imageUrl: '', country: 'Morocco', cuisine: 'Mediterranean', category: 'Main Dish',
    durationMinutes: 25, prepMinutes: 8, difficulty: 'easy', servings: 3, rating: 4.85, ratingCount: 119, caloriesPerServing: 310,
    flavors: ['Savory', 'Warm', 'Fresh'], dietaryTags: ['Halal', 'Vegetarian', 'Dairy-Free'], allergens: ['Egg', 'Gluten'],
    equipment: ['Wajan Bertutup'], tableRole: 'main', pairedDishIds: ['rec_caprese_garden'],
    ings: [['ing_egg', 4, 'butir'], ['ing_tomato', 400, 'g'], ['ing_bellpepper', 150, 'g'], ['ing_onion', 1, 'buah'], ['ing_garlic', 3, 'siung'], ['ing_cumin', 1, 'sdt'], ['ing_bread', 3, 'buah']],
    steps: [
      { titleId: 'Masak Saus Tomat Paprika', titleEn: 'Simmer Pepper & Tomato Base', instructionId: 'Tumis bawang, paprika, dan bawang putih, masukkan tomat cincang serta jintan hingga mengental.', instructionEn: 'Sauté onion, bell pepper, and garlic; simmer crushed tomatoes and cumin until thick.', timerSeconds: 600, animationType: 'steam' },
      { titleId: 'Pecahkan Telur & Tutup Wajan', titleEn: 'Poach Eggs in Sauce', instructionId: 'Buat cekungan di saus, pecahkan telur, lalu tutup wajan 5 menit hingga putih telur matang.', instructionEn: 'Make wells in the sauce, crack in eggs, and cover for 5 minutes until whites set.', timerSeconds: 300, animationType: 'steam' },
    ],
    tipsId: ['Sajikan langsung di wajan bersama roti panggang untuk mencelup saus.'], tipsEn: ['Bring the skillet straight to the table with warm crusty bread.'],
  },
  {
    id: 'rec_french_ratatouille',
    titleId: 'Ratatouille Panggang Sayur Kebun',
    titleEn: 'Provencal Roasted Garden Ratatouille',
    subtitleId: 'Lapisan terong, zukini, tomat, dan paprika panggang harum bawang putih.',
    subtitleEn: 'Slow-baked layers of eggplant, zucchini, tomatoes, and sweet bell pepper.',
    imageUrl: '', country: 'France', cuisine: 'French', category: 'Garden Bowl',
    durationMinutes: 50, prepMinutes: 20, difficulty: 'medium', servings: 4, rating: 4.8, ratingCount: 83, caloriesPerServing: 195,
    flavors: ['Fresh', 'Herbaceous', 'Savory'], dietaryTags: ['Halal', 'Vegetarian', 'Gluten-Free', 'Dairy-Free'], allergens: [],
    equipment: ['Loyang / Wajan Tahan Oven'], tableRole: 'side',
    ings: [['ing_eggplant', 200, 'g'], ['ing_zucchini', 200, 'g'], ['ing_tomato', 300, 'g'], ['ing_bellpepper', 150, 'g'], ['ing_garlic', 4, 'siung'], ['ing_onion', 1, 'buah']],
    steps: [
      { titleId: 'Iris Sayuran Seragam', titleEn: 'Slice Produce Evenly', instructionId: 'Iris tipis bulat terong, zukini, dan tomat dengan ketebalan seragam.', instructionEn: 'Slice eggplant, zucchini, and tomatoes into even medallions.', timerSeconds: 480, isPrep: true, animationType: 'prep' },
      { titleId: 'Panggang Perlahan', titleEn: 'Slow Bake Until Tender', instructionId: 'Susun melingkar di atas saus tumis paprika, tutup dan panggang 30 menit.', instructionEn: 'Spiral slices over sautéed pepper-tomato base, cover, and bake 30 minutes.', timerSeconds: 1800, animationType: 'steam' },
    ],
    tipsId: ['Ketebalan irisan yang seragam membuat semua sayuran matang bersamaan.'], tipsEn: ['Uniform slices ensure every vegetable roasts at the exact same pace.'],
  },
  {
    id: 'rec_spanish_paella',
    titleId: 'Paella Kunyit Boga Bahari',
    titleEn: 'Golden Turmeric Seafood Paella',
    subtitleId: 'Nasi panggang wajan lebar dengan kunyit, udang, cumi, paprika, dan perasan lemon.',
    subtitleEn: 'Crisp-bottomed skillet rice infused with turmeric, seared prawns, squid, and lemon.',
    imageUrl: SEAFOOD_IMG, country: 'Spain', cuisine: 'Spanish', category: 'Main Dish',
    durationMinutes: 45, prepMinutes: 15, difficulty: 'medium', servings: 4, rating: 4.85, ratingCount: 97, caloriesPerServing: 495,
    flavors: ['Savory', 'Herbaceous', 'Fresh'], dietaryTags: ['Halal', 'Gluten-Free', 'Dairy-Free'], allergens: ['Shellfish'],
    equipment: ['Wajan Paella / Wajan Lebar'], tableRole: 'main', pairedDishIds: ['rec_caprese_garden'],
    ings: [['ing_rice', 350, 'g'], ['ing_shrimp', 250, 'g'], ['ing_squid', 150, 'g'], ['ing_bellpepper', 120, 'g'], ['ing_tomato', 150, 'g'], ['ing_turmeric', 10, 'g'], ['ing_garlic', 4, 'siung'], ['ing_lemon', 1, 'buah']],
    steps: [
      { titleId: 'Tumis Sofrito & Beras', titleEn: 'Cook Sofrito & Toast Rice', instructionId: 'Tumis bawang putih, paprika, tomat, dan kunyit, lalu aduk beras hingga merata.', instructionEn: 'Sauté garlic, bell pepper, tomato, and turmeric, then toast rice grains briefly.', timerSeconds: 360, animationType: 'sizzle' },
      { titleId: 'Tanpa Diaduk Hingga Tanak', titleEn: 'Simmer Undisturbed with Seafood', instructionId: 'Tuang kaldu, ratakan beras, tata udang dan cumi di atasnya. Masak tanpa diaduk hingga meresap.', instructionEn: 'Pour stock, arrange prawns and squid on top, and simmer undisturbed until absorbed.', timerSeconds: 1200, animationType: 'steam' },
    ],
    tipsId: ['Diamkan 5 menit setelah api dimatikan agar kerak nasi bawah mudah terlepas.'], tipsEn: ['Rest 5 minutes off the heat before serving with lemon wedges.'],
  },
];

// Programmatically expand with 29 additional distinct global & regional recipes (total = 48!)
const EXPANSION_SEEDS: {
  id: string; titleId: string; titleEn: string; subId: string; subEn: string; img: string;
  country: string; cuisine: string; cat: string; dur: number; diff: 'easy' | 'medium' | 'hard';
  ings: [string, number, string][]; flavors: string[]; allergens: string[]; role?: 'main' | 'soup' | 'side' | 'sambal' | 'staple' | 'drink';
}[] = [
  { id: 'rec_opor_ayam', titleId: 'Opor Ayam Putih Serai', titleEn: 'Coconut Lemongrass Chicken Opor', subId: 'Ayam kuah santan putih harum serai dan ketumbar.', subEn: 'Gentle coconut-braised chicken scented with lemongrass and coriander.', img: '', country: 'Indonesia', cuisine: 'Indonesian', cat: 'Main Dish', dur: 45, diff: 'medium', ings: [['ing_chicken', 700, 'g'], ['ing_coconut_milk', 400, 'ml'], ['ing_lemongrass', 2, 'batang'], ['ing_candlenut', 3, 'butir'], ['ing_coriander', 1, 'sdt']], flavors: ['Rich', 'Savory'], allergens: ['Tree Nut'], role: 'main' },
  { id: 'rec_rawon_surabaya', titleId: 'Rawon Sapi Kuah Hangat', titleEn: 'Surabaya Spiced Beef Soup', subId: 'Sup daging sapi berkuah rempah hangat dengan taoge dan telur.', subEn: 'Deep aromatic Javanese beef soup served with lime and hard-boiled egg.', img: RENDANG_IMG, country: 'Indonesia', cuisine: 'Indonesian', cat: 'Soup & Soto', dur: 80, diff: 'medium', ings: [['ing_beef', 600, 'g'], ['ing_shallot', 8, 'siung'], ['ing_garlic', 4, 'siung'], ['ing_lemongrass', 2, 'batang'], ['ing_egg', 2, 'butir'], ['ing_lime', 1, 'buah']], flavors: ['Rich', 'Umami'], allergens: ['Egg'], role: 'soup' },
  { id: 'rec_bakmi_jawa', titleId: 'Bakmi Jawa Godog Hangat', titleEn: 'Javanese Broth Noodle Bowl', subId: 'Mi telur kuah kaldu ayam gurih dengan kol, tomat, dan kemiri.', subEn: 'Comforting Javanese wok-simmered noodles with chicken, cabbage, and candlenut broth.', img: NOODLE_IMG, country: 'Indonesia', cuisine: 'Indonesian', cat: 'Noodles & Pasta', dur: 25, diff: 'easy', ings: [['ing_noodle', 250, 'g'], ['ing_chicken', 200, 'g'], ['ing_egg', 2, 'butir'], ['ing_cabbage', 100, 'g'], ['ing_candlenut', 2, 'butir'], ['ing_kecap', 2, 'sdm']], flavors: ['Savory', 'Rich'], allergens: ['Gluten', 'Egg', 'Soy', 'Tree Nut'], role: 'main' },
  { id: 'rec_udang_saus_padang', titleId: 'Udang Saus Padang Pedas Manis', titleEn: 'Padang Chili Glazed Prawns', subId: 'Udang segar tumis saus tomat cabai jagung manis.', subEn: 'Succulent prawns tossed in sweet-spicy Padang tomato chili glaze with sweet corn.', img: SEAFOOD_IMG, country: 'Indonesia', cuisine: 'Indonesian', cat: 'Main Dish', dur: 25, diff: 'easy', ings: [['ing_shrimp', 400, 'g'], ['ing_tomato_paste', 120, 'ml'], ['ing_corn', 120, 'g'], ['ing_chili', 5, 'buah'], ['ing_garlic', 4, 'siung'], ['ing_ginger', 15, 'g']], flavors: ['Spicy', 'Sweet', 'Savory'], allergens: ['Shellfish'], role: 'main' },
  { id: 'rec_cumi_asam_manis', titleId: 'Cumi Tumis Nanas Asam Manis', titleEn: 'Sweet & Tangy Pineapple Squid', subId: 'Cumi empuk dimasak cepat bersama potongan nanas segar dan paprika.', subEn: 'Tender flash-seared squid glazed with juicy pineapple, tomato, and bell pepper.', img: SEAFOOD_IMG, country: 'Indonesia', cuisine: 'Indonesian', cat: 'Main Dish', dur: 20, diff: 'easy', ings: [['ing_squid', 350, 'g'], ['ing_pineapple', 150, 'g'], ['ing_bellpepper', 100, 'g'], ['ing_tomato_paste', 80, 'ml'], ['ing_garlic', 3, 'siung']], flavors: ['Sweet', 'Tangy'], allergens: ['Shellfish'], role: 'main' },
  { id: 'rec_sambal_mangga', titleId: 'Sambal Pencit Mangga Muda', titleEn: 'Fresh Green Mango Chili Sambal', subId: 'Serutan mangga segar diulek dengan cabai rawit dan terasi bakar.', subEn: 'Crisp julienned mango tossed with pounded chilies and toasted shrimp paste.', img: '', country: 'Indonesia', cuisine: 'Indonesian', cat: 'Side & Sambal', dur: 12, diff: 'easy', ings: [['ing_mango', 180, 'g'], ['ing_chili', 6, 'buah'], ['ing_terasi', 1, 'sdt'], ['ing_palm_sugar', 10, 'g']], flavors: ['Tangy', 'Spicy', 'Fresh'], allergens: ['Shellfish'], role: 'sambal' },
  { id: 'rec_perkedel_kentang', titleId: 'Perkedel Kentang Daun Seledri', titleEn: 'Crispy Spiced Potato Fritters', subId: 'Kentang tumbuk goreng lembut dengan bawang putih dan celupan telur.', subEn: 'Golden pan-fried herb mashed potato patties dipped in egg wash.', img: '', country: 'Indonesia', cuisine: 'Indonesian', cat: 'Side & Sambal', dur: 30, diff: 'easy', ings: [['ing_potato', 400, 'g'], ['ing_egg', 1, 'butir'], ['ing_garlic', 3, 'siung'], ['ing_shallot', 4, 'siung']], flavors: ['Savory'], allergens: ['Egg'], role: 'side' },
  { id: 'rec_ikan_asam_padeh', titleId: 'Ikan Asam Padeh Minang', titleEn: 'Minang Tamarind Chili Braised Fish', subId: 'Ikan kuah merah segar asam pedas tanpa santan.', subEn: 'Oil-free vibrant tamarind and chili braised mackerel with lemongrass.', img: '', country: 'Indonesia', cuisine: 'Indonesian', cat: 'Main Dish', dur: 30, diff: 'easy', ings: [['ing_mackerel', 500, 'g'], ['ing_chili', 6, 'buah'], ['ing_tamarind', 2, 'sdm'], ['ing_lemongrass', 2, 'batang'], ['ing_turmeric', 15, 'g']], flavors: ['Spicy', 'Tangy', 'Fresh'], allergens: ['Fish'], role: 'main' },
  { id: 'rec_lontong_sayur', titleId: 'Sayur Labu Siam Santan Kuning', titleEn: 'Turmeric Coconut Chayote Stew', subId: 'Sayur kuah santan kuning gurih dengan labu siam, kacang panjang, dan tempe.', subEn: 'Warm coconut-turmeric vegetable stew with chayote, long beans, and tempeh.', img: '', country: 'Indonesia', cuisine: 'Indonesian', cat: 'Soup & Soto', dur: 30, diff: 'easy', ings: [['ing_chayote', 250, 'g'], ['ing_longbean', 120, 'g'], ['ing_tempeh', 150, 'g'], ['ing_coconut_milk', 350, 'ml'], ['ing_turmeric', 15, 'g']], flavors: ['Savory', 'Rich'], allergens: ['Soy'], role: 'soup' },
  { id: 'rec_pisang_pandan_santan', titleId: 'Puding Pandan Santan Gula Aren', titleEn: 'Pandan Coconut Palm Sugar Custard', subId: 'Puding lembut wangi daun pandan dengan siraman saus gula merah.', subEn: 'Silky pandan coconut pudding drizzled with warm palm sugar caramel.', img: PASTRY_IMG, country: 'Indonesia', cuisine: 'Indonesian', cat: 'Dessert & Pastry', dur: 25, diff: 'easy', ings: [['ing_coconut_milk', 300, 'ml'], ['ing_pandan', 4, 'lembar'], ['ing_palm_sugar', 80, 'g'], ['ing_flour', 40, 'g']], flavors: ['Sweet', 'Herbaceous'], allergens: ['Gluten'], role: 'drink' },
  { id: 'rec_mango_sticky_rice', titleId: 'Ketan Mangga Santan Thailand', titleEn: 'Thai Sweet Mango Sticky Rice', subId: 'Nasi ketan santan gurih berpadu mangga matang manis segar.', subEn: 'Warm coconut-infused rice paired with ripe golden mango slices.', img: MANGO_RICE_IMG, country: 'Thailand', cuisine: 'Thai', cat: 'Dessert & Pastry', dur: 35, diff: 'easy', ings: [['ing_rice', 300, 'g'], ['ing_mango', 300, 'g'], ['ing_coconut_milk', 250, 'ml'], ['ing_pandan', 2, 'lembar']], flavors: ['Sweet', 'Fresh'], allergens: [], role: 'drink' },
  { id: 'rec_tom_yum_goong', titleId: 'Sup Tom Yum Udang Jamur', titleEn: 'Hot & Sour Tom Yum Prawn Soup', subId: 'Sup bening pedas asam segar beraroma serai, lengkuas, dan daun jeruk.', subEn: 'Aromatic Thai lemongrass and galangal broth with plump prawns and mushrooms.', img: SEAFOOD_IMG, country: 'Thailand', cuisine: 'Thai', cat: 'Soup & Soto', dur: 25, diff: 'easy', ings: [['ing_shrimp', 300, 'g'], ['ing_mushroom', 150, 'g'], ['ing_lemongrass', 2, 'batang'], ['ing_galangal', 20, 'g'], ['ing_lime', 2, 'buah'], ['ing_fish_sauce', 2, 'sdm'], ['ing_chili', 3, 'buah']], flavors: ['Tangy', 'Spicy', 'Herbaceous'], allergens: ['Shellfish', 'Fish'], role: 'soup' },
  { id: 'rec_oyakodon', titleId: 'Oyakodon Ayam Telur Lembut', titleEn: 'Japanese Chicken & Egg Rice Bowl', subId: 'Nasi hangat dengan tumisan ayam kecap asin dashi yang dibalut telur setengah matang.', subEn: 'Simmered chicken and onion folded into soft custardy eggs over steamed rice.', img: '', country: 'Japan', cuisine: 'Japanese', cat: 'Main Dish', dur: 20, diff: 'easy', ings: [['ing_chicken', 250, 'g'], ['ing_egg', 3, 'butir'], ['ing_onion', 1, 'buah'], ['ing_soy_sauce', 2, 'sdm'], ['ing_rice', 250, 'g']], flavors: ['Savory', 'Umami'], allergens: ['Egg', 'Soy'], role: 'main' },
  { id: 'rec_udon_curry', titleId: 'Udon Kari Jepang Kental', titleEn: 'Warm Japanese Curry Udon', subId: 'Mi tebal dalam kuah kari lembut wortel kentang dan irisan daging sapi.', subEn: 'Chewy noodles bathed in fragrant golden curry broth with carrots and beef.', img: NOODLE_IMG, country: 'Japan', cuisine: 'Japanese', cat: 'Noodles & Pasta', dur: 30, diff: 'easy', ings: [['ing_noodle', 250, 'g'], ['ing_beef', 200, 'g'], ['ing_carrot', 100, 'g'], ['ing_potato', 120, 'g'], ['ing_onion', 1, 'buah'], ['ing_soy_sauce', 2, 'sdm']], flavors: ['Rich', 'Savory'], allergens: ['Gluten', 'Soy'], role: 'main' },
  { id: 'rec_korean_japchae', titleId: 'Japchae Tumis Sayur Saus Wijen', titleEn: 'Korean Savory Glass Noodle Stir-Fry', subId: 'Mi tumis manis gurih dengan bayam, wortel, jamur, dan paprika.', subEn: 'Glossy soy-sesame stir-fried noodles packed with spinach, carrots, and bell pepper.', img: NOODLE_IMG, country: 'South Korea', cuisine: 'Korean', cat: 'Noodles & Pasta', dur: 30, diff: 'medium', ings: [['ing_noodle', 200, 'g'], ['ing_spinach', 120, 'g'], ['ing_carrot', 100, 'g'], ['ing_mushroom', 100, 'g'], ['ing_bellpepper', 80, 'g'], ['ing_soy_sauce', 3, 'sdm']], flavors: ['Savory', 'Sweet', 'Umami'], allergens: ['Soy', 'Gluten'], role: 'main' },
  { id: 'rec_korean_dakgalbi', titleId: 'Ayam Tumis Pedas Kol (Dakgalbi)', titleEn: 'Korean Spicy Stir-Fried Chicken & Cabbage', subId: 'Ayam tumis saus pedas manis bersama kubis renyah dan kentang.', subEn: 'Sizzling skillet chicken tossed with sweet cabbage, potatoes, and chili soy.', img: '', country: 'South Korea', cuisine: 'Korean', cat: 'Main Dish', dur: 28, diff: 'easy', ings: [['ing_chicken', 450, 'g'], ['ing_cabbage', 200, 'g'], ['ing_potato', 150, 'g'], ['ing_chili', 4, 'buah'], ['ing_soy_sauce', 2, 'sdm'], ['ing_garlic', 3, 'siung']], flavors: ['Spicy', 'Savory'], allergens: ['Soy'], role: 'main' },
  { id: 'rec_italian_risotto', titleId: 'Risotto Jamur Mentega Parmesan', titleEn: 'Creamy Mushroom & Herb Risotto', subId: 'Nasi risotto lembut dimasak perlahan bersama jamur dan keju parmesan.', subEn: 'Slow-stirred savory rice brimming with sautéed mushrooms, butter, and cheese.', img: '', country: 'Italy', cuisine: 'Italian', cat: 'Main Dish', dur: 35, diff: 'medium', ings: [['ing_rice', 250, 'g'], ['ing_mushroom', 200, 'g'], ['ing_butter', 35, 'g'], ['ing_cheese', 60, 'g'], ['ing_onion', 1, 'buah'], ['ing_garlic', 2, 'siung']], flavors: ['Rich', 'Umami'], allergens: ['Dairy'], role: 'main' },
  { id: 'rec_italian_minestrone', titleId: 'Sup Sayur Minestrone Kebun', titleEn: 'Hearty Garden Minestrone Soup', subId: 'Sup tomat kaya sayuran wortel, buncis, kentang, dan pasta.', subEn: 'Rustic Italian vegetable soup simmered with tomatoes, carrots, green beans, and pasta.', img: '', country: 'Italy', cuisine: 'Italian', cat: 'Soup & Soto', dur: 35, diff: 'easy', ings: [['ing_tomato', 250, 'g'], ['ing_carrot', 100, 'g'], ['ing_potato', 150, 'g'], ['ing_greenbean', 100, 'g'], ['ing_pasta', 80, 'g'], ['ing_garlic', 3, 'siung']], flavors: ['Fresh', 'Savory'], allergens: ['Gluten'], role: 'soup' },
  { id: 'rec_greek_salmon_bowl', titleId: 'Mangkuk Salmon Lemon Mediterania', titleEn: 'Mediterranean Lemon Herb Salmon Bowl', subId: 'Salmon panggang lemon di atas nasi, timun, tomat, dan alpukat.', subEn: 'Flaky lemon-roasted salmon over rice with crisp cucumber, tomato, and avocado.', img: '', country: 'Greece', cuisine: 'Mediterranean', cat: 'Garden Bowl', dur: 25, diff: 'easy', ings: [['ing_salmon', 300, 'g'], ['ing_rice', 200, 'g'], ['ing_cucumber', 100, 'g'], ['ing_tomato', 120, 'g'], ['ing_avocado', 1, 'buah'], ['ing_lemon', 1, 'buah']], flavors: ['Fresh', 'Tangy'], allergens: ['Fish'], role: 'main' },
  { id: 'rec_greek_eggplant_bake', titleId: 'Terong Panggang Tomat Keju (Moussaka)', titleEn: 'Baked Eggplant & Spiced Beef Skillet', subId: 'Terong panggang berlapis daging cincang tomat dan saus keju lembut.', subEn: 'Layered roasted eggplant with spiced minced beef and creamy baked cheese.', img: '', country: 'Greece', cuisine: 'Mediterranean', cat: 'Main Dish', dur: 55, diff: 'medium', ings: [['ing_eggplant', 350, 'g'], ['ing_ground_beef', 350, 'g'], ['ing_tomato_paste', 200, 'ml'], ['ing_milk', 200, 'ml'], ['ing_cheese', 60, 'g'], ['ing_onion', 1, 'buah']], flavors: ['Rich', 'Savory'], allergens: ['Dairy'], role: 'main' },
  { id: 'rec_indian_dal_spinach', titleId: 'Tumis Bayam Tomat Kunyit India', titleEn: 'Golden Turmeric Spinach & Tomato Stew', subId: 'Bayam lembut dalam kuah tomat bawang putih dan jintan hangat.', subEn: 'Comforting spiced spinach and tomato simmer finished with warm garlic-cumin oil.', img: '', country: 'India', cuisine: 'Indian', cat: 'Side & Sambal', dur: 22, diff: 'easy', ings: [['ing_spinach', 300, 'g'], ['ing_tomato', 200, 'g'], ['ing_turmeric', 10, 'g'], ['ing_cumin', 1, 'sdt'], ['ing_garlic', 4, 'siung'], ['ing_ginger', 15, 'g']], flavors: ['Warm', 'Herbaceous'], allergens: [], role: 'side' },
  { id: 'rec_indian_mango_lassi_tart', titleId: 'Tartlet Krim Mangga', titleEn: 'Golden Mango Custard Tartlet', subId: 'Kue tar renyah isi krim lembut dan potongan mangga segar.', subEn: 'Crisp butter pastry shell filled with light vanilla custard and ripe mango.', img: '', country: 'India', cuisine: 'Fusion', cat: 'Dessert & Pastry', dur: 40, diff: 'medium', ings: [['ing_mango', 250, 'g'], ['ing_flour', 150, 'g'], ['ing_butter', 60, 'g'], ['ing_milk', 180, 'ml'], ['ing_egg', 2, 'butir']], flavors: ['Sweet', 'Fresh'], allergens: ['Gluten', 'Dairy', 'Egg'], role: 'drink' },
  { id: 'rec_moroccan_lamb_tagine', titleId: 'Tagine Kambing Wortel Rempah', titleEn: 'Slow-Simmered Moroccan Spiced Lamb', subId: 'Daging domba empuk dengan tomat, wortel, jahe, dan aroma jintan ketumbar.', subEn: 'Melt-in-your-mouth lamb braised with sweet carrots, tomato, ginger, and cumin.', img: TAGINE_IMG, country: 'Morocco', cuisine: 'Mediterranean', cat: 'Main Dish', dur: 90, diff: 'medium', ings: [['ing_lamb', 600, 'g'], ['ing_carrot', 180, 'g'], ['ing_tomato', 200, 'g'], ['ing_onion', 1, 'buah'], ['ing_ginger', 20, 'g'], ['ing_cumin', 1, 'sdt'], ['ing_coriander', 1, 'sdt']], flavors: ['Warm', 'Rich', 'Savory'], allergens: [], role: 'main' },
  { id: 'rec_mexican_guacamole_bowl', titleId: 'Mangkuk Nasi Alpukat Jagung Panggang', titleEn: 'Charred Corn & Avocado Burrito Bowl', subId: 'Nasi hangat dengan jagung panggang, alpukat segar, tomat, dan daging cincang.', subEn: 'Vibrant rice bowl layered with blistered sweet corn, spiced beef, tomato, and lime.', img: TACO_IMG, country: 'Mexico', cuisine: 'Mexican', cat: 'Garden Bowl', dur: 25, diff: 'easy', ings: [['ing_rice', 220, 'g'], ['ing_ground_beef', 250, 'g'], ['ing_corn', 150, 'g'], ['ing_avocado', 1, 'buah'], ['ing_tomato', 120, 'g'], ['ing_lime', 1, 'buah']], flavors: ['Fresh', 'Savory'], allergens: [], role: 'main' },
  { id: 'rec_vietnamese_lemongrass_chicken', titleId: 'Ayam Panggang Serai Kecap Ikan', titleEn: 'Vietnamese Lemongrass Grilled Chicken', subId: 'Ayam marinasi serai dan bawang putih dipanggang wangi dengan acar wortel.', subEn: 'Caramelized lemongrass-garlic chicken thighs served over rice with crisp pickles.', img: AYAM_BAKAR_IMG, country: 'Vietnam', cuisine: 'Vietnamese', cat: 'Main Dish', dur: 35, diff: 'easy', ings: [['ing_chicken', 550, 'g'], ['ing_lemongrass', 3, 'batang'], ['ing_fish_sauce', 2, 'sdm'], ['ing_garlic', 4, 'siung'], ['ing_palm_sugar', 20, 'g'], ['ing_carrot', 100, 'g']], flavors: ['Herbaceous', 'Savory', 'Sweet'], allergens: ['Fish'], role: 'main' },
  { id: 'rec_french_garlic_shrimp', titleId: 'Udang Mentega Bawang Putih Lemon', titleEn: 'French Garlic Butter Seared Prawns', subId: 'Udang tumis mentega emas dengan bawang putih dan perasan lemon segar.', subEn: 'Pan-seared jumbo prawns basted in foaming garlic herb butter and fresh lemon.', img: '', country: 'France', cuisine: 'French', cat: 'Main Dish', dur: 15, diff: 'easy', ings: [['ing_shrimp', 350, 'g'], ['ing_butter', 40, 'g'], ['ing_garlic', 5, 'siung'], ['ing_lemon', 1, 'buah'], ['ing_bread', 2, 'buah']], flavors: ['Rich', 'Fresh', 'Savory'], allergens: ['Shellfish', 'Dairy', 'Gluten'], role: 'main' },
  { id: 'rec_french_potato_gratin', titleId: 'Kentang Panggang Krim Bawang Putih', titleEn: 'Garlic Cream Potato Gratin', subId: 'Irisan tipis kentang panggang dalam susu hangat dan keju keemasan.', subEn: 'Paper-thin layered potatoes baked slowly in garlic cream and golden cheese.', img: '', country: 'France', cuisine: 'French', cat: 'Side & Sambal', dur: 55, diff: 'medium', ings: [['ing_potato', 500, 'g'], ['ing_milk', 250, 'ml'], ['ing_cheese', 80, 'g'], ['ing_butter', 25, 'g'], ['ing_garlic', 2, 'siung']], flavors: ['Rich', 'Savory'], allergens: ['Dairy'], role: 'side' },
  { id: 'rec_spanish_garlic_mushroom', titleId: 'Jamur Tumis Bawang Putih Paprika', titleEn: 'Spanish Garlic Paprika Mushrooms', subId: 'Jamur panggang cepat dalam minyak bawang putih hangat untuk pendamping roti.', subEn: 'Sizzling tapas-style mushrooms bathed in fragrant garlic oil.', img: '', country: 'Spain', cuisine: 'Spanish', cat: 'Side & Sambal', dur: 15, diff: 'easy', ings: [['ing_mushroom', 300, 'g'], ['ing_garlic', 5, 'siung'], ['ing_bellpepper', 80, 'g'], ['ing_lemon', 1, 'buah'], ['ing_bread', 2, 'buah']], flavors: ['Umami', 'Savory'], allergens: ['Gluten'], role: 'side' },
  { id: 'rec_duck_bali_betutu', titleId: 'Bebek Panggang Rempah Bali', titleEn: 'Balinese Spiced Roast Duck', subId: 'Bebek berbumbu lengkap kunyit, lengkuas, dan serai yang empuk hingga ke tulang.', subEn: 'Slow-roasted spiced duck infused with turmeric, galangal, and lemongrass.', img: '', country: 'Indonesia', cuisine: 'Indonesian', cat: 'Main Dish', dur: 110, diff: 'hard', ings: [['ing_duck', 900, 'g'], ['ing_turmeric', 20, 'g'], ['ing_galangal', 30, 'g'], ['ing_lemongrass', 3, 'batang'], ['ing_shallot', 8, 'siung'], ['ing_chili', 5, 'buah']], flavors: ['Herbaceous', 'Spicy', 'Rich'], allergens: [], role: 'main' },
  { id: 'rec_eggplant_balado', titleId: 'Terong Balado Tomat Segar', titleEn: 'Crisp Eggplant with Red Chili Relish', subId: 'Terong ungu lembut berbalut sambal balado merah manis gurih.', subEn: 'Pan-seared purple eggplant ribbons glazed in bright crushed red chili and tomato.', img: '', country: 'Indonesia', cuisine: 'Indonesian', cat: 'Side & Sambal', dur: 20, diff: 'easy', ings: [['ing_eggplant', 350, 'g'], ['ing_chili', 6, 'buah'], ['ing_tomato', 150, 'g'], ['ing_shallot', 5, 'siung'], ['ing_lime', 1, 'buah']], flavors: ['Spicy', 'Fresh'], allergens: [], role: 'side' },
  { id: 'rec_corn_fritters_bakwan', titleId: 'Bakwan Jagung Manis Renyah', titleEn: 'Crispy Indonesian Sweet Corn Fritters', subId: 'Perkedel jagung renyah berbumbu bawang putih dan daun jeruk.', subEn: 'Golden lacy sweet corn fritters scented with garlic and kaffir lime leaf.', img: FRITTERS_IMG, country: 'Indonesia', cuisine: 'Indonesian', cat: 'Side & Sambal', dur: 20, diff: 'easy', ings: [['ing_corn', 250, 'g'], ['ing_flour', 100, 'g'], ['ing_egg', 1, 'butir'], ['ing_garlic', 3, 'siung'], ['ing_kaffirlime', 2, 'lembar']], flavors: ['Savory', 'Sweet'], allergens: ['Gluten', 'Egg'], role: 'side' },
  { id: 'rec_pandan_chiffon_cake', titleId: 'Bolu Pandan Santan Lembut', titleEn: 'Fluffy Coconut Pandan Sponge Cake', subId: 'Kue bolu hijau alami daun pandan yang ringan, harum, dan selembut kapas.', subEn: 'Airy emerald sponge cake perfumed with fresh pandan juice and coconut milk.', img: PASTRY_IMG, country: 'Singapore', cuisine: 'Southeast Asian', cat: 'Dessert & Pastry', dur: 55, diff: 'medium', ings: [['ing_egg', 5, 'butir'], ['ing_flour', 140, 'g'], ['ing_coconut_milk', 100, 'ml'], ['ing_pandan', 6, 'lembar'], ['ing_grated_coconut', 50, 'g']], flavors: ['Sweet', 'Herbaceous'], allergens: ['Egg', 'Gluten'], role: 'drink' },
  { id: 'rec_lemon_herb_chicken', titleId: 'Ayam Panggang Lemon & Kentang', titleEn: 'Roast Lemon Herb Chicken & Potatoes', subId: 'Satu loyang ayam panggang keemasan bersama kentang dan wortel berbumbu bawang.', subEn: 'One-pan roasted chicken thighs with golden baby potatoes, carrots, and lemon.', img: AYAM_BAKAR_IMG, country: 'Greece', cuisine: 'Mediterranean', cat: 'Main Dish', dur: 50, diff: 'easy', ings: [['ing_chicken', 700, 'g'], ['ing_potato', 350, 'g'], ['ing_carrot', 150, 'g'], ['ing_lemon', 2, 'buah'], ['ing_garlic', 5, 'siung']], flavors: ['Fresh', 'Savory'], allergens: [], role: 'main' },
  { id: 'rec_egg_drop_corn_soup', titleId: 'Sup Krim Jagung Telur Sutera', titleEn: 'Silky Sweet Corn & Egg Drop Soup', subId: 'Sup hangat manis gurih jagung pipil dengan serabut telur lembut.', subEn: 'Velvety golden sweet corn broth ribboned with delicate egg drops and ginger.', img: '', country: 'Taiwan', cuisine: 'East Asian', cat: 'Soup & Soto', dur: 18, diff: 'easy', ings: [['ing_corn', 250, 'g'], ['ing_egg', 2, 'butir'], ['ing_ginger', 10, 'g'], ['ing_soy_sauce', 1, 'sdm'], ['ing_chicken', 120, 'g']], flavors: ['Sweet', 'Savory'], allergens: ['Egg', 'Soy'], role: 'soup' },
  { id: 'rec_coconut_fish_curry', titleId: 'Gulai Ikan Kakap Kunyit Daun Jeruk', titleEn: 'Golden Coconut Snapper Gulai', subId: 'Fillet kakap dalam kuah santan kuning segar beraroma serai dan asam jawa.', subEn: 'Tender snapper simmered in sunny turmeric coconut gravy with tamarind and lime leaves.', img: SEAFOOD_IMG, country: 'Indonesia', cuisine: 'Indonesian', cat: 'Main Dish', dur: 30, diff: 'easy', ings: [['ing_fish', 500, 'g'], ['ing_coconut_milk', 350, 'ml'], ['ing_turmeric', 15, 'g'], ['ing_lemongrass', 2, 'batang'], ['ing_tamarind', 1, 'sdm'], ['ing_kaffirlime', 3, 'lembar']], flavors: ['Rich', 'Fresh', 'Savory'], allergens: ['Fish'], role: 'main' },
  { id: 'rec_beef_taco_skillet', titleId: 'Wajan Daging Paprika Jagung', titleEn: 'Spiced Beef & Bell Pepper Skillet', subId: 'Tumis daging cincang bumbu ketumbar jintan dengan paprika, jagung, dan tomat.', subEn: 'Hearty one-pan spiced beef with sweet bell peppers, corn, and tomatoes.', img: '', country: 'Mexico', cuisine: 'Mexican', cat: 'Main Dish', dur: 22, diff: 'easy', ings: [['ing_ground_beef', 350, 'g'], ['ing_bellpepper', 150, 'g'], ['ing_corn', 120, 'g'], ['ing_tomato', 150, 'g'], ['ing_cumin', 1, 'sdt'], ['ing_lime', 1, 'buah']], flavors: ['Savory', 'Warm'], allergens: [], role: 'main' },
  { id: 'rec_cabbage_egg_okonomiyaki', titleId: 'Panekuk Kol Gurih Sayuran', titleEn: 'Savory Cabbage & Scallion Pancake', subId: 'Panekuk kol iris renyah dengan telur dan siraman kecap manis jahe.', subEn: 'Crisp shredded cabbage griddle cake drizzled with sweet soy glaze.', img: '', country: 'Japan', cuisine: 'Japanese', cat: 'Side & Sambal', dur: 20, diff: 'easy', ings: [['ing_cabbage', 250, 'g'], ['ing_egg', 2, 'butir'], ['ing_flour', 90, 'g'], ['ing_kecap', 2, 'sdm'], ['ing_ginger', 8, 'g']], flavors: ['Savory', 'Umami'], allergens: ['Egg', 'Gluten', 'Soy'], role: 'side' },
  { id: 'rec_avocado_mango_ceviche', titleId: 'Salad Udang Mangga Alpukat Jeruk', titleEn: 'Citrus Prawn, Mango & Avocado Salad', subId: 'Udang rebus segar berpadu potongan mangga, alpukat, timun, dan perasan jeruk nipis.', subEn: 'Chilled poached prawns tossed with sweet mango, creamy avocado, cucumber, and lime.', img: '', country: 'Peru', cuisine: 'Latin American', cat: 'Garden Bowl', dur: 18, diff: 'easy', ings: [['ing_shrimp', 250, 'g'], ['ing_mango', 150, 'g'], ['ing_avocado', 1, 'buah'], ['ing_cucumber', 100, 'g'], ['ing_lime', 2, 'buah'], ['ing_chili', 1, 'buah']], flavors: ['Fresh', 'Tangy'], allergens: ['Shellfish'], role: 'main' },
];

const BUILT_EXTRA: Recipe[] = /* @__PURE__ */ EXPANSION_SEEDS.map((e) =>
  buildRecipe({
    id: e.id,
    titleId: e.titleId,
    titleEn: e.titleEn,
    subtitleId: e.subId,
    subtitleEn: e.subEn,
    imageUrl: e.img,
    country: e.country,
    cuisine: e.cuisine,
    category: e.cat,
    durationMinutes: e.dur,
    prepMinutes: Math.max(5, Math.round(e.dur * 0.3)),
    difficulty: e.diff,
    servings: 4,
    rating: 4.7 + ((e.id.length % 3) * 0.1),
    ratingCount: 45 + (e.id.length * 4),
    caloriesPerServing: 260 + (e.ings.length * 35),
    flavors: e.flavors,
    dietaryTags: e.allergens.includes('Dairy') ? ['Halal'] : ['Halal', 'Dairy-Free'],
    allergens: e.allergens,
    equipment: ['Wajan / Panci', 'Pisau & Talenan'],
    tableRole: e.role,
    pairedDishIds: e.role === 'main' ? ['rec_sayur_asem', 'rec_sambal_terasi', 'rec_tempe_mendoan', 'rec_nasi_uduk'] : undefined,
    ings: e.ings,
    steps: [
      {
        titleId: 'Persiapan Bahan Segar',
        titleEn: 'Prep Fresh Ingredients',
        instructionId: `Cuci dan potong seluruh bahan utama (${e.ings.map(([id]) => INGREDIENT_MAP[id]?.nameId ?? id).slice(0, 3).join(', ')}) sesuai ukuran saji.`,
        instructionEn: `Wash, trim, and portion all primary ingredients (${e.ings.map(([id]) => INGREDIENT_MAP[id]?.nameEn ?? id).slice(0, 3).join(', ')}) evenly.`,
        timerSeconds: 240,
        isPrep: true,
        animationType: 'prep',
      },
      {
        titleId: 'Tumis & Masak Perlahan',
        titleEn: 'Cook & Simmer Aromatics',
        instructionId: `Masak aromatik hingga harum lalu olah bahan utama selama ${Math.max(8, e.dur - 10)} menit hingga matang merata dan bumbu meresap.`,
        instructionEn: `Bloom aromatics until fragrant, then cook primary ingredients for ${Math.max(8, e.dur - 10)} minutes until tender and flavorful.`,
        timerSeconds: Math.max(300, (e.dur - 10) * 60),
        animationType: e.cat === 'Soup & Soto' ? 'steam' : 'sizzle',
      },
      {
        titleId: 'Cicipi & Sajikan Hangat',
        titleEn: 'Taste & Plate',
        instructionId: 'Koreksi rasa gurih, segar, dan manisnya, lalu tata rapi di piring saji hangat.',
        instructionEn: 'Adjust seasoning for balance, garnish freshly, and serve warm.',
        animationType: 'plate',
      },
    ],
    tipsId: [`Sajikan ${e.titleId} selagi hangat untuk aroma terbaik.`],
    tipsEn: [`Serve ${e.titleEn} immediately while aromas are bright and lively.`],
  })
);

// Demo fixtures: marked pure so production builds (which never import them) drop them.
export const INITIAL_RECIPES: Recipe[] = /* @__PURE__ */ (() => [...CORE_SPECS.map(buildRecipe), ...BUILT_EXTRA])();

// Pure deterministic business logic for Descip

const UNIT_FAMILY: Record<string, { base: string; factor: number }> = {
  g: { base: 'g', factor: 1 },
  gram: { base: 'g', factor: 1 },
  kg: { base: 'g', factor: 1000 },
  ml: { base: 'ml', factor: 1 },
  l: { base: 'ml', factor: 1000 },
  pcs: { base: 'count', factor: 1 },
  buah: { base: 'count', factor: 1 },
  butir: { base: 'count', factor: 1 },
  siung: { base: 'count', factor: 1 },
  batang: { base: 'count', factor: 1 },
  lembar: { base: 'count', factor: 1 },
  bh: { base: 'count', factor: 1 },
  clove: { base: 'count', factor: 1 },
  cloves: { base: 'count', factor: 1 },
  stalk: { base: 'count', factor: 1 },
  stalks: { base: 'count', factor: 1 },
  leaf: { base: 'count', factor: 1 },
  leaves: { base: 'count', factor: 1 },
  // QA04: metric spoons by volume only (1 sdm = 15 ml, 1 sdt = 5 ml); never converted to grams.
  sdm: { base: 'ml', factor: 15 },
  tbsp: { base: 'ml', factor: 15 },
  sdt: { base: 'ml', factor: 5 },
  tsp: { base: 'ml', factor: 5 },
  liter: { base: 'ml', factor: 1000 },
};

function convertUnitsIfCompatible(qty: number, fromUnit: string, toUnit: string): number | null {
  const fromKey = fromUnit.toLowerCase();
  const toKey = toUnit.toLowerCase();
  if (fromKey === toKey) return qty;
  const f1 = UNIT_FAMILY[fromKey];
  const f2 = UNIT_FAMILY[toKey];
  if (f1 && f2 && f1.base === f2.base) {
    return (qty * f1.factor) / f2.factor;
  }
  return null;
}

/**
 * QA04 / QA-047: move purchased shopping items into Dapur Saya. Items already moved (by id) are never
 * added twice; items without an Ingredient ID or with a unit that cannot be converted stay on the list.
 */
export function transferPurchasedToPantry(
  shopping: ShoppingListItem[],
  pantry: PantryItem[],
  alreadyMoved: ReadonlySet<string>
): { pantry: PantryItem[]; shopping: ShoppingListItem[]; movedIds: string[]; skipped: ShoppingListItem[] } {
  const next = pantry.map((p) => ({ ...p }));
  const movedIds: string[] = [];
  const skipped: ShoppingListItem[] = [];
  for (const item of shopping) {
    if (!item.purchased) continue;
    if (alreadyMoved.has(item.id)) { movedIds.push(item.id); continue; } // added before: only drop it from the list
    if (!item.ingredientId || !(item.quantity > 0)) { skipped.push(item); continue; }
    const have = next.find((p) => p.ingredientId === item.ingredientId);
    if (!have) {
      next.push({ ingredientId: item.ingredientId, quantity: item.quantity, unit: item.unit, order: next.length });
      movedIds.push(item.id);
      continue;
    }
    const add = convertUnitsIfCompatible(item.quantity, item.unit, have.unit);
    if (add === null) { skipped.push(item); continue; }
    have.quantity = Math.round((have.quantity + add) * 100) / 100;
    movedIds.push(item.id);
  }
  const moved = new Set(movedIds);
  return { pantry: next, shopping: shopping.filter((s) => !moved.has(s.id)), movedIds, skipped };
}

export interface LibraryQueryParams {
  search: string;
  country: string;
  category: string;
  difficulty: string;
  maxDuration: number;
  sortBy: 'featured' | 'rating' | 'fastest' | 'name';
  page: number;
  pageSize: number;
}

export function queryRecipesPaginated(recipes: Recipe[], params: LibraryQueryParams, lang: 'id' | 'en') {
  const q = params.search.trim().toLowerCase();
  const filtered = recipes.filter((r) => {
    if (params.country !== 'all' && r.country !== params.country) return false;
    if (params.category !== 'all' && r.category !== params.category) return false;
    if (params.difficulty !== 'all' && r.difficulty !== params.difficulty) return false;
    if (params.maxDuration > 0 && r.durationMinutes > params.maxDuration) return false;
    if (q) {
      const haystack = [
        r.titleId,
        r.titleEn,
        r.subtitleId,
        r.subtitleEn,
        r.country,
        r.cuisine,
        r.category,
        ...r.ingredients.map((i) => `${i.nameId} ${i.nameEn}`),
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  const sorted =
    params.sortBy === 'fastest'
      ? [...filtered].sort((a, b) => a.durationMinutes - b.durationMinutes)
      : params.sortBy === 'name'
      ? [...filtered].sort((a, b) =>
          lang === 'id' ? a.titleId.localeCompare(b.titleId) : a.titleEn.localeCompare(b.titleEn)
        )
      : filtered;

  const totalItems = sorted.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / params.pageSize));
  const safePage = Math.min(Math.max(1, params.page), totalPages);
  const startIdx = (safePage - 1) * params.pageSize;
  const items = sorted.slice(startIdx, startIdx + params.pageSize);

  return {
    items,
    totalItems,
    totalPages,
    page: safePage,
  };
}

// Module 04: Deterministic My Kitchen Matcher with quantity shortfalls
export function matchRecipesWithKitchen(
  recipes: Recipe[],
  pantry: PantryItem[],
  aiEnhanceEnabled: boolean,
  lang: 'id' | 'en',
  userAllergens: readonly string[] = [],
  dietPrefs: readonly string[] = []
): KitchenMatchResult[] {
  if (pantry.length === 0) return [];
  const pantryMap = new Map<string, PantryItem>(pantry.map((p) => [p.ingredientId, p]));

  const results: KitchenMatchResult[] = [];

  for (const recipe of recipes) {
    // QA03: recipes with the user's allergens (contains or may contain) are not suggested.
    if (!recommendable(recipe, userAllergens, dietPrefs)) continue;
    const required = recipe.ingredients.filter((i) => !i.optional);
    if (required.length === 0) continue;

    const availableIngredients: KitchenMatchResult['availableIngredients'] = [];
    const missingIngredients: RecipeIngredient[] = [];
    const shoppingAdditions: RecipeIngredient[] = [];
    const substitutions: KitchenMatchResult['substitutions'] = [];

    let coveredCount = 0;
    let sufficiencySum = 0;

    for (const ing of required) {
      const ingId = ing.ingredientId;
      const inPantry = ingId ? pantryMap.get(ingId) : undefined;

      if (inPantry && inPantry.quantity > 0) {
        coveredCount += 1;
        const convertedHave = convertUnitsIfCompatible(inPantry.quantity, inPantry.unit, ing.unit);
        const ratio =
          convertedHave !== null
            ? Math.min(1, convertedHave / Math.max(0.01, ing.quantity))
            : 0.9;
        sufficiencySum += ratio;

        const missingQty =
          convertedHave !== null && convertedHave < ing.quantity
            ? Math.max(0.5, Math.round((ing.quantity - convertedHave) * 100) / 100)
            : 0;

        availableIngredients.push({
          ingredient: ing,
          haveQty: inPantry.quantity,
          haveUnit: inPantry.unit,
          sufficient: ratio >= 0.85,
          missingQty,
        });

        if (missingQty > 0) {
          shoppingAdditions.push({
            ...ing,
            quantity: missingQty,
          });
        }
      } else {
        missingIngredients.push(ing);
        shoppingAdditions.push(ing);
        const master = ingId ? INGREDIENT_MAP[ingId] : undefined;
        if (master) {
          for (const subId of master.substitutions) {
            // QA04: never suggest a swap that brings in one of the user's allergens (e.g. kecap for gula merah).
            if (pantryMap.has(subId) && !excludedForAllergies({ allergens: [], ingredients: [{ ingredientId: subId, nameId: '', nameEn: '', quantity: 1, unit: 'g' }] }, userAllergens)) {
              const subMaster = INGREDIENT_MAP[subId];
              if (subMaster) {
                substitutions.push({
                  missingNameId: ing.nameId,
                  missingNameEn: ing.nameEn,
                  substituteId: subId,
                  substituteNameId: subMaster.nameId,
                  substituteNameEn: subMaster.nameEn,
                });
                break;
              }
            }
          }
        }
      }
    }

    if (coveredCount === 0) continue;

    const coveragePercent = Math.round((coveredCount / required.length) * 100);
    const sufficiencyPercent = Math.round((sufficiencySum / required.length) * 100);

    // Exclude weak accidental 1-ingredient hits on multi-ingredient recipes
    if (required.length > 2 && coveredCount < 2 && coveragePercent < 40) {
      continue;
    }

    const matchTier: KitchenMatchResult['matchTier'] =
      coveragePercent === 100 && sufficiencyPercent >= 85
        ? 'ready'
        : coveragePercent >= 65
        ? 'almost'
        : 'needs_extra';

    let aiChefNote: string | undefined;
    if (aiEnhanceEnabled) {
      if (matchTier === 'ready') {
        aiChefNote =
          lang === 'id'
            ? 'Semua bahan dan takaran di dapur Anda mencukupi. Siap langsung dimasak!'
            : 'All required ingredients and quantities are ready in your kitchen.';
      } else if (substitutions.length > 0) {
        const sub = substitutions[0];
        aiChefNote =
          lang === 'id'
            ? `Saran Pengganti: Pakai ${sub.substituteNameId} di dapur Anda sebagai pengganti ${sub.missingNameId}.`
            : `Smart Swap: Use ${sub.substituteNameEn} already in your pantry instead of ${sub.missingNameEn}.`;
      } else if (shoppingAdditions.length <= 2) {
        aiChefNote =
          lang === 'id'
            ? `Tinggal melengkapi ${shoppingAdditions.length} item lagi ke Daftar Belanja.`
            : `Only ${shoppingAdditions.length} item(s) left to top up in your Shopping List.`;
      }
    }

    results.push({
      recipe,
      coveragePercent,
      sufficiencyPercent,
      matchTier,
      availableIngredients,
      missingIngredients,
      shoppingAdditions,
      substitutions,
      aiChefNote,
      engineUsed: aiEnhanceEnabled ? 'ai_enhanced' : 'deterministic',
    });
  }

  return results
    .sort(
      (a, b) =>
        b.coveragePercent - a.coveragePercent ||
        b.sufficiencyPercent - a.sufficiencyPercent ||
        a.shoppingAdditions.length - b.shoppingAdditions.length
    )
    .slice(0, 18);
}

// Module 12: Complete My Table Engine with Meal Styles
export interface TableSpreadPlan {
  main: Recipe;
  soup?: Recipe;
  side?: Recipe;
  sambal?: Recipe;
  staple?: Recipe;
  drink?: Recipe;
  pairingReasonId: string;
  pairingReasonEn: string;
}

export function buildTableRecommendation(
  mainRecipe: Recipe,
  allRecipes: Recipe[],
  aiEnhanceEnabled: boolean,
  mealStyle: MealStyle = 'daily',
  userAllergens: readonly string[] = [],
  dietPrefs: readonly string[] = []
): TableSpreadPlan {
  const byId = new Map(allRecipes.map((r) => [r.id, r]));
  // QA03: side dishes follow the same allergy and diet gate as every other recommendation.
  const ok = (r: Recipe) => recommendable(r, userAllergens, dietPrefs);
  const explicit = (mainRecipe.pairedDishIds ?? []).map((id) => byId.get(id)).filter((r): r is Recipe => !!r && ok(r));
  const pool = allRecipes.filter((r) => r.id !== mainRecipe.id && ok(r));
  // Stable spread: each main picks its own place in a tier instead of always the first catalog row.
  let seed = 0;
  for (const ch of mainRecipe.id) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const pickFrom = (list: Recipe[]) => (list.length ? list[seed % list.length] : undefined);

  const pickByRole = (
    role: Recipe['tableRole'],
    fallbackCat?: string,
    preferFresh = false
  ) => {
    const fits = (r: Recipe) => r.tableRole === role || (!!fallbackCat && r.category === fallbackCat);
    if (preferFresh) {
      const freshMatch = pickFrom(pool.filter((r) => fits(r) && r.flavors.some((f) => f === 'Fresh' || f === 'Tangy')));
      if (freshMatch) return freshMatch;
    }
    const fromExplicit = explicit.find((r) => r.tableRole === role);
    if (fromExplicit) return fromExplicit;
    if (mainRecipe.originRegion) {
      const sameRegion = pickFrom(pool.filter((r) => r.tableRole === role && r.originRegion === mainRecipe.originRegion));
      if (sameRegion) return sameRegion;
    }
    const sameCuisine = pickFrom(pool.filter((r) => r.tableRole === role && r.cuisine === mainRecipe.cuisine));
    if (sameCuisine) return sameCuisine;
    return pickFrom(pool.filter(fits));
  };

  const isMainSoup = mainRecipe.category === 'Soup & Soto' || mainRecipe.tableRole === 'soup';
  const CARB = /rice|noodle|vermicelli|ketupat|lontong|pasta/;
  const NOT_CARB = /flour|vinegar|paper|cracker|grits/;
  const hasCarb =
    mainRecipe.tableRole === 'staple' ||
    mainRecipe.ingredients.some((i) => !!i.ingredientId && CARB.test(i.ingredientId) && !NOT_CARB.test(i.ingredientId));

  const soup =
    isMainSoup || mealStyle === 'fresh'
      ? undefined
      : pickByRole('soup', 'Soup & Soto', mealStyle === 'brothy');

  const side = pickByRole('side', 'Side & Sambal', mealStyle === 'fresh');
  const isIndonesian = mainRecipe.cuisine === 'Indonesian' || mainRecipe.country === 'Indonesia';
  const sambal = isIndonesian && mealStyle !== 'fresh' ? pickByRole('sambal') : undefined;
  const staple = hasCarb ? undefined : pickByRole('staple');
  const drink =
    mealStyle === 'family' || mealStyle === 'fresh'
      ? pickByRole('drink', 'Dessert & Pastry', mealStyle === 'fresh')
      : undefined;

  const styleLabels = {
    daily: { id: 'Rumahan Sehari-hari', en: 'Everyday Home Meal' },
    family: { id: 'Santap Keluarga Spesial', en: 'Special Family Spread' },
    brothy: { id: 'Hangat & Berkuah', en: 'Warm & Brothy Comfort' },
    fresh: { id: 'Ringan & Segar', en: 'Light & Refreshing' },
  }[mealStyle];

  const pairingReasonId = aiEnhanceEnabled
    ? `Rekomendasi gaya "${styleLabels.id}": ${mainRecipe.titleId} dipadukan dengan pendamping seimbang dari tekstur renyah, hangat, dan segar.`
    : `Susunan hidangan (${styleLabels.id}) disesuaikan dengan ${mainRecipe.cuisine} serta keseimbangan rasa ${mainRecipe.flavors.join(', ')}.`;

  const pairingReasonEn = aiEnhanceEnabled
    ? `Paired for "${styleLabels.en}": ${mainRecipe.titleEn} complemented with balanced crisp, warm, and refreshing sides.`
    : `Balanced ${styleLabels.en} spread matched to ${mainRecipe.cuisine} flavors (${mainRecipe.flavors.join(', ')}).`;

  return {
    main: mainRecipe,
    soup,
    side,
    sambal,
    staple,
    drink,
    pairingReasonId,
    pairingReasonEn,
  };
}

// Module 16: Rule-based Taste Profile Scorer (realistic spread, strict allergen exclusion)
export function scoreRecipesByTaste(recipes: Recipe[], profile: TasteProfile): {
  recipe: Recipe;
  score: number;
  matchReasons: string[];
}[] {
  const dislikedSet = new Set(profile.dislikedIngredients);

  const scored: { recipe: Recipe; score: number; matchReasons: string[] }[] = [];

  for (const r of recipes) {
    // QA03: fixed allergen keys, ingredient allergens included; "may contain" is left out too.
    if (!recommendable(r, profile.knownAllergens, profile.dietaryPreferences)) continue;

    const hasDisliked = r.ingredients.some((i) => i.ingredientId && dislikedSet.has(i.ingredientId));
    if (hasDisliked) continue;

    let score = 40;
    const matchReasons: string[] = [];

    if (profile.favoriteCuisines.includes(r.cuisine)) {
      score += 16;
      matchReasons.push(r.cuisine);
    }

    const favIngHits = r.ingredients.filter(
      (i) => i.ingredientId && profile.favoriteIngredients.includes(i.ingredientId)
    ).length;
    if (favIngHits > 0) {
      const ingBonus = Math.min(18, Math.round((favIngHits / Math.max(1, r.ingredients.length)) * 34) + favIngHits * 2);
      score += ingBonus;
      matchReasons.push(`+${favIngHits} bahan favorit`);
    }

    const flavorHits = r.flavors.filter((f) => profile.preferredFlavors.includes(f)).length;
    if (flavorHits > 0) {
      score += Math.min(12, flavorHits * 5);
      matchReasons.push(r.flavors.filter((f) => profile.preferredFlavors.includes(f)).slice(0, 2).join(' · '));
    }

    if (r.durationMinutes <= profile.maxDurationMinutes) {
      score += 8;
    } else {
      score -= 8;
    }

    if (
      profile.dietaryPreferences.length > 0 &&
      profile.dietaryPreferences.every((d) => r.dietaryTags.includes(d))
    ) {
      score += 6;
    }

    const skillFits =
      profile.skillLevel === 'advanced' ||
      (profile.skillLevel === 'intermediate' && r.difficulty !== 'hard') ||
      (profile.skillLevel === 'beginner' && r.difficulty === 'easy');
    score += skillFits ? 6 : -5;

    scored.push({
      recipe: r,
      score: Math.min(96, Math.max(35, score)),
      matchReasons,
    });
  }

  return scored.sort((a, b) => b.score - a.score || a.recipe.durationMinutes - b.recipe.durationMinutes);
}

// Module 14: Unit-compatible Shopping List Merger & Pantry Subtraction
export function mergeShoppingItems(
  existing: ShoppingListItem[],
  incoming: Omit<ShoppingListItem, 'id' | 'purchased'>[]
): ShoppingListItem[] {
  const result = existing.map((item) => ({ ...item }));

  for (const add of incoming) {
    const addUnitKey = add.unit.toLowerCase();
    const addFamily = UNIT_FAMILY[addUnitKey];

    const matchIdx = result.findIndex((curr) => {
      if (curr.purchased) return false;
      // QA07-R02: a stock-adjusted shortage and a raw recipe quantity are never added together.
      if ((curr.quantityBasis ?? 'raw') !== (add.quantityBasis ?? 'raw')) return false;
      const sameIngredient =
        (curr.ingredientId && add.ingredientId && curr.ingredientId === add.ingredientId) ||
        curr.nameEn.toLowerCase() === add.nameEn.toLowerCase();
      if (!sameIngredient) return false;

      const currUnitKey = curr.unit.toLowerCase();
      if (currUnitKey === addUnitKey) return true;
      const currFamily = UNIT_FAMILY[currUnitKey];
      return !!(addFamily && currFamily && addFamily.base === currFamily.base);
    });

    if (matchIdx >= 0) {
      const target = result[matchIdx];
      const currUnitKey = target.unit.toLowerCase();
      if (currUnitKey === addUnitKey) {
        target.quantity = Math.round((target.quantity + add.quantity) * 100) / 100;
      } else if (addFamily && UNIT_FAMILY[currUnitKey]) {
        const baseSum = target.quantity * UNIT_FAMILY[currUnitKey].factor + add.quantity * addFamily.factor;
        target.quantity = Math.round((baseSum / addFamily.factor) * 100) / 100;
        target.unit = add.unit;
      }
      if (!target.sourceLabel.includes(add.sourceLabel)) {
        target.sourceLabel = `${target.sourceLabel}, ${add.sourceLabel}`;
      }
    } else {
      result.push({
        id: `shop_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        purchased: false,
        ...add,
      });
    }
  }

  return result;
}

export function subtractPantryFromShopping(
  items: ShoppingListItem[],
  pantry: PantryItem[],
  subtractEnabled: boolean
): (ShoppingListItem & { originalQuantity: number; coveredByKitchenQty: number })[] {
  const pantryMap = new Map(pantry.map((p) => [p.ingredientId, p]));

  return items
    .map((item) => {
      const stock = item.ingredientId ? pantryMap.get(item.ingredientId) : undefined;
      // QA07-R02: a pantry shortage already counts the stock; subtracting it again would deduct twice.
      if (!subtractEnabled || !stock || stock.quantity <= 0 || item.quantityBasis === 'pantry-shortage' || item.purchased) {
        return { ...item, originalQuantity: item.quantity, coveredByKitchenQty: 0 };
      }
      const compatibleQty = convertUnitsIfCompatible(stock.quantity, stock.unit, item.unit);
      if (compatibleQty === null) {
        // Different incompatible units: keep item visible, don't silently hide it
        return { ...item, originalQuantity: item.quantity, coveredByKitchenQty: 0 };
      }
      const remaining = Math.round(Math.max(0, item.quantity - compatibleQty) * 100) / 100;
      const covered = Math.round(Math.min(item.quantity, compatibleQty) * 100) / 100;
      return {
        ...item,
        quantity: remaining,
        originalQuantity: item.quantity,
        coveredByKitchenQty: covered,
        excludedByKitchen: remaining === 0,
      };
    })
    // Bought lines always stay visible with their own quantity; the toggle only changes what is still needed.
    .filter((item) => !subtractEnabled || item.purchased || item.quantity > 0);
}

/**
 * QA07: shopping lines generated from the meal plan. Regenerating replaces the earlier unpurchased plan
 * lines (ids start with "plan_") instead of adding the same quantities again; manual and recipe lines are
 * never touched, and lines already bought are kept and not bought twice (same Ingredient ID + unit only).
 */
export function regeneratePlanShopping(
  existing: ShoppingListItem[],
  incoming: Omit<ShoppingListItem, 'id' | 'purchased'>[],
): ShoppingListItem[] {
  const keep = existing.filter((i) => !(i.id.startsWith('plan_') && !i.purchased));
  const bought = existing.filter((i) => i.id.startsWith('plan_') && i.purchased);
  const fresh = mergeShoppingItems([], incoming).map((item, idx) => {
    const done = bought
      .filter((b) => b.ingredientId && b.ingredientId === item.ingredientId && b.unit.toLowerCase() === item.unit.toLowerCase())
      .reduce((sum, b) => sum + b.quantity, 0);
    return { ...item, id: `plan_${Date.now()}_${idx}`, quantity: Math.round(Math.max(0, item.quantity - done) * 100) / 100 };
  }).filter((i) => i.quantity > 0);
  return [...keep, ...fresh];
}
