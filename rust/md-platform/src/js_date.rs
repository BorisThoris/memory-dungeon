//! `Date.parse` as V8 (Node 22, Chrome) implements it: the ES5 ISO form first, then V8's legacy fallback parser
//! (`src/date/dateparser*.{h,cc}`), then `MakeDay`/`MakeDate`/`TimeClip` (`src/builtins/builtins-date.cc`).
//!
//! The save normalizer only asks whether a run-history entry's `endedAtIso` parses (`Number.isNaN(Date.parse(..))`),
//! but V8 accepts far more than ISO strings ("hello 1" is 1 Jan 2001), so the whole parser is ported. A string with no
//! offset is local time in JS; this port reads local time as UTC, which is the same answer everywhere except within
//! a day of the edges of the representable range (the recorder runs Node with `TZ=UTC` to match).

use crate::js::is_js_whitespace;

const K_NONE: i32 = i32::MAX;
const MAX_SIGNIFICANT_DIGITS: i32 = 9;
const MAX_TIME_IN_MS: f64 = 864_000_000.0 * 10_000_000.0;
const MAX_TIME_BEFORE_UTC_IN_MS: f64 = MAX_TIME_IN_MS + 864_000_000.0;
/// `Smi::kMaxValue` on a 64-bit build without pointer compression (Node's default).
const SMI_MAX: u32 = i32::MAX as u32;

struct Reader<'a> {
    buf: &'a [u16],
    index: usize,
    ch: u32,
}

impl<'a> Reader<'a> {
    fn new(buf: &'a [u16]) -> Self {
        let mut reader = Reader { buf, index: 0, ch: 0 };
        reader.next();
        reader
    }
    fn next(&mut self) {
        self.ch = if self.index < self.buf.len() { self.buf[self.index] as u32 } else { 0 };
        self.index += 1;
    }
    fn position(&self) -> usize {
        self.index
    }
    fn is_end(&self) -> bool {
        self.ch == 0
    }
    fn skip(&mut self, c: u8) -> bool {
        if self.ch == c as u32 {
            self.next();
            true
        } else {
            false
        }
    }
    fn is_ascii_digit(&self) -> bool {
        (b'0' as u32..=b'9' as u32).contains(&self.ch)
    }
    fn is_ascii_alpha_or_above(&self) -> bool {
        self.ch >= b'A' as u32
    }
    fn is_white_space_char(&self) -> bool {
        is_js_whitespace(self.ch)
    }
    fn read_unsigned_numeral(&mut self) -> i32 {
        let mut n: i32 = 0;
        let mut i = 0;
        while self.ch == b'0' as u32 {
            self.next();
        }
        while self.is_ascii_digit() {
            if i < MAX_SIGNIFICANT_DIGITS {
                n = n * 10 + (self.ch - b'0' as u32) as i32;
            }
            i += 1;
            self.next();
        }
        n
    }
    fn read_word(&mut self, prefix: &mut [u32; 3]) -> i32 {
        let mut len = 0usize;
        while self.is_ascii_alpha_or_above() && !self.is_white_space_char() {
            if len < 3 {
                prefix[len] = self.ch | 0x20;
            }
            self.next();
            len += 1;
        }
        for slot in prefix.iter_mut().skip(len.min(3)) {
            *slot = 0;
        }
        len as i32
    }
    fn skip_white_space(&mut self) -> bool {
        if is_js_whitespace(self.ch) {
            self.next();
            true
        } else {
            false
        }
    }
    fn skip_parentheses(&mut self) -> bool {
        if self.ch != b'(' as u32 {
            return false;
        }
        let mut balance = 0;
        loop {
            if self.ch == b')' as u32 {
                balance -= 1;
            } else if self.ch == b'(' as u32 {
                balance += 1;
            }
            self.next();
            if !(balance > 0 && self.ch != 0) {
                break;
            }
        }
        true
    }
}

// Token tags (V8's `DateToken::TagType`); keyword tokens carry their `KeywordType` (>= 0) as the tag.
const TAG_INVALID: i32 = -6;
const TAG_UNKNOWN: i32 = -5;
const TAG_WHITE_SPACE: i32 = -4;
const TAG_NUMBER: i32 = -3;
const TAG_SYMBOL: i32 = -2;
const TAG_END_OF_INPUT: i32 = -1;
const KW_INVALID: i32 = 0;
const KW_MONTH_NAME: i32 = 1;
const KW_TIME_ZONE_NAME: i32 = 2;
const KW_TIME_SEPARATOR: i32 = 3;
const KW_AM_PM: i32 = 4;

#[derive(Clone, Copy)]
struct Token {
    tag: i32,
    length: i32,
    value: i32,
}

impl Token {
    fn is_invalid(self) -> bool {
        self.tag == TAG_INVALID
    }
    fn is_number(self) -> bool {
        self.tag == TAG_NUMBER
    }
    fn is_symbol_any(self) -> bool {
        self.tag == TAG_SYMBOL
    }
    fn is_white_space(self) -> bool {
        self.tag == TAG_WHITE_SPACE
    }
    fn is_end_of_input(self) -> bool {
        self.tag == TAG_END_OF_INPUT
    }
    fn is_keyword(self) -> bool {
        self.tag >= 0
    }
    fn is_symbol(self, c: u8) -> bool {
        self.is_symbol_any() && self.value == c as i32
    }
    fn is_keyword_type(self, t: i32) -> bool {
        self.tag == t
    }
    fn is_fixed_length_number(self, length: i32) -> bool {
        self.is_number() && self.length == length
    }
    fn is_ascii_sign(self) -> bool {
        self.tag == TAG_SYMBOL && (self.value == b'-' as i32 || self.value == b'+' as i32)
    }
    fn ascii_sign(self) -> i32 {
        44 - self.value
    }
    fn is_keyword_z(self) -> bool {
        self.tag == KW_TIME_ZONE_NAME && self.length == 1 && self.value == 0
    }
    fn keyword(t: i32, value: i32, length: i32) -> Token {
        Token { tag: t, length, value }
    }
    fn number(value: i32, length: i32) -> Token {
        Token { tag: TAG_NUMBER, length, value }
    }
    fn symbol(c: u8) -> Token {
        Token { tag: TAG_SYMBOL, length: 1, value: c as i32 }
    }
    fn white_space(length: i32) -> Token {
        Token { tag: TAG_WHITE_SPACE, length, value: 0 }
    }
    fn end_of_input() -> Token {
        Token { tag: TAG_END_OF_INPUT, length: 0, value: -1 }
    }
    fn invalid() -> Token {
        Token { tag: TAG_INVALID, length: 0, value: -1 }
    }
    fn unknown() -> Token {
        Token { tag: TAG_UNKNOWN, length: 1, value: -1 }
    }
}

const KEYWORDS: &[([u8; 3], i32, i32)] = &[
    (*b"jan", KW_MONTH_NAME, 1),
    (*b"feb", KW_MONTH_NAME, 2),
    (*b"mar", KW_MONTH_NAME, 3),
    (*b"apr", KW_MONTH_NAME, 4),
    (*b"may", KW_MONTH_NAME, 5),
    (*b"jun", KW_MONTH_NAME, 6),
    (*b"jul", KW_MONTH_NAME, 7),
    (*b"aug", KW_MONTH_NAME, 8),
    (*b"sep", KW_MONTH_NAME, 9),
    (*b"oct", KW_MONTH_NAME, 10),
    (*b"nov", KW_MONTH_NAME, 11),
    (*b"dec", KW_MONTH_NAME, 12),
    (*b"am\0", KW_AM_PM, 0),
    (*b"pm\0", KW_AM_PM, 12),
    (*b"ut\0", KW_TIME_ZONE_NAME, 0),
    (*b"utc", KW_TIME_ZONE_NAME, 0),
    (*b"z\0\0", KW_TIME_ZONE_NAME, 0),
    (*b"gmt", KW_TIME_ZONE_NAME, 0),
    (*b"cdt", KW_TIME_ZONE_NAME, -5),
    (*b"cst", KW_TIME_ZONE_NAME, -6),
    (*b"edt", KW_TIME_ZONE_NAME, -4),
    (*b"est", KW_TIME_ZONE_NAME, -5),
    (*b"mdt", KW_TIME_ZONE_NAME, -6),
    (*b"mst", KW_TIME_ZONE_NAME, -7),
    (*b"pdt", KW_TIME_ZONE_NAME, -7),
    (*b"pst", KW_TIME_ZONE_NAME, -8),
    (*b"t\0\0", KW_TIME_SEPARATOR, 0),
];

/// `KeywordTable::Lookup`: a word longer than its three-letter prefix only matches a month name.
fn keyword_lookup(prefix: &[u32; 3], len: i32) -> (i32, i32) {
    for (word, kind, value) in KEYWORDS {
        if (0..3).all(|j| prefix[j] == word[j] as u32) && (len <= 3 || *kind == KW_MONTH_NAME) {
            return (*kind, *value);
        }
    }
    (KW_INVALID, 0)
}

struct Scanner<'a> {
    reader: Reader<'a>,
    next: Token,
}

impl<'a> Scanner<'a> {
    fn new(buf: &'a [u16]) -> Self {
        let mut reader = Reader::new(buf);
        let next = Self::scan(&mut reader);
        Scanner { reader, next }
    }
    fn next(&mut self) -> Token {
        let result = self.next;
        self.next = Self::scan(&mut self.reader);
        result
    }
    fn peek(&self) -> Token {
        self.next
    }
    fn skip_symbol(&mut self, c: u8) -> bool {
        if self.next.is_symbol(c) {
            self.next = Self::scan(&mut self.reader);
            true
        } else {
            false
        }
    }
    fn scan(r: &mut Reader) -> Token {
        let pre = r.position();
        if r.is_end() {
            return Token::end_of_input();
        }
        if r.is_ascii_digit() {
            let n = r.read_unsigned_numeral();
            let length = (r.position() - pre) as i32;
            return Token::number(n, length);
        }
        for c in [b':', b'-', b'+', b'.', b')'] {
            if r.skip(c) {
                return Token::symbol(c);
            }
        }
        if r.is_ascii_alpha_or_above() && !r.is_white_space_char() {
            let mut prefix = [0u32; 3];
            let length = r.read_word(&mut prefix);
            let (kind, value) = keyword_lookup(&prefix, length);
            return Token::keyword(kind, value, length);
        }
        if r.skip_white_space() {
            return Token::white_space((r.position() - pre) as i32);
        }
        if r.skip_parentheses() {
            return Token::unknown();
        }
        r.next();
        Token::unknown()
    }
}

fn between(x: i32, lo: i32, hi: i32) -> bool {
    lo <= x && x <= hi
}
fn is_month(x: i32) -> bool {
    between(x, 1, 12)
}
fn is_day(x: i32) -> bool {
    between(x, 1, 31)
}
fn is_hour(x: i32) -> bool {
    between(x, 0, 23)
}
fn is_minute(x: i32) -> bool {
    between(x, 0, 59)
}
fn is_second(x: i32) -> bool {
    between(x, 0, 59)
}
fn is_hour12(x: i32) -> bool {
    between(x, 0, 12)
}
fn is_millisecond(x: i32) -> bool {
    between(x, 0, 999)
}

struct DayComposer {
    comp: [i32; 3],
    index: usize,
    named_month: i32,
    is_iso_date: bool,
}

impl DayComposer {
    fn is_empty(&self) -> bool {
        self.index == 0
    }
    fn add(&mut self, n: i32) -> bool {
        if self.index < 3 {
            self.comp[self.index] = n;
            self.index += 1;
            true
        } else {
            false
        }
    }
    /// `(year, month0, day)`, or None.
    fn write(&mut self) -> Option<(i32, i32, i32)> {
        if self.index < 1 {
            return None;
        }
        while self.index < 3 {
            self.comp[self.index] = 1;
            self.index += 1;
        }
        let mut year = 0;
        let month;
        let day;
        if self.named_month == K_NONE {
            if self.is_iso_date || (self.index == 3 && !is_day(self.comp[0])) {
                year = self.comp[0];
                month = self.comp[1];
                day = self.comp[2];
            } else {
                month = self.comp[0];
                day = self.comp[1];
                if self.index == 3 {
                    year = self.comp[2];
                }
            }
        } else {
            month = self.named_month;
            if self.index == 1 {
                day = self.comp[0];
            } else if !is_day(self.comp[0]) {
                year = self.comp[0];
                day = self.comp[1];
            } else {
                day = self.comp[0];
                year = self.comp[1];
            }
        }
        if !self.is_iso_date {
            if between(year, 0, 49) {
                year += 2000;
            } else if between(year, 50, 99) {
                year += 1900;
            }
        }
        if !is_month(month) || !is_day(day) {
            return None;
        }
        Some((year, month - 1, day))
    }
}

struct TimeComposer {
    comp: [i32; 4],
    index: usize,
    hour_offset: i32,
}

impl TimeComposer {
    fn is_empty(&self) -> bool {
        self.index == 0
    }
    fn is_expecting(&self, n: i32) -> bool {
        (self.index == 1 && is_minute(n)) || (self.index == 2 && is_second(n)) || (self.index == 3 && is_millisecond(n))
    }
    fn add(&mut self, n: i32) -> bool {
        if self.index < 4 {
            self.comp[self.index] = n;
            self.index += 1;
            true
        } else {
            false
        }
    }
    fn add_final(&mut self, n: i32) -> bool {
        if !self.add(n) {
            return false;
        }
        while self.index < 4 {
            self.comp[self.index] = 0;
            self.index += 1;
        }
        true
    }
    fn write(&mut self) -> Option<[i32; 4]> {
        while self.index < 4 {
            self.comp[self.index] = 0;
            self.index += 1;
        }
        let [mut hour, minute, second, millisecond] = self.comp;
        if self.hour_offset != K_NONE {
            if !is_hour12(hour) {
                return None;
            }
            hour %= 12;
            hour += self.hour_offset;
        }
        if (!is_hour(hour) || !is_minute(minute) || !is_second(second) || !is_millisecond(millisecond))
            && (hour != 24 || minute != 0 || second != 0 || millisecond != 0)
        {
            return None;
        }
        Some([hour, minute, second, millisecond])
    }
}

struct TimeZoneComposer {
    sign: i32,
    hour: i32,
    minute: i32,
}

impl TimeZoneComposer {
    fn set(&mut self, offset_in_hours: i32) {
        self.sign = if offset_in_hours < 0 { -1 } else { 1 };
        self.hour = offset_in_hours * self.sign;
        self.minute = 0;
    }
    fn set_sign(&mut self, sign: i32) {
        self.sign = if sign < 0 { -1 } else { 1 };
    }
    fn is_expecting(&self, n: i32) -> bool {
        self.hour != K_NONE && self.minute == K_NONE && is_minute(n)
    }
    fn is_utc(&self) -> bool {
        self.hour == 0 && self.minute == 0
    }
    fn is_empty(&self) -> bool {
        self.hour == K_NONE
    }
    /// The offset in seconds; `Some(None)` when there is none (local time); None when it cannot be written.
    fn write(&mut self) -> Option<Option<i32>> {
        if self.sign != K_NONE {
            if self.hour == K_NONE {
                self.hour = 0;
            }
            if self.minute == K_NONE {
                self.minute = 0;
            }
            let total = (self.hour as u32).wrapping_mul(3600).wrapping_add((self.minute as u32).wrapping_mul(60));
            if total > SMI_MAX {
                return None;
            }
            let mut total = total as i32;
            if self.sign < 0 {
                total = -total;
            }
            Some(Some(total))
        } else {
            Some(None)
        }
    }
}

fn read_milliseconds(token: Token) -> i32 {
    let mut number = token.value;
    let mut length = token.length;
    if length < 3 {
        if length == 1 {
            number *= 100;
        } else if length == 2 {
            number *= 10;
        }
    } else if length > 3 {
        if length > MAX_SIGNIFICANT_DIGITS {
            length = MAX_SIGNIFICANT_DIGITS;
        }
        let mut factor = 1;
        loop {
            factor *= 10;
            length -= 1;
            if length <= 3 {
                break;
            }
        }
        number /= factor;
    }
    number
}

/// `DateParser::ParseES5DateTime`.
fn parse_es5(scanner: &mut Scanner, day: &mut DayComposer, time: &mut TimeComposer, tz: &mut TimeZoneComposer) -> Token {
    if scanner.peek().is_ascii_sign() {
        let sign_token = scanner.next();
        if !scanner.peek().is_fixed_length_number(6) {
            return sign_token;
        }
        let sign = sign_token.ascii_sign();
        let year = scanner.next().value;
        if sign < 0 && year == 0 {
            return sign_token;
        }
        day.add(sign * year);
    } else if scanner.peek().is_fixed_length_number(4) {
        let year = scanner.next().value;
        day.add(year);
    } else {
        return scanner.next();
    }
    if scanner.skip_symbol(b'-') {
        if !scanner.peek().is_fixed_length_number(2) || !is_month(scanner.peek().value) {
            return scanner.next();
        }
        let month = scanner.next().value;
        day.add(month);
        if scanner.skip_symbol(b'-') {
            if !scanner.peek().is_fixed_length_number(2) || !is_day(scanner.peek().value) {
                return scanner.next();
            }
            let d = scanner.next().value;
            day.add(d);
        }
    }
    if !scanner.peek().is_keyword_type(KW_TIME_SEPARATOR) {
        if !scanner.peek().is_end_of_input() {
            return scanner.next();
        }
    } else {
        scanner.next();
        if !scanner.peek().is_fixed_length_number(2) || !between(scanner.peek().value, 0, 24) {
            return Token::invalid();
        }
        let hour_is_24 = scanner.peek().value == 24;
        let hour = scanner.next().value;
        time.add(hour);
        if !scanner.skip_symbol(b':') {
            return Token::invalid();
        }
        if !scanner.peek().is_fixed_length_number(2) || !is_minute(scanner.peek().value) || (hour_is_24 && scanner.peek().value > 0) {
            return Token::invalid();
        }
        let minute = scanner.next().value;
        time.add(minute);
        if scanner.skip_symbol(b':') {
            if !scanner.peek().is_fixed_length_number(2) || !is_second(scanner.peek().value) || (hour_is_24 && scanner.peek().value > 0) {
                return Token::invalid();
            }
            let second = scanner.next().value;
            time.add(second);
            if scanner.skip_symbol(b'.') {
                if !scanner.peek().is_number() || (hour_is_24 && scanner.peek().value > 0) {
                    return Token::invalid();
                }
                let ms = read_milliseconds(scanner.next());
                time.add(ms);
            }
        }
        if scanner.peek().is_keyword_z() {
            scanner.next();
            tz.set(0);
        } else if scanner.peek().is_symbol(b'+') || scanner.peek().is_symbol(b'-') {
            let sign = if scanner.next().value == b'+' as i32 { 1 } else { -1 };
            tz.set_sign(sign);
            if scanner.peek().is_fixed_length_number(4) {
                let hourmin = scanner.next().value;
                let hour = hourmin / 100;
                let min = hourmin % 100;
                if !is_hour(hour) || !is_minute(min) {
                    return Token::invalid();
                }
                tz.hour = hour;
                tz.minute = min;
            } else {
                if !scanner.peek().is_fixed_length_number(2) || !is_hour(scanner.peek().value) {
                    return Token::invalid();
                }
                tz.hour = scanner.next().value;
                if !scanner.skip_symbol(b':') {
                    return Token::invalid();
                }
                if !scanner.peek().is_fixed_length_number(2) || !is_minute(scanner.peek().value) {
                    return Token::invalid();
                }
                tz.minute = scanner.next().value;
            }
        }
        if !scanner.peek().is_end_of_input() {
            return Token::invalid();
        }
    }
    if tz.is_empty() && time.is_empty() {
        tz.set(0);
    }
    day.is_iso_date = true;
    Token::end_of_input()
}

/// `DateParser::Parse`: `(year, month0, day, [h, m, s, ms], utc offset in seconds)`.
#[allow(clippy::type_complexity)]
fn parse(units: &[u16]) -> Option<(i32, i32, i32, [i32; 4], Option<i32>)> {
    let mut scanner = Scanner::new(units);
    let mut tz = TimeZoneComposer { sign: K_NONE, hour: K_NONE, minute: K_NONE };
    let mut time = TimeComposer { comp: [0; 4], index: 0, hour_offset: K_NONE };
    let mut day = DayComposer { comp: [0; 3], index: 0, named_month: K_NONE, is_iso_date: false };

    let next_unhandled = parse_es5(&mut scanner, &mut day, &mut time, &mut tz);
    if next_unhandled.is_invalid() {
        return None;
    }
    let mut has_read_number = !day.is_empty();
    let mut token = next_unhandled;
    while !token.is_end_of_input() {
        if token.is_number() {
            has_read_number = true;
            let n = token.value;
            if scanner.skip_symbol(b':') {
                if scanner.skip_symbol(b':') {
                    if !time.is_empty() {
                        return None;
                    }
                    time.add(n);
                    time.add(0);
                } else {
                    if !time.add(n) {
                        return None;
                    }
                    if scanner.peek().is_symbol(b'.') {
                        scanner.next();
                    }
                }
            } else if scanner.skip_symbol(b'.') && time.is_expecting(n) {
                time.add(n);
                if !scanner.peek().is_number() {
                    return None;
                }
                let ms = read_milliseconds(scanner.next());
                if ms < 0 {
                    return None;
                }
                time.add_final(ms);
            } else if tz.is_expecting(n) {
                tz.minute = n;
            } else if time.is_expecting(n) {
                time.add_final(n);
                let peek = scanner.peek();
                if !peek.is_end_of_input() && !peek.is_white_space() && !peek.is_keyword_z() && !peek.is_ascii_sign() {
                    return None;
                }
            } else {
                if !day.add(n) {
                    return None;
                }
                scanner.skip_symbol(b'-');
            }
        } else if token.is_keyword() {
            if token.tag == KW_AM_PM && !time.is_empty() {
                time.hour_offset = token.value;
            } else if token.tag == KW_MONTH_NAME {
                day.named_month = token.value;
                scanner.skip_symbol(b'-');
            } else if token.tag == KW_TIME_ZONE_NAME && has_read_number {
                tz.set(token.value);
            } else {
                if has_read_number {
                    return None;
                }
                if scanner.peek().is_number() {
                    return None;
                }
            }
        } else if token.is_ascii_sign() && (tz.is_utc() || !time.is_empty()) {
            tz.set_sign(token.ascii_sign());
            let mut n = 0;
            let mut length = 0;
            if scanner.peek().is_number() {
                let next = scanner.next();
                length = next.length;
                n = next.value;
            }
            has_read_number = true;
            if scanner.peek().is_symbol(b':') {
                tz.hour = n;
                tz.minute = K_NONE;
            } else if length == 2 || length == 1 {
                tz.hour = n;
                tz.minute = 0;
            } else if length == 4 || length == 3 {
                tz.hour = n / 100;
                tz.minute = n % 100;
            } else {
                return None;
            }
        } else if (token.is_ascii_sign() || token.is_symbol(b')')) && has_read_number {
            return None;
        }
        token = scanner.next();
    }
    let (year, month0, d) = day.write()?;
    let hms = time.write()?;
    let offset = tz.write()?;
    Some((year, month0, d, hms, offset))
}

/// Days from 1970-01-01 to the first of `month0` in `year` (proleptic Gregorian).
fn days_from_civil(year: i64, month0: i64) -> i64 {
    let (y, m) = if month0 < 2 { (year - 1, month0 + 13) } else { (year, month0 + 1) };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let doy = (153 * (m - 3) + 2) / 5;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

/// `Date.parse(text)`: milliseconds since the epoch, or NaN.
pub fn date_parse(text: &str) -> f64 {
    let units: Vec<u16> = text.encode_utf16().collect();
    let Some((year, month0, day, [h, m, s, ms], offset)) = parse(&units) else {
        return f64::NAN;
    };
    // MakeDay: years outside +-1,000,000 are NaN before any range check.
    if !(-1_000_000..=1_000_000).contains(&year) {
        return f64::NAN;
    }
    let days = days_from_civil(year as i64, month0 as i64) + day as i64 - 1;
    let time = h as f64 * 3_600_000.0 + m as f64 * 60_000.0 + s as f64 * 1000.0 + ms as f64;
    let mut date = days as f64 * 86_400_000.0 + time;
    match offset {
        None => {
            if !(-MAX_TIME_BEFORE_UTC_IN_MS..=MAX_TIME_BEFORE_UTC_IN_MS).contains(&date) {
                return f64::NAN;
            }
            // Local time, read as UTC (see the module note).
        }
        Some(seconds) => {
            date -= seconds as f64 * 1000.0;
            if !(-MAX_TIME_IN_MS..=MAX_TIME_IN_MS).contains(&date) {
                return f64::NAN;
            }
        }
    }
    if !(-MAX_TIME_IN_MS..=MAX_TIME_IN_MS).contains(&date) {
        return f64::NAN;
    }
    date.trunc() + 0.0
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn iso_and_legacy_forms() {
        assert_eq!(date_parse("2026-12-21T10:00:00.000Z"), 1_797_847_200_000.0);
        assert_eq!(date_parse("2026-12-21"), 1_797_811_200_000.0);
        assert!(date_parse("").is_nan());
        assert!(date_parse("not a date").is_nan());
        assert_eq!(date_parse("hello 1"), 978_307_200_000.0);
        assert!(date_parse("+275760-09-13T00:00:00.001Z").is_nan());
        assert_eq!(date_parse("+275760-09-13T00:00:00.000Z"), 8.64e15);
    }
}
