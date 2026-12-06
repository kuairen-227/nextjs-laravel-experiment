use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use laravel::hash::Password;
use sha2::{Digest, Sha256};

/// Bcrypt only reads the first 72 bytes, but the product allows 128-character passwords.
/// Passwords are therefore digested to a fixed 44 characters before bcrypt sees them.
pub fn for_bcrypt(plain: &str) -> Password {
    Password::from(STANDARD.encode(Sha256::digest(plain.as_bytes())))
}
