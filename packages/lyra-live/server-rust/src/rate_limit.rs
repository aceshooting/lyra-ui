//! In-memory sliding-window counters for host rate limits. One process serves the traffic, so
//! process memory is the whole picture; a restart resets the windows.

use std::collections::{HashMap, VecDeque};
use std::sync::Mutex;
use std::time::{Duration, Instant};

#[derive(Debug)]
struct KeyEntry {
    hits: VecDeque<Instant>,
    /// Generation of the most recent recorded hit; monotonic with `hits.back()`.
    hit_seq: u64,
    /// Generation of the most recent activity (allowed or blocked attempt).
    act_seq: u64,
}

#[derive(Debug, Default)]
struct Windows {
    seq: u64,
    hits: HashMap<String, KeyEntry>,
    /// Keys ordered by `hit_seq` (oldest last-hit first) for O(1) amortized expiration pruning.
    by_hit: VecDeque<(String, u64)>,
    /// Keys ordered by `act_seq` (least-recently-active first) for LRU eviction when full.
    by_activity: VecDeque<(String, u64)>,
}

impl Windows {
    fn next_seq(&mut self) -> u64 {
        self.seq = self.seq.wrapping_add(1);
        self.seq
    }

    /// Prunes every entry whose latest recorded hit has left `window`. Because `by_hit` is
    /// monotonic with each entry's latest hit, stopping at the first live unexpired entry
    /// guarantees no expired entries remain in `self.hits`.
    fn prune_expired(&mut self, now: Instant, window: Duration) {
        while let Some((key, seq)) = self.by_hit.front() {
            let Some(entry) = self.hits.get(key) else {
                self.by_hit.pop_front();
                continue;
            };
            if entry.hit_seq != *seq {
                self.by_hit.pop_front();
                continue;
            }
            let expired = entry
                .hits
                .back()
                .is_none_or(|last| now.duration_since(*last) >= window);
            if expired {
                let (key, _) = self.by_hit.pop_front().expect("checked front");
                self.hits.remove(&key);
            } else {
                break;
            }
        }
    }

    /// Evicts the least-recently-active live key.
    fn evict_lru(&mut self) {
        while let Some((key, seq)) = self.by_activity.pop_front() {
            let live = self.hits.get(&key).is_some_and(|e| e.act_seq == seq);
            if live {
                self.hits.remove(&key);
                break;
            }
        }
    }

    /// Keeps stale generational entries bounded to O(`max_keys`).
    fn compact(&mut self, max_keys: usize) {
        let cap = max_keys.saturating_mul(4).max(16);
        if self.by_hit.len() > cap {
            self.by_hit
                .retain(|(k, seq)| self.hits.get(k).is_some_and(|e| e.hit_seq == *seq));
        }
        if self.by_activity.len() > cap {
            self.by_activity
                .retain(|(k, seq)| self.hits.get(k).is_some_and(|e| e.act_seq == *seq));
        }
    }
}

/// At most `limit` events per key within any `window`, over at most `max_keys` keys.
#[derive(Debug)]
pub struct SlidingWindowLimiter {
    limit: usize,
    window: Duration,
    max_keys: usize,
    state: Mutex<Windows>,
}

impl SlidingWindowLimiter {
    /// A limiter of `limit` events per `window`, tracking at most 10000 keys.
    #[must_use]
    pub fn new(limit: usize, window: Duration) -> Self {
        Self {
            limit,
            window,
            max_keys: 10_000,
            state: Mutex::new(Windows::default()),
        }
    }

    fn with<T>(&self, key: &str, now: Instant, work: impl FnOnce(&mut Windows, usize) -> T) -> T {
        let mut state = self.state.lock().expect("rate limiter poisoned");
        let window = self.window;
        let recent = match state.hits.get_mut(key) {
            Some(entry) => {
                while entry
                    .hits
                    .front()
                    .is_some_and(|at| now.duration_since(*at) >= window)
                {
                    entry.hits.pop_front();
                }
                entry.hits.len()
            }
            None => 0,
        };
        if recent == 0 {
            state.hits.remove(key);
        }
        work(&mut state, recent)
    }

    /// Whether `key` is still under its limit; records nothing.
    #[must_use]
    pub fn allows(&self, key: &str) -> bool {
        self.with(key, Instant::now(), |_, recent| recent < self.limit)
    }

    /// Records one event for `key` and reports whether it was within the limit.
    pub fn take(&self, key: &str) -> bool {
        if self.limit == 0 {
            return false;
        }
        let now = Instant::now();
        self.with(key, now, |state, recent| {
            if recent >= self.limit {
                if state.hits.contains_key(key) {
                    let seq = state.next_seq();
                    if let Some(entry) = state.hits.get_mut(key) {
                        entry.act_seq = seq;
                    }
                    state.by_activity.push_back((key.to_owned(), seq));
                    state.compact(self.max_keys);
                }
                return false;
            }
            if !state.hits.contains_key(key) && state.hits.len() >= self.max_keys {
                state.prune_expired(now, self.window);
                if state.hits.len() >= self.max_keys {
                    state.evict_lru();
                }
            }
            let seq = state.next_seq();
            let entry = state
                .hits
                .entry(key.to_owned())
                .or_insert_with(|| KeyEntry {
                    hits: VecDeque::new(),
                    hit_seq: seq,
                    act_seq: seq,
                });
            entry.hits.push_back(now);
            entry.hit_seq = seq;
            entry.act_seq = seq;
            state.by_hit.push_back((key.to_owned(), seq));
            state.by_activity.push_back((key.to_owned(), seq));
            state.compact(self.max_keys);
            true
        })
    }

    /// Events `key` may still record in the current window.
    #[must_use]
    pub fn remaining(&self, key: &str) -> usize {
        self.with(key, Instant::now(), |_, recent| {
            self.limit.saturating_sub(recent)
        })
    }

    /// How long until `key` may act again (zero when it may act now).
    #[must_use]
    pub fn retry_after(&self, key: &str) -> Duration {
        if self.limit == 0 {
            return self.window;
        }
        let now = Instant::now();
        self.with(key, now, |state, recent| {
            if recent < self.limit {
                return Duration::ZERO;
            }
            let Some(entry) = state.hits.get(key) else {
                return Duration::ZERO;
            };
            let blocking = entry.hits[recent - self.limit];
            (blocking + self.window).saturating_duration_since(now)
        })
    }

    /// Forgets `key`.
    pub fn reset(&self, key: &str) {
        let mut state = self.state.lock().expect("rate limiter poisoned");
        state.hits.remove(key);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn counts_within_the_window() {
        let limiter = SlidingWindowLimiter::new(2, Duration::from_secs(60));
        assert!(limiter.take("a"));
        assert_eq!(limiter.remaining("a"), 1);
        assert!(limiter.take("a"));
        assert!(!limiter.allows("a"));
        assert!(!limiter.take("a"));
        assert!(limiter.retry_after("a") > Duration::from_secs(59));
        assert!(limiter.allows("b"));
        limiter.reset("a");
        assert!(limiter.allows("a"));
    }

    #[test]
    fn forgets_events_after_the_window() {
        let limiter = SlidingWindowLimiter::new(1, Duration::from_millis(20));
        assert!(limiter.take("a"));
        std::thread::sleep(Duration::from_millis(30));
        assert!(limiter.take("a"));
    }

    #[test]
    fn zero_limit_refuses_without_panicking_or_poisoning() {
        let window = Duration::from_secs(60);
        let limiter = SlidingWindowLimiter::new(0, window);
        assert!(!limiter.allows("a"));
        assert!(!limiter.take("a"));
        assert_eq!(limiter.remaining("a"), 0);
        assert_eq!(limiter.retry_after("a"), window);
        // Mutex remains healthy for subsequent calls.
        assert!(!limiter.take("b"));
    }

    #[test]
    fn expired_entries_prune_before_evicting_active_rate_limited_key() {
        let limiter = SlidingWindowLimiter {
            limit: 2,
            window: Duration::from_millis(60),
            max_keys: 3,
            state: Mutex::new(Windows::default()),
        };
        // Insert "active" FIRST so first-insertion FIFO would evict it ahead of later keys.
        assert!(limiter.take("active"));
        assert!(limiter.take("expired-1"));
        assert!(limiter.take("expired-2"));
        std::thread::sleep(Duration::from_millis(35));
        // Refresh "active" so it stays unexpired when expired-1 and expired-2 expire.
        assert!(limiter.take("active"));
        assert!(!limiter.take("active"));
        std::thread::sleep(Duration::from_millis(35));
        // Now expired-1 and expired-2 are expired while active's second hit is still in window.
        assert!(limiter.take("fresh-1"));
        assert!(limiter.take("fresh-2"));
        // "active" must still hold its unexpired hit rather than having been evicted.
        assert_eq!(limiter.remaining("active"), 1);
    }

    #[test]
    fn lru_eviction_keeps_recently_active_key_ahead_of_older_idle_key() {
        let limiter = SlidingWindowLimiter {
            limit: 2,
            window: Duration::from_secs(60),
            max_keys: 2,
            state: Mutex::new(Windows::default()),
        };
        assert!(limiter.take("hot"));
        assert!(limiter.take("idle"));
        // Touch "hot" again so it is more recently active than "idle".
        assert!(limiter.take("hot"));
        assert!(!limiter.allows("hot"));
        // Inserting a third key must evict "idle", not "hot".
        assert!(limiter.take("third"));
        assert!(!limiter.allows("hot"));
        assert!(limiter.allows("idle"));
    }
}
