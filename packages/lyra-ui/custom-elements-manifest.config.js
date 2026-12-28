import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import {
  assembleComponentMetadata,
  readComponentMetadataSources,
} from './scripts/component-metadata-source.mjs';
import {
  accessorBackingDefaultsPlugins,
  assertAccessorDefaults,
  emptyNamedReexportsPlugin,
} from './scripts/cem/accessor-defaults.mjs';
import {
  accessorRuntimeContractsPlugin,
  accessorWriteTypesPlugin,
  componentMaturityMetadataPlugin,
  concreteGenericMemberContractsPlugin,
  effectiveAttributeContractsPlugin,
  eventRuntimeContractsPlugin,
  formOwnerWriteTypesPlugin,
  nativeMemberVocabularyPlugin,
  renderedSubclassCssPartsPlugin,
  repeatedUndefinedPlugin,
} from './scripts/cem/contract-plugins.mjs';
import { sortManifestPlugin } from './scripts/cem/manifest-sort.mjs';
import {
  defaultValueAttributeAliasPlugin,
  defineElementRegistrationPlugin,
  effectiveMixinAndWrapperSurfacesPlugin,
  formAssociatedMixinMembersPlugin,
  histogramDerivedMembersPlugin,
  inheritedPublicMemberContractsPlugin,
  internalBaseClassCleanupPlugin,
  internalImplementationAttributesPlugin,
  lockedChartTypeDefaultsPlugin,
} from './scripts/cem/surface-plugins.mjs';

export {
  ACCESSOR_RUNTIME_CONTRACTS,
  ACCESSOR_WRITE_TYPE_CONTRACTS,
  ATTRIBUTE_ONLY_CONTRACTS,
  CONCRETE_GENERIC_MEMBER_CONTRACTS,
  DOCUMENT_ANCHOR_TARGET_CONTRACT,
  DOCUMENT_ANCHOR_TARGET_TAGS,
  EVENT_RUNTIME_CONTRACTS,
  INHERITED_PUBLIC_MEMBER_CONTRACTS,
  INTERNAL_ATTRIBUTE_CONTRACTS,
  documentAnchorTargetClassNames,
} from './scripts/cem/manifest-contracts.mjs';
export { accessorBackingDefaultsPlugins, assertAccessorDefaults };

const packageRootUrl = new URL('.', import.meta.url);
const componentMetadata = assembleComponentMetadata(
  readComponentMetadataSources(fileURLToPath(packageRootUrl))
);
const packageVersion = JSON.parse(
  readFileSync(new URL('./package.json', packageRootUrl), 'utf8')
).version;

const accessorDefaults = accessorBackingDefaultsPlugins();

export default {
  // Keep analysis read-only. The analyzer otherwise edits package.json relative to the caller.
  packagejson: false,
  globs: ['src/components/**/*.ts', 'src/internal/lyra-element.ts', 'src/internal/form-control-element.ts', 'src/internal/text-viewer-target.ts'],
  // Alternate registrations of a canonical tag share its published element declaration.
  exclude: [
    '**/*.test.ts',
    '**/*.styles.ts',
    '**/*.stories.ts',
    '**/agent-workspace-core-register.ts',
    'src/components/lr-agent-workspace-core.ts',
  ],
  outdir: '.',
  litelement: true,
  plugins: [
    emptyNamedReexportsPlugin(),
    repeatedUndefinedPlugin(),
    defineElementRegistrationPlugin(),
    internalBaseClassCleanupPlugin(),
    formAssociatedMixinMembersPlugin(),
    effectiveMixinAndWrapperSurfacesPlugin(packageRootUrl),
    internalImplementationAttributesPlugin(),
    defaultValueAttributeAliasPlugin(),
    lockedChartTypeDefaultsPlugin(),
    histogramDerivedMembersPlugin(),
    inheritedPublicMemberContractsPlugin(),
    concreteGenericMemberContractsPlugin(),
    accessorDefaults.derive,
    accessorRuntimeContractsPlugin(),
    formOwnerWriteTypesPlugin(),
    accessorWriteTypesPlugin(),
    effectiveAttributeContractsPlugin(packageRootUrl),
    accessorDefaults.gate,
    eventRuntimeContractsPlugin(),
    renderedSubclassCssPartsPlugin(),
    nativeMemberVocabularyPlugin(),
    componentMaturityMetadataPlugin({ componentMetadata, packageVersion }),
    sortManifestPlugin(),
  ],
};
