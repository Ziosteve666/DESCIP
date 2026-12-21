/** QA03: Indonesian labels for menu categories and countries. Values stay in English as stored keys. */
const CATEGORY_ID: Record<string, string> = {
  'Main Dish': 'Hidangan Utama', 'Soup & Soto': 'Sup & Soto', Vegetables: 'Sayuran', 'Rice & Noodles': 'Nasi & Mi',
  Snacks: 'Camilan', 'Sauce & Sambal': 'Saus & Sambal', Dessert: 'Hidangan Penutup', Drinks: 'Minuman',
  'Noodles & Pasta': 'Mi & Pasta', 'Side & Sambal': 'Pendamping & Sambal', 'Garden Bowl': 'Mangkuk Sayur',
  'Dessert & Pastry': 'Penutup & Kue',
};
const COUNTRY_ID: Record<string, string> = { China: 'Tiongkok', Singapore: 'Singapura', Japan: 'Jepang', Italy: 'Italia', 'South Korea': 'Korea Selatan', France: 'Prancis', Spain: 'Spanyol', Morocco: 'Maroko', Greece: 'Yunani' };
/** QA07-R01: Owner-saved bilingual labels (categories_config.labels). The stored value (canonical ID) never changes. */
export type TaxonomyGroup = 'categories' | 'cuisines' | 'countries';
export type TaxonomyLabels = Partial<Record<TaxonomyGroup, Record<string, { id: string; en: string }>>>;
let saved: TaxonomyLabels = {};
export function setTaxonomyLabels(labels: TaxonomyLabels | undefined) {
  const clean: TaxonomyLabels = {};
  for (const g of ['categories', 'cuisines', 'countries'] as TaxonomyGroup[]) {
    const src = labels?.[g];
    if (!src || typeof src !== 'object') continue;
    const out: Record<string, { id: string; en: string }> = {};
    for (const [k, v] of Object.entries(src)) {
      if (v && typeof v.id === 'string' && typeof v.en === 'string' && v.id.trim() && v.en.trim()) out[k] = { id: v.id.slice(0, 80), en: v.en.slice(0, 80) };
    }
    clean[g] = out;
  }
  saved = clean;
}
const fromSaved = (g: TaxonomyGroup, c: string, lang: 'id' | 'en') => saved[g]?.[c]?.[lang];
export const categoryLabel = (c: string, lang: 'id' | 'en') => fromSaved('categories', c, lang) ?? (lang === 'id' ? CATEGORY_ID[c] ?? c : c);
export const countryLabel = (c: string, lang: 'id' | 'en') => fromSaved('countries', c, lang) ?? (lang === 'id' ? COUNTRY_ID[c] ?? c : c);

/** QA04: English names for the most common equipment words in the drafts (written in Indonesian). Others stay as written. */
const EQUIPMENT_EN: Record<string, string> = {
  Wajan: 'Wok', Panci: 'Pot', Pisau: 'Knife', 'Termometer makanan': 'Food thermometer', Termometer: 'Thermometer',
  'Termometer pangan': 'Food thermometer', 'Termometer minyak': 'Oil thermometer', Cobek: 'Mortar (cobek)', Ulekan: 'Pestle',
  Saringan: 'Strainer', Spatula: 'Spatula', Mangkuk: 'Bowl', Blender: 'Blender', Talenan: 'Cutting board', Kukusan: 'Steamer',
  'Wajan dalam': 'Deep wok', Panggangan: 'Grill', 'Grill pan': 'Grill pan', Penjepit: 'Tongs', 'Panci besar': 'Large pot',
  'Rak tiris': 'Draining rack', 'Rice cooker': 'Rice cooker', 'Penanak nasi': 'Rice cooker', 'Dua panci': 'Two pots',
  'Panci kecil': 'Small pot', Oven: 'Oven', 'Tusuk sate': 'Skewers', Gelas: 'Glass', 'Food processor': 'Food processor',
  'Wajan bertutup': 'Lidded wok', 'Wajan datar': 'Flat pan', Kuas: 'Brush', Loyang: 'Baking tin', Sendok: 'Spoon',
  Whisk: 'Whisk', 'Sendok sayur': 'Ladle', Mixer: 'Mixer', 'Panci berat': 'Heavy pot', 'Panci lebar': 'Wide pot',
  'Wajan kecil': 'Small wok', Parutan: 'Grater', Garpu: 'Fork', 'Wadah bersih': 'Clean container', Nampan: 'Tray',
  'Pisau dan talenan': 'Knife and cutting board', 'Pisau dan talenan terpisah': 'Separate knife and cutting board',
};
export const equipmentLabel = (e: string, lang: 'id' | 'en') => (lang === 'en' ? EQUIPMENT_EN[e] ?? e : e);

const CUISINE_ID: Record<string, string> = {
  Indonesian: 'Masakan Indonesia', Chinese: 'Masakan Tionghoa', Thai: 'Masakan Thailand', Malaysian: 'Masakan Malaysia',
  Vietnamese: 'Masakan Vietnam', Singaporean: 'Masakan Singapura', Japanese: 'Masakan Jepang', Italian: 'Masakan Italia',
  Korean: 'Masakan Korea', Indian: 'Masakan India', Mexican: 'Masakan Meksiko', French: 'Masakan Prancis',
  Spanish: 'Masakan Spanyol', Mediterranean: 'Masakan Mediterania',
};
export const cuisineLabel = (c: string, lang: 'id' | 'en') => fromSaved('cuisines', c, lang) ?? (lang === 'id' ? CUISINE_ID[c] ?? c : c);
