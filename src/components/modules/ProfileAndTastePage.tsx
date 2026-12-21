import React, { useMemo, useState } from 'react';
import { Check, Download, Eye, EyeOff, Key, LogOut, Search, ShieldAlert, Trash2, Upload, User } from 'lucide-react';
import { scoreRecipesByTaste } from '../../data/recipes';
import { ALLERGENS, normalizeAllergenList } from '../../data/allergens';
import { cuisineLabel } from '../../data/catalogLabels';
import { tDict } from '../../i18n/translations';
import {
  IngredientMasterItem,
  Language,
  Recipe,
  TasteProfile,
  ThemeMode,
  UnitSystem,
  UserAccount,
} from '../../types/domain';
import { ConfirmDialog, IOSToggle, LiquidButton, ModalShell } from '../ui/MotionPrimitives';
import { UserAvatarBadge } from '../ui/IngredientIllustration';
import { useCatalogStatus } from '../../context/CatalogStatusContext';
import { CatalogLoadState } from '../ui/CatalogLoadState';

interface ProfileAndTastePageProps {
  user: UserAccount;
  tasteProfile: TasteProfile;
  recipes: Recipe[];
  ingredients: IngredientMasterItem[];
  cuisines: string[];
  lang: Language;
  theme: ThemeMode;
  onUpdateUser: (patch: Partial<UserAccount>) => void;
  onUpdateTasteProfile: (profile: TasteProfile) => void;
  onChangeLanguage: (lang: Language) => void;
  onChangeTheme: (theme: ThemeMode) => void;
  onChangeUnits: (units: UnitSystem) => void;
  onExportPersonalData: () => void;
  onSimulateDeleteAccount: () => void;
  /** QA04: shared-backend build, where deleting removes the account on the server for real. */
  connectedAccount?: boolean;
  onLogout: () => void;
  /** QA07: real password change through Supabase Auth (connected builds). Without it (demo) the old local flow runs. */
  onChangePassword?: (currentPassword: string, newPassword: string) => Promise<'done' | 'wrong_password' | 'weak_password' | 'unavailable'>;
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string) => void;
}

const AVATAR_CHOICES = ['av_botanical', 'av_apron', 'av_chefhat', 'av_herb', 'av_mortar', 'av_teacup'];
const FLAVOR_CHOICES: { key: string; id: string; en: string }[] = [
  { key: 'Savory', id: 'Gurih', en: 'Savory' },
  { key: 'Fresh', id: 'Segar', en: 'Fresh' },
  { key: 'Spicy', id: 'Pedas', en: 'Spicy' },
  { key: 'Sweet', id: 'Manis', en: 'Sweet' },
  { key: 'Umami', id: 'Umami', en: 'Umami' },
  { key: 'Herbaceous', id: 'Berempah Herbal', en: 'Herbaceous' },
  { key: 'Rich', id: 'Kaya Rempah', en: 'Rich' },
  { key: 'Tangy', id: 'Asam Segar', en: 'Tangy' },
];
const DIETARY_CHOICES: { key: string; id: string; en: string }[] = [
  { key: 'Halal', id: 'Halal', en: 'Halal' },
  { key: 'Vegetarian', id: 'Vegetarian', en: 'Vegetarian' },
  { key: 'Gluten-Free', id: 'Bebas Gluten', en: 'Gluten-Free' },
  { key: 'Dairy-Free', id: 'Bebas Susu', en: 'Dairy-Free' },
];
// QA03: fixed allergen keys shared with recipes and ingredients. Old saved keys (Shellfish, Dairy…) are read through normalizeAllergenList.
// QA04: 13 of the 14 keys. Lupin stays hidden: no ingredient in the master or the 540 recipes can be
// checked for it, so a chip would promise protection that the data cannot give.
const ALLERGEN_CHOICES = ALLERGENS.filter((a) => a.key !== 'lupin');

export const ProfileAndTastePage: React.FC<ProfileAndTastePageProps> = ({
  user,
  tasteProfile,
  recipes,
  ingredients,
  cuisines,
  lang,
  theme,
  onUpdateUser,
  onUpdateTasteProfile,
  onChangeLanguage,
  onChangeTheme,
  onChangeUnits,
  onExportPersonalData,
  onSimulateDeleteAccount,
  connectedAccount = false,
  onLogout,
  onChangePassword,
  onToast,
}) => {
  const t = tDict(lang);
  const [section, setSection] = useState<'profile' | 'taste'>('profile');
  const [name, setName] = useState(user.name);
  const [bio, setBio] = useState(user.bio);
  const [location, setLocation] = useState(user.location);
  const [pwOpen, setPwOpen] = useState(false);
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [pwShow, setPwShow] = useState(false);
  const [pwError, setPwError] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const nameValid = name.trim().length >= 2 && name.trim().length <= 80;
  const profileDirty = name !== user.name || bio !== user.bio || location !== user.location;
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [dislikedSearch, setDislikedSearch] = useState('');

  // QA07: taste edits are a draft until "Simpan Preferensi"; the preview follows the draft (deterministic, no AI).
  const [tp, setTp] = useState<TasteProfile>(tasteProfile);
  const catalogStatus = useCatalogStatus();
  const catalogPending = catalogStatus.status !== 'ready' && recipes.length === 0;
  const tasteDirty = JSON.stringify(tp) !== JSON.stringify(tasteProfile);
  const [customDuration, setCustomDuration] = useState(![15, 30, 45, 60, 90].includes(tasteProfile.maxDurationMinutes));
  const cuisineChoices = useMemo(() => {
    const base = [...cuisines];
    for (const c of ['Indonesian', 'Chinese', 'Malaysian', 'Singaporean', 'Thai', 'Vietnamese']) if (!base.includes(c)) base.push(c);
    return base;
  }, [cuisines]);
  const tastePreview = useMemo(
    () => scoreRecipesByTaste(recipes, tp).slice(0, 4),
    [recipes, tp]
  );

  const filteredIngredients = useMemo(() => {
    const q = dislikedSearch.trim().toLowerCase();
    if (!q) return ingredients;
    return ingredients.filter((i) =>
      `${i.nameId} ${i.nameEn} ${i.aliases.join(' ')}`.toLowerCase().includes(q)
    );
  }, [ingredients, dislikedSearch]);

  const toggleArrItem = (arr: string[], val: string) =>
    arr.includes(val) ? arr.filter((x) => x !== val) : [...arr, val];

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameValid) {
      onToast('error', lang === 'id' ? 'Nama harus 2–80 karakter' : 'Name must be 2–80 characters');
      return;
    }
    onUpdateUser({ name: name.trim(), bio: bio.slice(0, 300), location });
    onToast('success', lang === 'id' ? 'Profil diperbarui' : 'Profile updated');
  };

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="flex items-center gap-4">
          <UserAvatarBadge avatarId={user.avatarId} avatarUrl={user.avatarUrl} name={user.name} size="lg" />
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#1E2E24] dark:text-[#EDF2EC]">
              {user.name}
            </h1>
            <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">
              {user.email} · {user.role === 'owner' ? (lang === 'id' ? 'Pemilik' : 'Owner') : lang === 'id' ? 'Anggota Aktif' : 'Approved Member'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSection('profile')}
            className={`px-4 py-2 rounded-2xl text-xs font-semibold ${
              section === 'profile'
                ? 'bg-[#304B3B] text-[#FAF8F2] dark:bg-[#73967B] dark:text-[#111914]'
                : 'bg-white dark:bg-[#18231C] text-[#586B5E] border border-[#304B3B]/10'
            }`}
          >
            {t.nav.profile}
          </button>
          <button
            type="button"
            onClick={() => setSection('taste')}
            className={`px-4 py-2 rounded-2xl text-xs font-semibold ${
              section === 'taste'
                ? 'bg-[#304B3B] text-[#FAF8F2] dark:bg-[#73967B] dark:text-[#111914]'
                : 'bg-white dark:bg-[#18231C] text-[#586B5E] border border-[#304B3B]/10'
            }`}
          >
            {lang === 'id' ? 'Profil Selera & Alergen' : 'Taste Profile & Allergens'}
          </button>
        </div>
      </div>

      {section === 'profile' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Edit Profile & Avatar */}
          <form
            onSubmit={handleSaveProfile}
            className="lg:col-span-7 p-6 rounded-3xl bg-white dark:bg-[#18231C] border border-[#304B3B]/10 space-y-5"
          >
            <h2 className="font-display text-xl font-semibold flex items-center gap-2">
              <User className="w-5 h-5 text-[#73967B]" />
              {lang === 'id' ? 'Informasi Pribadi & Avatar' : 'Profile & Avatar'}
            </h2>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2.5">
                {AVATAR_CHOICES.map((av) => (
                  <button
                    key={av}
                    type="button"
                    onClick={() => onUpdateUser({ avatarId: av, avatarUrl: undefined })}
                    className={`p-1 rounded-2xl border-2 transition-transform ${
                      !user.avatarUrl && user.avatarId === av ? 'border-[#304B3B] scale-105' : 'border-transparent opacity-75'
                    }`}
                  >
                    <UserAvatarBadge avatarId={av} name={user.name} size="md" />
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="cursor-pointer px-3.5 py-2 rounded-xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#DDE7D5]/60">
                  <Upload className="w-3.5 h-3.5" />
                  {lang === 'id' ? 'Unggah Foto Profil' : 'Upload Profile Photo'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        if (typeof reader.result === 'string') {
                          onUpdateUser({ avatarUrl: reader.result });
                          onToast('success', lang === 'id' ? 'Foto profil diperbarui' : 'Profile photo updated');
                        }
                      };
                      reader.readAsDataURL(file);
                    }}
                  />
                </label>
                {user.avatarUrl && (
                  <button
                    type="button"
                    onClick={() => onUpdateUser({ avatarUrl: undefined })}
                    className="px-3 py-2 rounded-xl text-xs font-semibold text-[#586B5E] hover:text-[#304B3B]"
                  >
                    {lang === 'id' ? 'Gunakan Lencana Inisial' : 'Use Initials Badge'}
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold mb-1">{t.auth.fullName}</label>
                <input
                  type="text"
                  name="name"
                  autoComplete="name"
                  maxLength={80}
                  aria-invalid={!nameValid}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{t.auth.location}</label>
                <input
                  type="text"
                  name="city"
                  autoComplete="address-level2"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Bio</label>
              <textarea
                rows={3}
                name="bio"
                autoComplete="off"
                maxLength={300}
                value={bio}
                onChange={(e) => setBio(e.target.value.slice(0, 300))}
                className="w-full p-3.5 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-sm"
              />
              <p className="text-right text-[11px] text-[#586B5E] dark:text-[#A1B3A6] tabular-nums">{bio.length}/300</p>
            </div>

            <LiquidButton type="submit" variant="primary" disabled={!profileDirty || !nameValid}
              title={!profileDirty ? (lang === 'id' ? 'Tidak ada perubahan' : 'No changes') : undefined}>
              {t.common.save}
            </LiquidButton>

            {/* QA07: password change in a modal (no password field on the page) */}
            <div className="pt-4 border-t border-[#304B3B]/10 flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <Key className="w-4 h-4 text-[#73967B]" />
                {lang === 'id' ? 'Kata Sandi' : 'Password'}
              </h3>
              <LiquidButton type="button" variant="secondary" size="sm" onClick={() => { setPw({ current: '', next: '', confirm: '' }); setPwError(''); setPwOpen(true); }}>
                {lang === 'id' ? 'Ubah Kata Sandi' : 'Change Password'}
              </LiquidButton>
            </div>
          </form>

          {/* Preferences, Privacy, Notifications, Export & Deletion */}
          <div className="lg:col-span-5 space-y-5">
            <div className="p-6 rounded-3xl bg-white dark:bg-[#18231C] border border-[#304B3B]/10 space-y-4">
              <h2 className="font-display text-xl font-semibold">
                {lang === 'id' ? 'Preferensi Aplikasi' : 'App Preferences'}
              </h2>

              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">{lang === 'id' ? 'Bahasa' : 'Language'}</span>
                <div className="flex gap-1 bg-[#FAF8F2] dark:bg-[#111914] p-1 rounded-xl">
                  {(['id', 'en'] as const).map((l) => (
                    <button
                      key={l}
                      type="button"
                      onClick={() => onChangeLanguage(l)}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                        lang === l ? 'bg-[#304B3B] text-white' : 'text-[#586B5E]'
                      }`}
                    >
                      {l === 'id' ? 'Indonesia' : 'English'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">{lang === 'id' ? 'Mode Gelap' : 'Dark Mode'}</span>
                <IOSToggle
                  checked={theme === 'dark'}
                  onChange={(dark) => onChangeTheme(dark ? 'dark' : 'light')}
                />
              </div>

              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">{lang === 'id' ? 'Satuan Takaran' : 'Measurement Units'}</span>
                <div className="flex gap-1 bg-[#FAF8F2] dark:bg-[#111914] p-1 rounded-xl">
                  {(['metric', 'imperial'] as const).map((u) => (
                    <button
                      key={u}
                      type="button"
                      onClick={() => onChangeUnits(u)}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                        user.preferences.unitSystem === u ? 'bg-[#304B3B] text-white' : 'text-[#586B5E]'
                      }`}
                    >
                      {u === 'metric' ? 'Metric (g/ml)' : 'Imperial (oz)'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-[#304B3B]/10 space-y-2">
                <h3 className="font-display text-lg font-semibold">{lang === 'id' ? 'Privasi & Notifikasi' : 'Privacy & Notifications'}</h3>
                <IOSToggle
                  checked={user.privacy.showProfileInCommunity}
                  onChange={(v) => onUpdateUser({ privacy: { ...user.privacy, showProfileInCommunity: v } })}
                  label={lang === 'id' ? 'Tampilkan profil di Komunitas' : 'Show profile in Community'}
                />
                {/* QA07-R01: no reminder sender exists, so the reminder toggle is hidden (stored preference kept as is). */}
              </div>
            </div>

            <div className="p-6 rounded-3xl bg-white dark:bg-[#18231C] border border-[#304B3B]/10 space-y-3">
              <h3 className="font-display text-lg font-semibold">
                {lang === 'id' ? 'Data & Keamanan Akun' : 'Data & Account Security'}
              </h3>
              <div className="flex flex-col gap-2.5">
                <LiquidButton variant="secondary" onClick={onExportPersonalData} className="w-full justify-start">
                  <Download className="w-4 h-4" />
                  {lang === 'id' ? 'Ekspor Data Pribadi (JSON)' : 'Export Personal Data (JSON)'}
                </LiquidButton>
                <LiquidButton variant="ghost" onClick={onLogout} className="w-full justify-start">
                  <LogOut className="w-4 h-4" />
                  {t.common.logout}
                </LiquidButton>
                <LiquidButton
                  variant="ghost"
                  onClick={() => setConfirmDeleteOpen(true)}
                  className="w-full justify-start !text-[#C65243] border !border-[#C65243]/60"
                >
                  <Trash2 className="w-4 h-4" />
                  {connectedAccount ? (lang === 'id' ? 'Hapus Akun' : 'Delete Account') : lang === 'id' ? 'Hapus Akun (Simulasi)' : 'Delete Account (Simulated)'}
                </LiquidButton>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Module 16: Taste Profile & Allergen Safety */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 p-6 rounded-3xl bg-white dark:bg-[#18231C] border border-[#304B3B]/10 space-y-6">
            <div className="p-4 rounded-2xl bg-[#E7B78A]/25 flex items-start gap-3 text-xs text-[#304B3B] dark:text-[#E7B78A]">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{t.home.allergyNotice}</span>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold">{lang === 'id' ? 'Alergen Diketahui (Wajib Dikecualikan)' : 'Known Allergens (Strictly Excluded)'}</label>
              <div className="flex flex-wrap gap-2">
                {ALLERGEN_CHOICES.map((al) => {
                  const mine = normalizeAllergenList(tp.knownAllergens);
                  const active = mine.includes(al.key);
                  return (
                    <button
                      key={al.key}
                      type="button"
                      onClick={() =>
                        setTp({
                          ...tp,
                          knownAllergens: active ? mine.filter((k) => k !== al.key) : [...mine, al.key],
                        })
                      }
                      aria-pressed={active}
                      className={`px-3.5 py-2 rounded-xl text-xs font-semibold border inline-flex items-center gap-1.5 ${
                        active
                          ? 'bg-[#C65243]/12 text-[#9E3B2F] border-[#C65243]/60 dark:bg-[#C65243]/25 dark:text-[#F2C4BC] dark:border-[#C65243]'
                          : 'bg-[#FAF8F2] dark:bg-[#111914] border-[#304B3B]/12 text-[#586B5E] dark:text-[#A1B3A6]'
                      }`}
                    >
                      {active && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
                      {lang === 'id' ? al.id : al.en}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold">{lang === 'id' ? 'Masakan Favorit' : 'Favorite Cuisines'}</label>
              <div className="flex flex-wrap gap-2">
                {cuisineChoices.map((c) => {
                  const active = tp.favoriteCuisines.includes(c);
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() =>
                        setTp({
                          ...tp,
                          favoriteCuisines: toggleArrItem(tp.favoriteCuisines, c),
                        })
                      }
                      className={`px-3.5 py-2 rounded-xl text-xs font-semibold ${
                        active ? 'bg-[#304B3B] text-white' : 'bg-[#FAF8F2] dark:bg-[#111914] text-[#586B5E] dark:text-[#A1B3A6]'
                      }`}
                    >
                      {cuisineLabel(c, lang)}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold">{lang === 'id' ? 'Profil Rasa' : 'Preferred Flavors'}</label>
              <div className="flex flex-wrap gap-2">
                {FLAVOR_CHOICES.map((f) => {
                  const active = tp.preferredFlavors.includes(f.key);
                  return (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() =>
                        setTp({
                          ...tp,
                          preferredFlavors: toggleArrItem(tp.preferredFlavors, f.key),
                        })
                      }
                      className={`px-3.5 py-2 rounded-xl text-xs font-semibold ${
                        active ? 'bg-[#73967B] text-white' : 'bg-[#FAF8F2] dark:bg-[#111914] text-[#586B5E] dark:text-[#A1B3A6]'
                      }`}
                    >
                      {lang === 'id' ? f.id : f.en}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold">{lang === 'id' ? 'Preferensi Diet' : 'Dietary Preferences'}</label>
              <div className="flex flex-wrap gap-2">
                {DIETARY_CHOICES.map((d) => {
                  const active = tp.dietaryPreferences.includes(d.key);
                  return (
                    <button
                      key={d.key}
                      type="button"
                      onClick={() =>
                        setTp({
                          ...tp,
                          dietaryPreferences: toggleArrItem(tp.dietaryPreferences, d.key),
                        })
                      }
                      className={`px-3.5 py-2 rounded-xl text-xs font-semibold ${
                        active ? 'bg-[#304B3B] text-white' : 'bg-[#FAF8F2] dark:bg-[#111914] text-[#586B5E] dark:text-[#A1B3A6]'
                      }`}
                    >
                      {lang === 'id' ? d.id : d.en}
                    </button>
                  );
                })}
              </div>
              {tp.dietaryPreferences.some((d) => d === 'Halal' || d === 'Gluten-Free' || d === 'Dairy-Free' || d === 'Vegetarian') && (
                <p className="text-[11px] leading-relaxed text-[#8E5331] dark:text-[#E7B78A]">
                  {lang === 'id'
                    ? 'Filter ini hanya menyembunyikan resep yang terdeteksi mengandung babi/alkohol, gluten atau susu. Data diet belum diverifikasi, jadi resep yang tampil belum tentu halal, bebas gluten, bebas susu atau vegetarian. Selalu cek label bahan.'
                    : 'This filter only hides recipes detected to contain pork/alcohol, gluten or milk. Diet data is not verified, so the recipes shown are not guaranteed Halal, gluten-free, dairy-free or vegetarian. Always check ingredient labels.'}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold mb-1">
                  {lang === 'id' ? 'Durasi Memasak (maks.)' : 'Cooking Time (max)'}
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[15, 30, 45, 60, 90].map((m) => (
                    <button key={m} type="button" aria-pressed={!customDuration && tp.maxDurationMinutes === m}
                      onClick={() => { setCustomDuration(false); setTp({ ...tp, maxDurationMinutes: m }); }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${!customDuration && tp.maxDurationMinutes === m ? 'bg-[#304B3B] text-white' : 'bg-[#FAF8F2] dark:bg-[#111914] text-[#586B5E] dark:text-[#A1B3A6]'}`}>
                      {m} {lang === 'id' ? 'mnt' : 'min'}
                    </button>
                  ))}
                  <button type="button" aria-pressed={customDuration} onClick={() => setCustomDuration(true)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${customDuration ? 'bg-[#304B3B] text-white' : 'bg-[#FAF8F2] dark:bg-[#111914] text-[#586B5E] dark:text-[#A1B3A6]'}`}>
                    Custom
                  </button>
                </div>
                {customDuration && (
                  <input type="number" min={5} max={600} value={tp.maxDurationMinutes}
                    aria-label={lang === 'id' ? 'Durasi khusus (menit)' : 'Custom time (minutes)'}
                    onChange={(e) => setTp({ ...tp, maxDurationMinutes: Math.max(5, Math.min(600, Number(e.target.value) || 45)) })}
                    className="mt-2 w-28 px-3 py-1.5 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-sm" />
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">
                  {lang === 'id' ? 'Tingkat Keahlian' : 'Skill Level'}
                </label>
                <select
                  value={tp.skillLevel}
                  onChange={(e) =>
                    setTp({
                      ...tp,
                      skillLevel: e.target.value as TasteProfile['skillLevel'],
                    })
                  }
                  className="w-full px-3.5 py-2 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-sm"
                >
                  <option value="beginner">{lang === 'id' ? 'Pemula' : 'Beginner'}</option>
                  <option value="intermediate">{lang === 'id' ? 'Menengah' : 'Intermediate'}</option>
                  <option value="advanced">{lang === 'id' ? 'Mahir' : 'Advanced'}</option>
                </select>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-semibold">
                  {lang === 'id' ? 'Bahan Tidak Disukai (Dikecualikan)' : 'Disliked Ingredients (Excluded)'} · {tp.dislikedIngredients.length} {lang === 'id' ? 'dipilih' : 'selected'}
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-2 text-[#586B5E]" />
                  <input
                    type="text"
                    value={dislikedSearch}
                    onChange={(e) => setDislikedSearch(e.target.value)}
                    placeholder={lang === 'id' ? 'Cari bahan...' : 'Filter ingredients...'}
                    className="pl-7 pr-3 py-1 rounded-xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 text-xs"
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto p-2.5 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914]">
                {filteredIngredients.map((ing) => {
                  const active = tp.dislikedIngredients.includes(ing.id);
                  return (
                    <button
                      key={ing.id}
                      type="button"
                      onClick={() =>
                        setTp({
                          ...tp,
                          dislikedIngredients: toggleArrItem(tp.dislikedIngredients, ing.id),
                        })
                      }
                      aria-pressed={active}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 ${
                        active ? 'bg-[#C65243]/12 text-[#9E3B2F] ring-1 ring-[#C65243]/60 dark:bg-[#C65243]/25 dark:text-[#F2C4BC]' : 'bg-white dark:bg-[#18231C] text-[#586B5E] dark:text-[#A1B3A6]'
                      }`}
                    >
                      {active && <Check className="w-3 h-3" aria-hidden="true" />}
                      {lang === 'id' ? ing.nameId : ing.nameEn}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#304B3B]/10">
              {tasteDirty && <span className="text-xs font-medium text-[#8E5331] dark:text-[#E7B78A]">{lang === 'id' ? 'Ada perubahan yang belum disimpan' : 'You have unsaved changes'}</span>}
              <LiquidButton type="button" variant="primary" disabled={!tasteDirty}
                onClick={() => { onUpdateTasteProfile(tp); onToast('success', lang === 'id' ? 'Preferensi disimpan' : 'Preferences saved'); }}>
                {lang === 'id' ? 'Simpan Preferensi' : 'Save Preferences'}
              </LiquidButton>
            </div>
          </div>

          {/* Live Taste Profile Recommendation Preview */}
          <div className="lg:col-span-5 p-6 rounded-3xl bg-white dark:bg-[#18231C] border border-[#304B3B]/10 space-y-4 lg:sticky lg:top-24 self-start">
            <h3 className="font-display text-xl font-semibold">
              {lang === 'id' ? 'Pratinjau Kecocokan Resep' : 'Recipe Match Preview'}
            </h3>
            <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">
              {lang === 'id'
                ? 'Disusun berdasarkan masakan favorit, profil rasa, durasi memasak, serta pengecualian bahan dan alergen Anda.'
                : 'Based on your favourite cuisines, flavour profile, cooking time, and your ingredient and allergen exclusions.'}
            </p>
            {catalogPending && <CatalogLoadState status={catalogStatus.status} lang={lang} onRetry={catalogStatus.retry} count={4} gridClassName="space-y-3" cardClassName="h-16 w-full rounded-2xl" />}
            {!catalogPending && tastePreview.length === 0 && (
              <p className="text-xs text-[#586B5E] dark:text-[#A1B3A6]">
                {lang === 'id' ? 'Belum ada resep yang sesuai. Coba sesuaikan preferensi selera Anda.' : 'No matching recipes yet. Try adjusting your taste preferences.'}
              </p>
            )}
            <div className="space-y-3">
              {tastePreview.map(({ recipe, score }) => (
                <div
                  key={recipe.id}
                  className="p-3.5 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate text-[#1E2E24] dark:text-[#EDF2EC]">
                      {lang === 'id' ? recipe.titleId : recipe.titleEn}
                    </p>
                    <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6]">
                      {recipe.cuisine} · {recipe.durationMinutes} {t.common.minutes}
                    </p>
                  </div>
                  <span className="font-mono-tabular text-xs font-semibold px-2.5 py-1 rounded-xl bg-[#DDE7D5] dark:bg-[#24342B] text-[#304B3B] dark:text-[#DDE7D5]">
                    {score}%
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <ModalShell open={pwOpen} onClose={() => { if (!pwBusy) setPwOpen(false); }} maxWidth="max-w-md" title={lang === 'id' ? 'Ubah Kata Sandi' : 'Change Password'}>
        <form
          className="p-6 space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setPwError('');
            if (onChangePassword && !pw.current) { setPwError(lang === 'id' ? 'Masukkan kata sandi saat ini.' : 'Enter your current password.'); return; }
            if (pw.next.length < 8) { setPwError(lang === 'id' ? 'Kata sandi baru minimal 8 karakter.' : 'The new password needs at least 8 characters.'); return; }
            if (pw.next !== pw.confirm) { setPwError(lang === 'id' ? 'Konfirmasi kata sandi tidak sama.' : 'The confirmation does not match.'); return; }
            if (!onChangePassword) {
              // Demo build only: local mock accounts.
              onUpdateUser({ passwordHash: pw.next });
              setPwOpen(false);
              onToast('success', lang === 'id' ? 'Kata sandi diperbarui' : 'Password updated');
              return;
            }
            setPwBusy(true);
            const outcome = await onChangePassword(pw.current, pw.next);
            setPwBusy(false);
            if (outcome === 'done') {
              setPw({ current: '', next: '', confirm: '' });
              setPwOpen(false);
              onToast('success', lang === 'id' ? 'Kata sandi diperbarui' : 'Password updated');
            } else {
              setPwError(outcome === 'wrong_password' ? (lang === 'id' ? 'Kata sandi saat ini salah.' : 'The current password is wrong.')
                : outcome === 'weak_password' ? (lang === 'id' ? 'Kata sandi baru terlalu lemah atau sama dengan yang lama.' : 'The new password is too weak or the same as the old one.')
                : (lang === 'id' ? 'Kata sandi belum dapat diubah. Coba lagi nanti.' : 'The password could not be changed. Try again later.'));
            }
          }}
        >
          {/* Username field for password managers; never shown. */}
          <input type="email" name="username" autoComplete="username" value={user.email} readOnly hidden />
          {onChangePassword && (
            <label className="block text-xs font-semibold space-y-1">
              <span>{lang === 'id' ? 'Kata sandi saat ini' : 'Current password'}</span>
              <input type={pwShow ? 'text' : 'password'} name="current-password" autoComplete="current-password" value={pw.current}
                onChange={(e) => setPw({ ...pw, current: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-2xl bg-white dark:bg-[#111914] border border-[#304B3B]/15 text-sm font-normal" />
            </label>
          )}
          <label className="block text-xs font-semibold space-y-1">
            <span>{lang === 'id' ? 'Kata sandi baru' : 'New password'}</span>
            <input type={pwShow ? 'text' : 'password'} name="new-password" autoComplete="new-password" value={pw.next}
              onChange={(e) => setPw({ ...pw, next: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-2xl bg-white dark:bg-[#111914] border border-[#304B3B]/15 text-sm font-normal" />
          </label>
          <label className="block text-xs font-semibold space-y-1">
            <span>{lang === 'id' ? 'Konfirmasi kata sandi baru' : 'Confirm new password'}</span>
            <input type={pwShow ? 'text' : 'password'} name="confirm-password" autoComplete="new-password" value={pw.confirm}
              onChange={(e) => setPw({ ...pw, confirm: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-2xl bg-white dark:bg-[#111914] border border-[#304B3B]/15 text-sm font-normal" />
          </label>
          <button type="button" onClick={() => setPwShow((v) => !v)} className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#304B3B] dark:text-[#DDE7D5]">
            {pwShow ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            {pwShow ? (lang === 'id' ? 'Sembunyikan kata sandi' : 'Hide passwords') : (lang === 'id' ? 'Tampilkan kata sandi' : 'Show passwords')}
          </button>
          {pwError && <p role="alert" className="text-xs font-semibold text-[#C65243]">{pwError}</p>}
          <div className="flex items-center justify-end gap-3 pt-2">
            <LiquidButton type="button" variant="ghost" onClick={() => setPwOpen(false)} disabled={pwBusy}>
              {lang === 'id' ? 'Batal' : 'Cancel'}
            </LiquidButton>
            <LiquidButton type="submit" variant="primary" disabled={pwBusy}>
              {pwBusy ? (lang === 'id' ? 'Menyimpan…' : 'Saving…') : (lang === 'id' ? 'Simpan' : 'Save')}
            </LiquidButton>
          </div>
        </form>
      </ModalShell>
      <ConfirmDialog
        open={confirmDeleteOpen}
        title={
          connectedAccount
            ? lang === 'id' ? 'Hapus akun secara permanen?' : 'Delete your account permanently?'
            : lang === 'id' ? 'Hapus Akun Simulasi?' : 'Simulate Account Deletion?'
        }
        description={
          connectedAccount
            ? lang === 'id'
              ? 'Akun dan semua data Anda di server (resep pribadi, Dapur Saya, Rencana Makan, Daftar Belanja, Profil Selera, postingan dan foto komunitas) dihapus permanen dan tidak bisa dikembalikan. Ekspor data dulu bila perlu.'
              : 'Your account and all your data on the server (personal recipes, My Kitchen, Meal Planner, Shopping List, Taste Profile, community posts and photos) are deleted permanently and cannot be restored. Export your data first if you need it.'
            : lang === 'id'
            ? 'Semua data pribadi Anda di browser ini (Dapur Saya, Studio Resep, Rencana Makan) akan dihapus.'
            : 'All your local personal data (My Kitchen, Recipe Studio, Meal Planner) will be cleared.'
        }
        confirmLabel={t.common.delete}
        cancelLabel={t.common.cancel}
        danger
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={() => {
          setConfirmDeleteOpen(false);
          onSimulateDeleteAccount();
        }}
      />
    </div>
  );
};
