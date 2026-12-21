import { importTypes } from '@rancher/auto-import';
import { IExtension, IInternal } from '@shell/core/types';
import routes from './routing';
import { addHeaderMenu } from './header-menu';
import { addResourceAction } from './resource-action';
import { PAGINATION_CONFIG } from './config/pagination';

// Init the package
export default function(extension: IExtension, internal: IInternal): void {
  // Auto-import model, detail, edit from the folders
  importTypes(extension);

  // Provide extension metadata from package.json
  extension.metadata = require('./package.json');

  extension.addRoutes(routes);
  extension.enableServerSidePagination(PAGINATION_CONFIG);
  addHeaderMenu(extension);
  addResourceAction(extension, internal.store);
}
