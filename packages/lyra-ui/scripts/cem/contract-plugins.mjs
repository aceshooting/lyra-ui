import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path/posix';

import { sourceEventTypeContracts } from '../check-event-contracts.mjs';
import { applyComponentMetadataToManifest } from '../component-metadata.mjs';
import { applyMemberVocabulary } from '../manifest-member-vocabulary.mjs';
import {
  ACCESSOR_RUNTIME_CONTRACTS,
  ACCESSOR_WRITE_TYPE_CONTRACTS,
  ATTRIBUTE_ONLY_CONTRACTS,
  CONCRETE_GENERIC_MEMBER_CONTRACTS,
  EVENT_RUNTIME_CONTRACTS,
} from './manifest-contracts.mjs';
import { normalizeSourcePath } from './manifest-sort.mjs';

const defaultPackageRootUrl = new URL('../../', import.meta.url);

export function concreteGenericMemberContractsPlugin() {
  return {
    name: 'lr-concrete-generic-member-contracts',
    packageLinkPhase({ customElementsManifest }) {
      const declarations = new Map();
      for (const module of customElementsManifest.modules ?? []) {
        for (const declaration of module.declarations ?? []) {
          if (declaration.tagName)
            declarations.set(declaration.tagName, declaration);
        }
      }
      for (const [tagName, contract] of CONCRETE_GENERIC_MEMBER_CONTRACTS) {
        const declaration = declarations.get(tagName);
        if (!declaration)
          throw new Error(
            `${tagName}: generic-member projection requires declaration`
          );
        for (const [name, metadata] of Object.entries(contract)) {
          const member = declaration.members?.find(
            (candidate) =>
              candidate.kind === 'field' && candidate.name === name
          );
          const attribute = declaration.attributes?.find(
            (candidate) => candidate.name === (member?.attribute ?? name)
          );
          if (!member || !attribute) {
            throw new Error(
              `${tagName}.${name}: generic-member projection requires member and attribute`
            );
          }
          for (const [surface, entry] of [
            ['member', member],
            ['attribute', attribute],
          ]) {
            const current = entry.type?.text;
            if (
              current !== metadata.genericType &&
              current !== metadata.type
            ) {
              throw new Error(
                `${tagName}.${name}: ${surface} type must be generic ${metadata.genericType} before projection`
              );
            }
            entry.type = { ...entry.type, text: metadata.type };
            delete entry.inheritedFrom;
          }
        }
      }
      for (const [tagName, contract] of ATTRIBUTE_ONLY_CONTRACTS) {
        const declaration = (customElementsManifest.modules ?? [])
          .flatMap((module) => module.declarations ?? [])
          .find((candidate) => candidate.tagName === tagName);
        if (!declaration)
          throw new Error(
            `${tagName}: attribute-only contract requires declaration`
          );
        for (const [name, metadata] of Object.entries(contract)) {
          const attribute = declaration.attributes?.find(
            (candidate) => candidate.name === name
          );
          if (!attribute)
            throw new Error(
              `${tagName}[${name}]: attribute-only contract requires attribute`
            );
          attribute.type = { text: metadata.type };
        }
      }
    },
  };
}

export function accessorRuntimeContractsPlugin() {
  return {
    name: 'lr-accessor-runtime-contracts',
    // CEM cannot infer the initial value of a hand-written accessor from its private backing
    // field. Project only the declared accessors whose runtime defaults are covered by component
    // tests. Derived custom states remain getter-only properties: state publication may mirror
    // an implementation attribute, but that does not make the attribute author-configurable.
    packageLinkPhase({ customElementsManifest }) {
      for (const module of customElementsManifest.modules ?? []) {
        for (const declaration of module.declarations ?? []) {
          const contract = ACCESSOR_RUNTIME_CONTRACTS.get(
            declaration.tagName
          );
          if (!contract) continue;
          declaration.members ??= [];
          declaration.attributes ??= [];

          for (const [name, metadata] of Object.entries(contract)) {
            const member = declaration.members.find(
              (candidate) =>
                candidate.kind === 'field' && candidate.name === name
            );
            if (!member) {
              throw new Error(
                `${declaration.tagName}: accessor projection requires public member ${name}`
              );
            }
            member.default = metadata.default;
            if (metadata.attribute) member.attribute ??= metadata.attribute;
            if (metadata.reflects !== undefined)
              member.reflects = metadata.reflects;
            if (metadata.readonly !== undefined)
              member.readonly = metadata.readonly;
            // Every entry in this table is backed by a focused runtime contract. Once projected,
            // it is an effective subclass override and must survive compact-manifest inheritance
            // pruning instead of being replaced with its base class's default/type/reflection.
            delete member.inheritedFrom;

            if (!metadata.attribute) continue;
            let attribute = declaration.attributes.find(
              (candidate) => candidate.name === metadata.attribute
            );
            if (!attribute && metadata.createAttribute) {
              attribute = {
                name: metadata.attribute,
                fieldName: name,
                type: member.type ?? { text: 'unknown' },
                ...(member.description
                  ? { description: member.description }
                  : {}),
              };
              declaration.attributes.push(attribute);
            }
            if (!attribute) {
              throw new Error(
                `${declaration.tagName}: accessor projection requires attribute ${metadata.attribute}`
              );
            }
            attribute.fieldName ??= name;
            attribute.default = metadata.default;
            delete attribute.inheritedFrom;
          }
        }
      }
    },
  };
}

export function formOwnerWriteTypesPlugin() {
  return {
    name: 'lr-form-owner-write-types',
    // Getter/setter pairs expose one JavaScript property but two useful TypeScript types. Apply
    // the native-like form-owner contract after every inheritance/runtime projection so direct
    // ElementInternals controls and FormAssociated mixin consumers receive identical metadata.
    packageLinkPhase({ customElementsManifest }) {
      const readType = 'HTMLFormElement | null';
      const writeType = 'HTMLFormElement | string | null';
      for (const module of customElementsManifest.modules ?? []) {
        for (const declaration of module.declarations ?? []) {
          const member = declaration.members?.find(
            (candidate) =>
              candidate.kind === 'field' &&
              candidate.name === 'form' &&
              candidate.privacy !== 'private' &&
              candidate.privacy !== 'protected'
          );
          if (!member) continue;
          const current = member.type?.text;
          if (current !== readType && current !== writeType) {
            throw new Error(
              `${declaration.tagName ?? declaration.name}.form: form-owner type must be canonical ${readType}`
            );
          }
          member.type = { ...member.type, text: writeType };
          member.lyraReadType = { text: readType };
          member.attribute ??= 'form';
          member.reflects = true;
          member.default ??= 'null';

          declaration.attributes ??= [];
          let attribute = declaration.attributes.find(
            (candidate) => candidate.name === 'form'
          );
          if (!attribute) {
            attribute = { name: 'form' };
            declaration.attributes.push(attribute);
          }
          const attributeType = attribute.type?.text;
          if (
            attributeType !== undefined &&
            attributeType !== readType &&
            attributeType !== writeType
          ) {
            throw new Error(
              `${declaration.tagName ?? declaration.name}[form]: form-owner type must be canonical ${readType}`
            );
          }
          attribute.type = { ...attribute.type, text: writeType };
          attribute.fieldName = 'form';
          attribute.default ??= 'null';
        }
      }
    },
  };
}

export function accessorWriteTypesPlugin() {
  return {
    name: 'lr-accessor-write-types',
    packageLinkPhase({ customElementsManifest }) {
      const declarations = new Map();
      for (const module of customElementsManifest.modules ?? []) {
        for (const declaration of module.declarations ?? []) {
          if (declaration.tagName)
            declarations.set(declaration.tagName, declaration);
        }
      }

      for (const [tagName, contract] of ACCESSOR_WRITE_TYPE_CONTRACTS) {
        const declaration = declarations.get(tagName);
        if (!declaration)
          throw new Error(
            `${tagName}: write-type projection requires component declaration`
          );
        for (const [name, metadata] of Object.entries(contract)) {
          const member = declaration.members?.find(
            (candidate) =>
              candidate.kind === 'field' && candidate.name === name
          );
          const attribute =
            metadata.attribute === false
              ? undefined
              : declaration.attributes?.find(
                  (candidate) =>
                    candidate.name === (member?.attribute ?? name)
                );
          if (!member || (metadata.attribute !== false && !attribute)) {
            throw new Error(
              `${tagName}.${name}: write-type projection requires member${metadata.attribute === false ? '' : ' and attribute'} metadata`
            );
          }
          member.lyraReadType = { text: metadata.readType };
          for (const [surface, entry] of [
            ['member', member],
            ...(attribute ? [['attribute', attribute]] : []),
          ]) {
            const current = entry.type?.text;
            if (
              current !== metadata.readType &&
              current !== metadata.writeType
            ) {
              throw new Error(
                `${tagName}.${name}: ${surface} type must be canonical ${metadata.readType} before write projection`
              );
            }
            entry.type = { ...entry.type, text: metadata.writeType };
            // The wider setter vocabulary is the reviewed effective contract for this tag, not
            // an unchanged inherited entry. Keep it in the compact declaration (notably
            // lr-tag's additional `text` write token).
            delete entry.inheritedFrom;
          }
        }
      }
    },
  };
}

export function effectiveAttributeContractsPlugin(packageRootUrl = defaultPackageRootUrl) {
  return {
    name: 'lr-effective-attribute-contracts',
    // CEM derives an attribute and its linked field in separate passes. Named field constants
    // and inherited accessor overrides can consequently leave the attribute with an identifier
    // default or no type even when the effective field is precise. Resolve local and imported
    // source literal constants, then use the field as the authority for type/default metadata.
    packageLinkPhase({ customElementsManifest }) {
      const constantsByPath = new Map();
      const importsByPath = new Map();
      const constantsFor = (modulePath) => {
        const normalized = normalizeSourcePath(modulePath);
        if (constantsByPath.has(normalized))
          return constantsByPath.get(normalized);
        const constants = new Map();
        const filename = new URL(`./${normalized}`, packageRootUrl);
        if (normalized.startsWith('src/') && existsSync(filename)) {
          const source = readFileSync(filename, 'utf8');
          const imports = new Map();
          const namedImport =
            /(?:^|\n)\s*import\s*{([^}]+)}\s*from\s*['"](\.{1,2}\/[^'"]+\.js)['"]\s*;/g;
          for (const [, specifiers, sourcePath] of source.matchAll(namedImport)) {
            const target = normalizeSourcePath(join(dirname(normalized), sourcePath));
            for (const specifier of specifiers.split(',')) {
              const match = /^([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/.exec(
                specifier.trim()
              );
              if (match) imports.set(match[2] ?? match[1], { name: match[1], target });
            }
          }
          importsByPath.set(normalized, imports);
          const declaration =
            /(?:^|\n)\s*(?:export\s+)?const\s+([A-Za-z_$][A-Za-z0-9_$]*)[^=;\n]*=\s*([^;\n]+)\s*;/g;
          for (const match of source.matchAll(declaration)) {
            const value = match[2].trim();
            if (
              /^(?:'[^']*'|"[^"]*"|-?\d+(?:\.\d+)?|true|false|null|undefined|Infinity)$/.test(
                value
              )
            ) {
              constants.set(
                match[1],
                value.startsWith('"') ? `'${value.slice(1, -1)}'` : value
              );
            }
          }
        }
        constantsByPath.set(normalized, constants);
        return constants;
      };
      const resolveDefault = (value, modulePath) => {
        let current = value;
        const seen = new Set();
        while (
          typeof current === 'string' &&
          /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(current) &&
          !['true', 'false', 'null', 'undefined', 'Infinity'].includes(
            current
          )
        ) {
          if (seen.has(current)) return undefined;
          seen.add(current);
          const local = constantsFor(modulePath).get(current);
          const imported = importsByPath.get(normalizeSourcePath(modulePath))?.get(current);
          current = local ?? (imported && constantsFor(imported.target).get(imported.name));
          if (current === undefined) return undefined;
        }
        return current;
      };

      for (const module of customElementsManifest.modules ?? []) {
        for (const declaration of module.declarations ?? []) {
          if (!declaration.tagName) continue;
          for (const attribute of declaration.attributes ?? []) {
            const member =
              (declaration.members ?? []).find(
                (candidate) =>
                  candidate.kind === 'field' &&
                  candidate.name === (attribute.fieldName ?? attribute.name)
              ) ??
              (declaration.members ?? []).find(
                (candidate) =>
                  candidate.kind === 'field' &&
                  candidate.attribute === attribute.name
              );
            // A few compatibility-only attributes intentionally target private adapters. They
            // remain in the CEM, but have no public property contract to synchronize here.
            if (!member) continue;
            const ownerPath = member.inheritedFrom?.module ?? module.path;
            if (member.default !== undefined) {
              const resolved = resolveDefault(member.default, ownerPath);
              if (resolved === undefined) {
                throw new Error(
                  `${declaration.tagName}.${member.name}: unresolved public default ${member.default}`
                );
              }
              member.default = resolved;
              attribute.default = resolved;
              if (!member.type?.text && typeof resolved === 'string') {
                if (/^'[^']*'$/.test(resolved)) member.type = { text: 'string' };
                else if (/^-?\d+(?:\.\d+)?$/.test(resolved)) member.type = { text: 'number' };
                else if (resolved === 'true' || resolved === 'false') member.type = { text: 'boolean' };
              }
            } else if (attribute.default !== undefined) {
              const resolved = resolveDefault(attribute.default, ownerPath);
              if (resolved === undefined) {
                throw new Error(
                  `${declaration.tagName}[${attribute.name}]: unresolved public default ${attribute.default}`
                );
              }
              attribute.default = resolved;
            }
            if (member.type?.text)
              attribute.type = structuredClone(member.type);
            attribute.fieldName = member.name;
          }
        }
      }
    },
  };
}

export function eventRuntimeContractsPlugin() {
  return {
    name: 'lr-event-runtime-contracts',
    packageLinkPhase({ customElementsManifest }) {
      const contracts = sourceEventTypeContracts(customElementsManifest);
      const visitedExplicitTags = new Set();
      for (const [tagName, explicit] of EVENT_RUNTIME_CONTRACTS) {
        const contract = contracts.get(tagName) ?? {};
        for (const [name, type] of Object.entries(explicit)) {
          if (contract[name] !== undefined && contract[name] !== type) {
            throw new Error(
              `${tagName}#${name}: explicit event type ${type} conflicts with source EventMap ${contract[name]}`
            );
          }
          contract[name] = type;
        }
        contracts.set(tagName, contract);
      }
      for (const module of customElementsManifest.modules ?? []) {
        for (const declaration of module.declarations ?? []) {
          if (EVENT_RUNTIME_CONTRACTS.has(declaration.tagName)) {
            visitedExplicitTags.add(declaration.tagName);
          }
          const contract = contracts.get(declaration.tagName);
          if (!contract) continue;
          for (const [name, type] of Object.entries(contract)) {
            const event = declaration.events?.find(
              (candidate) => candidate.name === name
            );
            if (!event) {
              if (
                EVENT_RUNTIME_CONTRACTS.get(declaration.tagName)?.[name] !==
                undefined
              ) {
                throw new Error(
                  `${declaration.tagName}: event projection requires public event ${name}`
                );
              }
              // Shared/mixin EventMaps may intentionally document inherited events once on the
              // owner rather than materializing them on every consumer declaration.
              continue;
            }
            event.type = { text: type };
            // A subclass-authored event description can deliberately refine inherited runtime
            // behavior. The projection table is the review boundary that makes retaining that
            // event in the compact subclass declaration explicit.
            if (
              EVENT_RUNTIME_CONTRACTS.get(declaration.tagName)?.[name] !==
              undefined
            ) {
              delete event.inheritedFrom;
            }
          }
        }
      }
      for (const tagName of EVENT_RUNTIME_CONTRACTS.keys()) {
        if (!visitedExplicitTags.has(tagName)) {
          throw new Error(
            `${tagName}: event projection requires component declaration`
          );
        }
      }
    },
  };
}

export function renderedSubclassCssPartsPlugin() {
  return {
    name: 'lr-rendered-subclass-css-parts',
    packageLinkPhase({ customElementsManifest }) {
      // These subclasses override their parent's rendered part tokens. Keep the parent API and
      // other inherited categories intact while publishing each subclass's complete part list.
      const contracts = [
        {
          tag: 'lr-dropdown', className: 'LyraDropdown', parentTag: 'lr-popover', parentClass: 'LyraPopover',
          canonical: ['popup-popup', 'popup-arrow'], removed: ['popup__popup', 'popup__arrow'],
        },
        {
          tag: 'lr-dropdown-item', className: 'LyraDropdownItem', parentTag: 'lr-menu-item', parentClass: 'LyraMenuItem',
          canonical: ['spinner-base'], removed: ['spinner__base'],
        },
      ];
      const declarations = customElementsManifest.modules.flatMap((module) => module.declarations ?? []);
      const plans = contracts.map((contract) => {
        const targets = declarations.filter((entry) => entry.tagName === contract.tag);
        const parents = declarations.filter((entry) => entry.tagName === contract.parentTag);
        const target = targets[0];
        const parent = parents[0];
        const invalid = (reason) => new Error(`${contract.tag}: rendered CSS parts require ${reason}`);
        if (targets.length !== 1 || parents.length !== 1) throw invalid('exact target and parent declarations');
        if (target.name !== contract.className || parent.name !== contract.parentClass || target.superclass?.name !== contract.parentClass) {
          throw invalid(`the ${contract.parentClass} superclass`);
        }
        if (!Array.isArray(target.cssParts) || !Array.isArray(parent.cssParts)) {
          throw invalid('target and parent part arrays');
        }
        for (const name of [...contract.canonical, ...contract.removed]) {
          if (target.cssParts.filter((part) => part.name === name).length !== 1) {
            throw invalid(`exact target part ${name}`);
          }
        }
        for (const name of contract.removed) {
          if (parent.cssParts.filter((part) => part.name === name).length !== 1) {
            throw invalid(`the retained parent part ${name}`);
          }
        }
        return { target, parts: target.cssParts.filter((part) => !contract.removed.includes(part.name)) };
      });
      for (const { target, parts } of plans) {
        target.cssParts = parts;
        target.lyraCssPartsComplete = true;
      }
    },
  };
}

/**
 * The analyzer appends `| undefined` to the written type of every optional member, also to one that
 * ends in it already. Runs per module, before other plugins copy the types.
 */
export function repeatedUndefinedPlugin() {
  return {
    name: 'lr-repeated-undefined',
    moduleLinkPhase({ moduleDoc }) {
      for (const declaration of moduleDoc.declarations ?? []) {
        for (const { type } of [...(declaration.members ?? []), ...(declaration.attributes ?? [])]) {
          if (type?.text) type.text = type.text.replace(/(\|\s*undefined)(?:\s*\|\s*undefined)+$/, '$1');
        }
      }
    },
  };
}

export function nativeMemberVocabularyPlugin() {
  return {
    name: 'lr-native-member-vocabulary',
    // Fill missing native member descriptions after inheritance. Authored JSDoc wins.
    packageLinkPhase({ customElementsManifest }) {
      applyMemberVocabulary(customElementsManifest);
    },
  };
}

export function componentMaturityMetadataPlugin({ componentMetadata, packageVersion }) {
  return {
    name: 'lr-component-maturity-metadata',
    // Apply shared status and release history last so all generated references agree.
    packageLinkPhase({ customElementsManifest }) {
      applyComponentMetadataToManifest(
        componentMetadata,
        customElementsManifest,
        {
          packageVersion,
        }
      );
    },
  };
}
