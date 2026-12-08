import type { Scenery, SceneryModule } from './scenery-piece.ts';

const modules = import.meta.glob<SceneryModule>(['./scenery/?*.ts', '!./scenery/?*.test.ts'], { eager: true });

export const OPEN_WORLD_SCENERY: readonly Scenery[] = Object.keys(modules)
  .sort()
  .flatMap((path) => {
    const module = modules[path];
    return module ? [module.scenery] : [];
  });
