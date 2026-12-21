import { createContext, useContext } from 'react';

/** QA03: the signed-in user's allergen keys from Taste Profile, read by recipe cards and the detail view. */
export const UserAllergensContext = createContext<readonly string[]>([]);
export const useUserAllergens = () => useContext(UserAllergensContext);
