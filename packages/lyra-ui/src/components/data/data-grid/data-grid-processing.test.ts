import { expect } from '@open-wc/testing';
import '../../lr-data-grid.js';
import type { DataGridColumn, DataGridFilterType } from './data-grid-types.js';
import * as processing from './data-grid-processing.js';
import { aggregateValues } from './data-grid-grouping.js';
import { columnId, columnValue, filterRows, matchesFilter, pathValue, rowsAsDelimited, searchRows, sortRows } from './data-grid-processing.js';
import { safeText } from './data-grid-support.js';
import { type Person, columns, rows } from '../../../../test/data-grid.js';


it("filters, searches, and stable-sorts client rows with locale-aware comparisons", () => {
  const filtered = filterRows(
    rows,
    columns,
    [{ id: "team", value: "compiler" }],
    "en"
  );
  expect(filtered.map((row) => row.name)).to.deep.equal(["Ada", "Grace"]);
  expect(
    searchRows(rows, columns, "lin", "en", null).map((row) => row.id)
  ).to.deep.equal([2]);
  expect(
    sortRows(rows, columns, [{ id: "score", desc: true }], "en").map(
      (row) => row.id
    )
  ).to.deep.equal([2, 3, 1]);
});

it("supports every filter algorithm, computed search values, and custom matchers", () => {
  interface FilterRow extends Person {
    created: string;
    active: boolean;
  }
  const filterRowsFixture: FilterRow[] = [
    {
      ...rows[0]!,
      created: "2026-01-01T12:00:00Z",
      active: true,
      tags: ["lit", "types"],
    },
    {
      ...rows[1]!,
      created: "2026-01-02T12:00:00Z",
      active: false,
      tags: ["runtime"],
    },
    {
      ...rows[2]!,
      created: "2026-01-03T12:00:00Z",
      active: true,
      tags: ["lit", "a11y"],
    },
  ];
  const byName: DataGridColumn<FilterRow> = {
    field: "name",
    filterType: "equals",
  };
  const byScore: DataGridColumn<FilterRow> = {
    field: "score",
    filterType: "number-range",
  };
  const byDate: DataGridColumn<FilterRow> = {
    field: "created",
    filterType: "date-range",
  };
  const byTeam: DataGridColumn<FilterRow> = {
    field: "team",
    filterType: "set",
  };
  const byAnyTag: DataGridColumn<FilterRow> = {
    field: "tags",
    filterType: "includes-any",
  };
  const byAllTags: DataGridColumn<FilterRow> = {
    field: "tags",
    filterType: "includes-all",
  };
  const custom: DataGridColumn<FilterRow> = {
    field: "active",
    filterFn: (value, filter) => value === filter,
  };

  expect(matchesFilter(filterRowsFixture[0]!, byName, "ADA", "en")).to.equal(
    true
  );
  expect(
    filterRows(
      filterRowsFixture,
      [byScore],
      [{ id: "score", value: [8, 10] }],
      "en"
    ).map((row) => row.id)
  ).to.deep.equal([2, 3]);
  expect(
    filterRows(
      filterRowsFixture,
      [byDate],
      [{ id: "created", value: ["2026-01-02", "2026-01-02"] }],
      "en"
    ).map((row) => row.id)
  ).to.deep.equal([2]);
  expect(
    matchesFilter(filterRowsFixture[1]!, byTeam, new Set(["runtime"]), "en")
  ).to.equal(true);
  expect(
    matchesFilter(filterRowsFixture[2]!, byAnyTag, ["runtime", "a11y"], "en")
  ).to.equal(true);
  expect(
    matchesFilter(filterRowsFixture[0]!, byAllTags, ["types", "lit"], "en")
  ).to.equal(true);
  expect(
    filterRows(
      filterRowsFixture,
      [custom],
      [{ id: "active", value: true }],
      "en"
    ).map((row) => row.id)
  ).to.deep.equal([1, 3]);

  const computed: DataGridColumn<FilterRow>[] = [
    { id: "summary", value: (row) => `${row.team}:${row.score}` },
    { field: "name", searchable: false },
  ];
  expect(
    searchRows(filterRowsFixture, computed, "runtime:10", "en", null).map(
      (row) => row.id
    )
  ).to.deep.equal([2]);
  expect(
    searchRows(
      filterRowsFixture,
      computed,
      "COMPILER:9",
      "en",
      (value, term) =>
        String(value).toLocaleLowerCase("en") === term.toLocaleLowerCase("en")
    ).map((row) => row.id)
  ).to.deep.equal([3]);
});

it("honors sort algorithms, undefined placement, custom comparators, multisort, and stability", () => {
  interface SortRow {
    id: number;
    primary?: number;
    text: string;
    date: string;
  }
  const source: SortRow[] = [
    { id: 1, primary: 2, text: "item 10", date: "2026-02-01" },
    { id: 2, text: "item 2", date: "2026-01-01" },
    { id: 3, primary: 2, text: "item 1", date: "2026-03-01" },
  ];
  const sortColumns: DataGridColumn<SortRow>[] = [
    {
      id: "primary",
      field: "primary",
      sortFn: "basic",
      sortUndefined: "first",
    },
    { id: "text", field: "text", sortFn: "alphanumeric" },
    { id: "date", field: "date", sortFn: "datetime" },
    {
      id: "custom",
      value: (row) => row.id,
      comparator: (left, right) => Number(right) - Number(left),
    },
  ];
  expect(
    sortRows(source, sortColumns, [{ id: "primary", desc: false }], "en").map(
      (row) => row.id
    )
  ).to.deep.equal([2, 1, 3]);
  expect(
    sortRows(source, sortColumns, [{ id: "primary", desc: true }], "en").map(
      (row) => row.id
    )
  ).to.deep.equal([2, 1, 3]);
  expect(
    sortRows(source, sortColumns, [{ id: "text", desc: false }], "en").map(
      (row) => row.id
    )
  ).to.deep.equal([3, 2, 1]);
  expect(
    sortRows(source, sortColumns, [{ id: "date", desc: true }], "en").map(
      (row) => row.id
    )
  ).to.deep.equal([3, 1, 2]);
  expect(
    sortRows(
      source,
      sortColumns,
      [
        { id: "primary", desc: false },
        { id: "text", desc: false },
      ],
      "en"
    ).map((row) => row.id)
  ).to.deep.equal([2, 3, 1]);
  expect(
    sortRows(source, sortColumns, [{ id: "custom", desc: false }], "en").map(
      (row) => row.id
    )
  ).to.deep.equal([3, 2, 1]);
  expect(
    sortRows(source, sortColumns, [], "en").map((row) => row.id)
  ).to.deep.equal([1, 2, 3]);
});

it("supports aggregation and formula-safe CSV export", () => {
  expect(
    aggregateValues(
      "sum",
      rows,
      rows.map((row) => row.score)
    )
  ).to.equal(26);
  const csv = rowsAsDelimited(
    [{ id: 1, name: "=danger", team: "Compiler", score: 7 }],
    columns
  );
  expect(csv).to.equal("Name,Team,Score\r\n'=danger,Compiler,7");
});

describe("data-grid processing helpers", () => {
  const locale = "en";

  it('derives a column id from id or field without positional identity', () => {
    expect(columnId({ id: "explicit", field: "name" }, 0)).to.equal("explicit");
    expect(columnId({ field: "name" }, 0)).to.equal("name");
    expect(columnId({}, 2)).to.equal('');
  });

  it("reads dot paths defensively", () => {
    expect(pathValue({ a: { b: 1 } }, "a.b")).to.equal(1);
    expect(pathValue({ a: { b: 1 } }, "")).to.equal(undefined);
    expect(pathValue({ a: 1 }, "a.b")).to.equal(undefined);
    expect(pathValue(null, "a")).to.equal(undefined);
  });

  it("prefers a column value callback over its field path", () => {
    const row = { name: "Ada" };
    expect(
      columnValue({ value: () => "computed", field: "name" }, row)
    ).to.equal("computed");
    expect(columnValue({ field: "name" }, row)).to.equal("Ada");
    expect(columnValue({}, row)).to.equal(undefined);
  });

  it("compares number and date ranges, including an inclusive end day", () => {
    const numberColumn: DataGridColumn<{ v: unknown }> = {
      field: "v",
      filterType: "number-range",
    };
    expect(
      matchesFilter({ v: 5 }, numberColumn, "not-an-array", locale)
    ).to.equal(true);
    expect(matchesFilter({ v: 5 }, numberColumn, [1, 10], locale)).to.equal(
      true
    );
    expect(matchesFilter({ v: 0 }, numberColumn, [1, 10], locale)).to.equal(
      false
    );
    expect(matchesFilter({ v: 20 }, numberColumn, [1, 10], locale)).to.equal(
      false
    );
    expect(
      matchesFilter({ v: 20 }, numberColumn, [1, undefined], locale)
    ).to.equal(true);
    expect(matchesFilter({ v: "" }, numberColumn, [1, 10], locale)).to.equal(
      false
    );
    expect(matchesFilter({ v: "x" }, numberColumn, [1, 10], locale)).to.equal(
      false
    );

    const dateColumn: DataGridColumn<{ v: unknown }> = {
      field: "v",
      filterType: "date-range",
    };
    const start = new Date(2024, 0, 1);
    const end = new Date(2024, 0, 31);
    expect(
      matchesFilter(
        { v: new Date(2024, 0, 31, 23, 30) },
        dateColumn,
        [start, end],
        locale
      )
    ).to.equal(true);
    expect(
      matchesFilter(
        { v: new Date(2024, 1, 1) },
        dateColumn,
        [start, end],
        locale
      )
    ).to.equal(false);
    expect(
      matchesFilter({ v: "2024-01-15" }, dateColumn, [start, end], locale)
    ).to.equal(true);
    expect(
      matchesFilter(
        { v: new Date(Number.NaN) },
        dateColumn,
        [start, end],
        locale
      )
    ).to.equal(false);
    expect(
      matchesFilter({ v: { nested: true } }, dateColumn, [start, end], locale)
    ).to.equal(false);
  });

  it("matches equality, set, includes-any, includes-all, and free-text filters", () => {
    const row = { tags: ["alpha", "beta"], name: "Ada" };
    const tags = (
      filterType: DataGridFilterType
    ): DataGridColumn<typeof row> => ({ field: "tags", filterType });

    expect(
      matchesFilter(row, { field: "name", filterType: "equals" }, "ada", locale)
    ).to.equal(true);
    expect(
      matchesFilter(row, { field: "name", filterType: "equals" }, "lin", locale)
    ).to.equal(false);

    expect(matchesFilter(row, tags("set"), [], locale)).to.equal(true);
    expect(matchesFilter(row, tags("set"), new Set(["beta"]), locale)).to.equal(
      true
    );
    expect(
      matchesFilter(row, tags("includes-any"), ["gamma", "beta"], locale)
    ).to.equal(true);
    expect(
      matchesFilter(row, tags("includes-all"), ["alpha", "beta"], locale)
    ).to.equal(true);
    expect(
      matchesFilter(row, tags("includes-all"), ["alpha", "gamma"], locale)
    ).to.equal(false);

    expect(matchesFilter(row, { field: "name" }, "AD", locale)).to.equal(true);
    expect(matchesFilter(row, { field: "name" }, "zz", locale)).to.equal(false);
    expect(
      matchesFilter(
        row,
        { field: "name", filterFn: () => true },
        "ignored",
        locale
      )
    ).to.equal(true);

    const scalar = { value: new Set(["x"]) };
    expect(
      matchesFilter(scalar, { field: "value", filterType: "set" }, "x", locale)
    ).to.equal(true);
  });

  it("stringifies exotic values consistently for text comparison and CSV", () => {
    const circular: Record<string, unknown> = {};
    circular["self"] = circular;
    const exotic = [
      { v: new Date(Date.UTC(2024, 0, 2)) },
      { v: new Date(Number.NaN) },
      { v: ["a", "b"] },
      { v: { big: 7n } },
      { v: circular },
      { v: null },
    ];
    const csv = rowsAsDelimited(exotic, [{ field: "v", label: "V" }], {
      includeHeaders: false,
    });
    expect(csv.split("\r\n")).to.deep.equal([
      "2024-01-02T00:00:00.000Z",
      "",
      "a b",
      '"{""big"":""7""}"',
      "",
      "",
    ]);

    const undefinedJson = {
      toJSON(): undefined {
        return undefined;
      },
    };
    expect(
      rowsAsDelimited([{ v: undefinedJson }], [{ field: "v" }], {
        includeHeaders: false,
      })
    ).to.equal("");
  });

  it("treats nullish filters and non-finite numeric dates as empty or unmatched", () => {
    const setColumn: DataGridColumn<{ v: unknown }> = {
      field: "v",
      filterType: "set",
    };
    for (const filter of [null, undefined, ""]) {
      expect(matchesFilter({ v: "kept" }, setColumn, filter, locale)).to.equal(
        true
      );
    }

    const dateColumn: DataGridColumn<{ v: unknown }> = {
      field: "v",
      filterType: "date-range",
    };
    expect(matchesFilter({ v: Infinity }, dateColumn, [0, 1], locale)).to.equal(
      false
    );
  });

  it("ranks missing values by the sortUndefined policy", () => {
    const withHoles = [{ v: 2 }, { v: null }, { v: 1 }];
    const ids = (
      policy: DataGridColumn<{ v: unknown }>["sortUndefined"],
      desc: boolean
    ): unknown[] =>
      sortRows(
        withHoles,
        [{ id: "v", field: "v", sortUndefined: policy }],
        [{ id: "v", desc }],
        locale
      ).map((row) => row.v);

    expect(ids("last", false)).to.deep.equal([1, 2, null]);
    expect(ids("first", false)).to.deep.equal([null, 1, 2]);
    expect(ids(-1, false)).to.deep.equal([null, 1, 2]);
    expect(ids(1, false)).to.deep.equal([1, 2, null]);
    // A numeric policy is direction-aware; the string spellings pin the hole to one end.
    expect(ids(1, true)).to.deep.equal([null, 2, 1]);
    expect(ids("last", true)).to.deep.equal([2, 1, null]);
    expect(
      sortRows(
        withHoles,
        [{ field: "v" }],
        [{ id: "missing", desc: false }],
        locale
      )
    ).to.deep.equal(withHoles);

    expect(ids(undefined, false)).to.deep.equal([1, 2, null]);
  });

  it("sorts numbers and bigints by value, with text and missing cells around them", () => {
    const sorted = (
      values: readonly unknown[],
      desc: boolean,
      sortFn?: DataGridColumn["sortFn"]
    ): unknown[] =>
      sortRows(
        values.map((v) => ({ v })),
        [{ id: "v", field: "v", ...(sortFn ? { sortFn } : {}) }],
        [{ id: "v", desc }],
        locale
      ).map((row) => row.v);
    const mixed = [1.5, "n/a", 10, -5, 1e21, null, 1.25, -10, 2e-7, 9, undefined, -0.5];
    const ascending = [-10, -5, -0.5, 2e-7, 1.25, 1.5, 9, 10, 1e21, "n/a"];
    const large = [10n, 9n, -9007199254740993n, 9007199254740993n, -2n];
    const largeAscending = [-9007199254740993n, -2n, 9n, 10n, 9007199254740993n];
    // A JSON parser that keeps big integers returns the small ones as numbers.
    const both = [9007199254740993n, 9007199254740992, -5, 10n, -10n, 2.5, NaN, 9, Infinity];
    const bothAscending = [-10n, -5, 2.5, 9, 10n, 9007199254740992, 9007199254740993n, NaN, Infinity];
    for (const sortFn of [undefined, "alphanumeric", "alphanumericCaseSensitive", "basic"] as const) {
      const name = sortFn ?? "default";
      expect(sorted(mixed, false, sortFn), name).to.deep.equal([...ascending, null, undefined]);
      expect(sorted(mixed, true, sortFn), `${name} descending`).to.deep.equal(
        [...[...ascending].reverse(), null, undefined]
      );
      expect(sorted(large, false, sortFn).map(String), `${name} bigint`).to.deep.equal(largeAscending.map(String));
      expect(sorted(large, true, sortFn).map(String), `${name} bigint descending`).to.deep.equal(
        [...largeAscending].reverse().map(String)
      );
      expect(sorted(both, false, sortFn).map(String), `${name} numbers and bigints`).to.deep.equal(bothAscending.map(String));
    }
    // Blank and digit-led text keeps its place among the numbers, and `text` still compares digits.
    expect(sorted([10, "9", "", 2.5, 2.25], false)).to.deep.equal(["", 2.25, 2.5, "9", 10]);
    expect(sorted([10, 9], false, "text")).to.deep.equal([10, 9]);
  });

  it("honors every sort algorithm and a custom comparator", () => {
    const dated = [{ v: "2024-03-01" }, { v: "2024-01-01" }];
    expect(
      sortRows(
        dated,
        [{ id: "v", field: "v", sortFn: "datetime" }],
        [{ id: "v", desc: false }],
        locale
      )
    ).to.deep.equal([{ v: "2024-01-01" }, { v: "2024-03-01" }]);

    const basic = [{ v: 10 }, { v: 2 }];
    expect(
      sortRows(
        basic,
        [{ id: "v", field: "v", sortFn: "basic" }],
        [{ id: "v", desc: false }],
        locale
      )
    ).to.deep.equal([{ v: 2 }, { v: 10 }]);

    const mixedCase = [{ v: "b" }, { v: "A" }];
    expect(
      sortRows(
        mixedCase,
        [{ id: "v", field: "v", sortFn: "textCaseSensitive" }],
        [{ id: "v", desc: false }],
        locale
      ).map((row) => row.v)
    ).to.deep.equal(["A", "b"]);
    expect(
      sortRows(
        [{ v: "item10" }, { v: "item2" }],
        [{ id: "v", field: "v", sortFn: "alphanumericCaseSensitive" }],
        [{ id: "v", desc: false }],
        locale
      ).map((row) => row.v)
    ).to.deep.equal(["item2", "item10"]);

    expect(
      sortRows(
        [{ v: 1 }, { v: 3 }],
        [
          {
            id: "v",
            field: "v",
            comparator: (left, right) => Number(right) - Number(left),
          },
        ],
        [{ id: "v", desc: false }],
        locale
      ).map((row) => row.v)
    ).to.deep.equal([3, 1]);

    // Non-parsable datetimes fall through to the collator rather than producing NaN ordering.
    expect(
      sortRows(
        [{ v: "zeta" }, { v: "alpha" }],
        [{ id: "v", field: "v", sortFn: "datetime" }],
        [{ id: "v", desc: false }],
        locale
      ).map((row) => row.v)
    ).to.deep.equal(["alpha", "zeta"]);
  });

  it("computes every named aggregation and its empty-input fallbacks", () => {
    const numbers = [1, 2, 3, 4];
    const asRows = numbers.map((value) => ({ value }));
    expect(aggregateValues("count", asRows, numbers)).to.equal(4);
    expect(aggregateValues("sum", asRows, numbers)).to.equal(10);
    expect(aggregateValues("min", asRows, numbers)).to.equal(1);
    expect(aggregateValues("max", asRows, numbers)).to.equal(4);
    expect(aggregateValues("mean", asRows, numbers)).to.equal(2.5);
    expect(aggregateValues("median", asRows, numbers)).to.equal(2.5);
    expect(aggregateValues("median", asRows.slice(0, 3), [1, 2, 3])).to.equal(
      2
    );
    expect(aggregateValues("extent", asRows, numbers)).to.deep.equal([1, 4]);
    expect(aggregateValues("unique", asRows, [1, 1, 2])).to.deep.equal([1, 2]);
    expect(aggregateValues("uniqueCount", asRows, [1, 1, 2])).to.equal(2);
    expect(
      aggregateValues((rows) => rows.length * 2, asRows, numbers)
    ).to.equal(8);

    expect(aggregateValues("sum", [], [])).to.equal(undefined);
    expect(aggregateValues("extent", [], [])).to.deep.equal([]);
    expect(aggregateValues("unique", [], [null, undefined])).to.deep.equal([]);
  });

  it("keeps built-in aggregate results finite for extreme finite inputs", () => {
    const values = [Number.MAX_VALUE, Number.MAX_VALUE];
    const aggregateRows = values.map((value) => ({ value }));

    expect(aggregateValues("sum", aggregateRows, values)).to.equal(undefined);
    expect(aggregateValues("mean", aggregateRows, values)).to.equal(
      Number.MAX_VALUE
    );
    expect(aggregateValues("median", aggregateRows, values)).to.equal(
      Number.MAX_VALUE
    );
    expect(
      aggregateValues("mean", aggregateRows, [
        -Number.MAX_VALUE,
        Number.MAX_VALUE,
      ])
    ).to.equal(0);
    expect(
      aggregateValues("median", aggregateRows, [
        -Number.MAX_VALUE,
        Number.MAX_VALUE,
      ])
    ).to.equal(0);
  });

  it("escapes formulas, delimiters, and quotes when serializing rows", () => {
    const tricky = [
      { text: "=cmd()", other: "a,b", quoted: 'say "hi"', amount: -5 },
    ];
    const cols: DataGridColumn<(typeof tricky)[number]>[] = [
      { field: "text", label: "Text" },
      { field: "other", label: "Other" },
      { field: "quoted", label: "Quoted" },
      { field: "amount", label: "Amount" },
    ];
    expect(rowsAsDelimited(tricky, cols, { includeHeaders: false })).to.equal(
      `'=cmd(),"a,b","say ""hi""",-5`
    );
    expect(
      rowsAsDelimited(tricky, cols, {
        includeHeaders: false,
        escapeFormulas: false,
      })
    ).to.equal(`=cmd(),"a,b","say ""hi""",-5`);
    expect(rowsAsDelimited(tricky, cols, { columnIds: ["other"] })).to.equal(
      'Other\r\n"a,b"'
    );
    expect(
      rowsAsDelimited(tricky, cols, { columnIds: ["amount"], delimiter: "\t" })
    ).to.equal("Amount\r\n-5");
    expect(
      rowsAsDelimited(
        tricky,
        [...cols.slice(0, 1), { field: "other", label: "Other", hidden: true }],
        {}
      )
    ).to.equal(`Text\r\n'=cmd()`);
  });

  it("escapes every unsafe leading character, including whitespace and fullwidth formula sigils", () => {
    // The bare ASCII sigils are only half the attack surface: a spreadsheet strips leading
    // whitespace before parsing, and fullwidth sigils are normalized to their ASCII twins during
    // import -- so both reach the formula parser exactly as `=`/`+`/`-`/`@` would.
    const cols: DataGridColumn<{ v: unknown }>[] = [{ field: "v", label: "V" }];
    const serialize = (v: unknown) =>
      rowsAsDelimited([{ v }], cols, { includeHeaders: false });

    // Prefix-only: none of these contain the delimiter, a quote, CR or LF, so no quoting follows.
    for (const value of ["\tcmd", "＝SUM(A1:A2)", "＋1", "－1+2", "＠cmd"]) {
      expect(serialize(value), `leading ${JSON.stringify(value)}`).to.equal(
        `'${value}`
      );
    }
    // A leading CR/LF is guarded first, then the field still needs quoting because it now
    // contains a bare CR/LF.
    expect(serialize("\rcmd")).to.equal('"\'\rcmd"');
    expect(serialize("\ncmd")).to.equal('"\'\ncmd"');

    // Opting out still opts out, and a real number column is still never text-prefixed.
    expect(
      rowsAsDelimited([{ v: "＝SUM(A1:A2)" }], cols, {
        includeHeaders: false,
        escapeFormulas: false,
      })
    ).to.equal("＝SUM(A1:A2)");
    expect(serialize(-5)).to.equal("-5");
  });

  it('applies one formula policy across delimiters without splitting numeric cells', () => {
    const values = [{ v: -5 }, { v: Number.NEGATIVE_INFINITY }];
    const columns: DataGridColumn<(typeof values)[number]>[] = [{ field: 'v', label: 'Value' }];
    expect(rowsAsDelimited(values, columns, { delimiter: ';' })).to.equal("Value\r\n-5\r\n'-Infinity");
    expect(rowsAsDelimited(values, columns, { delimiter: '-' })).to.equal('Value\r\n"-5"\r\n"\'-Infinity"');
    expect(rowsAsDelimited(values, columns, { delimiter: ';', escapeFormulas: false })).to.equal('Value\r\n-5\r\n-Infinity');
    expect(rowsAsDelimited(values, columns, { delimiter: '' })).to.equal(rowsAsDelimited(values, columns));
  });
});

it("treats date-only range bounds and date-only cells as calendar days in the local time zone", () => {
  interface Created {
    id: number;
    created: Date | string;
  }
  const byCreated: DataGridColumn<Created> = {
    id: "created",
    field: "created",
    filterType: "date-range",
  };
  const created: Created[] = [
    { id: 1, created: new Date(2026, 0, 1, 23, 30) },
    { id: 2, created: new Date(2026, 0, 2, 0, 15) },
    { id: 3, created: new Date(2026, 0, 2, 23, 45) },
    { id: 4, created: "2026-01-02" },
    { id: 5, created: new Date(2026, 0, 3, 0, 5) },
  ];
  expect(
    filterRows(created, [byCreated], [{ id: "created", value: ["2026-01-02", "2026-01-02"] }], "en").map(
      (row) => row.id
    )
  ).to.deep.equal([2, 3, 4]);
  expect(
    filterRows(created, [byCreated], [{ id: "created", value: ["2026-01-02", undefined] }], "en").map(
      (row) => row.id
    )
  ).to.deep.equal([2, 3, 4, 5]);
});

describe("data-grid processing boundaries", () => {
  interface Dated {
    id: number;
    day: string;
  }
  const byDay: DataGridColumn<Dated> = { id: "day", field: "day", filterType: "date-range" };

  it("never places an impossible calendar day inside an unrelated date range", () => {
    const days: Dated[] = [{ id: 1, day: "2024-02-31" }, { id: 2, day: "2030-06-15" }];
    const filter = [{ id: "day", value: ["2030-01-01", "2030-12-31"] }];
    expect(filterRows(days, [byDay], filter, "en").map((row) => row.id)).to.deep.equal([2]);
    expect(matchesFilter(days[0]!, byDay, ["2030-01-01", "2030-12-31"], "en")).to.equal(false);
  });

  it("ignores a filter that names no column", () => {
    expect(filterRows(rows, columns, [{ id: "missing", value: "x" }], "en").map((row) => row.id)).to.deep.equal([1, 2, 3]);
  });

  it("reduces values that are all zero to zero without rescaling", () => {
    const zeros = [0, 0, 0];
    const asRows = zeros.map((value) => ({ value }));
    expect(aggregateValues("sum", asRows, zeros)).to.equal(0);
    expect(aggregateValues("mean", asRows, zeros)).to.equal(0);
  });
});

it("excludes non-finite numeric timestamps from a date-range filter", () => {
  const column: DataGridColumn<{ at: unknown }> = { field: "at", filterType: "date-range" };
  const day = new Date(2024, 0, 15, 12).getTime();
  const range = ["2024-01-01", "2024-01-31"];
  expect(matchesFilter({ at: day }, column, range, "en")).to.equal(true);
  expect(matchesFilter({ at: Number.POSITIVE_INFINITY }, column, range, "en")).to.equal(false);
  expect(matchesFilter({ at: Number.NaN }, column, range, "en")).to.equal(false);
});

it("falls back to the column id for an unlabeled CSV header", () => {
  const csv = rowsAsDelimited(
    [{ code: "a1", size: 2 }],
    [{ field: "code" }, { id: "size-col", field: "size", label: "Size" }],
  );
  expect(csv.split(/\r?\n/u)[0]).to.equal("code,Size");
});

it('escapes formula-leading CSV and TSV column headers unless escapeFormulas is false', () => {
  const formulaCols: DataGridColumn<{ formula: string; amount: number }>[] = [
    { field: 'formula', label: '=SUM(A1:A2)' },
    { field: 'amount', label: '+cmd|calc' },
  ];
  const sample = [{ formula: '@cell', amount: -12.5 }];
  const csv = rowsAsDelimited(sample, formulaCols);
  expect(csv.split('\r\n')).to.deep.equal([
    "'=SUM(A1:A2),'+cmd|calc",
    "'@cell,-12.5",
  ]);
  const tsv = rowsAsDelimited(sample, formulaCols, { delimiter: '\t', decimal: ',' });
  expect(tsv.split('\r\n')).to.deep.equal([
    "'=SUM(A1:A2)\t'+cmd|calc",
    "'@cell\t-12,5",
  ]);
  const unescaped = rowsAsDelimited(sample, formulaCols, { escapeFormulas: false });
  expect(unescaped.split('\r\n')).to.deep.equal([
    '=SUM(A1:A2),+cmd|calc',
    '@cell,-12.5',
  ]);
});

it('strictly validates numeric values in finiteValue, number-range filters, and aggregates', () => {
  const finiteValue = (processing as unknown as { finiteValue: (value: unknown) => number | undefined }).finiteValue;
  expect(finiteValue(0)).to.equal(0);
  expect(finiteValue(-4.5)).to.equal(-4.5);
  expect(finiteValue(' 42.5 ')).to.equal(42.5);
  for (const nonNumeric of [
    null,
    undefined,
    '',
    '   ',
    true,
    false,
    [],
    [5],
    new Date(1000),
    Symbol('s'),
    Object.create(null),
    Number.NaN,
    Number.POSITIVE_INFINITY,
  ]) {
    expect(finiteValue(nonNumeric)).to.equal(undefined);
  }

  const col: DataGridColumn<{ v: unknown }> = { field: 'v', filterType: 'number-range' };
  const mixed = [
    { v: -20 },
    { v: 0 },
    { v: 15 },
    { v: '50' },
    { v: 200 },
    { v: null },
    { v: '' },
    { v: false },
    { v: true },
    { v: [] },
    { v: new Date(50) },
    { v: Symbol('n') },
    { v: Object.create(null) },
  ];
  expect(filterRows(mixed, [col], [{ id: 'v', value: [10, null] }], 'en').map((r) => r.v)).to.deep.equal([
    15,
    '50',
    200,
  ]);
  expect(filterRows(mixed, [col], [{ id: 'v', value: [null, 100] }], 'en').map((r) => r.v)).to.deep.equal([
    -20,
    0,
    15,
    '50',
  ]);
  expect(matchesFilter({ v: null }, col, [0, 10], 'en')).to.equal(false);
  expect(matchesFilter({ v: false }, col, [0, 10], 'en')).to.equal(false);
  expect(matchesFilter({ v: [] }, col, [0, 10], 'en')).to.equal(false);
  expect(matchesFilter({ v: Symbol('s') }, col, [0, 10], 'en')).to.equal(false);
  expect(matchesFilter({ v: Object.create(null) }, col, [0, 10], 'en')).to.equal(false);

  const values = mixed.map((r) => r.v);
  expect(aggregateValues('sum', mixed, values)).to.be.closeTo(245, 1e-9);
  expect(aggregateValues('min', mixed, values)).to.equal(-20);
  expect(aggregateValues('max', mixed, values)).to.equal(200);
  expect(aggregateValues('extent', mixed, values)).to.deep.equal([-20, 200]);
  expect(aggregateValues('sum', [{ v: false }, { v: null }, { v: [] }], [false, null, []])).to.equal(undefined);
});

it('handles cyclic, huge sparse, hostile-getter, and revoked-proxy arrays in text conversion without throwing', () => {
  const cyclic: unknown[] = ['alpha'];
  cyclic.push(cyclic);
  const sparse = new Array<unknown>(1_000_000);
  sparse[0] = 'first';
  const getterArray: unknown[] = ['ok'];
  Object.defineProperty(getterArray, '1', {
    configurable: true,
    enumerable: true,
    get() {
      throw new Error('hostile index');
    },
  });
  const revoked = Proxy.revocable(['gone'], {});
  revoked.revoke();

  expect(safeText(cyclic)).to.equal('alpha, ');
  expect(safeText(sparse)).to.equal('first');
  expect(safeText(getterArray)).to.equal('ok');
  expect(safeText(revoked.proxy)).to.equal('');

  const trickyRows = [
    { v: cyclic },
    { v: sparse },
    { v: getterArray },
    { v: revoked.proxy },
  ];
  const cols: DataGridColumn<{ v: unknown }>[] = [{ field: 'v', label: 'V' }];
  expect(rowsAsDelimited(trickyRows, cols, { includeHeaders: false }).split('\r\n')).to.deep.equal([
    'alpha ',
    'first',
    'ok',
    '',
  ]);
  expect(searchRows(trickyRows, cols, 'alpha', 'en', null).length).to.equal(1);
  expect(searchRows(trickyRows, cols, 'first', 'en', null).length).to.equal(1);
});

it('ranks invalid Date values as missing according to sortUndefined', () => {
  interface DatedRow {
    id: string;
    at: Date | null;
  }
  const datedRows: DatedRow[] = [
    { id: 'late', at: new Date(Date.UTC(2024, 5, 1)) },
    { id: 'invalid', at: new Date(Number.NaN) },
    { id: 'early', at: new Date(Date.UTC(2024, 0, 1)) },
  ];
  const lastCol: DataGridColumn<DatedRow> = { field: 'at', sortFn: 'datetime', sortUndefined: 'last' };
  const firstCol: DataGridColumn<DatedRow> = { field: 'at', sortFn: 'datetime', sortUndefined: 'first' };

  expect(sortRows(datedRows, [lastCol], [{ id: 'at', desc: false }], 'en').map((r) => r.id)).to.deep.equal([
    'early',
    'late',
    'invalid',
  ]);
  expect(sortRows(datedRows, [lastCol], [{ id: 'at', desc: true }], 'en').map((r) => r.id)).to.deep.equal([
    'late',
    'early',
    'invalid',
  ]);
  expect(sortRows(datedRows, [firstCol], [{ id: 'at', desc: false }], 'en').map((r) => r.id)).to.deep.equal([
    'invalid',
    'early',
    'late',
  ]);
  expect(sortRows(datedRows, [firstCol], [{ id: 'at', desc: true }], 'en').map((r) => r.id)).to.deep.equal([
    'invalid',
    'late',
    'early',
  ]);
});

it('reads path fields of rows that are not objects as missing', () => {
  const read = processing.makePathReader('name');
  expect([read(null), read(3), read({ name: 'Ada' })]).to.deep.equal([undefined, undefined, 'Ada']);
  const mixed = [null, 'x', { name: 'Ada' }] as unknown as Person[];
  expect(searchRows(mixed, [{ field: 'name' }], 'ada', 'en', null)).to.deep.equal([{ name: 'Ada' }]);
});

it('filters and sorts through an index indirection without reordering equal rows', () => {
  const picked = new Uint32Array([2, 0, 1]);
  const twoFilters = [{ id: 'team', value: 'Compiler' }, { id: 'score', value: '7' }];
  expect([...processing.filterRowIndices(rows, picked, columns, twoFilters, 'en')])
    .to.deep.equal([...processing.filterRowIndices(rows, undefined, columns, twoFilters, 'en')]);
  const sort = (indices: Uint32Array | undefined, ...sorting: { id: string; desc: boolean }[]) =>
    [...processing.sortRowIndices(rows, indices, columns, sorting, 'en')];
  expect(sort(picked)).to.deep.equal([2, 0, 1]);
  expect(sort(undefined)).to.deep.equal([0, 1, 2]);
  expect(sort(picked, { id: 'missing', desc: false })).to.deep.equal([2, 0, 1]);
  expect(sort(new Uint32Array([1]), { id: 'name', desc: false })).to.deep.equal([1]);
  expect(sort(picked, { id: 'team', desc: false }, { id: 'score', desc: true })).to.deep.equal([2, 0, 1]);
});

it('sorts long columns the same way as the general comparator, with duplicates, prefixes and accents', () => {
  const names = (text: (index: number) => string) => Array.from({ length: 300 }, (_, index) => ({ name: text(index) }));
  const mostlyUnique = names((index) => `${index < 150 ? 'Item' : 'item'}${index % 150}${index % 4 === 0 ? 'x' : ''}`);
  const accented = names((index) => ['Zoé', 'élan', 'Eli', 'zoe'][index % 4]!);
  for (const [data, sortFn] of [[mostlyUnique], [accented], [accented, 'textCaseSensitive'], [mostlyUnique, 'datetime']] as const) {
    for (const desc of [false, true]) {
      const general: DataGridColumn<{ name: string }>[] = [{ field: 'name', sortFn }, { id: 'none', value: () => 0 }];
      const fast = processing.sortRowIndices(data, undefined, general, [{ id: 'name', desc }], 'en');
      const slow = processing.sortRowIndices(data, undefined, general, [{ id: 'name', desc }, { id: 'none', desc: false }], 'en');
      expect([...fast]).to.deep.equal([...slow]);
    }
  }
});

it('leaves text that is not a number out of numeric aggregates', () => {
  expect(aggregateValues('sum', rows, ['abc', '2', 3])).to.equal(5);
  expect(aggregateValues('median', rows, ['abc'])).to.equal(undefined);
});
