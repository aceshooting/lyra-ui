//! A small file-backed conversation store: one JSON file of records per conversation in one
//! directory, written atomically (temporary file, then rename). The file times give the order:
//! conversations are listed by when they were last stored to, and past `max_conversations` the
//! one stored to longest ago is deleted. Each file keeps the last 50 records. Meant for one process
//! and modest volumes; a site with real traffic brings its own database behind
//! [`ConversationStore`].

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

/// A directory of per-conversation JSON files.
#[derive(Debug)]
pub struct FileStore {
    dir: PathBuf,
    max_conversations: usize,
    /// Serializes every access; holds the time given to the file written last.
    last_stored: Mutex<SystemTime>,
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
            last_stored: Mutex::new(SystemTime::UNIX_EPOCH),
        })
    }

    fn lock(&self) -> MutexGuard<'_, SystemTime> {
        self.last_stored.lock().expect("file store lock poisoned")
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

    /// Every conversation id, the one stored to last first.
    fn ids(&self) -> Result<Vec<String>, StoreError> {
        let mut found: Vec<(SystemTime, String)> = fs::read_dir(&self.dir)
            .map_err(|_| StoreError::Failed)?
            .flatten()
            .filter_map(|entry| {
                let name = entry.file_name();
                let id = name.to_str()?.strip_suffix(".json")?;
                let stored = entry.metadata().ok()?.modified().ok()?;
                is_id(id).then(|| (stored, id.to_owned()))
            })
            .collect();
        found.sort_by(|a, b| b.cmp(a));
        Ok(found.into_iter().map(|(_, id)| id).collect())
    }

    fn remove(&self, id: &str) -> Result<(), StoreError> {
        match self.path(id).map(fs::remove_file) {
            Some(Err(error)) if error.kind() != ErrorKind::NotFound => Err(StoreError::Failed),
            _ => Ok(()),
        }
    }

    fn write(&self, id: &str, document: &Document, stored: SystemTime) -> Result<(), StoreError> {
        let path = self.path(id).ok_or(StoreError::Failed)?;
        let temporary = self.dir.join(format!(".{id}.tmp"));
        let bytes = serde_json::to_vec(document).map_err(|_| StoreError::Failed)?;
        let mut file = fs::File::create(&temporary).map_err(|_| StoreError::Failed)?;
        file.write_all(&bytes)
            .and_then(|()| file.set_modified(stored))
            .and_then(|()| file.sync_all())
            .and_then(|()| fs::rename(&temporary, &path))
            .map_err(|_| StoreError::Failed)
    }
}

impl ConversationStore for FileStore {
    fn append(&self, record: &HistoryRecord, owner: Option<&str>) -> Result<(), StoreError> {
        let mut last_stored = self.lock();
        let id = &record.conversation_id;
        let mut records = match self.load(id)? {
            Some(stored) if stored.owner() != owner => return Err(StoreError::Conflict),
            Some(stored) => stored.into_records(),
            None => {
                for stale in self.ids()?.iter().skip(self.max_conversations - 1) {
                    self.remove(stale)?;
                }
                Vec::new()
            }
        };
        push_bounded(&mut records, record.clone());
        // Strictly increasing, so two writes within one clock tick keep their order.
        *last_stored = SystemTime::now().max(*last_stored + Duration::from_millis(1));
        let document = match owner {
            None => Document::Unowned(records),
            Some(owner) => Document::Owned {
                owner: owner.to_owned(),
                records,
            },
        };
        self.write(id, &document, *last_stored)
    }

    fn list(
        &self,
        query: ListQuery,
        scope: OwnerScope<'_>,
    ) -> Result<Vec<HistorySummary>, StoreError> {
        let _guard = self.lock();
        self.ids()?
            .iter()
            .filter_map(|id| match self.records(id, scope) {
                Ok(records) => summary(&records, query.mode).map(Ok),
                Err(error) => Some(Err(error)),
            })
            .skip(query.offset)
            .take(query.limit)
            .collect()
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
        let _guard = self.lock();
        match self.load(conversation_id)? {
            Some(stored) if scope.admits(stored.owner()) => self.remove(conversation_id),
            _ => Ok(()),
        }
    }
}
