import type { FeatureModule } from '../../modules';
import Checkout from './Checkout';

export const module: FeatureModule = {
  path: '/loans/new',
  label: 'Udlån bog',
  Component: Checkout,
};
