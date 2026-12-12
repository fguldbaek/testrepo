import type { FeatureModule } from '../../modules';
import ActiveLoans from './ActiveLoans';

export const module: FeatureModule = {
  path: '/loans',
  label: 'Aktive udlån',
  Component: ActiveLoans,
};
