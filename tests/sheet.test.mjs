// Checks the CSV and formula code of the Sheet plugin. Run with `node --test tests/*.test.mjs`.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

const file = new URL('../plugins/community.sheet/plugin.js', import.meta.url)
// Plugins export only themselves, so read the helpers out of the source.
const source = readFileSync(file, 'utf8').replace(/export default[\s\S]*$/, 'return { deleteCols, deleteRows, evaluateSheet, formatSheet, insertCol, insertRow, parseClipboard, parseSheet, shiftFormula, sortRows, totalRow }')
const {
  deleteCols, deleteRows, evaluateSheet, formatSheet, insertCol, insertRow, parseClipboard, parseSheet,
  shiftFormula, sortRows, totalRow,
} = new Function(source)()

const expect = (actual) => ({
  toBe: (expected) => assert.equal(actual, expected),
  toEqual: (expected) => assert.deepEqual(actual, expected),
  noMatch: (pattern) => assert.doesNotMatch(actual, pattern),
})

const text = (source) => evaluateSheet(parseSheet(source)).map(row => row.map(cell => cell.text))
const calc = (formula, ...cells) =>
  evaluateSheet([[formula, ...cells]])[0][0].text

describe('sheet text', () => {
  it('round-trips CSV and never lets a cell close the fence', () => {
    const rows = [['Item', 'a, b'], ['say "hi"', ''], ['```', ' x ']]
    expect(parseSheet(formatSheet(rows))).toEqual(rows)
    expect(formatSheet(rows)).noMatch(/^\s*```/m)
    expect(parseSheet(formatSheet([['a'], [''], ['b']]))).toEqual([['a'], [''], ['b']])
    expect(formatSheet([['two\nlines']])).toBe('two lines')
  })

  it('reads loose CSV, an empty block and clipboard text', () => {
    expect(parseSheet('Item, Cost\nBus, 600,x\n\n')).toEqual([['Item', 'Cost', ''], ['Bus', '600', 'x']])
    expect(parseSheet('')).toEqual([['']])
    expect(parseClipboard('a\tb\r\n1\t"x\ny"\r\n')).toEqual([['a', 'b'], ['1', 'x y']])
    expect(parseClipboard('a,b\n1,2')).toEqual([['a', 'b'], ['1', '2']])
    expect(parseClipboard('Hello, world')).toEqual([['Hello, world']])
  })
})

describe('formulas', () => {
  it('computes with precedence, functions and ranges', () => {
    expect(calc('=1+2*3^2')).toBe('19')
    expect(calc('=(1+2)*-3')).toBe('-9')
    expect(calc('=SUM(B1:D1, 10)', '1', 'note', '2')).toBe('13')
    expect(calc('=average(B1:C1)', '1', '2')).toBe('1.5')
    expect(calc('=IF(B1>=5, "big", "small")', '5')).toBe('big')
    expect(calc('=COUNTIF(B1:D1, ">1")', '1', '2', '3')).toBe('2')
    expect(calc('=SUMIF(B1:C1,"food",D1:E1)', 'Food', 'bus', '4', '9')).toBe('4')
    expect(calc('=ROUND(1.005,2)')).toBe('1.01')
    expect(calc('=B1&" "&C1', 'a', 'b')).toBe('a b')
    expect(calc('=0.1+0.2')).toBe('0.3')
    expect(calc('=1/3')).toBe('0.3333')
  })

  it('keeps the look of the numbers it uses', () => {
    expect(text('Item,Cost\nRent,$2400\nFood,$583.42\nTotal,=SUM(B2:B3)')[3][1]).toBe('$2,983.42')
    expect(calc('=B1-C1', '$300.00', '$352.80')).toBe('-$52.80')
    expect(calc('=B1/C1', '$50', '$200')).toBe('0.25')
    expect(calc('=B1*C1', '$200', '10%')).toBe('$20')
    expect(calc('=SUM(B1:C1)', '600.000đ', '1.200.000đ')).toBe('1.800.000đ')
    expect(calc('=B1', '2026')).toBe('2026')
  })

  it('reports errors instead of throwing', () => {
    expect(calc('=1/0')).toBe('#DIV/0!')
    expect(calc('=NOPE(1)')).toBe('#NAME?')
    expect(calc('=1+')).toBe('#ERROR!')
    expect(calc('=B1+1', 'word')).toBe('#VALUE!')
    expect(calc('=IFERROR(1/0, "none")')).toBe('none')
    expect(calc('=A1')).toBe('#CIRC!')
    expect(text('=B1,=A1')).toEqual([['#CIRC!', '#CIRC!']])
    expect(calc('=SUM(B1:ZZZ999999)', '2')).toBe('2')
    expect(calc('=' + '('.repeat(50000) + '1')).toBe('#ERROR!')
  })

  it('handles a long running balance', () => {
    const rows = Array.from({ length: 3000 }, (_, i) => ['1', i ? `=B${i}+A${i + 1}` : '=A1'])
    expect(evaluateSheet(rows)[2999][1].text).toBe('3000')
  })
})

describe('sheet edits', () => {
  const rows = parseSheet('Item,Cost,Twice\nBus,600,=B2*2\nHotel,1200,=B3*2\nTotal,=SUM(B2:B3),=SUM(C2:C3)')

  it('knows the total row and grows it with new rows', () => {
    expect(totalRow(rows)).toBe(3)
    expect(totalRow(rows.slice(0, 3))).toBe(-1)
    expect(insertRow(rows, 3)[4]).toEqual(['Total', '=SUM(B2:B4)', '=SUM(C2:C4)'])
    expect(insertRow(rows, 1)[4][1]).toBe('=SUM(B3:B4)')
  })

  it('moves references when rows and columns change', () => {
    expect(insertRow(rows, 2)[3][2]).toBe('=B4*2')
    expect(deleteRows(rows, 1, 1)[2]).toEqual(['Total', '=SUM(B2:B2)', '=SUM(C2:C2)'])
    expect(insertCol(rows, 1)[1][3]).toBe('=C2*2')
    expect(deleteCols(rows, 1, 1)[1][1]).toBe('=#REF!*2')
    expect(evaluateSheet(deleteCols(rows, 1, 1))[1][1].text).toBe('#REF!')
    expect(shiftFormula('=B2+$B$2+LOG10(B2)&"B2"', 1, 1)).toBe('=C3+$B$2+LOG10(C3)&"B2"')
  })

  it('sorts between the header and the total', () => {
    const values = evaluateSheet(rows).map(row => row[1].value)
    const sorted = sortRows(rows, values, true)
    expect(sorted.map(row => row[0])).toEqual(['Item', 'Hotel', 'Bus', 'Total'])
    expect(sorted[1][2]).toBe('=B2*2')
    expect(evaluateSheet(sorted)[1][2].text).toBe('2400')
  })
})
