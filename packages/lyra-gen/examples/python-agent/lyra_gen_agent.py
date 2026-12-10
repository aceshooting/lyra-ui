"""Minimal standard-library Python agent host for @aceshooting/lyra-gen artifacts.

It reads the generated prompt, schema and catalog files under ``artifacts/``, asks a provider for a
view, checks the provider's answer against the exported structural schema and the host-issued
identities, and serves it over a loopback HTTP endpoint. The default provider is an in-process fake:
no network request, model, credential or tokenizer is involved.

Structural validation here is a server-side gate, not a replacement for the browser runtime: the
rendering client still validates every view with the catalog (references, accessible names and the
other cross-field rules the schema does not express).

    python3 lyra_gen_agent.py --once "Show the contact form"
    python3 lyra_gen_agent.py --port 4180
"""

from __future__ import annotations

import argparse
import copy
import json
import math
import re
from dataclasses import dataclass
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Callable, Protocol

ARTIFACT_SCHEMA_VERSION = 1
PACKAGE_DIRECTORY = Path(__file__).resolve().parents[2]
MAX_REQUEST_BYTES = 8192
MAX_QUESTION_LENGTH = 2000
MAX_RESPONSE_BYTES = 65536
MAX_TOKENS = 2048


class ArtifactError(ValueError):
    """The artifact directory is missing, malformed or from an unsupported schema version."""


def _read_json(path: Path) -> Any:
    with path.open("r", encoding="utf-8") as handle:
        return json.load(handle)


@dataclass(frozen=True)
class CatalogArtifacts:
    name: str
    catalog_id: str
    catalog_version: str
    catalog: dict
    schema: dict
    prompt: str


class ArtifactSet:
    """The versioned artifact index and its catalogs, loaded without JavaScript."""

    def __init__(self, directory: Path | str | None = None) -> None:
        self.directory = Path(directory) if directory is not None else PACKAGE_DIRECTORY / "artifacts"
        index = _read_json(self.directory / "index.json")
        if not isinstance(index, dict) or index.get("format") != "lyra-gen-artifacts":
            raise ArtifactError("Not a lyra-gen artifact index.")
        if index.get("schemaVersion") != ARTIFACT_SCHEMA_VERSION:
            raise ArtifactError("Unsupported lyra-gen artifact schema version.")
        self.index = index
        self._catalogs: dict[str, CatalogArtifacts] = {}

    @property
    def catalog_names(self) -> list[str]:
        return [entry["name"] for entry in self.index["catalogs"]]

    def catalog(self, name: str) -> CatalogArtifacts:
        if name in self._catalogs:
            return self._catalogs[name]
        entry = next((item for item in self.index["catalogs"] if item["name"] == name), None)
        if entry is None:
            raise ArtifactError(f"Unknown artifact catalog: {name}")
        files = entry["files"]
        prompt = _read_json(self.directory / files["prompt"])
        if prompt.get("format") != "lyra-gen-prompt" or prompt.get("schemaVersion") != ARTIFACT_SCHEMA_VERSION:
            raise ArtifactError("Unsupported prompt artifact.")
        catalog = _read_json(self.directory / files["catalog"])
        identity = entry["catalog"]
        if catalog.get("id") != identity["id"] or catalog.get("version") != identity["version"] or prompt["catalog"] != identity:
            raise ArtifactError("Artifact catalog identities disagree.")
        loaded = CatalogArtifacts(name, identity["id"], identity["version"], catalog, _read_json(self.directory / files["schema"]), prompt["text"])
        self._catalogs[name] = loaded
        return loaded

    def samples(self) -> list[tuple[str, Any]]:
        """(catalog name, sample view) pairs listed by the index."""
        result = []
        for sample in self.index["samples"]:
            value = _read_json(self.directory.parent / sample["path"])
            for segment in sample["pointer"].split("/")[1:]:
                value = value[segment.replace("~1", "/").replace("~0", "~")]
            result.append((sample["catalog"], value))
        return result

    def saved_dashboard_template(self) -> dict:
        template = _read_json(self.directory / self.index["savedDashboardTemplate"])
        if template.get("format") != "lyra-gen-saved-dashboard-template" or template.get("schemaVersion") != ARTIFACT_SCHEMA_VERSION:
            raise ArtifactError("Unsupported saved-dashboard template.")
        return template


# --- JSON Schema 2020-12 subset ------------------------------------------------------------------

_ANNOTATIONS = {"$schema", "$id", "$comment", "title", "description", "default", "examples", "format", "deprecated", "readOnly", "writeOnly"}
_SUPPORTED = _ANNOTATIONS | {
    "$defs", "$ref", "type", "enum", "const", "properties", "required", "additionalProperties", "propertyNames",
    "minProperties", "maxProperties", "items", "minItems", "maxItems", "minLength", "maxLength", "pattern",
    "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "uniqueItems", "anyOf", "allOf", "oneOf", "not",
    "if", "then", "else",
}


def _is_number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _json_equal(left: Any, right: Any) -> bool:
    """JSON equality: booleans never equal numbers, and 1 equals 1.0."""
    if isinstance(left, bool) or isinstance(right, bool):
        return isinstance(left, bool) and isinstance(right, bool) and left == right
    if _is_number(left) and _is_number(right):
        return left == right
    if isinstance(left, list) and isinstance(right, list):
        return len(left) == len(right) and all(_json_equal(a, b) for a, b in zip(left, right))
    if isinstance(left, dict) and isinstance(right, dict):
        return left.keys() == right.keys() and all(_json_equal(left[key], right[key]) for key in left)
    return type(left) is type(right) and left == right


def _type_matches(value: Any, name: str) -> bool:
    if name == "null":
        return value is None
    if name == "boolean":
        return isinstance(value, bool)
    if name == "number":
        return _is_number(value) and math.isfinite(value)
    if name == "integer":
        return _is_number(value) and math.isfinite(value) and float(value).is_integer()
    if name == "string":
        return isinstance(value, str)
    if name == "array":
        return isinstance(value, list)
    if name == "object":
        return isinstance(value, dict)
    raise ArtifactError(f"Unsupported schema type: {name}")


class SchemaValidator:
    """Validates JSON values against the exported schemas. Unknown keywords fail closed."""

    def __init__(self, root: dict) -> None:
        self.root = root
        self._patterns: dict[str, re.Pattern[str]] = {}

    def errors(self, instance: Any, limit: int = 20) -> list[str]:
        found: list[str] = []
        self._check(self.root, instance, "", found, limit)
        return found

    def is_valid(self, instance: Any) -> bool:
        return not self.errors(instance, limit=1)

    def _resolve(self, reference: str) -> dict:
        if not reference.startswith("#/"):
            raise ArtifactError("Only local schema references are supported.")
        target: Any = self.root
        for segment in reference[2:].split("/"):
            target = target[segment.replace("~1", "/").replace("~0", "~")]
        return target

    def _pattern(self, source: str) -> re.Pattern[str]:
        if source not in self._patterns:
            self._patterns[source] = re.compile(source)
        return self._patterns[source]

    def _check(self, schema: Any, value: Any, path: str, found: list[str], limit: int) -> None:
        if len(found) >= limit:
            return
        if schema is True:
            return
        if schema is False:
            found.append(f"{path or '/'}: no value is allowed")
            return
        unknown = set(schema) - _SUPPORTED
        if unknown:
            raise ArtifactError(f"Unsupported schema keywords: {', '.join(sorted(unknown))}")
        fail = lambda message: found.append(f"{path or '/'}: {message}")  # noqa: E731
        if "$ref" in schema:
            self._check(self._resolve(schema["$ref"]), value, path, found, limit)
        if "type" in schema:
            names = schema["type"] if isinstance(schema["type"], list) else [schema["type"]]
            if not any(_type_matches(value, name) for name in names):
                fail(f"expected {' or '.join(names)}")
                return
        if "const" in schema and not _json_equal(value, schema["const"]):
            fail("does not equal the constant")
        if "enum" in schema and not any(_json_equal(value, option) for option in schema["enum"]):
            fail("is not one of the allowed values")
        if isinstance(value, str):
            if "minLength" in schema and len(value) < schema["minLength"]:
                fail("is too short")
            if "maxLength" in schema and len(value) > schema["maxLength"]:
                fail("is too long")
            if "pattern" in schema and not self._pattern(schema["pattern"]).search(value):
                fail("does not match the pattern")
        if _is_number(value):
            if "minimum" in schema and value < schema["minimum"]:
                fail("is below the minimum")
            if "maximum" in schema and value > schema["maximum"]:
                fail("is above the maximum")
            if "exclusiveMinimum" in schema and value <= schema["exclusiveMinimum"]:
                fail("is not above the exclusive minimum")
            if "exclusiveMaximum" in schema and value >= schema["exclusiveMaximum"]:
                fail("is not below the exclusive maximum")
        if isinstance(value, list):
            if "minItems" in schema and len(value) < schema["minItems"]:
                fail("has too few items")
            if "maxItems" in schema and len(value) > schema["maxItems"]:
                fail("has too many items")
            if schema.get("uniqueItems") and any(_json_equal(a, b) for i, a in enumerate(value) for b in value[i + 1:]):
                fail("has duplicate items")
            if "items" in schema:
                for position, item in enumerate(value):
                    self._check(schema["items"], item, f"{path}/{position}", found, limit)
        if isinstance(value, dict):
            properties = schema.get("properties", {})
            for name in schema.get("required", []):
                if name not in value:
                    fail(f"is missing required property {name}")
            if "minProperties" in schema and len(value) < schema["minProperties"]:
                fail("has too few properties")
            if "maxProperties" in schema and len(value) > schema["maxProperties"]:
                fail("has too many properties")
            for name, member in value.items():
                child = f"{path}/{name.replace('~', '~0').replace('/', '~1')}"
                if "propertyNames" in schema:
                    self._check(schema["propertyNames"], name, child, found, limit)
                if name in properties:
                    self._check(properties[name], member, child, found, limit)
                elif "additionalProperties" in schema:
                    self._check(schema["additionalProperties"], member, child, found, limit)
        for member in schema.get("allOf", []):
            self._check(member, value, path, found, limit)
        if "anyOf" in schema and not any(not self._branch_errors(member, value, path) for member in schema["anyOf"]):
            fail("matches none of the alternatives")
        if "oneOf" in schema and sum(1 for member in schema["oneOf"] if not self._branch_errors(member, value, path)) != 1:
            fail("does not match exactly one alternative")
        if "not" in schema and not self._branch_errors(schema["not"], value, path):
            fail("matches a forbidden schema")
        if "if" in schema:
            branch = schema.get("then" if not self._branch_errors(schema["if"], value, path) else "else", True)
            self._check(branch, value, path, found, limit)

    def _branch_errors(self, schema: Any, value: Any, path: str) -> list[str]:
        branch: list[str] = []
        self._check(schema, value, path, branch, 1)
        return branch


# --- Provider boundary and host ------------------------------------------------------------------

@dataclass(frozen=True)
class GenerationRequest:
    prompt: str
    schema: dict
    question: str
    surface_id: str
    revision: int
    max_tokens: int


@dataclass(frozen=True)
class GenerationResult:
    value: Any
    tokens_used: int


class Provider(Protocol):
    def generate(self, request: GenerationRequest) -> GenerationResult: ...


class FakeProvider:
    """In-process provider returning a fixed view with the requested identities. Makes no request."""

    def __init__(self, view: dict, tokens_used: int = 0) -> None:
        self._view = view
        self._tokens_used = tokens_used

    def generate(self, request: GenerationRequest) -> GenerationResult:
        value = copy.deepcopy(self._view)
        value["surfaceId"] = request.surface_id
        value["revision"] = request.revision
        return GenerationResult(value, self._tokens_used)


@dataclass(frozen=True)
class Answer:
    ok: bool
    view: dict | None = None
    code: str | None = None

    def to_json(self) -> dict:
        return {"ok": True, "view": self.view} if self.ok else {"ok": False, "code": self.code}


class AnswerHost:
    """Server-owned catalog, identities and limits; the client only supplies a question."""

    def __init__(self, artifacts: CatalogArtifacts, provider: Provider, surface_id: str, revision: int = 0,
                 authorize: Callable[[dict], bool] = lambda headers: True, max_tokens: int = MAX_TOKENS) -> None:
        self.artifacts = artifacts
        self.provider = provider
        self.surface_id = surface_id
        self.revision = revision
        self.authorize = authorize
        self.max_tokens = max_tokens
        self.validator = SchemaValidator(artifacts.schema)

    def answer(self, question: Any) -> Answer:
        if not isinstance(question, str) or not question.strip() or len(question) > MAX_QUESTION_LENGTH:
            return Answer(False, code="request.question")
        request = GenerationRequest(self.artifacts.prompt, self.artifacts.schema, question, self.surface_id, self.revision, self.max_tokens)
        try:
            result = self.provider.generate(request)
        except Exception:  # Provider details never reach the client.
            return Answer(False, code="provider.failed")
        if not isinstance(result, GenerationResult) or not isinstance(result.tokens_used, int) or isinstance(result.tokens_used, bool) \
                or result.tokens_used < 0 or result.tokens_used > self.max_tokens:
            return Answer(False, code="provider.usage")
        try:
            encoded = json.dumps(result.value, allow_nan=False).encode("utf-8")
        except (TypeError, ValueError):
            return Answer(False, code="provider.invalid")
        if len(encoded) > MAX_RESPONSE_BYTES:
            return Answer(False, code="provider.oversized")
        view = json.loads(encoded)
        if not self.validator.is_valid(view):
            return Answer(False, code="view.invalid")
        expected = {"id": self.artifacts.catalog_id, "version": self.artifacts.catalog_version}
        if view.get("catalog") != expected or view.get("surfaceId") != self.surface_id or view.get("revision") != self.revision:
            return Answer(False, code="view.identity")
        return Answer(True, view=view)

    def handle(self, method: str, headers: dict, body: bytes) -> tuple[int, dict, bytes]:
        """Transport-neutral request handling: returns (status, headers, body)."""
        def reply(status: int, payload: dict) -> tuple[int, dict, bytes]:
            return status, {"Content-Type": "application/json", "Cache-Control": "no-store"}, json.dumps(payload).encode("utf-8")
        if method != "POST":
            return reply(405, {"ok": False, "code": "request.method"})
        if not self.authorize(headers):
            return reply(403, {"ok": False, "code": "request.forbidden"})
        if len(body) > MAX_REQUEST_BYTES:
            return reply(413, {"ok": False, "code": "request.size"})
        try:
            payload = json.loads(body.decode("utf-8"))
        except (UnicodeDecodeError, ValueError):
            return reply(400, {"ok": False, "code": "request.json"})
        if not isinstance(payload, dict) or set(payload) != {"question"}:
            return reply(400, {"ok": False, "code": "request.shape"})
        answer = self.answer(payload["question"])
        status = 200 if answer.ok else 400 if answer.code and answer.code.startswith("request.") else 502
        return reply(status, answer.to_json())


def serve(host: AnswerHost, port: int = 4180) -> ThreadingHTTPServer:
    """A loopback-only development server. Production hosts add authentication, rate limits and TLS."""

    class Handler(BaseHTTPRequestHandler):
        def _respond(self, method: str) -> None:
            if self.path != "/answer":
                self.send_error(404)
                return
            length = int(self.headers.get("Content-Length") or 0)
            body = self.rfile.read(min(length, MAX_REQUEST_BYTES + 1)) if length > 0 else b""
            status, headers, payload = host.handle(method, dict(self.headers), body)
            self.send_response(status)
            for name, value in headers.items():
                self.send_header(name, value)
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)

        def do_POST(self) -> None:  # noqa: N802
            self._respond("POST")

        def do_GET(self) -> None:  # noqa: N802
            self._respond("GET")

    return ThreadingHTTPServer(("127.0.0.1", port), Handler)


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Minimal lyra-gen agent host with a fake provider.")
    parser.add_argument("--artifacts", help="artifact directory (default: the package's artifacts/)")
    parser.add_argument("--catalog", default="full", help="artifact catalog name (default: full)")
    parser.add_argument("--port", type=int, default=4180)
    parser.add_argument("--once", metavar="QUESTION", help="print one validated answer and exit")
    options = parser.parse_args(argv)
    artifacts = ArtifactSet(options.artifacts)
    catalog = artifacts.catalog(options.catalog)
    sample = next((view for name, view in artifacts.samples() if name == options.catalog), None)
    if sample is None:
        parser.error(f"no sample view for catalog {options.catalog}")
    host = AnswerHost(catalog, FakeProvider(sample), surface_id="python-agent", revision=0)
    if options.once is not None:
        print(json.dumps(host.answer(options.once).to_json(), indent=2))
        return
    server = serve(host, options.port)
    print(f"Fake-provider lyra-gen host on http://127.0.0.1:{server.server_address[1]}/answer")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
