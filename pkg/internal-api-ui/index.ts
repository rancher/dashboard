import { importTypes } from '@rancher/auto-import';
import { IPlugin } from '@shell/core/types';
import routes from './routing';
import { addHeaderMenu } from './header-menu';
import { addResourceAction } from './resource-action';
import { PAGINATION_CONFIG } from './config/pagination';

// Init the package
export default function(plugin: IPlugin): void {
  // Auto-import model, detail, edit from the folders
  importTypes(plugin);

  // Provide plugin metadata from package.json
  plugin.metadata = require('./package.json');

  plugin.addRoutes(routes);
  plugin.enableServerSidePagination(PAGINATION_CONFIG);
  addHeaderMenu(plugin);
  addResourceAction(plugin);
}
