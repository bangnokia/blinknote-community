# Sheet

A small spreadsheet that lives inside your note. It looks like a quiet table while you read. Click it, or move the cursor onto it, and the grid appears.

## Usage

- Type **`/sheet`** and start filling cells. `Tab` goes right, `Enter` goes down, and the sheet grows at the edge.
- `Enter` on an empty last row, or an arrow key past the edge, returns you to your text.
- Start a cell with `=` for a formula. Click other cells to add them: `=B2-C2`, `=SUM(B2:B9)`.
- **Total** adds a total row that includes new rows. Select a cell in it to switch to average, count, min or max.
- **Fill ↓** repeats a formula in the rows below. **Sort** orders the rows and leaves the header and total in place.
- Paste cells from Excel, Google Sheets or a CSV file while a cell is selected. Copy works the other way too.
- Amounts such as `$1,200.50`, `12%` and `600.000đ` count as numbers, and results keep the same look.

With Vim keys on, `h j k l` move, `i` edits, `o` adds a row, `dd` deletes one, `y` and `p` copy and paste, and `u` undoes.

## Formulas

`SUM` `AVERAGE` `MEDIAN` `MIN` `MAX` `PRODUCT` `COUNT` `COUNTA` `COUNTIF` `SUMIF` `AVERAGEIF` `IF` `IFERROR` `AND` `OR` `NOT` `ROUND` `ROUNDUP` `ROUNDDOWN` `INT` `ABS` `SQRT` `POWER` `MOD` `CONCAT` `LEN` `UPPER` `LOWER` `TRIM`

## How it is stored

The note keeps plain CSV, so it syncs, stays searchable and can be edited anywhere:

````
```sheet
Item,Cost
Bus,$600
Hotel,"$1,200"
Total,=SUM(B2:B3)
```
````

Needs a Blink Note version with plugin API 3.

## Changelog

### 1.0.0
- First release.
