import type { FeatureModule } from './contracts';

const discovered = import.meta.glob<{ module: FeatureModule }>(
  './features/*/module.tsx',
  { eager: true }
);

export const modules: FeatureModule[] = Object.values(discovered)
  .map((entry) => entry.module)
  .sort((left, right) => left.path < right.path ? -1 : left.path > right.path ? 1 : 0);

const paths = new Set<string>();
for (const feature of modules) {
  if (!feature.path.startsWith('/') || feature.path === '/' ||
      feature.path.includes('?') || feature.path.includes('#') ||
      feature.path.endsWith('/') || !feature.label.trim() ||
      !feature.Component || paths.has(feature.path)) {
    throw new Error('Et funktionsmodul har en ugyldig eller gentaget sti.');
  }
  paths.add(feature.path);
}
