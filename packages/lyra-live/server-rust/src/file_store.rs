//! A small file-backed conversation and transcript store: one JSON file per conversation in one
//! directory, written atomically (temporary file, then rename) with owner-only permissions on
//! Unix. The file times give the order: conversations are listed by when they were last stored to,
//! and past `max_conversations` the one stored to longest ago is deleted. Each file keeps the last
//! 50 records and, in stateful mode, the conversation's transcript. Meant for one process and
//! modest volumes; a site with real traffic brings its own database behind [`ConversationStore`]
//! and [`TranscriptStore`].

use std::collections::{HashMap, HashSet};
use std::fmt;
use std::fs;
use std::io::{BufReader, ErrorKind, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, SystemTime};

use serde::de::value::MapAccessDeserializer;
use serde::de::{IgnoredAny, MapAccess, SeqAccess, Visitor};
use serde::{Deserialize, Deserializer, Serialize};

use crate::history::{
    ConversationStore, HistoryRecord, HistorySummary, ListQuery, Mode, OwnerScope, StoreError,
    Transcript, TranscriptStore, is_id, push_bounded, summary,
};

/// Default upper bound on any single conversation file, written or read (50 × 512 KiB records + transcript).
const MAX_FILE_BYTES: u64 = 32 * 1024 * 1024;

/// One conversation's file: a plain array of records when nobody owns it and there is no
/// transcript, or an envelope holding owner, records and optional transcript.
#[derive(Debug, Serialize)]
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

/// Wire shape of [`Document::Envelope`] while reading: unknown members are refused and an empty
/// `{}` with none of `owner`, `records` or `transcript` is rejected so unrelated JSON files in the
/// directory are never mistaken for empty unowned conversations.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RawEnvelope {
    #[serde(default)]
    owner: Option<String>,
    #[serde(default)]
    records: Option<Vec<HistoryRecord>>,
    #[serde(default)]
    transcript: Option<Transcript>,
}

impl<'de> Deserialize<'de> for Document {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        struct DocumentVisitor;

        impl<'de> Visitor<'de> for DocumentVisitor {
            type Value = Document;

            fn expecting(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
                formatter.write_str("a conversation document")
            }

            fn visit_seq<A: SeqAccess<'de>>(self, seq: A) -> Result<Document, A::Error> {
                let records = Vec::<HistoryRecord>::deserialize(
                    serde::de::value::SeqAccessDeserializer::new(seq),
                )?;
                Ok(Document::Unowned(records))
            }

            fn visit_map<A: MapAccess<'de>>(self, map: A) -> Result<Document, A::Error> {
                let raw = RawEnvelope::deserialize(MapAccessDeserializer::new(map))?;
                if raw.owner.is_none() && raw.records.is_none() && raw.transcript.is_none() {
                    return Err(serde::de::Error::custom(
                        "conversation envelope must contain owner, records, or transcript",
                    ));
                }
                Ok(Document::Envelope {
                    owner: raw.owner,
                    records: raw.records.unwrap_or_default(),
                    transcript: raw.transcript,
                })
            }
        }

        deserializer.deserialize_any(DocumentVisitor)
    }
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

/// Longest member name or owner [`Bounded`] lets through: `identify` names have at most 200
/// characters, each at most 12 bytes when escaped.
const MAX_OUTLINE_STRING_BYTES: usize = 4096;
/// Deepest nesting [`Bounded`] lets through; `serde_json` never parsed a stored value deeper.
const MAX_OUTLINE_DEPTH: usize = 256;

/// What a deletion needs to know about a file, read without keeping its records or transcript.
#[derive(Debug, PartialEq, Eq)]
struct Outline {
    owner: Option<String>,
    has_records: bool,
}

impl Outline {
    /// Reads a whole document in constant memory. Anything but one complete document with at most
    /// one, well-typed owner fails, so that an owner is never guessed.
    fn read(reader: impl Read) -> Result<Self, StoreError> {
        serde_json::from_reader(Bounded::new(reader)).map_err(|_| StoreError::Failed)
    }
}

impl<'de> Deserialize<'de> for Outline {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        struct OutlineVisitor;

        impl<'de> Visitor<'de> for OutlineVisitor {
            type Value = Outline;

            fn expecting(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
                formatter.write_str("a conversation document")
            }

            fn visit_seq<A: SeqAccess<'de>>(self, seq: A) -> Result<Outline, A::Error> {
                Ok(Outline {
                    owner: None,
                    has_records: skip_items(seq)?,
                })
            }

            fn visit_map<A: MapAccess<'de>>(self, map: A) -> Result<Outline, A::Error> {
                let envelope = EnvelopeOutline::deserialize(MapAccessDeserializer::new(map))?;
                if envelope.owner.is_none()
                    && envelope.records.is_none()
                    && envelope.transcript.is_none()
                {
                    return Err(serde::de::Error::custom(
                        "conversation envelope must contain owner, records, or transcript",
                    ));
                }
                Ok(Outline {
                    owner: envelope.owner,
                    has_records: envelope.records.is_some_and(|records| records.0),
                })
            }
        }

        deserializer.deserialize_any(OutlineVisitor)
    }
}

/// [`Document::Envelope`] with its bodies skipped.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct EnvelopeOutline {
    #[serde(default)]
    owner: Option<String>,
    #[serde(default)]
    records: Option<SkippedRecords>,
    #[serde(default)]
    transcript: Option<IgnoredAny>,
}

/// Whether a skipped record array held anything.
#[derive(Default)]
struct SkippedRecords(bool);

impl<'de> Deserialize<'de> for SkippedRecords {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        struct RecordsVisitor;

        impl<'de> Visitor<'de> for RecordsVisitor {
            type Value = SkippedRecords;

            fn expecting(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
                formatter.write_str("an array of records")
            }

            fn visit_seq<A: SeqAccess<'de>>(self, seq: A) -> Result<SkippedRecords, A::Error> {
                skip_items(seq).map(SkippedRecords)
            }
        }

        deserializer.deserialize_seq(RecordsVisitor)
    }
}

/// Skips an array to its end; whether it held anything.
fn skip_items<'de, A: SeqAccess<'de>>(mut seq: A) -> Result<bool, A::Error> {
    let mut any = false;
    while seq.next_element::<IgnoredAny>()?.is_some() {
        any = true;
    }
    Ok(any)
}

/// A JSON reader that fails before the parser could buffer without limit: `serde_json` skips
/// strings unbuffered but keeps the member names and the owner, the only strings directly inside
/// the document, and one byte for each open bracket.
struct Bounded<R> {
    inner: R,
    depth: usize,
    /// Bytes of the string being read, when inside one.
    string: Option<usize>,
    escaped: bool,
}

impl<R> Bounded<R> {
    fn new(inner: R) -> Self {
        Self {
            inner,
            depth: 0,
            string: None,
            escaped: false,
        }
    }

    /// Whether the document stays within the bounds after `byte`.
    fn admit(&mut self, byte: u8) -> bool {
        if let Some(length) = self.string {
            let closes = byte == b'"' && !self.escaped;
            self.escaped = byte == b'\\' && !self.escaped;
            self.string = (!closes).then_some(length + 1);
            return self.depth > 1 || length < MAX_OUTLINE_STRING_BYTES;
        }
        match byte {
            b'"' => self.string = Some(0),
            b'[' | b'{' => self.depth += 1,
            b']' | b'}' => self.depth = self.depth.saturating_sub(1),
            _ => {}
        }
        self.depth <= MAX_OUTLINE_DEPTH
    }
}

impl<R: Read> Read for Bounded<R> {
    fn read(&mut self, buffer: &mut [u8]) -> std::io::Result<usize> {
        let count = self.inner.read(buffer)?;
        if buffer[..count].iter().all(|&byte| self.admit(byte)) {
            Ok(count)
        } else {
            Err(ErrorKind::InvalidData.into())
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum EntryKind {
    /// A valid store document that counts toward `max_conversations` and may be evicted.
    Document,
    /// A file that is not a valid store document; left untouched by reads, writes, deletes and eviction.
    Foreign,
}

#[derive(Debug, Clone)]
struct CachedSummary {
    modified: SystemTime,
    len: u64,
    kind: EntryKind,
    /// `None` caches an empty, oversized, or foreign file until its metadata changes.
    entry: Option<(Option<String>, HistorySummary)>,
}

struct DirEntry {
    modified: SystemTime,
    len: u64,
    is_dir: bool,
    id: String,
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
    max_file_bytes: u64,
    /// Serializes every access; holds the last write time and an mtime-validated listing cache.
    state: Mutex<FileState>,
    #[cfg(test)]
    inspect_reads: std::sync::atomic::AtomicUsize,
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
        // Dropped conversations that a crash left behind.
        for entry in fs::read_dir(&dir).into_iter().flatten().flatten() {
            let name = entry.file_name();
            let id = name.to_str().and_then(|name| name.strip_prefix('.'));
            if id.is_some_and(|id| id.ends_with(".evicted")) {
                let _ = fs::remove_file(entry.path());
            }
        }
        Ok(Self {
            dir,
            max_conversations: max_conversations.max(1),
            max_file_bytes: MAX_FILE_BYTES,
            state: Mutex::new(FileState {
                last_stored: SystemTime::UNIX_EPOCH,
                summaries: HashMap::new(),
            }),
            #[cfg(test)]
            inspect_reads: std::sync::atomic::AtomicUsize::new(0),
        })
    }

    /// Lowers the file limit, so that tests reach it with small files.
    #[doc(hidden)]
    #[must_use]
    pub fn with_max_file_bytes(mut self, max_file_bytes: u64) -> Self {
        self.max_file_bytes = max_file_bytes;
        self
    }

    fn lock(&self) -> MutexGuard<'_, FileState> {
        self.state.lock().expect("file store lock poisoned")
    }

    fn path(&self, id: &str) -> Option<PathBuf> {
        is_id(id).then(|| self.file_path(id))
    }

    /// A conversation's file and its length, `None` when there is none.
    fn open_file(&self, id: &str) -> Result<Option<(fs::File, u64)>, StoreError> {
        let Some(path) = self.path(id) else {
            return Ok(None);
        };
        let file = match fs::File::open(&path) {
            Ok(file) => file,
            Err(error) if error.kind() == ErrorKind::NotFound => return Ok(None),
            Err(_) => return Err(StoreError::Failed),
        };
        let len = file.metadata().map_err(|_| StoreError::Failed)?.len();
        Ok(Some((file, len)))
    }

    /// The outline of a file of any size, so an owner can delete one past the file limit.
    fn outline(&self, id: &str) -> Result<Option<Outline>, StoreError> {
        match self.open_file(id)? {
            Some((file, len)) if len > self.max_file_bytes => {
                Outline::read(BufReader::new(file)).map(Some)
            }
            Some(_) => Ok(self.load_doc(id)?.map(|stored| {
                let (owner, records, _) = stored.into_parts();
                Outline {
                    owner,
                    has_records: !records.is_empty(),
                }
            })),
            None => Ok(None),
        }
    }

    fn load_doc(&self, id: &str) -> Result<Option<Document>, StoreError> {
        let Some((file, len)) = self.open_file(id)? else {
            return Ok(None);
        };
        if len > self.max_file_bytes {
            return Err(StoreError::Failed);
        }
        let mut bytes = Vec::with_capacity(usize::try_from(len).unwrap_or(0));
        file.take(self.max_file_bytes.saturating_add(1))
            .read_to_end(&mut bytes)
            .map_err(|_| StoreError::Failed)?;
        if bytes.len() as u64 > self.max_file_bytes {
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

    /// Every conversation-shaped entry with its metadata, the one stored to last first.
    fn entries(&self) -> Result<Vec<DirEntry>, StoreError> {
        let mut found: Vec<DirEntry> = fs::read_dir(&self.dir)
            .map_err(|_| StoreError::Failed)?
            .flatten()
            .filter_map(|entry| {
                let name = entry.file_name();
                let id = name.to_str()?.strip_suffix(".json")?;
                let meta = entry.metadata().ok()?;
                let stored = meta.modified().ok()?;
                is_id(id).then(|| DirEntry {
                    modified: stored,
                    len: meta.len(),
                    is_dir: meta.is_dir(),
                    id: id.to_owned(),
                })
            })
            .collect();
        found.sort_by(|a, b| b.modified.cmp(&a.modified).then_with(|| b.id.cmp(&a.id)));
        Ok(found)
    }

    /// Classifies a directory entry from what was written in it, caching the result by
    /// `(modified, len)` so later writes and listings do not re-read unchanged files.
    fn inspect_entry(&self, state: &mut FileState, entry: &DirEntry) -> EntryKind {
        if entry.is_dir {
            // Directories cannot be evicted like regular files; keep them in the eviction set so
            // failed room-reclamation still refuses the write instead of silently growing.
            return EntryKind::Document;
        }
        if let Some(cached) = state.summaries.get(&entry.id)
            && cached.modified == entry.modified
            && cached.len == entry.len
        {
            return cached.kind;
        }
        #[cfg(test)]
        self.inspect_reads
            .fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        let (kind, parsed) = if entry.len > self.max_file_bytes {
            let valid = match self.open_file(&entry.id) {
                Ok(Some((file, _))) => Outline::read(BufReader::new(file)).is_ok(),
                _ => false,
            };
            (
                if valid {
                    EntryKind::Document
                } else {
                    EntryKind::Foreign
                },
                None,
            )
        } else {
            match self.load_doc(&entry.id) {
                Ok(Some(doc)) => {
                    let (owner, records, _) = doc.into_parts();
                    (
                        EntryKind::Document,
                        summary(&records, None).map(|s| (owner, s)),
                    )
                }
                Ok(None) => return EntryKind::Foreign,
                Err(_) => (EntryKind::Foreign, None),
            }
        };
        state.summaries.insert(
            entry.id.clone(),
            CachedSummary {
                modified: entry.modified,
                len: entry.len,
                kind,
                entry: parsed,
            },
        );
        kind
    }

    fn remove(&self, id: &str) -> Result<(), StoreError> {
        match self.path(id).map(fs::remove_file) {
            Some(Err(error)) if error.kind() != ErrorKind::NotFound => Err(StoreError::Failed),
            _ => Ok(()),
        }
    }

    /// Writes a conversation and, for one that is `added`, then drops the oldest beyond the limit:
    /// a refused write costs no stored conversation. The limit holds whatever fails: an added one
    /// is refused when the stored ones cannot be listed, and not kept when no room can be made.
    /// Foreign files in the directory are neither counted nor evicted.
    fn write_within_limit(
        &self,
        state: &mut FileState,
        id: &str,
        document: &Document,
        stored: SystemTime,
        added: bool,
    ) -> Result<u64, StoreError> {
        let others = if added {
            let all = self.entries()?;
            let mut kept = Vec::new();
            for entry in all {
                // A dangling link under this name is listed too, and the write replaces it.
                if entry.id == id {
                    continue;
                }
                if self.inspect_entry(state, &entry) == EntryKind::Document {
                    kept.push(entry);
                }
            }
            kept
        } else {
            Vec::new()
        };
        let len = self.write(id, document, stored)?;
        // Renamed first, oldest first, and deleted once every one of them could be.
        let mut aside: Vec<&str> = Vec::new();
        for entry in others.iter().skip(self.max_conversations - 1).rev() {
            let stale = entry.id.as_str();
            if let Err(error) = self.set_aside(stale) {
                for other in aside {
                    let _ = fs::rename(self.aside_path(other), self.file_path(other));
                }
                let _ = self.remove(id);
                return Err(error);
            }
            aside.push(stale);
        }
        for stale in aside {
            let _ = fs::remove_file(self.aside_path(stale));
            state.summaries.remove(stale);
        }
        Ok(len)
    }

    fn file_path(&self, id: &str) -> PathBuf {
        self.dir.join(format!("{id}.json"))
    }

    /// Where a conversation to be dropped waits until all of them can be; never listed.
    fn aside_path(&self, id: &str) -> PathBuf {
        self.dir.join(format!(".{id}.evicted"))
    }

    /// Deletes what a failed eviction left of a conversation, for its owner only.
    fn remove_aside(&self, id: &str, scope: OwnerScope<'_>) -> Result<(), StoreError> {
        if !is_id(id) {
            return Ok(());
        }
        let path = self.aside_path(id);
        let file = match fs::File::open(&path) {
            Ok(file) => file,
            Err(error) if error.kind() == ErrorKind::NotFound => return Ok(()),
            Err(_) => return Err(StoreError::Failed),
        };
        if scope.admits(Outline::read(BufReader::new(file))?.owner.as_deref()) {
            fs::remove_file(&path).map_err(|_| StoreError::Failed)?;
        }
        Ok(())
    }

    fn set_aside(&self, id: &str) -> Result<(), StoreError> {
        let path = self.file_path(id);
        match fs::symlink_metadata(&path) {
            Ok(meta) if !meta.is_dir() => {}
            Err(error) if error.kind() == ErrorKind::NotFound => return Ok(()),
            _ => return Err(StoreError::Failed),
        }
        fs::rename(&path, self.aside_path(id)).map_err(|_| StoreError::Failed)
    }

    fn write(&self, id: &str, document: &Document, stored: SystemTime) -> Result<u64, StoreError> {
        let path = self.path(id).ok_or(StoreError::Failed)?;
        let temporary = self.dir.join(format!(".{id}.tmp"));
        let bytes = serde_json::to_vec(document).map_err(|_| StoreError::Failed)?;
        // A larger file could not be read back.
        if bytes.len() as u64 > self.max_file_bytes {
            return Err(StoreError::Failed);
        }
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
        let loaded = self.load_doc(id)?;
        let added = loaded.is_none();
        let (mut records, transcript) = match loaded {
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
            None => (Vec::new(), None),
        };
        push_bounded(&mut records, record.clone());
        // Strictly increasing, so two writes within one clock tick keep their order.
        state.last_stored = SystemTime::now().max(state.last_stored + Duration::from_millis(1));
        let stored = state.last_stored;
        let cached_entry = summary(&records, None).map(|s| (owner.map(str::to_owned), s));
        let document = Document::new(owner, records, transcript);
        let len = self.write_within_limit(&mut state, id, &document, stored, added)?;
        state.summaries.insert(
            id.clone(),
            CachedSummary {
                modified: stored,
                len,
                kind: EntryKind::Document,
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
        let live: HashSet<&str> = entries.iter().map(|entry| entry.id.as_str()).collect();
        state.summaries.retain(|id, _| live.contains(id.as_str()));

        let mut out = Vec::new();
        let mut skipped = 0usize;
        for entry in &entries {
            // Foreign, unreadable, empty, or oversized files are skipped so other callers keep
            // their history.
            if self.inspect_entry(&mut state, entry) != EntryKind::Document {
                continue;
            }
            let Some((owner, sum)) = state
                .summaries
                .get(&entry.id)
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

    fn contains(&self, conversation_id: &str, scope: OwnerScope<'_>) -> Result<bool, StoreError> {
        let _guard = self.lock();
        Ok(self
            .outline(conversation_id)?
            .is_some_and(|stored| stored.has_records && scope.admits(stored.owner.as_deref())))
    }

    fn delete(&self, conversation_id: &str, scope: OwnerScope<'_>) -> Result<(), StoreError> {
        let mut state = self.lock();
        match self.outline(conversation_id)? {
            Some(stored) if scope.admits(stored.owner.as_deref()) => {
                self.remove(conversation_id)?;
                state.summaries.remove(conversation_id);
            }
            _ => {}
        }
        self.remove_aside(conversation_id, scope)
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
        let loaded = self.load_doc(conversation_id)?;
        let added = loaded.is_none();
        let records = match loaded {
            Some(stored) if stored.owner() != owner => return Err(StoreError::Conflict),
            Some(stored) => {
                let (_, existing, _) = stored.into_parts();
                if existing.iter().any(|r| r.mode == Mode::Byok) {
                    return Err(StoreError::Conflict);
                }
                existing
            }
            None => Vec::new(),
        };
        state.last_stored = SystemTime::now().max(state.last_stored + Duration::from_millis(1));
        let stored = state.last_stored;
        let cached_entry = summary(&records, None).map(|s| (owner.map(str::to_owned), s));
        let document = Document::new(owner, records, Some(transcript));
        let len = self.write_within_limit(&mut state, conversation_id, &document, stored, added)?;
        state.summaries.insert(
            conversation_id.to_owned(),
            CachedSummary {
                modified: stored,
                len,
                kind: EntryKind::Document,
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

    /// The file limit of the stores that test it.
    const SMALL_LIMIT: u64 = 4096;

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
            truncated: false,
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
    fn limits_a_file_to_the_documented_size_by_default() {
        let dir = std::env::temp_dir().join(format!("lyra-live-def-{}", uuid::Uuid::new_v4()));
        let store = FileStore::open(&dir, 4).unwrap();
        assert_eq!(store.max_file_bytes, 32 * 1024 * 1024);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn rejects_oversized_conversation_files_before_reading() {
        let dir = std::env::temp_dir().join(format!("lyra-live-cap-{}", uuid::Uuid::new_v4()));
        let store = FileStore::open(&dir, 4)
            .unwrap()
            .with_max_file_bytes(SMALL_LIMIT);
        let path = dir.join("conv-huge01.json");
        let file = fs::File::create(&path).unwrap();
        file.set_len(SMALL_LIMIT + 1).unwrap();
        drop(file);
        assert_eq!(
            store.read("conv-huge01", OwnerScope::Any),
            Err(StoreError::Failed)
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn refuses_an_oversized_write_and_keeps_the_earlier_file() {
        let dir = std::env::temp_dir().join(format!("lyra-live-big-{}", uuid::Uuid::new_v4()));
        let store = FileStore::open(&dir, 4)
            .unwrap()
            .with_max_file_bytes(SMALL_LIMIT);
        let first = sample_record("record-0001", "conv-big0001", Mode::Hosted);
        store.append(&first, Some("ada")).unwrap();
        let mut large = sample_record("record-0002", "conv-big0001", Mode::Hosted);
        large.reply = "x".repeat(usize::try_from(SMALL_LIMIT).unwrap());
        assert_eq!(store.append(&large, Some("ada")), Err(StoreError::Failed));

        let scope = OwnerScope::Owned(Some("ada"));
        assert_eq!(store.read("conv-big0001", scope), Ok(vec![first]));
        store.delete("conv-big0001", scope).unwrap();
        assert_eq!(store.read("conv-big0001", scope), Ok(Vec::new()));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_refused_new_conversation_costs_no_stored_one() {
        let dir = std::env::temp_dir().join(format!("lyra-live-full-{}", uuid::Uuid::new_v4()));
        let store = FileStore::open(&dir, 1)
            .unwrap()
            .with_max_file_bytes(SMALL_LIMIT);
        let first = sample_record("record-0001", "conv-full001", Mode::Hosted);
        store.append(&first, None).unwrap();
        let mut large = sample_record("record-0002", "conv-full002", Mode::Hosted);
        large.reply = "x".repeat(usize::try_from(SMALL_LIMIT).unwrap());
        assert_eq!(store.append(&large, None), Err(StoreError::Failed));
        assert_eq!(store.read("conv-full001", OwnerScope::Any), Ok(vec![first]));

        let next = sample_record("record-0003", "conv-full003", Mode::Hosted);
        store.append(&next, None).unwrap();
        assert_eq!(
            store.read("conv-full001", OwnerScope::Any),
            Ok(Vec::new()),
            "a stored one replaces the oldest"
        );
        assert_eq!(store.read("conv-full003", OwnerScope::Any), Ok(vec![next]));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_new_conversation_without_room_is_refused() {
        let dir = std::env::temp_dir().join(format!("lyra-live-room-{}", uuid::Uuid::new_v4()));
        let store = FileStore::open(&dir, 1).unwrap();
        // A folder with the name of a stored conversation cannot be removed like a file.
        let stuck = dir.join("conv-stuck01.json");
        fs::create_dir(&stuck).unwrap();
        let record = sample_record("record-0001", "conv-room0001", Mode::Hosted);
        assert_eq!(store.append(&record, None), Err(StoreError::Failed));
        assert_eq!(
            store.save("conv-room0002", Transcript::default(), None),
            Err(StoreError::Failed)
        );
        assert_eq!(store.read("conv-room0001", OwnerScope::Any), Ok(Vec::new()));
        assert_eq!(store.exists("conv-room0002"), Ok(false));
        fs::remove_dir(&stuck).unwrap();
        store.append(&record, None).unwrap();
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_new_conversation_refused_for_room_costs_no_stored_one() {
        for stuck_is_newest in [false, true] {
            let dir =
                std::env::temp_dir().join(format!("lyra-live-order-{}", uuid::Uuid::new_v4()));
            let wide = FileStore::open(&dir, 8).unwrap();
            let kept = ["conv-kept0001", "conv-kept0002", "conv-kept0003"]
                .map(|id| sample_record("record-0001", id, Mode::Hosted));
            let stuck = dir.join("conv-stuck01.json");
            if !stuck_is_newest {
                fs::create_dir(&stuck).unwrap();
            }
            for (age, record) in (1..).zip(&kept) {
                wide.append(record, None).unwrap();
                let file = fs::File::options()
                    .write(true)
                    .open(dir.join(format!("{}.json", record.conversation_id)))
                    .unwrap();
                let seconds = Duration::from_secs(if stuck_is_newest { 1000 } else { 0 });
                file.set_modified(SystemTime::now() + Duration::from_secs(age) - seconds)
                    .unwrap();
            }
            if stuck_is_newest {
                fs::create_dir(&stuck).unwrap();
            }

            let narrow = FileStore::open(&dir, 1).unwrap();
            let incoming = sample_record("record-0002", "conv-new00001", Mode::Hosted);
            assert_eq!(narrow.append(&incoming, None), Err(StoreError::Failed));
            assert_eq!(
                narrow.read("conv-new00001", OwnerScope::Any),
                Ok(Vec::new())
            );
            for record in kept {
                assert_eq!(
                    narrow.read(&record.conversation_id, OwnerScope::Any),
                    Ok(vec![record.clone()])
                );
            }
            fs::remove_dir(&stuck).unwrap();
            narrow.append(&incoming, None).unwrap();
            assert_eq!(fs::read_dir(&dir).unwrap().count(), 1);
            let _ = fs::remove_dir_all(&dir);
        }
    }

    #[test]
    fn what_is_left_of_a_dropped_conversation_goes_with_its_owner_or_the_next_start() {
        let dir = std::env::temp_dir().join(format!("lyra-live-left-{}", uuid::Uuid::new_v4()));
        let store = FileStore::open(&dir, 1).unwrap();
        let id = "conv-left0001";
        let left = dir.join(format!(".{id}.evicted"));
        let document = Document::new(
            Some("ada"),
            vec![sample_record("record-0001", id, Mode::Hosted)],
            None,
        );
        let bytes = serde_json::to_vec(&document).unwrap();
        fs::write(&left, &bytes).unwrap();
        store.delete(id, OwnerScope::Owned(Some("bob"))).unwrap();
        assert!(left.exists());
        store.delete(id, OwnerScope::Owned(Some("ada"))).unwrap();
        assert!(!left.exists());

        fs::write(&left, &bytes).unwrap();
        let reopened = FileStore::open(&dir, 1).unwrap();
        assert!(!left.exists());
        assert_eq!(reopened.read(id, OwnerScope::Any), Ok(Vec::new()));
        let _ = fs::remove_dir_all(&dir);
    }

    #[cfg(unix)]
    #[test]
    fn a_new_conversation_replaces_a_dangling_link_of_its_name() {
        let dir = std::env::temp_dir().join(format!("lyra-live-link-{}", uuid::Uuid::new_v4()));
        let store = FileStore::open(&dir, 1).unwrap();
        let link = dir.join("conv-link0001.json");
        std::os::unix::fs::symlink(dir.join("missing.json"), link).unwrap();
        let record = sample_record("record-0001", "conv-link0001", Mode::Hosted);
        store.append(&record, None).unwrap();
        assert_eq!(
            store.read("conv-link0001", OwnerScope::Any),
            Ok(vec![record])
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[cfg(unix)]
    #[test]
    fn a_new_conversation_is_refused_when_the_stored_ones_cannot_be_listed() {
        use std::os::unix::fs::PermissionsExt;
        let dir = std::env::temp_dir().join(format!("lyra-live-list-{}", uuid::Uuid::new_v4()));
        let store = FileStore::open(&dir, 1).unwrap();
        let first = sample_record("record-0001", "conv-list0001", Mode::Hosted);
        store.append(&first, None).unwrap();
        fs::set_permissions(&dir, fs::Permissions::from_mode(0o300)).unwrap();
        // Root reads the folder whatever its mode.
        if fs::read_dir(&dir).is_err() {
            let second = sample_record("record-0002", "conv-list0002", Mode::Hosted);
            assert_eq!(store.append(&second, None), Err(StoreError::Failed));
            assert_eq!(store.read("conv-list0002", OwnerScope::Any), Ok(Vec::new()));
            // A turn of a stored conversation needs no room.
            let next = sample_record("record-0003", "conv-list0001", Mode::Hosted);
            store.append(&next, None).unwrap();
        }
        fs::set_permissions(&dir, fs::Permissions::from_mode(0o700)).unwrap();
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn deletes_an_oversized_file_only_for_its_owner() {
        let dir = std::env::temp_dir().join(format!("lyra-live-old-{}", uuid::Uuid::new_v4()));
        let store = FileStore::open(&dir, 4)
            .unwrap()
            .with_max_file_bytes(SMALL_LIMIT);
        let id = "conv-old0001";
        let path = dir.join(format!("{id}.json"));
        let mut record = sample_record("record-0001", id, Mode::Hosted);
        record.reply = "x".repeat(usize::try_from(SMALL_LIMIT).unwrap());
        let ada = OwnerScope::Owned(Some("ada"));
        let bob = OwnerScope::Owned(Some("bob"));
        let unnamed = OwnerScope::Owned(None);
        for (owner, own, others) in [
            (Some("ada"), ada, [bob, unnamed]),
            (None, unnamed, [ada, bob]),
        ] {
            let document = Document::new(owner, vec![record.clone()], None);
            fs::write(&path, serde_json::to_vec(&document).unwrap()).unwrap();
            assert_eq!(store.read(id, own), Err(StoreError::Failed));
            for other in others {
                assert_eq!(store.contains(id, other), Ok(false));
                assert_eq!(store.delete(id, other), Ok(()));
                assert!(path.exists(), "{other:?} must not delete it");
            }
            assert_eq!(store.contains(id, own), Ok(true));
            assert_eq!(store.delete(id, own), Ok(()));
            assert!(!path.exists(), "{own:?} deletes it");
        }

        // Without a readable owner nobody deletes it, whatever the scope.
        let file = fs::File::create(&path).unwrap();
        file.set_len(SMALL_LIMIT + 1).unwrap();
        drop(file);
        for scope in [OwnerScope::Any, ada, unnamed] {
            assert_eq!(store.delete(id, scope), Err(StoreError::Failed));
        }
        assert!(path.exists());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn outlines_a_document_or_fails_without_guessing_an_owner() {
        let outline = |text: &str| Outline::read(text.as_bytes());
        let found = |owner: Option<&str>, has_records| {
            Ok(Outline {
                owner: owner.map(str::to_owned),
                has_records,
            })
        };
        assert_eq!(outline("[]"), found(None, false));
        assert_eq!(outline(r#"[{"owner":"ada"}]"#), found(None, true));
        assert_eq!(
            outline(
                r#"{"records":[{"owner":"bob","reply":"]}\""}],"transcript":{},"owner":"ada"}"#
            ),
            found(Some("ada"), true)
        );
        assert_eq!(outline(r#"{"owner":"a\"da"}"#), found(Some("a\"da"), false));
        let long = "x".repeat(MAX_OUTLINE_STRING_BYTES + 1);
        assert_eq!(
            outline(&format!(
                r#"{{"owner":"ada","records":[{{"{long}":"{long}"}}]}}"#
            )),
            found(Some("ada"), true)
        );
        let deep = "[".repeat(MAX_OUTLINE_DEPTH);
        let closed = "]".repeat(MAX_OUTLINE_DEPTH);
        for refused in [
            String::new(),
            "null".to_owned(),
            "{}".to_owned(),
            r#"{"owner":null}"#.to_owned(),
            r#"{"id":"legacy-1","turns":[{"user":"keep"}]}"#.to_owned(),
            r#"{"owner":"ada","records":[{"#.to_owned(),
            r#"{"owner":"ada","records":[]} []"#.to_owned(),
            r#"{"owner":"ada","records":[],"owner":"bob"}"#.to_owned(),
            r#"{"owner":7,"records":[]}"#.to_owned(),
            r#"{"owner":"ada","records":{}}"#.to_owned(),
            r#"{"Owner":"ada","records":[]}"#.to_owned(),
            format!(r#"{{"owner":"{long}","records":[]}}"#),
            format!(r#"{{"{long}":1,"owner":"ada"}}"#),
            format!(r#"{{"owner":"ada","records":{deep}{closed}}}"#),
        ] {
            let shown: String = refused.chars().take(60).collect();
            assert_eq!(outline(&refused), Err(StoreError::Failed), "{shown}");
        }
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

    #[test]
    fn refuses_and_preserves_unrecognized_files_byte_for_byte() {
        let dir = std::env::temp_dir().join(format!("lyra-live-foreign-{}", uuid::Uuid::new_v4()));
        let store = FileStore::open(&dir, 4)
            .unwrap()
            .with_max_file_bytes(SMALL_LIMIT);

        let oversized_foreign = format!(
            r#"{{"id":"foreign-big","turns":[{{"user":"{}"}}]}}"#,
            "z".repeat(usize::try_from(SMALL_LIMIT).unwrap())
        );
        let cases: [(&str, &[u8]); 6] = [
            (
                "legacy-obj1",
                br#"{"id":"legacy-obj1","turns":[{"user":"keep me"}],"messages":[]}"#,
            ),
            ("legacy-empty", b"{}"),
            ("legacy-null", br#"{"owner":null}"#),
            ("legacy-arr1", br#"[{"id":"legacy-arr1","turns":[]}]"#),
            ("legacy-bad1", b"not json at all"),
            ("legacy-big1", oversized_foreign.as_bytes()),
        ];

        for (id, bytes) in cases {
            let path = dir.join(format!("{id}.json"));
            fs::write(&path, bytes).unwrap();
            let record = sample_record("record-0001", id, Mode::Byok);

            assert_eq!(
                store.read(id, OwnerScope::Any),
                Err(StoreError::Failed),
                "{id} read any"
            );
            assert_eq!(
                store.read(id, OwnerScope::Owned(None)),
                Err(StoreError::Failed),
                "{id} read unowned"
            );
            assert_eq!(
                store.append(&record, None),
                Err(StoreError::Failed),
                "{id} append"
            );
            assert_eq!(
                store.save(
                    id,
                    Transcript {
                        history: vec![],
                        revision: 1
                    },
                    None
                ),
                Err(StoreError::Failed),
                "{id} save"
            );
            assert_eq!(store.load(id, None), Err(StoreError::Failed), "{id} load");
            assert_eq!(store.exists(id), Err(StoreError::Failed), "{id} exists");
            assert_eq!(
                store.contains(id, OwnerScope::Owned(None)),
                Err(StoreError::Failed),
                "{id} contains"
            );
            for scope in [
                OwnerScope::Any,
                OwnerScope::Owned(None),
                OwnerScope::Owned(Some("ada")),
            ] {
                assert_eq!(
                    store.delete(id, scope),
                    Err(StoreError::Failed),
                    "{id} delete {scope:?}"
                );
            }
            assert_eq!(
                fs::read(&path).unwrap(),
                bytes,
                "{id} must stay byte-identical"
            );
        }

        // Listing skips all foreign files without failing the list and still shows real ones.
        let real = sample_record("record-real1", "conv-real01", Mode::Hosted);
        store.append(&real, Some("ada")).unwrap();
        let listed = store
            .list(
                ListQuery {
                    limit: 20,
                    offset: 0,
                    mode: None,
                },
                OwnerScope::Any,
            )
            .unwrap();
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].conversation_id, "conv-real01");
        for (id, bytes) in cases {
            assert_eq!(
                fs::read(dir.join(format!("{id}.json"))).unwrap(),
                bytes,
                "{id} must stay byte-identical after list and append"
            );
        }
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn loads_every_historical_document_form() {
        let dir = std::env::temp_dir().join(format!("lyra-live-forms-{}", uuid::Uuid::new_v4()));
        let store = FileStore::open(&dir, 16).unwrap();

        let rec_arr = sample_record("r-arr", "conv-arr001", Mode::Byok);
        let rec_owned = sample_record("r-own", "conv-own001", Mode::Hosted);
        let rec_tr = sample_record("r-tr", "conv-tr0001", Mode::Hosted);
        let rec_full = sample_record("r-full", "conv-full01", Mode::Hosted);
        let transcript = Transcript {
            history: vec![Message::text(Role::User, "hi")],
            revision: 3,
        };

        // 1. Plain unowned JSON array (both non-empty and empty).
        fs::write(
            dir.join("conv-arr001.json"),
            serde_json::to_vec(&vec![rec_arr.clone()]).unwrap(),
        )
        .unwrap();
        fs::write(dir.join("conv-arr002.json"), b"[]").unwrap();

        // 2. Owned envelope without transcript (with records, empty records, and owner-only).
        fs::write(
            dir.join("conv-own001.json"),
            serde_json::to_vec(&serde_json::json!({ "owner": "ada", "records": [rec_owned] }))
                .unwrap(),
        )
        .unwrap();
        fs::write(
            dir.join("conv-own002.json"),
            br#"{"owner":"ada","records":[]}"#,
        )
        .unwrap();
        fs::write(dir.join("conv-own003.json"), br#"{"owner":"ada"}"#).unwrap();

        // 3. Unowned envelopes: empty records only, and transcript with empty or populated records.
        fs::write(dir.join("conv-env001.json"), br#"{"records":[]}"#).unwrap();
        fs::write(
            dir.join("conv-tr0001.json"),
            serde_json::to_vec(
                &serde_json::json!({ "records": [rec_tr], "transcript": transcript }),
            )
            .unwrap(),
        )
        .unwrap();
        fs::write(
            dir.join("conv-tr0002.json"),
            serde_json::to_vec(&serde_json::json!({ "records": [], "transcript": transcript }))
                .unwrap(),
        )
        .unwrap();

        // 4. Full envelope with owner, records, and transcript.
        fs::write(
            dir.join("conv-full01.json"),
            serde_json::to_vec(&serde_json::json!({
                "owner": "ada",
                "records": [rec_full],
                "transcript": transcript,
            }))
            .unwrap(),
        )
        .unwrap();

        assert_eq!(
            store.read("conv-arr001", OwnerScope::Owned(None)),
            Ok(vec![rec_arr])
        );
        assert_eq!(
            store.read("conv-arr002", OwnerScope::Owned(None)),
            Ok(vec![])
        );
        assert_eq!(
            store.read("conv-own001", OwnerScope::Owned(Some("ada"))),
            Ok(vec![rec_owned])
        );
        assert_eq!(
            store.read("conv-own001", OwnerScope::Owned(Some("bob"))),
            Ok(vec![])
        );
        assert_eq!(
            store.read("conv-own002", OwnerScope::Owned(Some("ada"))),
            Ok(vec![])
        );
        assert_eq!(
            store.read("conv-own003", OwnerScope::Owned(Some("ada"))),
            Ok(vec![])
        );
        assert_eq!(
            store.read("conv-env001", OwnerScope::Owned(None)),
            Ok(vec![])
        );
        assert_eq!(
            store.read("conv-tr0001", OwnerScope::Owned(None)),
            Ok(vec![rec_tr])
        );
        assert_eq!(
            store.load("conv-tr0001", None),
            Ok(Some(transcript.clone()))
        );
        assert_eq!(
            store.read("conv-tr0002", OwnerScope::Owned(None)),
            Ok(vec![])
        );
        assert_eq!(
            store.load("conv-tr0002", None),
            Ok(Some(transcript.clone()))
        );
        assert_eq!(
            store.read("conv-full01", OwnerScope::Owned(Some("ada"))),
            Ok(vec![rec_full])
        );
        assert_eq!(store.load("conv-full01", Some("ada")), Ok(Some(transcript)));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn eviction_skips_foreign_files_bounds_real_documents_and_caches_classification() {
        let dir = std::env::temp_dir().join(format!("lyra-live-evict-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();

        let now = SystemTime::now();
        let set_mtime = |path: &Path, offset_secs: u64, subtract: bool| {
            let file = fs::File::options().write(true).open(path).unwrap();
            let t = if subtract {
                now - Duration::from_secs(offset_secs)
            } else {
                now + Duration::from_secs(offset_secs)
            };
            file.set_modified(t).unwrap();
        };

        // Older foreign file, newer foreign file, empty foreign object, and oversized foreign file.
        let foreign_old = br#"{"id":"foreign-old","turns":[{"user":"oldest"}]}"#;
        let foreign_new = br#"{"id":"foreign-new","turns":[{"user":"newest"}]}"#;
        let foreign_empty = b"{}";
        let foreign_big = format!(
            r#"{{"id":"foreign-big","turns":[{{"user":"{}"}}]}}"#,
            "w".repeat(usize::try_from(SMALL_LIMIT).unwrap())
        );
        let foreigns: [(&str, &[u8], u64, bool); 4] = [
            ("foreign-old1", foreign_old, 600, true),
            ("foreign-new1", foreign_new, 600, false),
            ("foreign-emp1", foreign_empty, 300, true),
            ("foreign-big1", foreign_big.as_bytes(), 500, true),
        ];
        for (id, bytes, offset, sub) in foreigns {
            let p = dir.join(format!("{id}.json"));
            fs::write(&p, bytes).unwrap();
            set_mtime(&p, offset, sub);
        }

        // One oversized valid store document (oldest real document) so we prove oversized real
        // documents still count toward max_conversations and get evicted, decided by content.
        let mut big_real = sample_record("r-big", "conv-bigreal", Mode::Hosted);
        big_real.reply = "y".repeat(usize::try_from(SMALL_LIMIT).unwrap());
        let big_real_path = dir.join("conv-bigreal.json");
        fs::write(
            &big_real_path,
            serde_json::to_vec(&Document::new(Some("ada"), vec![big_real], None)).unwrap(),
        )
        .unwrap();
        set_mtime(&big_real_path, 400, true);

        let store = FileStore::open(&dir, 2)
            .unwrap()
            .with_max_file_bytes(SMALL_LIMIT);

        // First write classifies the 5 pre-existing files once and keeps big_real + conv-real01 (2 real).
        store
            .append(
                &sample_record("r-1", "conv-real01", Mode::Hosted),
                Some("ada"),
            )
            .unwrap();
        let reads_after_first = store
            .inspect_reads
            .load(std::sync::atomic::Ordering::Relaxed);
        assert_eq!(
            reads_after_first, 5,
            "cold write classifies each pre-existing file once"
        );
        assert!(
            big_real_path.exists(),
            "2 real docs fit within max_conversations=2"
        );

        // Second write must evict the oldest real doc (conv-bigreal) without re-reading any
        // cached file (neither foreign files nor already-written real docs).
        store
            .append(
                &sample_record("r-2", "conv-real02", Mode::Hosted),
                Some("ada"),
            )
            .unwrap();
        assert_eq!(
            store
                .inspect_reads
                .load(std::sync::atomic::Ordering::Relaxed),
            reads_after_first,
            "subsequent write must not re-read cached large or foreign files"
        );
        assert!(
            !big_real_path.exists(),
            "oldest real document (even oversized) must be evicted to hold max_conversations"
        );

        // Third write evicts conv-real01 so only conv-real02 and conv-real03 remain (still <= 2).
        store
            .append(
                &sample_record("r-3", "conv-real03", Mode::Hosted),
                Some("ada"),
            )
            .unwrap();
        assert_eq!(
            store
                .inspect_reads
                .load(std::sync::atomic::Ordering::Relaxed),
            reads_after_first,
            "third write also performs zero re-reads of cached files"
        );
        assert!(!dir.join("conv-real01.json").exists());
        assert!(dir.join("conv-real02.json").exists());
        assert!(dir.join("conv-real03.json").exists());

        // Every foreign file (older, newer, empty, oversized) stays present and byte-identical.
        for (id, bytes, _, _) in foreigns {
            assert_eq!(
                fs::read(dir.join(format!("{id}.json"))).unwrap(),
                bytes,
                "{id} must survive eviction byte-identical"
            );
        }
        let _ = fs::remove_dir_all(&dir);
    }
}
