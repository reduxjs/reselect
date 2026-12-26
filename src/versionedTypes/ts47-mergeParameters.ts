// This entire implementation courtesy of Anders Hjelsberg:
// https://github.com/microsoft/TypeScript/pull/50831#issuecomment-1253830522

import type { AnyFunction } from '../types'

/**
 * Represents the longest array within an array of arrays.
 *
 * @template ArrayOfTuples An array of arrays.
 *
 * @internal
 */
type LongestTuple<
  ArrayOfTuples extends readonly unknown[][],
  Longest = never
> = ArrayOfTuples extends [
  infer FirstArray extends unknown[],
  ...infer RestArrays extends unknown[][]
]
  ? LongestTuple<
      RestArrays,
      [Longest] extends [never] ? FirstArray : LongerOfTwo<Longest, FirstArray>
    >
  : Longest

/**
 * Determines the longer of two array types.
 *
 * @template ArrayOne First array type.
 * @template ArrayTwo Second array type.
 *
 * @internal
 */
type LongerOfTwo<ArrayOne, ArrayTwo> = keyof ArrayTwo extends keyof ArrayOne
  ? ArrayOne
  : ArrayTwo

/**
 * Extracts the element at a specific index in an array.
 *
 * @template ArrayType The array type.
 * @template Index The index type.
 *
 * @internal
 */
type ElementAt<
  ArrayType extends unknown[],
  Index extends PropertyKey
> = Index extends keyof ArrayType ? ArrayType[Index] : unknown

/**
 * Maps each array in an array of arrays to its element at a given index.
 *
 * @template ArrayOfTuples An array of arrays.
 * @template Index The index to extract from each array.
 *
 * @internal
 */
type ElementsAtGivenIndex<
  ArrayOfTuples extends readonly unknown[][],
  Index extends PropertyKey
> = {
  [ArrayIndex in keyof ArrayOfTuples]: ElementAt<
    ArrayOfTuples[ArrayIndex],
    Index
  >
}

/**
 * Computes the intersection of all types in a tuple.
 *
 * @template Tuple A tuple of types.
 *
 * @internal
 */
type Intersect<
  Tuple extends readonly unknown[],
  Acc = unknown
> = Tuple extends []
  ? Acc
  : Tuple extends [infer Head, ...infer Tail]
    ? Intersect<Tail, Acc & Head>
    : Acc & Tuple[number]

/**
 * Even a shorter selector can require a parameter the longest one defaults.
 * Find the number of required positions across all inputs, then take that
 * prefix from the required tuple and keep the original optional tail.
 * MergeTuples fills in the values by intersecting the inputs.
 *
 * @internal
 */
type WithRequiredPrefix<
  Longest extends unknown[],
  Inputs extends unknown[],
  Prefix extends unknown[] = []
> =
  Extract<Inputs, [...Prefix, unknown, ...unknown[]]> extends never
    ? Longest extends [...Partial<Prefix>, ...infer Tail]
      ? Required<Longest> extends [
          ...infer Head extends Prefix,
          ...Required<Tail>
        ]
        ? [...Head, ...Tail]
        : [...Prefix, ...Tail]
      : Longest
    : WithRequiredPrefix<Longest, Inputs, [...Prefix, unknown]>

/**
 * Merges a tuple of arrays into a single tuple, intersecting types at each index.
 *
 * @template ArrayOfTuples An array of tuples.
 * @template Longest The longest array in ArrayOfTuples.
 * @template Shape The tuple with the combined required and optional positions.
 *
 * @internal
 */
type MergeTuples<
  ArrayOfTuples extends readonly unknown[][],
  Longest extends unknown[] = LongestTuple<ArrayOfTuples>,
  Shape extends unknown[] = Longest extends Required<Longest>
    ? Longest
    : WithRequiredPrefix<Longest, ArrayOfTuples[number]>
> = {
  [Index in keyof Shape]: Intersect<ElementsAtGivenIndex<ArrayOfTuples, Index>>
}

/**
 * Extracts the parameter types from a tuple of functions.
 *
 * @template FunctionsArray An array of function types.
 *
 * @internal
 */
type ExtractParameters<FunctionsArray extends readonly AnyFunction[]> = {
  [Index in keyof FunctionsArray]: Parameters<FunctionsArray[Index]>
}

/**
 * Merges the parameters of a tuple of functions into a single tuple.
 *
 * @template FunctionsArray An array of function types.
 *
 * @internal
 */
export type MergeParameters<FunctionsArray extends readonly AnyFunction[]> =
  '0' extends keyof FunctionsArray
    ? MergeTuples<ExtractParameters<FunctionsArray>>
    : Parameters<FunctionsArray[number]>
