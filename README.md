# Fastest Bulk IBAN Checksum Validator in Node

[![make.fun](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9?utm_source=github&utm_medium=readme&utm_campaign=makefun)
[![rank](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/2402881618/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9?utm_source=github&utm_medium=readme&utm_campaign=makefun)
[![reward](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/2402881618/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9?utm_source=github&utm_medium=readme&utm_campaign=makefun)

Validates one candidate IBAN per line (ISO 13616 mod-97) and writes
`<CC> VALID`, `<CC> INVALID` or `XX INVALID` per line. The input is scanned
as raw bytes — every byte of a multi-byte UTF-8 sequence is >= 0x80, so
non-ASCII letters can never alias ASCII letters, digits, spaces or line
feeds. A pair table lets the body loop consume four characters at a time,
the checksum accumulator is reduced mod 97 only when it grows large (never
past 1e15, so all arithmetic stays exact), and lines already known invalid
are skipped to their line feed with `Buffer.indexOf`. The code lives in
`main.mjs`; `main.ts` is the one-line import the make.fun Node runtime
expects, which also skips type-stripping the whole program on every run.

Run it with:

```sh
node main.ts
```

It reads the only file in `MAKEFUN_INPUT_DIR` (fallback `/input`) and
writes the same basename with a `.out` extension into
`MAKEFUN_OUTPUT_DIR` (fallback `/output`).
