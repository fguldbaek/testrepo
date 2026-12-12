import type { ComponentType } from "react";

export interface FeatureModule {
  path: string;
  label: string;
  Component: ComponentType;
}

const discovered = import.meta.glob<{ module: FeatureModule }>(
  "./features/*/module.tsx",
  { eager: true }
);

export const modules: FeatureModule[] = Object.values(discovered)
  .map(entry => entry.module)
  .sort((left, right) => left.path.localeCompare(right.path));
