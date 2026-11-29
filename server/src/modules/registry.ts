import type { ModuleDefinition } from '../shared/module.js';
import { xmlManagerModule } from './xml-manager/index.js';

/** Every module plugged into the platform. Add new modules here (CLAUDE.md §2.7). */
export const modules: readonly ModuleDefinition[] = [xmlManagerModule];
