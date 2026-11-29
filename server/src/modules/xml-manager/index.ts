import type { ModuleDefinition } from '../../shared/module.js';

/** Public entry of the xml-manager module. Other modules may import only this file. */
export const xmlManagerModule: ModuleDefinition = {
  name: 'xml-manager',
  async registerRoutes() {
    // Routes are added by the implementation plan (Milestone 4).
  },
  jobs: [],
};
