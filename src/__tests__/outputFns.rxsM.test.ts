// RXS_M is the reference pcg_output_rxs_m_64_32. RXS_M_XS is a legacy
// function that stays as it is, so that stored states replay. These tests
// compare RXS_M with the reference formula, and they record the defects that
// are the reason for the deprecation of RXS_M_XS.

import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import {
  createPcg32,
  getOutput,
  nextState,
  OutputFnType,
  prevState,
  randomInt,
  randomList,
  stepState,
  StreamScheme,
} from '..'
import type { PCGState, Uint64 } from '..'

const MASK_64 = 0xffffffffffffffffn

const toBig = ({ hi, lo }: Uint64): bigint => (BigInt(hi) << 32n) | BigInt(lo)

// The reference formula from pcg_variants.h, with BigInt:
//   (((state >> ((state >> 59u) + 5u)) ^ state) * 12605985483714917081ull) >> 32u
const referenceRxsM = (state: bigint): number =>
  Number(((((state >> ((state >> 59n) + 5n)) ^ state) * 12605985483714917081n) & MASK_64) >> 32n)

const stateOf = (hi: number, lo: number, outputFnType: OutputFnType): PCGState => ({
  state: { hi, lo },
  streamId: { hi: 0, lo: 1 },
  variant: 'pcg32',
  outputFnType,
  streamScheme: StreamScheme.SETSEQ,
})

// `count` states in sequence, the first one is `start`.
const walk = (start: PCGState, count: number): PCGState[] =>
  Array.from({ length: count - 1 }).reduce<PCGState[]>((states) => [...states, nextState(states.at(-1)!)], [start])

// `count` different state words, from a generator that these tests do not examine.
const sampleStates = (count: number): Uint64[] => walk(createPcg32({}, 2026, 7), count).map(({ state }) => state)

const outputs = (start: PCGState, count: number): number[] => walk(start, count).map((state) => getOutput(state))

const flipBit = ({ hi, lo }: Uint64, bit: number): Uint64 =>
  bit < 32 ? { hi, lo: (lo ^ (1 << bit)) >>> 0 } : { hi: (hi ^ (1 << (bit - 32))) >>> 0, lo }

// The state bits that change the output of at least one of the sample states.
const bitsThatReachTheOutput = (outputFnType: OutputFnType): number[] => {
  const samples = sampleStates(32)
  const changes = (bit: number, state: Uint64): boolean => {
    const flipped = flipBit(state, bit)
    return (
      getOutput(stateOf(state.hi, state.lo, outputFnType)) !== getOutput(stateOf(flipped.hi, flipped.lo, outputFnType))
    )
  }
  return Array.from({ length: 64 }, (_, bit) => bit).filter((bit) => samples.some((state) => changes(bit, state)))
}

// True when the low `bits` bits of 64 outputs are the same `distance` steps later.
const lowBitsRepeat = (outputFnType: OutputFnType, bits: number, distance: number): boolean => {
  const start = createPcg32({ outputFnType }, 42, 54)
  const low = (state: PCGState): number[] => outputs(state, 64).map((value) => value % 2 ** bits)
  return low(start).join() === low(stepState(distance, start)).join()
}

describe('RXS_M: the reference rxs_m_64_32 output function', () => {
  test('agrees with the reference formula for each shift count and each carry', () => {
    // The top five bits of the state set the shift count, 5 to 36.
    const lowParts = [0, 1, 0x2aaaaaa, 0x5555555, 0x7ffffff]
    const lowWords = [0, 1, 0x12345678, 0x80000000, 0xffffffff]
    Array.from({ length: 32 }, (_, top) => top).forEach((top) =>
      lowParts.forEach((lowPart) =>
        lowWords.forEach((lo) => {
          const hi = ((top << 27) | lowPart) >>> 0
          assert.equal(
            getOutput(stateOf(hi, lo, OutputFnType.RXS_M)),
            referenceRxsM(toBig({ hi, lo })),
            `state hi ${hi}, lo ${lo}`
          )
        })
      )
    )
  })

  test('agrees with the reference formula along a stream, for each stream scheme', () => {
    Object.values(StreamScheme).forEach((streamScheme) =>
      walk(createPcg32({ outputFnType: OutputFnType.RXS_M, streamScheme }, 42, 54), 5000).forEach((pcg) =>
        assert.equal(getOutput(pcg), referenceRxsM(toBig(pcg.state)))
      )
    )
  })

  test('gives the values of the reference pcg_setseq_64_rxs_m_32 for seed 42 and stream 54', () => {
    // Recorded from a separate Python copy of the reference formulas.
    const pcg = createPcg32({ outputFnType: OutputFnType.RXS_M }, 42, 54)
    assert.deepEqual(
      randomList(6, randomInt(0, 2 ** 32), pcg).map(([value]) => value),
      [3788226944, 1702083815, 3343183988, 2661259468, 3731437601, 641516237]
    )
  })

  test('each of the 64 state bits reaches the output', () => {
    assert.equal(bitsThatReachTheOutput(OutputFnType.RXS_M).length, 64)
  })

  test('the low bits do not repeat after 2^25, 2^28 or 2^32 steps', () => {
    assert.equal(lowBitsRepeat(OutputFnType.RXS_M, 1, 2 ** 25), false)
    assert.equal(lowBitsRepeat(OutputFnType.RXS_M, 4, 2 ** 28), false)
    assert.equal(lowBitsRepeat(OutputFnType.RXS_M, 8, 2 ** 32), false)
  })

  test('operates with the functions that step, jump and store a state', () => {
    const pcg = createPcg32({ outputFnType: OutputFnType.RXS_M }, 42, 54)
    const coin = randomInt(0, 2)
    assert.equal(pcg.outputFnType, 5)
    assert.deepEqual(prevState(nextState(pcg)), pcg)
    assert.deepEqual(stepState(-1000, stepState(1000, pcg)), pcg)
    assert.deepEqual(randomList(20, coin, JSON.parse(JSON.stringify(pcg))), randomList(20, coin, pcg))
    assert.equal(
      randomList(2000, coin, pcg).every(([value]) => value === 0 || value === 1),
      true
    )
  })
})

describe('RXS_M_XS: the legacy function stays as it is', () => {
  test('the tag values of the output functions do not change', () => {
    // A stored state holds the tag value, so a tag must keep its meaning.
    assert.deepEqual({ ...OutputFnType }, { XSH_RR: 0, XSH_RS: 1, XSL_RR: 2, RXS_M_XS: 4, RXS_M: 5 })
  })

  test('a stored RXS_M_XS state replays the values that it gave before', () => {
    const stored =
      '{"state":{"hi":408356536,"lo":741213176},"streamId":{"hi":0,"lo":109},"variant":"pcg32","outputFnType":4,"streamScheme":0}'
    assert.deepEqual(JSON.parse(stored), createPcg32({ outputFnType: OutputFnType.RXS_M_XS }, 42, 54))
    assert.deepEqual(
      outputs(JSON.parse(stored), 6),
      [3562606574, 3701842622, 2826130885, 1212371962, 849807893, 1843984456]
    )
  })

  test('it is not one of the reference functions', () => {
    const differs = sampleStates(32).filter(
      ({ hi, lo }) => getOutput(stateOf(hi, lo, OutputFnType.RXS_M_XS)) !== referenceRxsM(toBig({ hi, lo }))
    )
    assert.equal(differs.length, 32)
  })

  // The two defects that are the reason for the deprecation.
  test('defect: bits 56 to 63 of the state do not reach the output', () => {
    assert.deepEqual(
      bitsThatReachTheOutput(OutputFnType.RXS_M_XS),
      Array.from({ length: 56 }, (_, bit) => bit)
    )
  })

  test('defect: the low k + 1 bits of the output repeat after 2^(25 + k) steps', () => {
    assert.equal(lowBitsRepeat(OutputFnType.RXS_M_XS, 1, 2 ** 25), true)
    assert.equal(lowBitsRepeat(OutputFnType.RXS_M_XS, 4, 2 ** 28), true)
    assert.equal(lowBitsRepeat(OutputFnType.RXS_M_XS, 8, 2 ** 32), true)
  })
})
