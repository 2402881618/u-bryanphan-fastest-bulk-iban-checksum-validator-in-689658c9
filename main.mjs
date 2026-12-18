import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

// Bulk IBAN checksum validator (ISO 13616 mod-97), one candidate per line.
//
// The whole input is scanned as raw bytes. Every character that can matter
// (A-Z, a-z, 0-9, space, LF) is ASCII, and every byte of a multi-byte UTF-8
// sequence is >= 0x80, so a non-ASCII letter can never be mistaken for an
// ASCII letter, digit, space or line feed: byte semantics match the spec's
// character semantics exactly.
//
// VAL[b] classifies a byte: 0-9 for a digit (its value), 10-35 for a letter
// of either case (its IBAN value), -1 for anything else (space and LF
// included; they are also checked explicitly where they matter).
//
// PACK[(b0 << 8) | b1] packs a pair of alphanumeric bytes as
// multiplier * 4096 + combined value, where the multiplier is 10 per digit
// and 100 per letter (so appending the pair is acc * multiplier + value),
// or -1 when either byte is not alphanumeric. The body loop consumes four
// characters at a time through two PACK lookups when it can, and one at a
// time otherwise.
//
// Checksum exactness: the accumulator holds the body (stripped positions
// 4..end) as an integer, reduced mod 97 only when it grows large. Before
// any step acc <= 1e11 (every step that can push it past 1e11 reduces it
// right after), and the largest such step multiplier is 10000 (four
// digits), so acc never exceeds 1e15 << 2^53 and every operation,
// including % 97, is exact integer arithmetic. A generic four-character
// step (letters involved, multiplier up to 1e8) first reduces acc to at
// most 1e7, keeping the product under 1e15, and reduces again immediately.
// At the end of a line the first four characters are folded in with a
// single mod: the rearranged number is body * 10^6 + head, and
// 10^6 mod 97 = 27, so ((acc % 97) * 27 + head) % 97 is the checksum,
// where head = v0 * 10000 + v1 * 100 + d2 * 10 + d3.
//
// A line that is already known invalid (bad leading characters, a letter in
// the check digits, punctuation, or a 35th stripped character) is skipped
// to its LF with Buffer.indexOf instead of being walked byte by byte.
const VAL = new Int8Array(256).fill(-1);
for (let d = 0; d < 10; d++) VAL[48 + d] = d;
for (let c = 0; c < 26; c++) {
  VAL[65 + c] = 10 + c;
  VAL[97 + c] = 10 + c;
}
const PACK = new Int32Array(65536).fill(-1);
const CHARS = [];
for (let d = 0; d < 10; d++) CHARS.push(48 + d);
for (let c = 0; c < 26; c++) {
  CHARS.push(65 + c);
  CHARS.push(97 + c);
}
for (const b0 of CHARS) {
  const v0 = VAL[b0];
  const m0 = v0 < 10 ? 10 : 100;
  for (const b1 of CHARS) {
    const v1 = VAL[b1];
    const m1 = v1 < 10 ? 10 : 100;
    PACK[(b0 << 8) | b1] = m0 * m1 * 4096 + (v0 * m1 + v1);
  }
}

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const name = readdirSync(inDir)[0];
const buf = readFileSync(inDir + '/' + name);
const n = buf.length;

// Worst case output: an empty input line is 1 byte and answers 11 bytes.
const out = Buffer.allocUnsafe(n * 11 + 11);
let o = 0;
let i = 0;

while (i < n) {
  let v0 = -1;
  let v1 = -1;
  let d2 = -1;
  let d3 = -1;
  let c0 = 0;
  let c1 = 0;

  // Fast head: four compact characters LLDD. A space or LF among them has
  // VAL -1 and fails the checks, so this can never read across a line
  // boundary or past a space; anything else falls through to the generic
  // head parser below, which re-reads from the same i.
  let headOk = 0;
  if (i + 3 < n) {
    v0 = VAL[buf[i]];
    v1 = VAL[buf[i + 1]];
    d2 = VAL[buf[i + 2]];
    d3 = VAL[buf[i + 3]];
    if (v0 >= 10 && v1 >= 10 && d2 >= 0 && d2 < 10 && d3 >= 0 && d3 < 10) {
      headOk = 1;
      i += 4;
      c0 = v0 + 55;
      c1 = v1 + 55;
    }
  }
  if (!headOk) {
    // First stripped character: must be a letter, else XX INVALID.
    let b = buf[i++];
    while (b === 32 && i < n) b = buf[i++];
    v0 = VAL[b];
    if (v0 < 10) {
      out[o++] = 88; out[o++] = 88; out[o++] = 32;
      out[o++] = 73; out[o++] = 78; out[o++] = 86; out[o++] = 65;
      out[o++] = 76; out[o++] = 73; out[o++] = 68; out[o++] = 10;
      if (b !== 10) {
        const j = buf.indexOf(10, i);
        i = j < 0 ? n : j + 1;
      }
      continue;
    }
    c0 = v0 + 55; // uppercase byte of first letter

    // Second stripped character: must be a letter, else XX INVALID.
    if (i >= n) b = 10;
    else {
      b = buf[i++];
      while (b === 32 && i < n) b = buf[i++];
    }
    v1 = VAL[b];
    if (v1 < 10) {
      out[o++] = 88; out[o++] = 88; out[o++] = 32;
      out[o++] = 73; out[o++] = 78; out[o++] = 86; out[o++] = 65;
      out[o++] = 76; out[o++] = 73; out[o++] = 68; out[o++] = 10;
      if (b !== 10) {
        const j = buf.indexOf(10, i);
        i = j < 0 ? n : j + 1;
      }
      continue;
    }
    c1 = v1 + 55;

    // Check digits: positions 2 and 3 must be digits, else CC INVALID.
    let bad = 0;
    for (let k = 0; k < 2; k++) {
      if (i >= n) b = 10;
      else {
        b = buf[i++];
        while (b === 32 && i < n) b = buf[i++];
      }
      const v = VAL[b];
      if (v < 0 || v > 9) { bad = 1; break; }
      if (k === 0) d2 = v; else d3 = v;
    }
    if (bad) {
      out[o++] = c0; out[o++] = c1; out[o++] = 32;
      out[o++] = 73; out[o++] = 78; out[o++] = 86; out[o++] = 65;
      out[o++] = 76; out[o++] = 73; out[o++] = 68; out[o++] = 10;
      if (b !== 10) {
        const j = buf.indexOf(10, i);
        i = j < 0 ? n : j + 1;
      }
      continue;
    }
  }

  // Body: stripped positions 4..end, all alphanumeric, total length <= 34.
  let acc = 0;
  let cnt = 4;
  let ok = 1;
  for (;;) {
    if (i >= n) break;
    const b = buf[i];
    if (b === 10) { i++; break; }
    if (b === 32) { i++; continue; }
    if (i + 3 < n && cnt <= 30) {
      const p1 = PACK[(b << 8) | buf[i + 1]];
      if (p1 >= 0) {
        const p2 = PACK[(buf[i + 2] << 8) | buf[i + 3]];
        if (p2 >= 0) {
          cnt += 4;
          if ((p1 >> 12) === 100 && (p2 >> 12) === 100) {
            // Four digits.
            acc = acc * 10000 + (p1 & 4095) * 100 + (p2 & 4095);
            if (acc > 1e11) acc %= 97;
          } else {
            if (acc > 1e7) acc %= 97;
            acc = (acc * ((p1 >> 12) * (p2 >> 12)) +
              (p1 & 4095) * (p2 >> 12) + (p2 & 4095)) % 97;
          }
          i += 4;
          continue;
        }
      }
    }
    i++;
    const v = VAL[b];
    if (v < 0 || ++cnt > 34) { ok = 0; break; }
    acc = v < 10 ? acc * 10 + v : acc * 100 + v;
    if (acc > 1e11) acc %= 97;
  }
  if (!ok) {
    out[o++] = c0; out[o++] = c1; out[o++] = 32;
    out[o++] = 73; out[o++] = 78; out[o++] = 86; out[o++] = 65;
    out[o++] = 76; out[o++] = 73; out[o++] = 68; out[o++] = 10;
    const j = buf.indexOf(10, i);
    i = j < 0 ? n : j + 1;
    continue;
  }

  let valid = 0;
  if (cnt >= 15) {
    valid = ((acc % 97) * 27 + v0 * 10000 + v1 * 100 + d2 * 10 + d3) % 97 === 1 ? 1 : 0;
  }
  out[o++] = c0; out[o++] = c1; out[o++] = 32;
  if (valid) {
    out[o++] = 86; out[o++] = 65; out[o++] = 76; out[o++] = 73;
    out[o++] = 68; out[o++] = 10;
  } else {
    out[o++] = 73; out[o++] = 78; out[o++] = 86; out[o++] = 65;
    out[o++] = 76; out[o++] = 73; out[o++] = 68; out[o++] = 10;
  }
}

writeFileSync(outDir + '/' + name.replace(/\.in$/, '.out'), out.subarray(0, o));
