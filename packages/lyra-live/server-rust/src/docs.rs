//! The `read_element_docs` tool. Rust cannot run lyra-gen, so the catalog reference is generated
//! ahead of time (`scripts/generate-assets.mjs`) and answered from that data with lyra-gen's
//! wording and its ranked overview search.

use std::collections::HashMap;

use serde::Deserialize;
use serde_json::json;

use crate::connector::BoxFuture;
use crate::tool::{Tool, ToolContext, ToolError, ToolOutput};
use crate::types::Json;

const OVERVIEW_QUERY_LIMIT: usize = 40;

#[derive(Debug, Clone, Deserialize)]
struct RoleSummary {
    role: String,
    aliases: Vec<String>,
    summary: String,
}

#[derive(Debug, Clone, Deserialize)]
struct Answer {
    ok: bool,
    content: String,
}

/// A catalog's reference data: the role list, the plain overview and one answer per role name
/// and lowercase `type` alias.
#[derive(Debug, Clone, Deserialize)]
pub struct CatalogDocs {
    roles: Vec<RoleSummary>,
    overview: String,
    references: HashMap<String, Answer>,
}

impl CatalogDocs {
    /// Loads the JSON `scripts/generate-assets.mjs` writes for a catalog.
    ///
    /// # Errors
    ///
    /// The parse error when `json` is not that shape.
    pub fn from_json(json: &str) -> Result<Self, serde_json::Error> {
        serde_json::from_str(json)
    }

    /// lyra-gen's live dashboard catalog, embedded at build time.
    ///
    /// # Panics
    ///
    /// Never in a build whose embedded asset passed the crate's tests.
    #[must_use]
    pub fn default_catalog() -> Self {
        Self::from_json(include_str!("../assets/catalog-docs.json"))
            .expect("the embedded catalog reference is valid")
    }

    /// Answers `{ element, query? }` as lyra-gen's `lookupCatalogDocs` does.
    ///
    /// # Errors
    ///
    /// An instruction for the model when the request is malformed or names an unknown role.
    pub fn lookup(&self, input: &Json) -> Result<String, String> {
        let Some(name) = input
            .get("element")
            .and_then(Json::as_str)
            .filter(|n| n.encode_utf16().count() <= 64)
        else {
            return Err("Supply a role name or overview.".to_owned());
        };
        if name == "overview" {
            let query = match input.get("query") {
                None | Some(Json::Null) => "",
                Some(Json::String(q)) if q.encode_utf16().count() <= 80 => q.trim(),
                Some(_) => return Err("Use a search phrase of up to 80 characters.".to_owned()),
            };
            if query.is_empty() {
                return Ok(self.overview.clone());
            }
            let lines: Vec<String> = self
                .ranked(query)
                .into_iter()
                .map(|entry| {
                    let aliases = if entry.aliases.is_empty() {
                        String::new()
                    } else {
                        format!(" ({})", entry.aliases.join(", "))
                    };
                    format!("{}{aliases} — {}", entry.role, entry.summary)
                })
                .collect();
            return Ok(if lines.is_empty() {
                "No matches. Read overview without a query for all roles.".to_owned()
            } else {
                lines.join("\n")
            });
        }
        let answer = self
            .references
            .get(name)
            .or_else(|| self.references.get(&name.trim().to_lowercase()));
        match answer {
            Some(Answer { ok: true, content }) => Ok(content.clone()),
            Some(Answer { content, .. }) => Err(content.clone()),
            None => Err("Unknown role. Read overview to discover supported roles.".to_owned()),
        }
    }

    /// lyra-gen's `listCatalogRoles` ranking: role, alias and summary hits per query word.
    fn ranked(&self, query: &str) -> Vec<&RoleSummary> {
        let query = query.to_lowercase();
        let words: Vec<&str> = query
            .split(|c: char| !(c.is_alphanumeric() || c == '-'))
            .filter(|w| !w.is_empty())
            .collect();
        let mut scored: Vec<(u32, &RoleSummary)> = self
            .roles
            .iter()
            .map(|entry| {
                let aliases: Vec<String> = entry.aliases.iter().map(|a| a.to_lowercase()).collect();
                let summary = entry.summary.to_lowercase();
                let role = entry.role.as_str();
                let mut score = 0;
                for word in &words {
                    if role == *word {
                        score += 100;
                    } else if role.starts_with(word) {
                        score += 60;
                    } else if role.contains(word) {
                        score += 40;
                    }
                    if aliases.iter().any(|a| a == word) {
                        score += 80;
                    } else if aliases.iter().any(|a| a.contains(word)) {
                        score += 30;
                    }
                    if summary.contains(word) {
                        score += 10;
                    }
                }
                (score, entry)
            })
            .filter(|(score, _)| *score > 0)
            .collect();
        scored.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.role.cmp(&b.1.role)));
        scored
            .into_iter()
            .take(OVERVIEW_QUERY_LIMIT)
            .map(|(_, entry)| entry)
            .collect()
    }
}

/// The `read_element_docs` tool over a [`CatalogDocs`].
#[derive(Debug)]
pub(crate) struct DocsTool {
    docs: std::sync::Arc<CatalogDocs>,
    schema: Json,
}

impl DocsTool {
    pub fn new(docs: std::sync::Arc<CatalogDocs>) -> Self {
        Self {
            docs,
            schema: json!({
                "type": "object",
                "required": ["element"],
                "properties": {
                    "element": { "type": "string", "minLength": 1, "maxLength": 64 },
                    "query": { "type": "string", "maxLength": 80 }
                }
            }),
        }
    }
}

impl Tool for DocsTool {
    fn name(&self) -> &str {
        "read_element_docs"
    }

    fn description(&self) -> &str {
        "Read the reference of one dashboard role, or element \"overview\" for the list of roles (add query to search)."
    }

    fn input_schema(&self) -> &Json {
        &self.schema
    }

    fn run<'a>(
        &'a self,
        input: Json,
        _ctx: ToolContext,
    ) -> BoxFuture<'a, Result<ToolOutput, ToolError>> {
        Box::pin(async move {
            self.docs
                .lookup(&input)
                .map(ToolOutput::text)
                .map_err(ToolError::Guided)
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn answers_roles_aliases_and_ranked_queries() {
        let docs = CatalogDocs::default_catalog();
        let overview = docs.lookup(&json!({ "element": "overview" })).unwrap();
        assert!(overview.lines().any(|line| line.starts_with("panel")));
        let stat = docs.lookup(&json!({ "element": "stat" })).unwrap();
        assert!(stat.starts_with('{') && stat.contains("\"role\":\"stat\""));
        let ranked = docs
            .lookup(&json!({ "element": "overview", "query": "pie chart" }))
            .unwrap();
        assert!(ranked.contains(" — "));
        assert_eq!(
            docs.lookup(&json!({ "element": "no-such-role" })),
            Err("Unknown role. Read overview to discover supported roles.".to_owned())
        );
        assert_eq!(
            docs.lookup(&json!({})),
            Err("Supply a role name or overview.".to_owned())
        );
    }
}
