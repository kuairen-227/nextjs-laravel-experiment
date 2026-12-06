use laravel::prelude::*;
use laravel::time::Timestamp;

/// Formats a stored UTC timestamp as JST `YYYY-MM-DD HH:mm`.
pub fn jst(timestamp: Timestamp) -> String {
    timestamp
        .in_tz("Asia/Tokyo")
        .map(|time| time.format("%Y-%m-%d %H:%M"))
        .unwrap_or_default()
}
