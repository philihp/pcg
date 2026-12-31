// randomInt rejects a range that it cannot draw from. Before these checks, a
// NaN limit and an empty range came back as a NaN result with no error.

import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { createMulberry32, createPcg32, createSfc32, randomInt } from '..'
import type { PCGState } from '..'

type Range = readonly [min: number, max: number]

const pcg = createPcg32({}, 42, 54)

// A caller in plain JavaScript can pass a value that the types do not permit.
const untyped = (value: unknown): number => value as number
const [missing] = [] as unknown[]

// Every way to call randomInt with all three arguments.
const callShapes: readonly [name: string, draw: (min: number, max: number, state: PCGState) => unknown][] = [
  ['randomInt(min, max, state)', (min, max, state) => randomInt(min, max, state)],
  ['randomInt(min, max)(state)', (min, max, state) => randomInt(min, max)(state)],
  ['randomInt(min)(max, state)', (min, max, state) => randomInt(min)(max, state)],
  ['randomInt(min)(max)(state)', (min, max, state) => randomInt(min)(max)(state)],
]

const assertThrows = ([min, max]: Range, name: string, message: string): void =>
  callShapes.forEach(([shape, draw]) =>
    assert.throws(() => draw(min, max, pcg), { name, message }, `${shape} with min ${String(min)}, max ${String(max)}`)
  )

const assertRangeError = (range: Range, problem: string): void =>
  assertThrows(range, 'RangeError', `randomInt: ${problem}, but min is ${range[0]} and max is ${range[1]}`)

// The first `draws` values of randomInt(min, max), chained from `pcg`.
const firstValues = ([min, max]: Range, draws: number): number[] =>
  Array.from({ length: draws }).reduce<[number[], PCGState]>(
    ([values, state]) => {
      const [value, next] = randomInt(min, max, state)
      return [[...values, value], next]
    },
    [[], pcg]
  )[0]

describe('randomInt rejects a range that it cannot draw from', () => {
  test('a limit that is not a finite number', () => {
    const ranges: Range[] = [
      [Number.NaN, 10],
      [0, Number.NaN],
      [Number.NaN, Number.NaN],
      [Infinity, Infinity],
      [-Infinity, 0],
      [0, Infinity],
      [-Infinity, Infinity],
    ]
    ranges.forEach((range) => assertRangeError(range, 'min and max must be finite numbers'))
  })

  test('an empty range', () => {
    const ranges: Range[] = [
      [5, 5],
      [0, 0],
      [-3, -3],
      [0.5, 0.5],
    ]
    ranges.forEach((range) => assertRangeError(range, 'max must be more than min'))
  })

  test('a max that is less than min', () => {
    const ranges: Range[] = [
      [10, 0],
      [0, -1],
      [2 ** 32, 0],
    ]
    ranges.forEach((range) => assertRangeError(range, 'max must be more than min'))
  })

  test('a range of more than 2^32 values', () => {
    const ranges: Range[] = [
      [0, 2 ** 32 + 1],
      [-1, 2 ** 32],
      [-(2 ** 32), 1],
      [Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER],
    ]
    ranges.forEach((range) => assertRangeError(range, 'max - min must not be more than 2^32'))
  })

  test('a limit that is not a number', () => {
    const cases: readonly [range: Range, types: string][] = [
      [[untyped('0'), 10], 'string and number'],
      [[0, untyped('10')], 'number and string'],
      [[untyped(null), 10], 'object and number'],
      [[untyped([]), 10], 'object and number'],
      [[untyped(true), 10], 'boolean and number'],
    ]
    cases.forEach(([range, types]) =>
      assertThrows(range, 'TypeError', `randomInt: min and max must be numbers, but their types are ${types}`)
    )
  })

  test('a min that is not given', () => {
    assert.throws(() => randomInt(untyped(missing), 10, pcg), {
      name: 'TypeError',
      message: 'randomInt: min and max must be numbers, but their types are undefined and number',
    })
  })

  test('each generator variant', () => {
    const states = [pcg, createMulberry32(42), createSfc32(42)]
    states.forEach((state) => assert.throws(() => randomInt(5, 5, state), RangeError))
  })
})

describe('randomInt makes the range check on the draw', () => {
  // A caller can build `randomInt(0, list.length)` for an empty list and never
  // draw from it. That must stay legal, so the curried forms do not throw.
  test('a curried call with a bad range does not throw before the draw', () => {
    assert.equal(typeof randomInt(5, 5), 'function')
    assert.equal(typeof randomInt(5)(5), 'function')
    assert.equal(typeof randomInt(Number.NaN, 10), 'function')
    assert.throws(() => randomInt(5, 5)(pcg), RangeError)
  })
})

describe('randomInt accepts every range that it can draw from', () => {
  test('integer ranges at the limits of what is legal', () => {
    const ranges: Range[] = [
      [0, 1],
      [-1, 0],
      [0, 2 ** 32],
      [-(2 ** 31), 2 ** 31],
      [-(2 ** 32), 0],
      [Number.MIN_SAFE_INTEGER, Number.MIN_SAFE_INTEGER + 10],
      [Number.MAX_SAFE_INTEGER - 10, Number.MAX_SAFE_INTEGER],
    ]
    ranges.forEach(([min, max]) =>
      firstValues([min, max], 200).forEach((value) => {
        assert.ok(Number.isSafeInteger(value), `${value} from [${min}, ${max})`)
        assert.ok(value >= min && value < max, `${value} from [${min}, ${max})`)
      })
    )
  })

  test('a range of one value always gives that value', () => {
    assert.deepEqual(firstValues([7, 8], 5), [7, 7, 7, 7, 7])
  })

  test('the checks do not change the values of a good range', () => {
    // The first six draws of the reference pcg32 demo, seed 42 and stream 54.
    assert.deepEqual(
      firstValues([0, 2 ** 32], 6),
      [0xa15c02b7, 0x7b47f409, 0xba1d3330, 0x83d2f293, 0xbfa4784b, 0xcbed606e]
    )
  })
})
