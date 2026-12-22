import { createSelector, lruMemoize } from 'reselect'

type Balances = Record<string, { available: number }>
type Prices = Record<string, { askPrice: number }>
interface RootState {
  codes: string[]
  balances: Balances
  prices: Prices
}

const selectLiveBalanceByCode = createSelector(
  [
    (balances: Balances, _prices: Prices, code: string) =>
      balances[code].available,
    (_balances: Balances, prices: Prices, code: string) => prices[code].askPrice
  ],
  (available, askPrice) => available * askPrice
)

const selectLiveBalances = createSelector(
  [
    (state: RootState) => state.codes,
    (state: RootState) => state.balances,
    (state: RootState) => state.prices
  ],
  (codes, balances, prices) =>
    codes.map(code => selectLiveBalanceByCode(balances, prices, code)),
  {
    memoize: lruMemoize,
    memoizeOptions: {
      resultEqualityCheck: (a: number[], b: number[]) =>
        a.length === b.length && a.every((value, i) => value === b[i])
    }
  }
)

test('maps a memoized selector without changing an equal result array', () => {
  const state = {
    codes: ['USD', 'EUR'],
    balances: { USD: { available: 10 }, EUR: { available: 20 } },
    prices: { USD: { askPrice: 1 }, EUR: { askPrice: 2 } }
  }
  const original = selectLiveBalances(state)
  expect(original).toEqual([10, 40])
  expect(selectLiveBalanceByCode.recomputations()).toBe(2)

  const unrelatedPriceChange = {
    ...state,
    prices: { ...state.prices, GBP: { askPrice: 3 } }
  }
  expect(selectLiveBalances(unrelatedPriceChange)).toBe(original)
  expect(selectLiveBalanceByCode.recomputations()).toBe(2)

  const relevantPriceChange = {
    ...unrelatedPriceChange,
    prices: { ...unrelatedPriceChange.prices, EUR: { askPrice: 3 } }
  }
  const updated = selectLiveBalances(relevantPriceChange)
  expect(updated).toEqual([10, 60])
  expect(updated).not.toBe(original)
  expect(selectLiveBalanceByCode.recomputations()).toBe(3)
})
