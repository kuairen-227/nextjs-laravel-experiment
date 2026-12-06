use std::collections::BTreeMap;

pub type Errors = BTreeMap<String, String>;

/// Number of Unicode characters after trimming surrounding whitespace.
pub fn char_len(s: &str) -> usize {
    s.trim().chars().count()
}

/// Validates a required text field (trimmed, 1..=max chars). Returns the trimmed value.
pub fn required(errors: &mut Errors, field: &str, label: &str, raw: &str, max: usize) -> String {
    let v = raw.trim().to_string();
    let n = v.chars().count();
    if n == 0 {
        errors.insert(field.into(), format!("{label}を入力してください"));
    } else if n > max {
        errors.insert(field.into(), format!("{label}は{max}文字以内で入力してください"));
    }
    v
}

/// Validates an optional text field (0..=max chars). Returns trimmed value, None when empty.
pub fn optional(
    errors: &mut Errors,
    field: &str,
    label: &str,
    raw: &str,
    max: usize,
) -> Option<String> {
    let v = raw.trim().to_string();
    if v.chars().count() > max {
        errors.insert(field.into(), format!("{label}は{max}文字以内で入力してください"));
    }
    if v.is_empty() {
        None
    } else {
        Some(v)
    }
}

/// Basic e-mail format check (single @, non-empty local part, dotted domain, no spaces).
pub fn valid_email(e: &str) -> bool {
    if e.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return false;
    }
    let mut parts = e.split('@');
    let (Some(local), Some(domain), None) = (parts.next(), parts.next(), parts.next()) else {
        return false;
    };
    !local.is_empty()
        && domain.contains('.')
        && !domain.starts_with('.')
        && !domain.ends_with('.')
        && !domain.contains("..")
}

pub fn email(errors: &mut Errors, field: &str, raw: &str) -> String {
    let v = raw.trim().to_lowercase();
    if v.is_empty() {
        errors.insert(field.into(), "メールアドレスを入力してください".into());
    } else if v.chars().count() > 254 {
        errors.insert(field.into(), "メールアドレスは254文字以内で入力してください".into());
    } else if !valid_email(&v) {
        errors.insert(field.into(), "メールアドレスの形式が正しくありません".into());
    }
    v
}
