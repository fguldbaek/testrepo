import type { FeatureModule } from '../../modules';
import Catalog from './Catalog';

export const module: FeatureModule = {
  path: '/books',
  label: 'Bogkatalog',
  Component: Catalog,
};
