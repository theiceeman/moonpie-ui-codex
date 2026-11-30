import assert from "node:assert/strict";
import { test } from "node:test";
import {
  parseTokenListPage,
  TOKEN_LIST_DEFAULT_PAGE_SIZE,
  TOKEN_LIST_PAGE_SIZES,
  tokenListPagination,
} from "../features/token/token-list-pagination-state.ts";

test("an empty collection keeps one empty page regardless of selected page", () => {
  assert.deepEqual(TOKEN_LIST_PAGE_SIZES, [20, 50, 100]);
  assert.equal(TOKEN_LIST_DEFAULT_PAGE_SIZE, 20);
  for (const size of TOKEN_LIST_PAGE_SIZES) {
    assert.deepEqual(tokenListPagination(0, 9, size), {
      page: 0,
      pageCount: 1,
      start: 0,
      end: 0,
      total: 0,
    });
  }
});

test("page-size changes and a partial last page slice only available rows", () => {
  const rows = Object.freeze(Array.from({ length: 28 }, (_, index) => index));
  const byTwenty = tokenListPagination(rows.length, 2, 20);
  assert.deepEqual(byTwenty, {
    page: 1,
    pageCount: 2,
    start: 20,
    end: 28,
    total: 28,
  });
  assert.deepEqual(
    rows.slice(byTwenty.start, byTwenty.end),
    [20, 21, 22, 23, 24, 25, 26, 27],
  );
  assert.deepEqual(tokenListPagination(rows.length, 2, 50), {
    page: 0,
    pageCount: 1,
    start: 0,
    end: 28,
    total: 28,
  });
  assert.equal(tokenListPagination(21, 1, 20).pageCount, 2);
  assert.equal(tokenListPagination(20, 1, 20).pageCount, 1);
  assert.equal(rows.length, 28);
});

test("list shrink clamps a stale page and growth preserves a valid page", () => {
  assert.deepEqual(tokenListPagination(21, 8, 20), {
    page: 1,
    pageCount: 2,
    start: 20,
    end: 21,
    total: 21,
  });
  assert.equal(tokenListPagination(110, 1, 20).page, 1);
  assert.equal(tokenListPagination(0, 1, 20).page, 0);
  assert.equal(tokenListPagination(55, -5, 20).page, 0);
  assert.equal(tokenListPagination(55, 2.9, 20).page, 2);
});

test("invalid counts and page selections cannot create negative or infinite ranges", () => {
  for (const total of [NaN, Infinity, -Infinity, -1]) {
    assert.deepEqual(tokenListPagination(total, Infinity, 20), {
      page: 0,
      pageCount: 1,
      start: 0,
      end: 0,
      total: 0,
    });
  }
  assert.equal(tokenListPagination(25.9, NaN, 20).total, 25);
  assert.equal(tokenListPagination(25, -Infinity, 20).page, 0);
  const huge = tokenListPagination(Number.MAX_VALUE, Number.MAX_VALUE, 100);
  assert.equal(huge.total, Number.MAX_SAFE_INTEGER);
  for (const value of Object.values(huge)) {
    assert.ok(Number.isSafeInteger(value) && value >= 0);
  }
  assert.ok(huge.start < huge.end && huge.end <= huge.total);
});

test("direct page input is whole, safe, in range, and converted to zero-based", () => {
  assert.equal(parseTokenListPage("1", 3), 0);
  assert.equal(parseTokenListPage("3", 3), 2);
  assert.equal(parseTokenListPage("02", 3), 1);
  for (const value of [
    "",
    " ",
    " 2",
    "2 ",
    "0",
    "4",
    "-1",
    "+1",
    "1.0",
    "1.5",
    "1e0",
    "0x1",
    "1,000",
    "Infinity",
    "NaN",
    "9007199254740992",
  ]) {
    assert.equal(parseTokenListPage(value, 3), undefined, value);
  }
  for (const count of [0, -1, 1.5, NaN, Infinity, Number.MAX_VALUE]) {
    assert.equal(parseTokenListPage("1", count), undefined);
  }
});
