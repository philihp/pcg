# Changelog

## Unreleased

### Features

- Added the `RXS_M` output function, `OutputFnType.RXS_M`, with the tag
  value 5. It is the reference `pcg_output_rxs_m_64_32`: a random xor-shift,
  a multiply, and the high 32 bits of the product as the output. The tests
  compare it with a BigInt copy of the reference formula.

### Deprecated

- `OutputFnType.RXS_M_XS` is deprecated. Use `RXS_M`. `RXS_M_XS` is not the
  PCG function of that name. It has the constants of the 16-bit reference
  function, and a fixed xor where the reference has a random shift. Two
  defects follow:
  - The low bits of the output have short periods. Bit 0 repeats after 2^25
    draws, so `randomInt(0, 2)` repeats after 33,554,432 draws.
  - The top 8 bits of the state do not reach the output.
- The rollout has two steps, so that no stored state changes:
  - **This release.** The output of `RXS_M_XS` does not change. A stored
    state replays the same values, and a seeded run gives the same results.
    Only the note and the new function are added.
  - **5.0.0.** The name `OutputFnType.RXS_M_XS` goes. The tag value 4 stays
    in the output function switch, so a stored state continues to replay.

## 4.1.0

- **Supports Node.js 14 and later again.** The 4.0.0 code already ran on
  Node 14, but its `engines` field said `>=22`, so Yarn 1 and npm with
  `engine-strict` refused to install it on older Node. `engines.node` is now
  `>=14`, and the build targets Node 14, so newer syntax is lowered for it.
  The output is unchanged: the built files are the same as 4.0.0's.
- CI now loads the built package, ESM and CommonJS, on Node 14, 16, 18 and
  20, and checks every public function's output against values recorded on
  the newest Node (`test/compat`). The toolchain itself still needs Node 22,
  so the full test suite runs on 22, 24 and 26 as before.

## 4.0.0

### Breaking changes

- **Minimum Node.js version raised from `>=18` to `>=22`.** Node 18 and 20
  are both EOL; 22 is the oldest line still in maintenance. Consumers on
  Node 18/20 should stay on 3.x.
- **`OutputFnType` and `StreamScheme` are now `const` objects instead of
  `enum`s.** Both are still exported as a value and as a type, so
  `StreamScheme.MCG`, `StreamScheme['MCG']`, and `streamScheme: StreamScheme`
  all keep working. What no longer works is the enum reverse mapping
  (`StreamScheme[0] === 'SETSEQ'`), and the types are now unions of their
  numeric literals rather than nominal enum types, so plain numbers are
  accepted where an enum member was previously required.

### Changed

- `randomInt` on an MCG state of 0, a fixed point whose output is always 0,
  now throws a `RangeError` (maximum call stack size exceeded) instead of
  never returning.
- The npm package no longer ships source maps, and its files carry no
  `sourceMappingURL` comments, so tools do not ask for maps that are not
  there. The packed tarball goes from 25.2 kB to 7.9 kB.

### Performance

- **The hot path is 1.2–3× faster, with no change to the API, its
  immutable semantics, or any output.** Measured against the previous build
  on the same machine, Node 22 at the low end of each range and Chromium 153
  at the high end: `randomInt` 1.2–2×, `nextState` 1.5–2×, `randomList`
  1.1–1.35×, `createPcg32` 3.5–5×, `stepState` 2.5–3×, and `prevState`
  about 150×. mulberry32 and sfc32 draws are 1.5–3× faster and `createSfc32`
  about 9×. The new build was compared with the published 3.0.0 on 13.7
  million cases across every output function, stream scheme, seed shape,
  and `randomInt` bound, including the rare 64-bit carry.
  - One LCG step is written out in place, so `nextState` allocates only the
    state it returns and no intermediate `Uint64` objects. Dispatch on the
    variant and the output function is a `switch` to known functions rather
    than a table lookup, so each call site stays monomorphic.
  - `prevState` multiplies by the inverse of the multiplier mod 2^64 instead
    of running the 64-round jump-ahead for a delta of −1.
  - `stepState` keeps Brown's jump-ahead in local halves and allocates
    nothing per round.
  - `randomInt` computes the rejection threshold only for a draw below the
    bound, the only draw that can be rejected, and replaces `%` with a
    floor-multiply-subtract for integer bounds, which avoids V8's slow float
    modulo for draws at or above 2^31.
  - `createPcg32` seeds number inputs without BigInt.
- One measured loss: `getOutput` called on its own is about 20% slower (a
  few nanoseconds per call), because the `switch` dispatch is a little more
  code than a table lookup. The `switch` stays because a table turns into one
  polymorphic call site as soon as a process uses more than one variant,
  which made mulberry32 and sfc32 draws 35–50% slower in the old code.

### Tooling

- Upgraded to TypeScript 7, the native compiler. Type checking now runs as
  its own `npm run typecheck` step in CI.
- Replaced `tsup` with `tsdown` (rolldown) for the dual ESM/CJS build.
  Output filenames are unchanged.
- Replaced `eslint` / `typescript-eslint` with `oxlint`, configured in
  `.oxlintrc.json`.
- The source is now `erasableSyntaxOnly`, `verbatimModuleSyntax`, and
  `isolatedModules` clean, and type checks with `noUncheckedIndexedAccess`.
- Bumped `@types/node` to `^26` and rebased `tsconfig.json` on
  `@tsconfig/node22`.
- CI matrix moved to Node 22/24/26.

## 3.0.0

### Breaking changes

- **Minimum Node.js version raised from `>=16` to `>=18`.** Node 16 has
  been EOL since September 2023; Node 18 is the lowest line still in any
  kind of common deployment. Consumers on Node 16 should stay on 2.x.

### Features

- Added `mulberry32` as an additional generator variant (#338).
  `createMulberry32(seed)` produces a `PCGState` tagged with
  `variant: 'mulberry32'` that works with the existing `nextState`,
  `getOutput`, `randomInt`, `randomList`, and `stepState` functions.
- Added `sfc32` as an additional generator variant (#340).
  `createSfc32(seed)` produces a `PCGState` tagged with `variant: 'sfc32'`.
  Note: sfc32 is not reversible — `prevState` and negative `stepState`
  deltas throw.
- Added a `createPcg` alias for `createPcg32` (#339), and re-exported all
  factories from the package entry point.

### Tooling

- Migrated the test suite from `jest` to the built-in `node:test` runner
  (#342). No behavior change for consumers; dev iteration is faster and
  the dependency footprint shrinks.
- Dropped unused `husky` / `lint-staged` dev dependencies. Linting still
  runs in CI.
- Pinned `@types/node` to `^24` to match the `@tsconfig/node24` base.

## 2.0.0

### Breaking changes

- **`PCGState` shape changed to be JSON-serializable** (#179, #330). The 64-bit
  `state` and `streamId` fields are now `{ hi: number, lo: number }` objects
  (`Uint64`) instead of native `bigint`s. Consumers that persisted v1.x state
  via `JSON.stringify` / structured clone must migrate; raw bigint state from
  v1.x will not round-trip.
- **Public typings tightened** (#240, #318, #319, #320). `createPcg32`'s return
  type is now a nameable `PCGState` rather than an inferred anonymous type.
  Code that relied on the previous inferred shape may need to import
  `PCGState` explicitly.
- **Minimum Node.js version is now 16.** Declared via `engines.node`.

### Performance

- ~7× faster `randomInt` / `nextState` / `randomList` hot path (#328).
- Scheme→increment dispatch moved into the PCG config (#331).

### Fixes

- `randomInt` now allows a bound equal to `outputMaxRange` (#329).

### Build / tooling

- Switched from `tsc` to `tsup` for dual ESM/CJS output (#317).
- Upgraded to TypeScript 6, ESLint 9 (flat config), and the Node 24 tsconfig
  base. CI matrix now covers Node 22 and 24.

## 1.1.0

See git history.
