//! In-memory sliding-window counters for host rate limits. One process serves the traffic, so
//! process memory is the whole picture; a restart resets the windows.

use std::collections::{HashMap, VecDeque};
use std::sync::Mutex;
use std::time::{Duration, Instant};

#[derive(Debug, Default)]
struct Windows {
    hits: HashMap<String, VecDeque<Instant>>,
    /// Keys in first-insertion order, for eviction when `max_keys` is reached.
    order: VecDeque<String>,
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
            Some(hits) => {
                while hits
                    .front()
                    .is_some_and(|at| now.duration_since(*at) >= window)
                {
                    hits.pop_front();
                }
                hits.len()
            }
            None => 0,
        };
        if recent == 0 && state.hits.remove(key).is_some() {
            state.order.retain(|k| k != key);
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
        let now = Instant::now();
        self.with(key, now, |state, recent| {
            if recent >= self.limit {
                return false;
            }
            if !state.hits.contains_key(key) {
                if state.hits.len() >= self.max_keys
                    && let Some(oldest) = state.order.pop_front()
                {
                    state.hits.remove(&oldest);
                }
                state.order.push_back(key.to_owned());
            }
            state.hits.entry(key.to_owned()).or_default().push_back(now);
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
        let now = Instant::now();
        self.with(key, now, |state, recent| {
            if recent < self.limit {
                return Duration::ZERO;
            }
            let hits = &state.hits[key];
            let blocking = hits[recent - self.limit];
            (blocking + self.window).saturating_duration_since(now)
        })
    }

    /// Forgets `key`.
    pub fn reset(&self, key: &str) {
        let mut state = self.state.lock().expect("rate limiter poisoned");
        if state.hits.remove(key).is_some() {
            state.order.retain(|k| k != key);
        }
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
}
