//! A small file-backed conversation and transcript store: one JSON file per conversation in one
//! directory, written atomically (temporary file, then rename) with owner-only permissions on
//! Unix. The file times give the order: conversations are listed by when they were last stored to,
//! and past `max_conversations` the one stored to longest ago is deleted. Each file keeps the last
//! 50 records and, in stateful mode, the conversation's transcript. Meant for one process and
//! modest volumes; a site with real traffic brings its own database behind [`ConversationStore`]
//! and [`TranscriptStore`].

use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::{ErrorKind, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, SystemTime};

use serde::{Deserialize, Serialize};

use crate::history::{
    ConversationStore, HistoryRecord, HistorySummary, ListQuery, Mode, OwnerScope, StoreError,
    Transcript, TranscriptStore, is_id, push_bounded, summary,
};

/// Upper bound on any single conversation file read from disk (50 × 512 KiB records + transcript).
const MAX_FILE_BYTES: u64 = 32 * 1024 * 1024;

/// One conversation's file: a plain array of records when nobody owns it and there is no
/// transcript, or an envelope holding owner, records and optional transcript.
#[derive(Debug, Serialize, Deserialize)]
#[serde(untagged)]
enum Document {
    Unowned(Vec<HistoryRecord>),
    Envelope {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        owner: Option<String>,
        #[serde(default)]
        records: Vec<HistoryRecord>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        transcript: Option<Transcript>,
    },
}

impl Document {
    fn new(
        owner: Option<&str>,
        records: Vec<HistoryRecord>,
        transcript: Option<Transcript>,
    ) -> Self {
        if owner.is_none() && transcript.is_none() {
            Self::Unowned(records)
        } else {
            Self::Envelope {
                owner: owner.map(str::to_owned),
                records,
                transcript,
            }
        }
    }

    fn owner(&self) -> Option<&str> {
        match self {
            Self::Unowned(_) => None,
            Self::Envelope { owner, .. } => owner.as_deref(),
        }
    }

    fn has_transcript(&self) -> bool {
        matches!(
            self,
            Self::Envelope {
                transcript: Some(_),
                ..
            }
        )
    }

    fn into_parts(self) -> (Option<String>, Vec<HistoryRecord>, Option<Transcript>) {
        match self {
            Self::Unowned(records) => (None, records, None),
            Self::Envelope {
                owner,
                records,
                transcript,
            } => (owner, records, transcript),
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

/// A directory of per-conversation JSON files holding history records and optional transcripts.
#[derive(Debug)]
pub struct FileStore {
    dir: PathBuf,
    max_conversations: usize,
    /// Serializes every access; holds the last write time and an mtime-validated listing cache.
    state: Mutex<FileState>,
}

impl FileStore {
    /// A store in `dir` (created with `0o700` on Unix when missing) keeping at most
    /// `max_conversations`.
    ///
    /// # Errors
    ///
    /// The I/O error when the directory cannot be created.
    pub fn open(dir: impl AsRef<Path>, max_conversations: usize) -> std::io::Result<Self> {
        let dir = dir.as_ref().to_path_buf();
        let mut builder = fs::DirBuilder::new();
        builder.recursive(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::DirBuilderExt;
            builder.mode(0o700);
        }
        builder.create(&dir)?;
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

    fn load_doc(&self, id: &str) -> Result<Option<Document>, StoreError> {
        let Some(path) = self.path(id) else {
            return Ok(None);
        };
        let file = match fs::File::open(&path) {
            Ok(file) => file,
            Err(error) if error.kind() == ErrorKind::NotFound => return Ok(None),
            Err(_) => return Err(StoreError::Failed),
        };
        let len = file.metadata().map_err(|_| StoreError::Failed)?.len();
        if len > MAX_FILE_BYTES {
            return Err(StoreError::Failed);
        }
        let mut bytes = Vec::with_capacity(usize::try_from(len).unwrap_or(0));
        file.take(MAX_FILE_BYTES + 1)
            .read_to_end(&mut bytes)
            .map_err(|_| StoreError::Failed)?;
        if bytes.len() as u64 > MAX_FILE_BYTES {
            return Err(StoreError::Failed);
        }
        serde_json::from_slice(&bytes)
            .map(Some)
            .map_err(|_| StoreError::Failed)
    }

    /// The records inside `scope`, empty when there are none.
    fn records(&self, id: &str, scope: OwnerScope<'_>) -> Result<Vec<HistoryRecord>, StoreError> {
        Ok(match self.load_doc(id)? {
            Some(stored) if scope.admits(stored.owner()) => stored.into_parts().1,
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

    fn evict_if_full(&self, state: &mut FileState) -> Result<(), StoreError> {
        for (_, _, stale) in self.entries()?.iter().skip(self.max_conversations - 1) {
            self.remove(stale)?;
            state.summaries.remove(stale);
        }
        Ok(())
    }

    fn write(&self, id: &str, document: &Document, stored: SystemTime) -> Result<u64, StoreError> {
        let path = self.path(id).ok_or(StoreError::Failed)?;
        let temporary = self.dir.join(format!(".{id}.tmp"));
        let bytes = serde_json::to_vec(document).map_err(|_| StoreError::Failed)?;
        let written = (|| -> std::io::Result<()> {
            let mut options = fs::OpenOptions::new();
            options.write(true).create(true).truncate(true);
            #[cfg(unix)]
            {
                use std::os::unix::fs::OpenOptionsExt;
                options.mode(0o600);
            }
            let mut file = options.open(&temporary)?;
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                file.set_permissions(fs::Permissions::from_mode(0o600))?;
            }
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
        let (mut records, transcript) = match self.load_doc(id)? {
            Some(stored) if stored.owner() != owner => return Err(StoreError::Conflict),
            Some(stored) => {
                let (_, existing, transcript) = stored.into_parts();
                if existing.iter().any(|r| r.mode != record.mode)
                    || (record.mode == Mode::Byok && transcript.is_some())
                {
                    return Err(StoreError::Conflict);
                }
                (existing, transcript)
            }
            None => {
                self.evict_if_full(&mut state)?;
                (Vec::new(), None)
            }
        };
        push_bounded(&mut records, record.clone());
        // Strictly increasing, so two writes within one clock tick keep their order.
        state.last_stored = SystemTime::now().max(state.last_stored + Duration::from_millis(1));
        let stored = state.last_stored;
        let cached_entry = summary(&records, None).map(|s| (owner.map(str::to_owned), s));
        let document = Document::new(owner, records, transcript);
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
                let parsed = match self.load_doc(&id) {
                    Ok(Some(doc)) => {
                        let (owner, records, _) = doc.into_parts();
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
        match self.load_doc(conversation_id)? {
            Some(stored) if scope.admits(stored.owner()) => {
                self.remove(conversation_id)?;
                state.summaries.remove(conversation_id);
                Ok(())
            }
            _ => Ok(()),
        }
    }
}

impl TranscriptStore for FileStore {
    fn load(
        &self,
        conversation_id: &str,
        owner: Option<&str>,
    ) -> Result<Option<Transcript>, StoreError> {
        let _guard = self.lock();
        Ok(match self.load_doc(conversation_id)? {
            Some(stored) if stored.owner() == owner => stored.into_parts().2,
            _ => None,
        })
    }

    fn save(
        &self,
        conversation_id: &str,
        transcript: Transcript,
        owner: Option<&str>,
    ) -> Result<(), StoreError> {
        if !is_id(conversation_id) {
            return Err(StoreError::Failed);
        }
        let mut state = self.lock();
        let records = match self.load_doc(conversation_id)? {
            Some(stored) if stored.owner() != owner => return Err(StoreError::Conflict),
            Some(stored) => {
                let (_, existing, _) = stored.into_parts();
                if existing.iter().any(|r| r.mode == Mode::Byok) {
                    return Err(StoreError::Conflict);
                }
                existing
            }
            None => {
                self.evict_if_full(&mut state)?;
                Vec::new()
            }
        };
        state.last_stored = SystemTime::now().max(state.last_stored + Duration::from_millis(1));
        let stored = state.last_stored;
        let cached_entry = summary(&records, None).map(|s| (owner.map(str::to_owned), s));
        let document = Document::new(owner, records, Some(transcript));
        let len = self.write(conversation_id, &document, stored)?;
        state.summaries.insert(
            conversation_id.to_owned(),
            CachedSummary {
                modified: stored,
                len,
                entry: cached_entry,
            },
        );
        Ok(())
    }

    fn exists(&self, conversation_id: &str) -> Result<bool, StoreError> {
        let _guard = self.lock();
        Ok(self
            .load_doc(conversation_id)?
            .is_some_and(|doc| doc.has_transcript()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::types::{Message, Role, Usage};

    fn sample_record(id: &str, conversation_id: &str, mode: Mode) -> HistoryRecord {
        HistoryRecord {
            id: id.to_owned(),
            conversation_id: conversation_id.to_owned(),
            created_at: "2026-12-01T10:00:00.000Z".to_owned(),
            mode,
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
            usage_source: if mode == Mode::Byok {
                "browser".to_owned()
            } else {
                "provider".to_owned()
            },
            outcome: None,
            error_code: None,
            cost_usd: None,
        }
    }

    #[test]
    fn write_cleans_up_temp_file_on_rename_failure() {
        let dir = std::env::temp_dir().join(format!("lyra-live-fs-{}", uuid::Uuid::new_v4()));
        let store = FileStore::open(&dir, 4).unwrap();
        // Blocking destination as a directory forces fs::rename to fail after creating .tmp.
        fs::create_dir(dir.join("conv-fail01.json")).unwrap();
        let record = sample_record("record-0001", "conv-fail01", Mode::Byok);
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

    #[cfg(unix)]
    #[test]
    fn creates_private_directory_and_conversation_files() {
        use std::os::unix::fs::PermissionsExt;

        let dir = std::env::temp_dir().join(format!("lyra-live-perm-{}", uuid::Uuid::new_v4()));
        let store = FileStore::open(&dir, 4).unwrap();
        let dir_mode = fs::metadata(&dir).unwrap().permissions().mode() & 0o777;
        assert_eq!(dir_mode, 0o700, "directory must be owner-only");

        let record = sample_record("record-0001", "conv-perm01", Mode::Hosted);
        store.append(&record, Some("ada")).unwrap();
        let file_mode = fs::metadata(dir.join("conv-perm01.json"))
            .unwrap()
            .permissions()
            .mode()
            & 0o777;
        assert_eq!(file_mode, 0o600, "conversation file must be owner-only");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn rejects_oversized_conversation_files_before_reading() {
        let dir = std::env::temp_dir().join(format!("lyra-live-cap-{}", uuid::Uuid::new_v4()));
        let store = FileStore::open(&dir, 4).unwrap();
        let path = dir.join("conv-huge01.json");
        let file = fs::File::create(&path).unwrap();
        file.set_len(MAX_FILE_BYTES + 1).unwrap();
        drop(file);
        assert_eq!(
            store.read("conv-huge01", OwnerScope::Any),
            Err(StoreError::Failed)
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn persists_transcripts_across_restarts_and_blocks_byok_hijack() {
        let dir = std::env::temp_dir().join(format!("lyra-live-tr-{}", uuid::Uuid::new_v4()));
        let store = FileStore::open(&dir, 4).unwrap();
        let initial = Transcript::default();
        store.save("conv-state01", initial, Some("ada")).unwrap();
        assert!(store.exists("conv-state01").unwrap());
        assert_eq!(store.load("conv-state01", Some("bob")).unwrap(), None);
        assert_eq!(
            store.load("conv-state01", Some("ada")).unwrap(),
            Some(Transcript::default())
        );
        // BYOK append against a conversation with an active transcript must conflict.
        let byok = sample_record("record-0001", "conv-state01", Mode::Byok);
        assert_eq!(store.append(&byok, Some("ada")), Err(StoreError::Conflict));
        assert_eq!(store.append(&byok, None), Err(StoreError::Conflict));

        // Update transcript and append a hosted turn; both survive reopen.
        let transcript = Transcript {
            history: vec![
                Message::text(Role::User, "hello"),
                Message::text(Role::Assistant, "world"),
            ],
            revision: 2,
        };
        store
            .save("conv-state01", transcript.clone(), Some("ada"))
            .unwrap();
        let hosted = sample_record("record-0002", "conv-state01", Mode::Hosted);
        store.append(&hosted, Some("ada")).unwrap();

        let reopened = FileStore::open(&dir, 4).unwrap();
        assert_eq!(
            reopened.load("conv-state01", Some("ada")).unwrap(),
            Some(transcript)
        );
        assert_eq!(
            reopened
                .read("conv-state01", OwnerScope::Owned(Some("ada")))
                .unwrap()
                .len(),
            1
        );
        assert!(reopened.exists("conv-state01").unwrap());
        reopened
            .delete("conv-state01", OwnerScope::Owned(Some("ada")))
            .unwrap();
        assert!(!reopened.exists("conv-state01").unwrap());
        let _ = fs::remove_dir_all(&dir);
    }
}
