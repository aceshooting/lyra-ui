/**
 * Compatibility re-export for `<lr-navigation-menu-item>` while the shared coordination bridge
 * migrates to `src/internal/navigation-menu-owner.ts`.
 *
 * The canonical implementation and private WeakMaps between `<lr-navigation-menu>` and its direct
 * `<lr-navigation-menu-item>` children live in `src/internal/navigation-menu-owner.ts` so neither
 * component imports private modules from the other component directory. Keep every public and
 * internal coordination symbol forwarded here until every remaining importer points directly at
 * `src/internal/navigation-menu-owner.js`.
 */
export {
  bindNavigationMenuItem,
  navigationMenuItemController,
  navigationMenuOwner,
  nestedOverlayOwnsEscape,
  registerNavigationMenuItemController,
  releaseNavigationMenuItem,
  type NavigationMenuCloseOptions,
  type NavigationMenuItemController,
  type NavigationMenuItemMode,
  type NavigationMenuLayout,
  type NavigationMenuMorph,
  type NavigationMenuOwnerContext,
  type NavigationMenuToggleSource,
} from '../../../internal/navigation-menu-owner.js';
