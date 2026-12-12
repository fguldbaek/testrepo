import type { FeatureModule } from '../../modules';
import BookRegistration from './BookRegistration';

export const module: FeatureModule = {
  path: '/books/new',
  label: 'Registrer bog',
  Component: BookRegistration,
};
