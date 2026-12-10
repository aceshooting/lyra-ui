"""Standard-library tests for the Python agent host example. No network, model or credential is used."""

import copy
import json
import sys
import unittest
from pathlib import Path

PACKAGE = Path(__file__).resolve().parents[2]
sys.dont_write_bytecode = True
sys.path.insert(0, str(PACKAGE / "examples" / "python-agent"))

import lyra_gen_agent as agent  # noqa: E402


class RaisingProvider:
    def generate(self, request):
        raise RuntimeError("secret provider detail")


class StaticProvider:
    def __init__(self, value, tokens_used=1):
        self.value = value
        self.tokens_used = tokens_used
        self.requests = []

    def generate(self, request):
        self.requests.append(request)
        return agent.GenerationResult(copy.deepcopy(self.value), self.tokens_used)


class ArtifactTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.artifacts = agent.ArtifactSet()

    def test_every_catalog_loads_with_matching_identities(self):
        self.assertIn("full", self.artifacts.catalog_names)
        self.assertIn("starter-dashboard", self.artifacts.catalog_names)
        for name in self.artifacts.catalog_names:
            loaded = self.artifacts.catalog(name)
            self.assertTrue(loaded.prompt.strip())
            self.assertEqual(loaded.schema["$schema"], "https://json-schema.org/draft/2020-12/schema")
            self.assertTrue(loaded.catalog["components"])

    def test_unsupported_schema_version_fails_closed(self):
        import tempfile
        with tempfile.TemporaryDirectory() as directory:
            index = copy.deepcopy(self.artifacts.index)
            index["schemaVersion"] = 2
            Path(directory, "index.json").write_text(json.dumps(index), encoding="utf-8")
            with self.assertRaises(agent.ArtifactError):
                agent.ArtifactSet(directory)

    def test_samples_validate_and_corruptions_reject(self):
        samples = self.artifacts.samples()
        self.assertGreaterEqual(len(samples), 3)
        for name, view in samples:
            validator = agent.SchemaValidator(self.artifacts.catalog(name).schema)
            self.assertEqual(validator.errors(view), [])
            corruptions = []
            unknown_root = copy.deepcopy(view)
            unknown_root["extra"] = 1
            corruptions.append(unknown_root)
            unknown_role = copy.deepcopy(view)
            unknown_role["root"]["type"] = "hologram"
            corruptions.append(unknown_role)
            missing_id = copy.deepcopy(view)
            del missing_id["root"]["id"]
            corruptions.append(missing_id)
            boolean_revision = copy.deepcopy(view)
            boolean_revision["revision"] = True
            corruptions.append(boolean_revision)
            for corrupted in corruptions:
                self.assertFalse(validator.is_valid(corrupted))

    def test_saved_dashboard_template_matches_its_catalog_schema(self):
        template = self.artifacts.saved_dashboard_template()
        definition = template["definition"]
        self.assertEqual(definition["format"], "lyra-dashboard")
        self.assertEqual(definition["version"], 1)
        catalog = self.artifacts.catalog(template["catalog"])
        self.assertEqual(definition["view"]["catalog"], {"id": catalog.catalog_id, "version": catalog.catalog_version})
        self.assertEqual(agent.SchemaValidator(catalog.schema).errors(definition["view"]), [])
        query_names = set(catalog.catalog.get("queries", {}))
        self.assertTrue({source["source"] for source in definition["dataSources"]} <= query_names)

    def test_unknown_schema_keyword_fails_closed(self):
        with self.assertRaises(agent.ArtifactError):
            agent.SchemaValidator({"type": "string", "contentEncoding": "base64"}).errors("x")

    def test_json_equality_keeps_booleans_apart_from_numbers(self):
        validator = agent.SchemaValidator({"const": 1})
        self.assertTrue(validator.is_valid(1.0))
        self.assertFalse(validator.is_valid(True))


class HostTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.artifacts = agent.ArtifactSet()
        cls.catalog = cls.artifacts.catalog("full")
        cls.view = next(view for name, view in cls.artifacts.samples() if name == "full")

    def host(self, provider, **options):
        return agent.AnswerHost(self.catalog, provider, surface_id="surface-a", revision=3, **options)

    def test_fake_provider_answer_validates_with_host_identities(self):
        answer = self.host(agent.FakeProvider(self.view)).answer("Show the contact form")
        self.assertTrue(answer.ok)
        self.assertEqual(answer.view["surfaceId"], "surface-a")
        self.assertEqual(answer.view["revision"], 3)

    def test_provider_receives_prompt_schema_and_identities(self):
        value = dict(copy.deepcopy(self.view), surfaceId="surface-a", revision=3)
        provider = StaticProvider(value)
        self.assertTrue(self.host(provider).answer("question").ok)
        request = provider.requests[0]
        self.assertEqual(request.prompt, self.catalog.prompt)
        self.assertIs(request.schema, self.catalog.schema)
        self.assertEqual((request.surface_id, request.revision, request.question), ("surface-a", 3, "question"))

    def test_rejections_use_fixed_codes(self):
        wrong_surface = dict(copy.deepcopy(self.view), surfaceId="other", revision=3)
        invalid = dict(copy.deepcopy(self.view), surfaceId="surface-a", revision=3, extra=True)
        good = dict(copy.deepcopy(self.view), surfaceId="surface-a", revision=3)
        cases = [
            (StaticProvider(wrong_surface), "view.identity"),
            (StaticProvider(invalid), "view.invalid"),
            (StaticProvider(good, tokens_used=agent.MAX_TOKENS + 1), "provider.usage"),
            (StaticProvider(good, tokens_used=True), "provider.usage"),
            (StaticProvider(float("nan")), "provider.invalid"),
            (RaisingProvider(), "provider.failed"),
        ]
        for provider, code in cases:
            answer = self.host(provider).answer("question")
            self.assertFalse(answer.ok)
            self.assertEqual(answer.code, code)
            self.assertNotIn("secret", json.dumps(answer.to_json()))

    def test_handle_bounds_requests_and_never_caches(self):
        host = self.host(agent.FakeProvider(self.view))
        status, headers, body = host.handle("POST", {}, json.dumps({"question": "Show it"}).encode())
        self.assertEqual(status, 200)
        self.assertEqual(headers["Cache-Control"], "no-store")
        self.assertTrue(json.loads(body)["ok"])
        for method, payload, expected in [
            ("GET", b"", 405),
            ("POST", b"{", 400),
            ("POST", json.dumps({"question": "q", "catalog": "x"}).encode(), 400),
            ("POST", json.dumps({"question": "x" * (agent.MAX_QUESTION_LENGTH + 1)}).encode(), 400),
            ("POST", b" " * (agent.MAX_REQUEST_BYTES + 1), 413),
        ]:
            self.assertEqual(host.handle(method, {}, payload)[0], expected)
        denied = self.host(agent.FakeProvider(self.view), authorize=lambda headers: False)
        self.assertEqual(denied.handle("POST", {}, json.dumps({"question": "q"}).encode())[0], 403)


if __name__ == "__main__":
    unittest.main()
