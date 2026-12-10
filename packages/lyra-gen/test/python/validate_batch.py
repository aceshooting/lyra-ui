"""Reads [{"catalog": name, "instance": value}, ...] on stdin and prints one validity boolean per item."""

import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "examples" / "python-agent"))

import lyra_gen_agent as agent  # noqa: E402

artifacts = agent.ArtifactSet()
validators = {}
results = []
for item in json.load(sys.stdin):
    name = item["catalog"]
    if name not in validators:
        validators[name] = agent.SchemaValidator(artifacts.catalog(name).schema)
    results.append(validators[name].is_valid(item["instance"]))
json.dump(results, sys.stdout)
