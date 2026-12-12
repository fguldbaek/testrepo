import type { FeatureModule } from '../../modules';
import BorrowerRegistration from './BorrowerRegistration';

export const module: FeatureModule = {
  path: '/borrowers/new',
  label: 'Registrer elev',
  Component: BorrowerRegistration,
};
