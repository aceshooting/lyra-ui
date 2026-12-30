#!/usr/bin/env bash
# Regenerates API references, npm-bundled skills and deterministic standalone skill archives.
# Standalone references are self-contained, omit llms-full.txt and retain only the current-major
# changelog. The npm bundle links to the package's own llms/ to avoid duplicating the API catalog.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SKILL_DIR="${ROOT_DIR}/plugins/lyra-ui/skills/lyra-ui"
REFERENCES_DIR="${SKILL_DIR}/references"
LLMS_DIR="${ROOT_DIR}/packages/lyra-ui/llms"
OUTPUT_DIR="${ROOT_DIR}/skills"
OUTPUT_PATH="${OUTPUT_DIR}/lyra-ui.skill"
SKILL_MD="${SKILL_DIR}/SKILL.md"
COMPOSITION_SKILL_DIR="${ROOT_DIR}/plugins/lyra-ui/skills/compose-lyra-interfaces"
COMPOSITION_OUTPUT_PATH="${OUTPUT_DIR}/compose-lyra-interfaces.skill"

validate_skill() {
  local skill_md="$1"
  echo "Validating ${skill_md} frontmatter..."
  if [[ ! -f "${skill_md}" ]]; then
    echo "Error: ${skill_md} not found." >&2
    exit 1
  fi
  if ! grep -q "^name:" "${skill_md}"; then
    echo "Error: ${skill_md} is missing a 'name:' frontmatter field." >&2
    exit 1
  fi
  if ! grep -q "^description:" "${skill_md}"; then
    echo "Error: ${skill_md} is missing a 'description:' frontmatter field." >&2
    exit 1
  fi
}

validate_skill "${SKILL_MD}"

echo "Regenerating packages/lyra-ui/llms/ (pnpm --filter @aceshooting/lyra-ui run llms)..."
(cd "${ROOT_DIR}" && pnpm --filter @aceshooting/lyra-ui run llms)

echo "Regenerating references/ from packages/lyra-ui/llms/..."
rm -rf "${REFERENCES_DIR}"
mkdir -p "${REFERENCES_DIR}"
for file in index.md tokens.md peers.md migration.md; do
  cp "${LLMS_DIR}/${file}" "${REFERENCES_DIR}/${file}"
done
cp -R "${LLMS_DIR}/shared" "${REFERENCES_DIR}/shared"
cp -R "${LLMS_DIR}/components" "${REFERENCES_DIR}/components"
node "${ROOT_DIR}/scripts/skill-reference-context.mjs" "${REFERENCES_DIR}" \
  "${ROOT_DIR}/packages/lyra-ui/CHANGELOG.md"

echo "Generating packages/lyra-ui/skills/ (the skills bundled in the npm package) from plugins/lyra-ui..."
node "${ROOT_DIR}/scripts/build-skill-bundle.mjs"

mkdir -p "${OUTPUT_DIR}"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "${TMP_DIR}"' EXIT

package_skill() {
  local source_dir="$1"
  local output_path="$2"
  local staging_name="$3"
  local skill_md="${source_dir}/SKILL.md"
  local staging_dir="${TMP_DIR}/${staging_name}"

  validate_skill "${skill_md}"
  echo "Packaging ${output_path}..."
  rm -f "${output_path}"
  # Build a byte-for-byte stable ZIP: normalize timestamps, permissions, traversal order, and
  # compression settings instead of relying on platform-specific `zip` metadata.
  python3 - "${source_dir}" "${output_path}" "${staging_dir}" <<'PY'
import os
import sys
import zipfile

root, output, staging = sys.argv[1:]
with zipfile.ZipFile(output, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
    for current, directories, files in os.walk(root):
        # ZIP entries represent files only. Preserve empty directories for the tree comparison.
        os.makedirs(os.path.join(staging, os.path.relpath(current, root)), exist_ok=True)
        directories.sort()
        files.sort()
        for name in files:
            if name == ".DS_Store":
                continue
            absolute = os.path.join(current, name)
            relative = os.path.relpath(absolute, root).replace(os.sep, "/")
            info = zipfile.ZipInfo(relative, (1980, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o100644 << 16
            with open(absolute, "rb") as source:
                archive.writestr(info, source.read(), compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
PY

  if [[ -s "${output_path}" ]]; then
    echo "Created ${output_path} ($(du -h "${output_path}" | cut -f1))"
  else
    echo "Error: failed to create ${output_path}" >&2
    exit 1
  fi

  echo "Verifying packaged skill contents..."
  # Extract once per archive, then compare every file against the live source tree.
  unzip -qq "${output_path}" -d "${staging_dir}"
  diff -qr "${source_dir}" "${staging_dir}"
  echo "Packaged skill contents are synchronized ($(find "${staging_dir}" -type f | wc -l) files)."
}

package_skill "${SKILL_DIR}" "${OUTPUT_PATH}" "lyra-ui"
package_skill "${COMPOSITION_SKILL_DIR}" "${COMPOSITION_OUTPUT_PATH}" "compose-lyra-interfaces"
