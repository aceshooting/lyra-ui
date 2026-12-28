import { readFileSync } from 'node:fs';

import {
  DOCUMENT_ANCHOR_TARGET_CONTRACT,
  DOCUMENT_ANCHOR_TARGET_TAGS,
  INHERITED_PUBLIC_MEMBER_CONTRACTS,
  INTERNAL_ATTRIBUTE_CONTRACTS,
  documentAnchorTargetClassNames,
} from './manifest-contracts.mjs';
import { normalizeSourcePath } from './manifest-sort.mjs';

const defaultPackageRootUrl = new URL('../../', import.meta.url);

export function defineElementRegistrationPlugin() {
  return {
    name: 'lr-define-element-registration',
    // Associate defineElement calls with the registered class and its module.
    analyzePhase({ ts, node, moduleDoc }) {
      if (node.kind !== ts.SyntaxKind.CallExpression) return;
      if (node.expression.getText() !== 'defineElement') return;
      const lazyFunctionKinds = new Set([
        ts.SyntaxKind.FunctionDeclaration,
        ts.SyntaxKind.FunctionExpression,
        ts.SyntaxKind.ArrowFunction,
        ts.SyntaxKind.MethodDeclaration,
        ts.SyntaxKind.Constructor,
        ts.SyntaxKind.GetAccessor,
        ts.SyntaxKind.SetAccessor,
      ]);
      for (let parent = node.parent; parent; parent = parent.parent) {
        if (lazyFunctionKinds.has(parent.kind)) return;
        if (parent.kind === ts.SyntaxKind.SourceFile) break;
      }
      const [name, classReference] = node.arguments ?? [];
      if (!name?.text || !classReference) return;

      const tagName = `lr-${name.text}`;
      const className = classReference.getText();
      if (
        moduleDoc.exports.some(
          (entry) =>
            entry.kind === 'custom-element-definition' &&
            entry.name === tagName
        )
      ) {
        return;
      }
      moduleDoc.exports.push({
        kind: 'custom-element-definition',
        name: tagName,
        declaration: { name: className },
      });
    },
    packageLinkPhase({ customElementsManifest }) {
      const classes = new Map();
      for (const module of customElementsManifest.modules) {
        for (const declaration of module.declarations ?? []) {
          if (declaration.kind === 'class')
            classes.set(declaration.name, { declaration, module });
        }
      }

      for (const module of customElementsManifest.modules) {
        for (const entry of module.exports ?? []) {
          if (entry.kind !== 'custom-element-definition') continue;
          const linked = classes.get(entry.declaration?.name);
          if (!linked) continue;
          linked.declaration.tagName ??= entry.name;
          linked.declaration.customElement = true;
          entry.declaration.module = linked.module.path;
        }
      }
    },
  };
}

export function internalBaseClassCleanupPlugin() {
  return {
    name: 'lr-internal-base-class-is-not-a-custom-element',
    // The Lit heuristic marks the unregistered base as a custom element. After inheritance
    // has copied its members, clear only the flag so the shared emit() docs remain available.
    packageLinkPhase({ customElementsManifest }) {
      const mod = customElementsManifest.modules.find(
        (m) => m.path === 'src/internal/lyra-element.ts'
      );
      const decl = mod?.declarations?.find((d) => d.name === 'LyraElement');
      if (decl) delete decl.customElement;

      // `src/internal/text-viewer-target.ts` is analyzed only so `applyInheritancePlugin` copies the
      // mixin's public search/anchor members onto each adopting viewer; its own overloaded mixin
      // declarations are not public API, so drop the module once the members are copied.
      customElementsManifest.modules = (customElementsManifest.modules ?? []).filter(
        (m) => m.path !== 'src/internal/text-viewer-target.ts'
      );
    },
  };
}

export function formAssociatedMixinMembersPlugin() {
  const composedFormAssociatedBases = new Map();
  const declaredPropertyOptions = new Map();
  const omittedMembers = new Map();
  const classKey = (modulePath, className) =>
    `${normalizeSourcePath(modulePath)}#${className}`;
  const unwrap = (ts, expression) => {
    let current = expression;
    while (
      current &&
      (ts.isAsExpression(current) ||
        ts.isParenthesizedExpression(current) ||
        ts.isNonNullExpression(current) ||
        (ts.isSatisfiesExpression?.(current) ?? false))
    ) {
      current = current.expression;
    }
    return current;
  };
  const propertyNameText = (ts, name) => {
    if (
      ts.isIdentifier(name) ||
      ts.isStringLiteral(name) ||
      ts.isNoSubstitutionTemplateLiteral(name)
    ) {
      return name.text;
    }
    return undefined;
  };
  // `extends FormAssociated(Base, adapter, ['required'])`: members the mixin leaves out at runtime.
  const recordOmittedMembers = (ts, node, modulePath) => {
    const call = unwrap(ts, node.heritageClauses?.[0]?.types[0]?.expression);
    if (!call || !ts.isCallExpression(call) || !node.name) return;
    if (!ts.isIdentifier(call.expression) || call.expression.text !== 'FormAssociated') return;
    const omitted = call.arguments[2] && unwrap(ts, call.arguments[2]);
    if (!omitted) return;
    if (!ts.isArrayLiteralExpression(omitted) || !omitted.elements.every(ts.isStringLiteral)) {
      throw new Error(`${node.name.text}: name the members FormAssociated() omits as string literals`);
    }
    omittedMembers.set(
      classKey(modulePath, node.name.text),
      new Set(omitted.elements.map((element) => element.text))
    );
  };
  const extractPropertyOption = (ts, initializer) => {
    const objectLiteral = unwrap(ts, initializer);
    if (!objectLiteral || !ts.isObjectLiteralExpression(objectLiteral))
      return undefined;
    const option = {};
    for (const entry of objectLiteral.properties) {
      if (!ts.isPropertyAssignment(entry)) continue;
      const key = propertyNameText(ts, entry.name);
      const value = unwrap(ts, entry.initializer);
      if (!value) continue;
      if (key === 'reflect') {
        if (value.kind === ts.SyntaxKind.FalseKeyword) option.reflect = false;
        else if (value.kind === ts.SyntaxKind.TrueKeyword)
          option.reflect = true;
      } else if (key === 'attribute') {
        if (value.kind === ts.SyntaxKind.FalseKeyword)
          option.attribute = false;
        else if (
          ts.isStringLiteral(value) ||
          ts.isNoSubstitutionTemplateLiteral(value)
        ) {
          option.attribute = value.text;
        }
      }
    }
    return option;
  };
  const hasStaticModifier = (ts, member) =>
    (
      (ts.canHaveModifiers?.(member)
        ? ts.getModifiers(member)
        : member.modifiers) ?? []
    ).some((modifier) => modifier.kind === ts.SyntaxKind.StaticKeyword);
  const recordDeclaredOptions = (ts, node, modulePath) => {
    if (!node.name) return;
    const optionsByMember = new Map();
    const recordObject = (objectLiteral) => {
      if (!objectLiteral || !ts.isObjectLiteralExpression(objectLiteral))
        return;
      for (const property of objectLiteral.properties) {
        if (!ts.isPropertyAssignment(property)) continue;
        const memberName = propertyNameText(ts, property.name);
        if (!memberName) continue;
        const parsed = extractPropertyOption(ts, property.initializer);
        if (parsed) optionsByMember.set(memberName, parsed);
      }
    };
    for (const member of node.members ?? []) {
      if (
        hasStaticModifier(ts, member) &&
        propertyNameText(ts, member.name) === 'properties'
      ) {
        if (ts.isPropertyDeclaration(member) && member.initializer) {
          recordObject(unwrap(ts, member.initializer));
        } else if (ts.isGetAccessorDeclaration(member)) {
          const statements = member.body?.statements ?? [];
          if (
            statements.length === 1 &&
            ts.isReturnStatement(statements[0]) &&
            statements[0].expression
          ) {
            recordObject(unwrap(ts, statements[0].expression));
          }
        }
        continue;
      }
      if (
        !ts.isPropertyDeclaration(member) &&
        !ts.isGetAccessorDeclaration(member) &&
        !ts.isSetAccessorDeclaration(member)
      ) {
        continue;
      }
      const memberName = propertyNameText(ts, member.name);
      if (!memberName) continue;
      const decorators = ts.getDecorators?.(member) ?? member.decorators ?? [];
      for (const decorator of decorators) {
        const call = decorator.expression;
        if (
          !call ||
          !ts.isCallExpression(call) ||
          !ts.isIdentifier(call.expression) ||
          call.expression.text !== 'property'
        ) {
          continue;
        }
        const parsed = call.arguments?.[0]
          ? extractPropertyOption(ts, call.arguments[0])
          : {};
        if (parsed) optionsByMember.set(memberName, parsed);
      }
    }
    if (optionsByMember.size > 0) {
      declaredPropertyOptions.set(
        classKey(modulePath, node.name.text),
        optionsByMember
      );
    }
  };
  const resolveReference = (moduleDoc, context, name) => {
    const foundImport = context?.imports?.find((entry) => entry.name === name);
    if (foundImport) {
      if (foundImport.isBareModuleSpecifier) {
        return { name, package: foundImport.importPath };
      }
      return {
        name,
        module: new URL(foundImport.importPath, `file:///${moduleDoc.path}`).pathname,
      };
    }
    return name === 'HTMLElement'
      ? { name }
      : { name, module: moduleDoc.path };
  };
  return {
    name: 'lr-form-associated-mixin-members',
    // `FormAssociated<T>` (`src/internal/form-associated.ts`) is a mixin *function* whose
    // public accessors and validity methods are hand-written, not declarative class fields. The
    // analyzer only flattens members from a statically-resolvable superclass declaration, so
    // `class X extends FormAssociated(Base)` otherwise loses that inherited public contract.
    // The built-in mixin detector still records `{ name: 'FormAssociated' }` on
    // `declaration.mixins`, so project the mixin interface into the manifest here. Classes that
    // bind `const XBase = FormAssociated(Base, ...) as ...` before `class X extends XBase` are
    // unwrapped in `analyzePhase` and linked in `moduleLinkPhase` (before CEM's built-in
    // inheritance pass) so `declaration.superclass` and `declaration.mixins` match direct
    // `extends FormAssociated(Base)` syntax and inherit base class members such as `LyraElement.strings`.
    // This is CEM metadata only: subclasses do not need fake fields that would shadow the real accessors.
    analyzePhase({ ts, node, moduleDoc, context }) {
      if (ts.isClassDeclaration(node)) {
        if (moduleDoc?.path) {
          recordDeclaredOptions(ts, node, moduleDoc.path);
          recordOmittedMembers(ts, node, moduleDoc.path);
        }
        return;
      }
      if (!ts.isVariableStatement(node) || !moduleDoc?.path) return;
      for (const declaration of node.declarationList.declarations) {
        if (!ts.isIdentifier(declaration.name) || !declaration.initializer) continue;
        let current = unwrap(ts, declaration.initializer);
        if (!current || !ts.isCallExpression(current)) continue;
        const mixins = [];
        let lastCall = null;
        while (current && ts.isCallExpression(current)) {
          if (!ts.isIdentifier(current.expression)) {
            mixins.length = 0;
            break;
          }
          mixins.push(resolveReference(moduleDoc, context, current.expression.text));
          lastCall = current;
          current = unwrap(ts, current.arguments?.[0]);
        }
        if (
          !lastCall ||
          !mixins.some(
            (mixin) =>
              mixin.name === 'FormAssociated' ||
              mixin.name === 'CheckedFormAssociated'
          )
        ) {
          continue;
        }
        const superclass =
          current && ts.isIdentifier(current)
            ? resolveReference(moduleDoc, context, current.text)
            : undefined;
        composedFormAssociatedBases.set(
          classKey(moduleDoc.path, declaration.name.text),
          { mixins, superclass }
        );
      }
    },
    moduleLinkPhase({ moduleDoc }) {
      if (!moduleDoc?.path) return;
      for (const declaration of moduleDoc.declarations ?? []) {
        if (declaration.kind !== 'class' || !declaration.superclass?.name) continue;
        const composedBase = composedFormAssociatedBases.get(
          classKey(moduleDoc.path, declaration.superclass.name)
        );
        if (!composedBase) continue;
        declaration.mixins ??= [];
        for (const mixin of composedBase.mixins) {
          if (!declaration.mixins.some((existing) => existing.name === mixin.name)) {
            declaration.mixins.push({ ...mixin });
          }
        }
        if (composedBase.superclass) {
          declaration.superclass = { ...composedBase.superclass };
        }
      }
    },
    packageLinkPhase({ customElementsManifest }) {
      const MIXIN_FIELDS = {
        customError: {
          type: 'string | null',
          attribute: 'custom-error',
          reflects: true,
          default: 'null',
          description:
            'Consumer-supplied validation message reflected through `custom-error`.',
        },
        defaultValue: {
          type: 'string',
          attribute: 'value',
          reflects: true,
          default: "''",
        },
        disabled: {
          type: 'boolean',
          attribute: 'disabled',
          reflects: true,
          default: 'false',
        },
        effectiveDisabled: {
          type: 'boolean',
          readonly: true,
          description:
            'Whether the control is disabled explicitly, by an ancestor fieldset, or by an owning group.',
        },
        // The public accessor intentionally has a split native-like contract: reads return the
        // resolved owner element, while writes accept an element or id string and reflect the
        // `form` content attribute. CEM's effective member type is the write vocabulary;
        // `lyraReadType` preserves the narrower getter for framework declaration generation.
        form: {
          type: 'HTMLFormElement | string | null',
          readType: 'HTMLFormElement | null',
          attribute: 'form',
          reflects: true,
          default: 'null',
        },
        labels: { type: 'NodeList', readonly: true },
        name: {
          type: 'string',
          attribute: 'name',
          reflects: true,
          default: "''",
        },
        required: {
          type: 'boolean',
          attribute: 'required',
          reflects: true,
          default: 'false',
        },
        validationMessage: { type: 'string', readonly: true },
        validity: { type: 'ValidityState', readonly: true },
        value: {
          type: 'string',
          description: 'Current value submitted with the owning form.',
        },
        willValidate: { type: 'boolean', readonly: true },
      };
      const MIXIN_METHODS = {
        checkValidity: {
          returnType: 'boolean',
          description:
            'Runs constraint validation and returns whether the control is valid.',
        },
        getForm: {
          returnType: 'HTMLFormElement | null',
          description:
            'Returns the browser-resolved form owner, including an external owner selected by `form`.',
        },
        reportValidity: {
          returnType: 'boolean',
          description:
            'Runs interactive constraint validation and reports an invalid result.',
        },
        resetValidity: {
          returnType: 'void',
          description:
            'Clears consumer-supplied validity and restores the current intrinsic constraints.',
        },
        setCustomValidity: {
          returnType: 'void',
          parameters: [{ name: 'message', type: { text: 'string' } }],
          description:
            'Sets or clears a consumer-supplied validation message without discarding intrinsic validity.',
        },
        formStateRestoreCallback: {
          returnType: 'void',
          parameters: [
            {
              name: 'state',
              type: { text: 'string | File | FormData | null' },
            },
            { name: 'reason', type: { text: "'autocomplete' | 'restore'" } },
          ],
          description:
            'Restores browser session-history or autocomplete state without emitting a user event.',
        },
      };

      // The checked family (`CheckedFormAssociated`) overrides the string-value surface: `value` is
      // the content attribute with a default of `'on'`, and `defaultValue` is its native alias.
      const CHECKED_MIXIN_FIELDS = {
        checked: {
          type: 'boolean',
          default: 'false',
          description:
            'Live checked state. The control submits its `value` with the owning form only while checked.',
        },
        defaultChecked: {
          type: 'boolean',
          attribute: 'checked',
          reflects: true,
          default: 'false',
          description:
            'Reflected current reset default; changing it never overwrites dirty live `checked` state.',
        },
        defaultValue: {
          type: 'string',
          default: "'on'",
          description: 'Native alias of `value`, the value submitted while checked.',
        },
        value: {
          type: 'string',
          attribute: 'value',
          reflects: true,
          default: "'on'",
          description:
            'Value submitted with the owning form while the control is checked.',
        },
      };
      const CHECKED_MIXIN_METHODS = {
        formResetCallback: {
          returnType: 'void',
          description:
            'Restores the reset default `checked` state and clears the interaction flag.',
        },
      };

      const declarationEntries = (
        customElementsManifest.modules ?? []
      ).flatMap((module) =>
        (module.declarations ?? []).map((declaration) => ({
          declaration,
          module,
        }))
      );
      const declarationByName = new Map(
        declarationEntries.map((entry) => [entry.declaration.name, entry])
      );
      // CEM's built-in inheritance projection runs before this project plugin. Carry the
      // synthesized mixin contract through subclasses here as well, otherwise a class such as
      // LyraNativeTimeInput inherits LyraInput at runtime but loses the form surface in CEM.
      const formAssociated = new Map();
      // `CheckedFormAssociated` wraps `FormAssociated` and adds the checked state and the
      // attribute-backed `value` (default `'on'`).
      const checkedFamily = new Set();
      for (const { declaration, module } of declarationEntries) {
        const composedBase = composedFormAssociatedBases.get(
          classKey(module.path, declaration.superclass?.name)
        );
        if (composedBase) {
          declaration.mixins ??= [];
          for (const mixin of composedBase.mixins) {
            if (!declaration.mixins.some((existing) => existing.name === mixin.name)) {
              declaration.mixins.push({ ...mixin });
            }
          }
          if (composedBase.superclass) {
            declaration.superclass = { ...composedBase.superclass };
          }
        }
        const mixins = declaration.mixins ?? [];
        if (mixins.some((mixin) => mixin.name === 'CheckedFormAssociated')) {
          checkedFamily.add(declaration);
        }
        if (
          mixins.some(
            (mixin) =>
              mixin.name === 'FormAssociated' ||
              mixin.name === 'CheckedFormAssociated'
          )
        ) {
          formAssociated.set(declaration, true);
        }
      }
      let discoveredSubclass = true;
      while (discoveredSubclass) {
        discoveredSubclass = false;
        for (const { declaration } of declarationEntries) {
          if (formAssociated.has(declaration)) continue;
          const parentEntry = declarationByName.get(
            declaration.superclass?.name
          );
          if (!parentEntry || !formAssociated.has(parentEntry.declaration))
            continue;
          // Membership is all that matters below (the back-filled members/attributes are never
          // tagged `inheritedFrom` -- see the comment before the projection loop), so the value
          // only needs to mark this declaration as discovered, not record where from.
          formAssociated.set(declaration, true);
          if (checkedFamily.has(parentEntry.declaration)) checkedFamily.add(declaration);
          discoveredSubclass = true;
        }
      }

      const resolveDeclaredPropertyOption = (declaration, module, memberName) => {
        let current = { declaration, module };
        const visited = new Set();
        while (current && !visited.has(current.declaration)) {
          visited.add(current.declaration);
          const own = declaredPropertyOptions
            .get(classKey(current.module.path, current.declaration.name))
            ?.get(memberName);
          if (own) return own;
          current = declarationByName.get(current.declaration.superclass?.name);
        }
        return undefined;
      };

      for (const { declaration, module } of declarationEntries) {
        // The analyzer copies `reflects` from the superclass over a redeclaration with `reflect: false`.
        for (const member of declaration.members ?? []) {
          if (member.reflects && resolveDeclaredPropertyOption(declaration, module, member.name)?.reflect === false) {
            delete member.reflects;
          }
        }
        if (!formAssociated.has(declaration)) continue;
        // `scripts/manifest-compact.mjs`'s `compactManifest()` runs as a separate pass AFTER
        // every `packageLinkPhase` here (see `scripts/generate-manifest.mjs`), and it prunes any
        // member/attribute carrying `inheritedFrom` that is identical (per its
        // `hasSubclassAnnotationOverride`) to the entry it resolves on the named superclass.
        // Two different things land an `inheritedFrom` on these fields for a chain-walked
        // subclass such as `LyraNumberInput`/`LyraNativeTimeInput` (both extend `LyraInput`,
        // which is the direct `FormAssociated` mixin owner):
        //   1. `value` is a REAL accessor CEM finds on `LyraInput` itself (it overrides the
        //      mixin-provided contract with its own JSDoc), so CEM's own built-in inheritance
        //      flattening already copies it onto the subclass's `members`, `inheritedFrom` and
        //      all, before this plugin ever runs -- the `member.find(...)` below finds that
        //      pre-existing entry rather than creating a new one.
        //   2. `name`/`required`/`disabled` (and the rest of MIXIN_FIELDS/MIXIN_METHODS) have no
        //      real TS declaration anywhere for CEM to find; they exist only because the block
        //      below creates them. Tagging that synthesized entry with the chain-walk's resolved
        //      superclass name looked like reasonable provenance, but since a chain-walked
        //      subclass and its superclass always receive byte-identical MIXIN_FIELDS/
        //      MIXIN_METHODS metadata, `compactManifest` cannot tell that copy apart from
        //      genuinely-redundant inherited data.
        // Either way the member/attribute/method ends up erased by compaction. This plugin's
        // whole purpose is to publish these as real, present-on-every-consumer manifest entries
        // (mirroring how they already read on the direct mixin owner, which never has
        // `inheritedFrom` on them at all), so unconditionally strip `inheritedFrom` from each one
        // below -- whether CEM found it first or this loop just created it -- instead of relying
        // on it being absent.
        declaration.members ??= [];
        declaration.attributes ??= [];
        declaration.cssParts ??= [];

        const fields = checkedFamily.has(declaration)
          ? { ...MIXIN_FIELDS, ...CHECKED_MIXIN_FIELDS }
          : MIXIN_FIELDS;
        const methods = checkedFamily.has(declaration)
          ? { ...MIXIN_METHODS, ...CHECKED_MIXIN_METHODS }
          : MIXIN_METHODS;
        const omitted = omittedMembers.get(classKey(module.path, declaration.name));
        for (const [name, metadata] of Object.entries(fields)) {
          if (omitted?.has(name)) continue;
          const declaredOption = resolveDeclaredPropertyOption(
            declaration,
            module,
            name
          );
          let member = declaration.members.find(
            (candidate) =>
              candidate.kind === 'field' && candidate.name === name
          );
          if (!member) {
            member = {
              kind: 'field',
              name,
              privacy: 'public',
            };
            declaration.members.push(member);
          }
          delete member.inheritedFrom;
          if (metadata.readType) {
            const current = member.type?.text;
            if (
              current !== undefined &&
              current !== metadata.readType &&
              current !== metadata.type
            ) {
              throw new Error(
                `${declaration.name}.${name}: mixin accessor type must be canonical ${metadata.readType}`
              );
            }
            member.type = { ...member.type, text: metadata.type };
            member.lyraReadType = { text: metadata.readType };
          } else {
            member.type ??= { text: metadata.type };
          }
          if (metadata.description)
            member.description ??= metadata.description;
          const suppressesAttribute = declaredOption?.attribute === false;
          if (
            metadata.attribute &&
            !suppressesAttribute &&
            member.attribute === undefined
          ) {
            member.attribute = metadata.attribute;
          }
          // Lit's static-properties plugin leaves `member.reflects` undefined for non-reflecting
          // declarations (both explicit `reflect: false` and omitted `reflect`). Do not overwrite
          // that with the mixin's reflected default when a subclass explicitly suppresses
          // reflection, disables attribute binding, or rebinds the property to a different
          // attribute name without opting into `reflect: true`.
          const suppressesReflection =
            declaredOption?.reflect === false ||
            suppressesAttribute ||
            (member.attribute !== undefined &&
              metadata.attribute !== undefined &&
              member.attribute !== metadata.attribute);
          if (
            metadata.reflects &&
            member.reflects === undefined &&
            !suppressesReflection
          ) {
            member.reflects = true;
          }
          if (metadata.readonly && member.readonly === undefined)
            member.readonly = true;
          // A control with another value type starts from its own default, which its contract names.
          const mixinDefault =
            metadata.default?.startsWith("'") &&
            !member.type.text.split('|').some((type) => type.trim() === 'string')
              ? undefined
              : metadata.default;
          if (
            mixinDefault !== undefined &&
            member.default === undefined
          ) {
            member.default = mixinDefault;
          }

          const attributeName = suppressesAttribute
            ? undefined
            : member.attribute ?? metadata.attribute;
          if (metadata.attribute && attributeName) {
            let attribute = declaration.attributes.find(
              (candidate) => candidate.name === attributeName
            );
            if (!attribute) {
              attribute = {
                name: attributeName,
                type: { text: metadata.type },
                fieldName: name,
              };
              declaration.attributes.push(attribute);
            }
            delete attribute.inheritedFrom;
            if (metadata.readType) {
              attribute.type = { ...attribute.type, text: metadata.type };
            } else {
              attribute.type ??= { text: metadata.type };
            }
            if (metadata.description)
              attribute.description ??= metadata.description;
            attribute.fieldName ??= name;
            if (
              mixinDefault !== undefined &&
              attribute.default === undefined
            ) {
              attribute.default = mixinDefault;
            }
          }
        }

        for (const [name, metadata] of Object.entries(methods)) {
          let member = declaration.members.find(
            (candidate) =>
              candidate.kind === 'method' && candidate.name === name
          );
          if (!member) {
            member = {
              kind: 'method',
              name,
            };
            declaration.members.push(member);
          }
          delete member.inheritedFrom;
          member.return ??= { type: { text: metadata.returnType } };
          if (metadata.parameters && member.parameters === undefined) {
            member.parameters = metadata.parameters;
          }
          if (metadata.description)
            member.description ??= metadata.description;
        }
      }
    },
  };
}

export function effectiveMixinAndWrapperSurfacesPlugin(packageRootUrl = defaultPackageRootUrl) {
  return {
    name: 'lr-effective-mixin-and-wrapper-surfaces',
    // The analyzer records these mixin/superclass relationships but cannot materialize their
    // effective public API in the compact raw CEM. Project the runtime surface as own effective
    // entries so editor/framework/composition consumers do not need source-path exceptions.
    packageLinkPhase({ customElementsManifest }) {
      const declarations = new Map();
      for (const module of customElementsManifest.modules ?? []) {
        for (const declaration of module.declarations ?? []) {
          if (declaration.tagName)
            declarations.set(declaration.tagName, { declaration, module });
        }
      }

      const moduleSources = new Map(
        (customElementsManifest.modules ?? []).map((module) => {
          const sourcePath = normalizeSourcePath(module.path);
          return [
            module,
            readFileSync(new URL(`./${sourcePath}`, packageRootUrl), 'utf8'),
          ];
        })
      );
      const anchorTargetClasses = documentAnchorTargetClassNames(
        moduleSources.values()
      );
      const expectedAnchorTags = new Set(DOCUMENT_ANCHOR_TARGET_TAGS);
      const discoveredAnchorTags = new Set(
        [...declarations]
          .filter(([, { declaration }]) =>
            anchorTargetClasses.has(declaration.name)
          )
          .map(([tagName]) => tagName)
      );
      const unexpected = [...discoveredAnchorTags].filter(
        (tagName) => !expectedAnchorTags.has(tagName)
      );
      const missing = [...expectedAnchorTags].filter(
        (tagName) => !discoveredAnchorTags.has(tagName)
      );
      if (unexpected.length || missing.length) {
        throw new Error(
          'DocumentAnchorTarget adopter inventory drifted' +
            `${missing.length ? `; missing ${missing.join(', ')}` : ''}` +
            `${
              unexpected.length ? `; unexpected ${unexpected.join(', ')}` : ''
            }`
        );
      }

      for (const tagName of DOCUMENT_ANCHOR_TARGET_TAGS) {
        const declaration = declarations.get(tagName)?.declaration;
        if (!declaration)
          throw new Error(
            `${tagName}: DocumentAnchorTarget projection requires declaration`
          );
        declaration.members ??= [];
        declaration.attributes ??= [];

        for (const [name, metadata] of Object.entries(
          DOCUMENT_ANCHOR_TARGET_CONTRACT.fields
        )) {
          let member = declaration.members.find(
            (candidate) =>
              candidate.kind === 'field' && candidate.name === name
          );
          if (!member) {
            member = { kind: 'field', name, privacy: 'public' };
            declaration.members.push(member);
          }
          member.type ??= { text: metadata.type };
          member.default ??= metadata.default;
          member.description ??= metadata.description;
          if (metadata.attribute) member.attribute ??= metadata.attribute;
          if (metadata.readonly) member.readonly ??= true;
          delete member.inheritedFrom;

          if (!metadata.attribute) continue;
          let attribute = declaration.attributes.find(
            (candidate) => candidate.name === metadata.attribute
          );
          if (!attribute) {
            attribute = { name: metadata.attribute, fieldName: name };
            declaration.attributes.push(attribute);
          }
          attribute.fieldName = name;
          attribute.type ??= structuredClone(member.type);
          attribute.default ??= member.default;
          attribute.description ??= member.description;
          delete attribute.inheritedFrom;
        }

        for (const [name, metadata] of Object.entries(
          DOCUMENT_ANCHOR_TARGET_CONTRACT.methods
        )) {
          let method = declaration.members.find(
            (candidate) =>
              candidate.kind === 'method' && candidate.name === name
          );
          if (!method) {
            method = { kind: 'method', name };
            declaration.members.push(method);
          }
          method.parameters ??= structuredClone(metadata.parameters);
          method.return ??= { type: { text: metadata.returnType } };
          method.description ??= metadata.description;
          delete method.inheritedFrom;
        }

        for (const metadata of DOCUMENT_ANCHOR_TARGET_CONTRACT.cssParts) {
          const part = declaration.cssParts.find(
            (candidate) => candidate.name === metadata.name
          );
          if (part) part.description ??= metadata.description;
          else declaration.cssParts.push(structuredClone(metadata));
        }
      }

      const radio = declarations.get('lr-radio')?.declaration;
      const radioButton = declarations.get('lr-radio-button')?.declaration;
      if (!radio || !radioButton) {
        throw new Error(
          'lr-radio-button effective wrapper projection requires lr-radio and lr-radio-button'
        );
      }
      for (const collection of ['members', 'attributes', 'events']) {
        radioButton[collection] ??= [];
        const identity = (entry) =>
          collection === 'members'
            ? `${entry.kind}:${entry.name}`
            : entry.name;
        const existing = new Map(
          radioButton[collection].map((entry) => [identity(entry), entry])
        );
        for (const sourceEntry of radio[collection] ?? []) {
          const key = identity(sourceEntry);
          const targetEntry = existing.get(key);
          const effective = {
            ...structuredClone(sourceEntry),
            ...(targetEntry ?? {}),
          };
          delete effective.inheritedFrom;
          if (targetEntry) {
            Object.assign(targetEntry, effective);
            delete targetEntry.inheritedFrom;
          } else radioButton[collection].push(effective);
        }
      }
    },
  };
}

export function internalImplementationAttributesPlugin() {
  return {
    name: 'lr-internal-implementation-attributes',
    packageLinkPhase({ customElementsManifest }) {
      const declarations = new Map();
      for (const module of customElementsManifest.modules ?? []) {
        for (const declaration of module.declarations ?? []) {
          if (declaration.tagName)
            declarations.set(declaration.tagName, declaration);
        }
      }

      for (const [tagName, contract] of INTERNAL_ATTRIBUTE_CONTRACTS) {
        const declaration = declarations.get(tagName);
        if (!declaration) {
          throw new Error(
            `${tagName}: internal-attribute projection requires component declaration`
          );
        }
        for (const [attributeName, metadata] of Object.entries(contract)) {
          const member = declaration.members?.find(
            (candidate) =>
              candidate.kind === 'field' &&
              candidate.name === metadata.fieldName
          );
          if (
            !member ||
            !['private', 'protected'].includes(member.privacy) ||
            member.attribute !== attributeName
          ) {
            throw new Error(
              `${tagName}[${attributeName}]: internal-attribute projection requires private field ${metadata.fieldName}`
            );
          }
        }
        declaration.attributes = (declaration.attributes ?? []).filter(
          (attribute) => !Object.hasOwn(contract, attribute.name)
        );
        if (declaration.attributes.length === 0)
          delete declaration.attributes;
      }
    },
  };
}

export function defaultValueAttributeAliasPlugin() {
  return {
    name: 'lr-default-value-attribute-alias',
    // Lit needs a reactive accessor to accept the mapped `default-value` spelling, but the
    // supported JavaScript property is the native-like `defaultValue`. Keep the content
    // attribute public while classifying the implementation adapter as internal API and map
    // framework/editor consumers to the canonical property. The controls using this adapter do
    // not all share a value type, so project type/default from that canonical property rather
    // than inventing string metadata here.
    packageLinkPhase({ customElementsManifest }) {
      const declarationsByName = new Map();
      for (const module of customElementsManifest.modules ?? []) {
        for (const declaration of module.declarations ?? []) {
          if (declaration.kind === 'class')
            declarationsByName.set(declaration.name, declaration);
        }
      }

      const canonicalContract = (declaration, member) => {
        let type = member.type;
        let defaultValue = member.default;
        let current = member;
        const seen = new Set([declaration.name]);
        while (
          (!type || defaultValue === undefined) &&
          current?.inheritedFrom?.name
        ) {
          const ownerName = current.inheritedFrom.name;
          if (seen.has(ownerName)) break;
          seen.add(ownerName);
          const owner = declarationsByName.get(ownerName);
          current = owner?.members?.find(
            (candidate) =>
              candidate.kind === 'field' && candidate.name === 'defaultValue'
          );
          if (!current) break;
          type ??= current.type;
          defaultValue ??= current.default;
        }
        return { type, defaultValue };
      };

      for (const module of customElementsManifest.modules ?? []) {
        for (const declaration of module.declarations ?? []) {
          const adapter = declaration.members?.find(
            (candidate) =>
              candidate.kind === 'field' &&
              candidate.name === 'defaultValueAlias' &&
              candidate.attribute === 'default-value'
          );
          const attribute = declaration.attributes?.find(
            (candidate) => candidate.name === 'default-value'
          );
          if (!adapter || !attribute) continue;
          const canonical = declaration.members.find(
            (candidate) =>
              candidate.kind === 'field' && candidate.name === 'defaultValue'
          );
          if (!canonical) {
            throw new Error(
              `${
                declaration.tagName ?? declaration.name
              }: default-value adapter requires the supported defaultValue property`
            );
          }
          const { type, defaultValue } = canonicalContract(
            declaration,
            canonical
          );
          if (!type || defaultValue === undefined) {
            throw new Error(
              `${
                declaration.tagName ?? declaration.name
              }: default-value adapter requires defaultValue type and default metadata`
            );
          }

          adapter.privacy = 'private';
          attribute.fieldName = 'defaultValue';
          attribute.type = structuredClone(type);
          attribute.default = defaultValue;
          attribute.description =
            'Compatibility attribute alias for the supported `defaultValue` reset value.';
        }
      }
    },
  };
}

export function lockedChartTypeDefaultsPlugin() {
  return {
    name: 'lr-locked-chart-type-defaults',
    // CEM inherits the base default and misses the prototype accessor. Only histogram
    // fixes its type to a literal. The other typed charts still accept writes.
    packageLinkPhase({ customElementsManifest }) {
      const DEFAULT_TYPES = new Map([
        ['lr-bar-chart', 'bar'],
        ['lr-bubble-chart', 'bubble'],
        ['lr-doughnut-chart', 'doughnut'],
        ['lr-histogram', 'bar'],
        ['lr-line-chart', 'line'],
        ['lr-pie-chart', 'pie'],
        ['lr-polar-area-chart', 'polarArea'],
        ['lr-radar-chart', 'radar'],
        ['lr-scatter-chart', 'scatter'],
      ]);
      const LITERAL_TYPES = new Set(['lr-histogram']);

      for (const module of customElementsManifest.modules ?? []) {
        for (const declaration of module.declarations ?? []) {
          const defaultType = DEFAULT_TYPES.get(declaration.tagName);
          if (!defaultType) continue;
          const member = declaration.members?.find(
            (candidate) =>
              candidate.kind === 'field' && candidate.name === 'type'
          );
          const attribute = declaration.attributes?.find(
            (candidate) => candidate.name === 'type'
          );
          if (!member || !attribute) {
            throw new Error(
              `${declaration.tagName}: chart type projection requires inherited type member and attribute metadata`
            );
          }
          const literalType = `'${defaultType}'`;
          if (LITERAL_TYPES.has(declaration.tagName)) {
            member.type = { text: literalType };
            attribute.type = { text: literalType };
          }
          member.default = literalType;
          // CEM labels syntax-level subclass overrides as inherited. This projection records the
          // subclass's effective default, so retain it during compacting instead of falling back
          // to LyraChart's default.
          delete member.inheritedFrom;
          attribute.default = literalType;
          delete attribute.inheritedFrom;
        }
      }
    },
  };
}

export function histogramDerivedMembersPlugin() {
  return {
    name: 'lr-histogram-derived-members',
    // `labels` and `datasets` are derived from `values`/`bins` on <lr-histogram>: writes are
    // accepted and silently ignored. Because `LyraChart` declares both as plain decorator-managed
    // class fields, TypeScript forbids re-declaring them as accessors in subclass syntax (TS2611),
    // so histogram.class.ts installs the accessor pair on the prototype with
    // `Object.defineProperty` after the class body. CEM's inheritance resolution cannot observe
    // that, so both members were dropped from the published declaration entirely.
    //
    // The consequence is the quiet kind: `histogramEl.labels = [...]` type-checks against the
    // inherited writable signature, compiles everywhere, and no-ops at runtime with nothing --
    // not the .d.ts, not the manifest, not the generated framework declarations -- saying so.
    // Project the real read-only/derived contract so every generated surface reports it.
    packageLinkPhase({ customElementsManifest }) {
      const DERIVED = new Map([
        ['labels', 'readonly string[]'],
        ['datasets', 'readonly LyraChartSeries[]'],
      ]);
      const NOTE =
        'Derived from `values`/`bins` on `<lr-histogram>`; assignment is accepted and silently ignored.';

      let projected = 0;
      for (const module of customElementsManifest.modules ?? []) {
        for (const declaration of module.declarations ?? []) {
          if (declaration.tagName !== 'lr-histogram') continue;
          declaration.members ??= [];
          for (const [name, type] of DERIVED) {
            const existing = declaration.members.find(
              (candidate) => candidate.kind === 'field' && candidate.name === name
            );
            const member = existing ?? { kind: 'field', name, privacy: 'public' };
            member.readonly = true;
            member.type = { text: type };
            member.description = member.description ? `${member.description} ${NOTE}` : NOTE;
            // A projected subclass contract, not an inherited copy -- keep it through compaction.
            delete member.inheritedFrom;
            if (!existing) declaration.members.push(member);
            projected += 1;
          }
        }
      }

      if (projected !== DERIVED.size) {
        throw new Error(
          `lr-histogram derived-member projection expected ${DERIVED.size} members, projected ${projected}. ` +
            'Either the tag stopped being generated or histogram.class.ts no longer derives labels/datasets.'
        );
      }
    },
  };
}

export function inheritedPublicMemberContractsPlugin() {
  return {
    name: 'lr-inherited-public-member-contracts',
    packageLinkPhase({ customElementsManifest }) {
      const declarations = new Map();
      const classes = new Map();
      for (const module of customElementsManifest.modules ?? []) {
        for (const declaration of module.declarations ?? []) {
          if (declaration.kind === 'class' && declaration.name)
            classes.set(declaration.name, { declaration, module });
          if (declaration.tagName)
            declarations.set(declaration.tagName, { declaration, module });
        }
      }

      for (const [targetTag, contract] of INHERITED_PUBLIC_MEMBER_CONTRACTS) {
        const target = declarations.get(targetTag);
        const source = contract.sourceClass
          ? classes.get(contract.sourceClass)
          : declarations.get(contract.sourceTag);
        const sourceName = contract.sourceClass ?? contract.sourceTag;
        if (!target)
          throw new Error(
            `${targetTag}: inherited-member projection requires target declaration`
          );
        if (!source) {
          throw new Error(
            `${targetTag}: inherited-member projection requires source ${sourceName}`
          );
        }
        target.declaration.members ??= [];
        for (const name of contract.members ?? []) {
          const sourceMember = source.declaration.members?.find(
            (member) => member.name === name
          );
          if (!sourceMember) {
            throw new Error(
              `${targetTag}: inherited-member projection requires ${sourceName}.${name}`
            );
          }
          const projected = {
            ...structuredClone(sourceMember),
            inheritedFrom: {
              name: source.declaration.name,
              module: source.module.path,
            },
          };
          const projectedType = contract.memberTypes?.[name];
          if (projectedType) {
            projected.type = { ...projected.type, text: projectedType };
            delete projected.inheritedFrom;
          }
          const existingMember = target.declaration.members.find(
            (member) => member.name === name
          );
          // The target's own text wins, because it describes the narrower property.
          const ownDescription = projectedType && existingMember?.description;
          if (existingMember) {
            Object.assign(existingMember, projected, ownDescription ? { description: ownDescription } : {});
            if (!projected.inheritedFrom) delete existingMember.inheritedFrom;
          } else target.declaration.members.push(projected);

          if (!projected.attribute) continue;
          target.declaration.attributes ??= [];
          const sourceAttribute = source.declaration.attributes?.find(
            (attribute) => attribute.name === projected.attribute
          );
          if (!sourceAttribute) continue;
          const projectedAttribute = structuredClone(sourceAttribute);
          if (projectedType) {
            projectedAttribute.type = {
              ...projectedAttribute.type,
              text: projectedType,
            };
            delete projectedAttribute.inheritedFrom;
          } else {
            projectedAttribute.inheritedFrom = {
              name: source.declaration.name,
              module: source.module.path,
            };
          }
          const existingAttribute = target.declaration.attributes.find(
            (attribute) => attribute.name === projected.attribute
          );
          if (existingAttribute) {
            Object.assign(existingAttribute, projectedAttribute, ownDescription ? { description: ownDescription } : {});
            if (!projectedAttribute.inheritedFrom)
              delete existingAttribute.inheritedFrom;
          } else target.declaration.attributes.push(projectedAttribute);
        }

        if (contract.events?.length) target.declaration.events ??= [];
        for (const name of contract.events ?? []) {
          const sourceEvent = source.declaration.events?.find(
            (event) => event.name === name
          );
          if (!sourceEvent) {
            throw new Error(
              `${targetTag}: inherited-member projection requires ${sourceName}#${name}`
            );
          }
          const projectedEvent = structuredClone(sourceEvent);
          // This is the deprecated tag alias's own effective manifest contract. Retaining an
          // inheritance marker would make compactManifest remove the event even though the
          // alias dispatches it through the same inherited runtime path.
          delete projectedEvent.inheritedFrom;
          const existingEvent = target.declaration.events.find(
            (event) => event.name === name
          );
          if (existingEvent) {
            Object.assign(existingEvent, projectedEvent);
            delete existingEvent.inheritedFrom;
          } else target.declaration.events.push(projectedEvent);
        }
      }
    },
  };
}
