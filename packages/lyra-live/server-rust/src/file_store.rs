//! A small file-backed conversation store: one JSON file of records per conversation in one
//! directory, written atomically (temporary file, then rename). The file times give the order:
//! conversations are listed by when they were last stored to, and past `max_conversations` the
//! one stored to longest ago is deleted. Each file keeps the last 50 records. Meant for one process
//! and modest volumes; a site with real traffic brings its own database behind
//! [`ConversationStore`].

use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, SystemTime};

use serde::{Deserialize, Serialize};

use crate::history::{
    ConversationStore, HistoryRecord, HistorySummary, ListQuery, OwnerScope, StoreError, is_id,
    push_bounded, summary,
};

/// One conversation's file: only its records when nobody owns it.
#[derive(Debug, Serialize, Deserialize)]
#[serde(untagged)]
enum Document {
    Unowned(Vec<HistoryRecord>),
    Owned {
        owner: String,
        records: Vec<HistoryRecord>,
    },
}

impl Document {
    fn owner(&self) -> Option<&str> {
        match self {
            Self::Unowned(_) => None,
            Self::Owned { owner, .. } => Some(owner),
        }
    }

    fn into_records(self) -> Vec<HistoryRecord> {
        match self {
            Self::Unowned(records) | Self::Owned { records, .. } => records,
        }
    }
}

#[derive(Debug, Clone)]
struct CachedSummary {
    modified: SystemTime,
    len: u64,
    /// `None` caches an empty or unreadable/corrupt file until its metadata changes.
    entry: Option<(Option<String>, HistorySummary)>,
}

#[derive(Debug)]
struct FileState {
    last_stored: SystemTime,
    summaries: HashMap<String, CachedSummary>,
}

/// A directory of per-conversation JSON files.
#[derive(Debug)]
pub struct FileStore {
    dir: PathBuf,
    max_conversations: usize,
    /// Serializes every access; holds the last write time and an mtime-validated listing cache.
    state: Mutex<FileState>,
}

impl FileStore {
    /// A store in `dir` (created when missing) keeping at most `max_conversations`.
    ///
    /// # Errors
    ///
    /// The I/O error when the directory cannot be created.
    pub fn open(dir: impl AsRef<Path>, max_conversations: usize) -> std::io::Result<Self> {
        let dir = dir.as_ref().to_path_buf();
        fs::create_dir_all(&dir)?;
        Ok(Self {
            dir,
            max_conversations: max_conversations.max(1),
            state: Mutex::new(FileState {
                last_stored: SystemTime::UNIX_EPOCH,
                summaries: HashMap::new(),
            }),
        })
    }

    fn lock(&self) -> MutexGuard<'_, FileState> {
        self.state.lock().expect("file store lock poisoned")
    }

    fn path(&self, id: &str) -> Option<PathBuf> {
        is_id(id).then(|| self.dir.join(format!("{id}.json")))
    }

    fn load(&self, id: &str) -> Result<Option<Document>, StoreError> {
        let Some(path) = self.path(id) else {
            return Ok(None);
        };
        match fs::read(&path) {
            Ok(bytes) => serde_json::from_slice(&bytes).map_err(|_| StoreError::Failed),
            Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
            Err(_) => Err(StoreError::Failed),
        }
    }

    /// The records inside `scope`, empty when there are none.
    fn records(&self, id: &str, scope: OwnerScope<'_>) -> Result<Vec<HistoryRecord>, StoreError> {
        Ok(match self.load(id)? {
            Some(stored) if scope.admits(stored.owner()) => stored.into_records(),
            _ => Vec::new(),
        })
    }

    /// Every conversation id with its file metadata, the one stored to last first.
    fn entries(&self) -> Result<Vec<(SystemTime, u64, String)>, StoreError> {
        let mut found: Vec<(SystemTime, u64, String)> = fs::read_dir(&self.dir)
            .map_err(|_| StoreError::Failed)?
            .flatten()
            .filter_map(|entry| {
                let name = entry.file_name();
                let id = name.to_str()?.strip_suffix(".json")?;
                let meta = entry.metadata().ok()?;
                let stored = meta.modified().ok()?;
                is_id(id).then(|| (stored, meta.len(), id.to_owned()))
            })
            .collect();
        found.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| b.2.cmp(&a.2)));
        Ok(found)
    }

    fn remove(&self, id: &str) -> Result<(), StoreError> {
        match self.path(id).map(fs::remove_file) {
            Some(Err(error)) if error.kind() != ErrorKind::NotFound => Err(StoreError::Failed),
            _ => Ok(()),
        }
    }

    fn write(&self, id: &str, document: &Document, stored: SystemTime) -> Result<u64, StoreError> {
        let path = self.path(id).ok_or(StoreError::Failed)?;
        let temporary = self.dir.join(format!(".{id}.tmp"));
        let bytes = serde_json::to_vec(document).map_err(|_| StoreError::Failed)?;
        let written = (|| -> std::io::Result<()> {
            let mut file = fs::File::create(&temporary)?;
            file.write_all(&bytes)?;
            file.set_modified(stored)?;
            file.sync_all()?;
            drop(file);
            fs::rename(&temporary, &path)
        })();
        if written.is_err() {
            let _ = fs::remove_file(&temporary);
            return Err(StoreError::Failed);
        }
        Ok(bytes.len() as u64)
    }
}

impl ConversationStore for FileStore {
    fn append(&self, record: &HistoryRecord, owner: Option<&str>) -> Result<(), StoreError> {
        let mut state = self.lock();
        let id = &record.conversation_id;
        let mut records = match self.load(id)? {
            Some(stored) if stored.owner() != owner => return Err(StoreError::Conflict),
            Some(stored) => {
                let existing = stored.into_records();
                if existing.iter().any(|r| r.mode != record.mode) {
                    return Err(StoreError::Conflict);
                }
                existing
            }
            None => {
                for (_, _, stale) in self.entries()?.iter().skip(self.max_conversations - 1) {
                    self.remove(stale)?;
                    state.summaries.remove(stale);
                }
                Vec::new()
            }
        };
        push_bounded(&mut records, record.clone());
        // Strictly increasing, so two writes within one clock tick keep their order.
        state.last_stored = SystemTime::now().max(state.last_stored + Duration::from_millis(1));
        let stored = state.last_stored;
        let cached_entry = summary(&records, None).map(|s| (owner.map(str::to_owned), s));
        let document = match owner {
            None => Document::Unowned(records),
            Some(owner) => Document::Owned {
                owner: owner.to_owned(),
                records,
            },
        };
        let len = self.write(id, &document, stored)?;
        state.summaries.insert(
            id.clone(),
            CachedSummary {
                modified: stored,
                len,
                entry: cached_entry,
            },
        );
        Ok(())
    }

    fn list(
        &self,
        query: ListQuery,
        scope: OwnerScope<'_>,
    ) -> Result<Vec<HistorySummary>, StoreError> {
        let mut state = self.lock();
        let entries = self.entries()?;
        let live: HashSet<&str> = entries.iter().map(|(_, _, id)| id.as_str()).collect();
        state.summaries.retain(|id, _| live.contains(id.as_str()));

        let mut out = Vec::new();
        let mut skipped = 0usize;
        for (modified, len, id) in entries {
            let needs_load = state
                .summaries
                .get(&id)
                .is_none_or(|c| c.modified != modified || c.len != len);
            if needs_load {
                // One corrupt or unreadable file is skipped so other callers keep their history.
                let parsed = match self.load(&id) {
                    Ok(Some(doc)) => {
                        let owner = doc.owner().map(str::to_owned);
                        let records = doc.into_records();
                        summary(&records, None).map(|s| (owner, s))
                    }
                    Ok(None) | Err(_) => None,
                };
                state.summaries.insert(
                    id.clone(),
                    CachedSummary {
                        modified,
                        len,
                        entry: parsed,
                    },
                );
            }
            let Some((owner, sum)) = state
                .summaries
                .get(&id)
                .and_then(|cached| cached.entry.as_ref())
            else {
                continue;
            };
            if !scope.admits(owner.as_deref()) {
                continue;
            }
            if query.mode.is_some_and(|mode| mode != sum.mode) {
                continue;
            }
            if skipped < query.offset {
                skipped += 1;
                continue;
            }
            out.push(sum.clone());
            if out.len() >= query.limit {
                break;
            }
        }
        Ok(out)
    }

    fn read(
        &self,
        conversation_id: &str,
        scope: OwnerScope<'_>,
    ) -> Result<Vec<HistoryRecord>, StoreError> {
        let _guard = self.lock();
        self.records(conversation_id, scope)
    }

    fn delete(&self, conversation_id: &str, scope: OwnerScope<'_>) -> Result<(), StoreError> {
        let mut state = self.lock();
        match self.load(conversation_id)? {
            Some(stored) if scope.admits(stored.owner()) => {
                self.remove(conversation_id)?;
                state.summaries.remove(conversation_id);
                Ok(())
            }
            _ => Ok(()),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::history::Mode;
    use crate::types::Usage;

    #[test]
    fn write_cleans_up_temp_file_on_rename_failure() {
        let dir = std::env::temp_dir().join(format!("lyra-live-fs-{}", uuid::Uuid::new_v4()));
        let store = FileStore::open(&dir, 4).unwrap();
        // Blocking destination as a directory forces fs::rename to fail after creating .tmp.
        fs::create_dir(dir.join("conv-fail01.json")).unwrap();
        let record = HistoryRecord {
            id: "record-0001".to_owned(),
            conversation_id: "conv-fail01".to_owned(),
            created_at: "2026-12-01T10:00:00.000Z".to_owned(),
            mode: Mode::Byok,
            provider: "p".to_owned(),
            model: "m".to_owned(),
            prompt: "hi".to_owned(),
            reply: "ok".to_owned(),
            dashboards: Vec::new(),
            tool_calls: Vec::new(),
            usage: Usage {
                input: 1,
                output: 1,
                ..Usage::default()
            },
            usage_source: "browser".to_owned(),
            outcome: None,
            error_code: None,
            cost_usd: None,
        };
        let doc = Document::Unowned(vec![record]);
        assert_eq!(
            store.write("conv-fail01", &doc, SystemTime::now()),
            Err(StoreError::Failed)
        );
        assert!(
            !dir.join(".conv-fail01.tmp").exists(),
            "temporary file must be removed when rename fails"
        );
        let _ = fs::remove_dir_all(&dir);
    }
}
