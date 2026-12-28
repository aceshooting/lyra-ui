//! One turn or deletion at a time for each stored conversation. A turn loads the transcript, asks
//! the model and saves the longer transcript: two at once would each save their own exchange over
//! the other's.

use std::collections::HashSet;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use tokio::sync::Notify;

/// How long a request waits for the one before it: enough for a turn that its reader just stopped.
pub(crate) const CLAIM_WAIT: Duration = Duration::from_secs(2);

/// A conversation id with its owner. Another caller's claim on the same id does not count, so it
/// tells nobody that the conversation exists.
type Key = (String, Option<String>);

/// The claimed conversations of a server.
#[derive(Debug, Default)]
pub(crate) struct Claims {
    held: Mutex<HashSet<Key>>,
    freed: Notify,
}

/// The right to change one conversation, until the last clone of its `Arc` is dropped. A store call
/// holds one too, so the claim outlasts a call nobody waits for any more.
#[derive(Debug)]
pub(crate) struct Claim {
    claims: Arc<Claims>,
    key: Key,
}

impl Claims {
    fn held(&self) -> MutexGuard<'_, HashSet<Key>> {
        self.held.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Claims `owner`'s conversation, or `None` when a turn still runs after [`CLAIM_WAIT`].
    pub(crate) async fn claim(
        self: &Arc<Self>,
        id: &str,
        owner: Option<&str>,
    ) -> Option<Arc<Claim>> {
        let key = (id.to_owned(), owner.map(str::to_owned));
        let free = async {
            loop {
                let mut freed = std::pin::pin!(self.freed.notified());
                // Registered before the look, so a claim that ends in between is not missed.
                freed.as_mut().enable();
                if self.held().insert(key.clone()) {
                    return;
                }
                freed.await;
            }
        };
        tokio::time::timeout(CLAIM_WAIT, free).await.ok()?;
        Some(Arc::new(Claim {
            claims: Arc::clone(self),
            key,
        }))
    }
}

impl Drop for Claim {
    fn drop(&mut self) {
        self.claims.held().remove(&self.key);
        self.claims.freed.notify_waiters();
    }
}
