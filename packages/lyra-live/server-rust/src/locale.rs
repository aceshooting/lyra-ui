//! Locale handling for the turn's context block: BCP 47 canonicalization and the English
//! language name the model reads (`French (fr)`), from a table `scripts/generate-assets.mjs`
//! builds with `Intl.DisplayNames`, as the Node handler names languages.

use std::collections::HashMap;
use std::sync::OnceLock;

use icu_locale_core::Locale;

/// The longest locale tag the protocol accepts.
pub(crate) const MAX_LOCALE_CHARS: usize = 35;

fn names() -> &'static HashMap<String, String> {
    static NAMES: OnceLock<HashMap<String, String>> = OnceLock::new();
    NAMES.get_or_init(|| {
        serde_json::from_str(include_str!("../assets/language-names.json")).unwrap_or_default()
    })
}

/// The canonical form of a BCP 47 tag of at most 35 characters, or `None` when it does not parse.
pub(crate) fn canonical(tag: &str) -> Option<String> {
    if tag.is_empty() || tag.chars().count() > MAX_LOCALE_CHARS || tag.contains('_') {
        return None;
    }
    Locale::try_from_str(tag)
        .ok()
        .map(|locale| locale.to_string())
}

/// `French (fr)`: the English language name with the tag; the bare tag when no name is known. A
/// tag missing from the table is named after its language subtag.
pub(crate) fn language_name(tag: &str) -> String {
    let table = names();
    let name = table
        .get(tag)
        .or_else(|| table.get(tag.split('-').next().unwrap_or(tag)));
    match name {
        Some(name) if name != tag => format!("{name} ({tag})"),
        _ => tag.to_owned(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn canonicalizes_and_names_locales() {
        assert_eq!(canonical("EN-us").as_deref(), Some("en-US"));
        assert_eq!(canonical("not a locale"), None);
        assert_eq!(canonical(""), None);
        assert_eq!(language_name("en"), "English (en)");
        assert_eq!(language_name("fr-BE"), "French (fr-BE)");
        assert_eq!(language_name("zz"), "zz");
    }
}
