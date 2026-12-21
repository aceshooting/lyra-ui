//! A small file-backed conversation store: one JSON file of records per conversation in one
//! directory, written atomically (temporary file, then rename). Past `max_conversations` the
//! least recently updated conversation is deleted. Meant for one process and modest volumes; a
//! site with real traffic brings its own database behind [`ConversationStore`].

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use crate::history::{
    ConversationStore, HistoryRecord, HistorySummary, ListQuery, StoreError, is_id, summarize,
};

/// A directory of per-conversation JSON files.
#[derive(Debug)]
pub struct FileStore {
    dir: PathBuf,
    max_conversations: usize,
    lock: Mutex<()>,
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
            lock: Mutex::new(()),
        })
    }

    fn path(&self, id: &str) -> Option<PathBuf> {
        is_id(id).then(|| self.dir.join(format!("{id}.json")))
    }

    fn load(&self, id: &str) -> Result<Vec<HistoryRecord>, StoreError> {
        let Some(path) = self.path(id) else {
            return Ok(Vec::new());
        };
        match fs::read(&path) {
            Ok(bytes) => serde_json::from_slice(&bytes).map_err(|_| StoreError::Failed),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(Vec::new()),
            Err(_) => Err(StoreError::Failed),
        }
    }

    fn all(&self) -> Result<Vec<Vec<HistoryRecord>>, StoreError> {
        let entries = fs::read_dir(&self.dir).map_err(|_| StoreError::Failed)?;
        let mut out = Vec::new();
        for entry in entries.flatten() {
            let name = entry.file_name();
            let Some(id) = name.to_str().and_then(|n| n.strip_suffix(".json")) else {
                continue;
            };
            let records = self.load(id)?;
            if !records.is_empty() {
                out.push(records);
            }
        }
        Ok(out)
    }

    fn write(&self, id: &str, records: &[HistoryRecord]) -> Result<(), StoreError> {
        let path = self.path(id).ok_or(StoreError::Failed)?;
        let temporary = self.dir.join(format!(".{id}.tmp"));
        let bytes = serde_json::to_vec(records).map_err(|_| StoreError::Failed)?;
        let mut file = fs::File::create(&temporary).map_err(|_| StoreError::Failed)?;
        file.write_all(&bytes)
            .and_then(|()| file.sync_all())
            .map_err(|_| StoreError::Failed)?;
        fs::rename(&temporary, &path).map_err(|_| StoreError::Failed)
    }
}

impl ConversationStore for FileStore {
    fn append(&self, record: &HistoryRecord, _owner: Option<&str>) -> Result<(), StoreError> {
        let _guard = self.lock.lock().expect("file store lock poisoned");
        let mut records = self.load(&record.conversation_id)?;
        if records.is_empty() {
            let mut all = self.all()?;
            if all.len() >= self.max_conversations {
                all.sort_by(|a, b| {
                    a.last()
                        .map(|r| &r.created_at)
                        .cmp(&b.last().map(|r| &r.created_at))
                });
                for stale in all.iter().take(all.len() + 1 - self.max_conversations) {
                    if let Some(path) = stale.first().and_then(|r| self.path(&r.conversation_id)) {
                        let _ = fs::remove_file(path);
                    }
                }
            }
        }
        records.push(record.clone());
        self.write(&record.conversation_id, &records)
    }

    fn list(&self, query: ListQuery) -> Result<Vec<HistorySummary>, StoreError> {
        let _guard = self.lock.lock().expect("file store lock poisoned");
        Ok(summarize(self.all()?, query))
    }

    fn read(&self, conversation_id: &str) -> Result<Vec<HistoryRecord>, StoreError> {
        let _guard = self.lock.lock().expect("file store lock poisoned");
        self.load(conversation_id)
    }

    fn delete(&self, conversation_id: &str) -> Result<(), StoreError> {
        let _guard = self.lock.lock().expect("file store lock poisoned");
        match self.path(conversation_id).map(fs::remove_file) {
            Some(Err(error)) if error.kind() != std::io::ErrorKind::NotFound => {
                Err(StoreError::Failed)
            }
            _ => Ok(()),
        }
    }
}
