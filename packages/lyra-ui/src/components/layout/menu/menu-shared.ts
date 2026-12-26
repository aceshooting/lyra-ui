/**
 * Compatibility re-export for menu registration barrels.
 *
 * The canonical implementation lives in `src/internal/menu-shared.ts` so menu, menubar, and
 * dropdown components share it without cross-component private imports.
 */
export {
  menuItemOwner,
  submenuPanelController,
  syncOwnedAriaLabel,
  type ContainedMenuOwner,
  type MenuFocusTarget,
  type MenuItemOwned,
  type MenuItemOwner,
  type OwnedAriaLabel,
  type SubmenuPanel,
  type SubmenuPanelController,
} from '../../../internal/menu-shared.js';
