import assert from "node:assert/strict";
import { test } from "node:test";
import { translate } from "../lib/i18n/locale.ts";
import {
  tokenChartHour,
  tokenChartTimeLabel,
} from "../lib/token-chart-data.ts";
import { tokenObservedTimeLabel } from "../lib/token-chart-observations.ts";
import { demoCommentAge } from "../lib/token-discussion-demo.ts";
import { observedTradeAge, tradeAgeLabel } from "../lib/trade-time.ts";

test("relative time localizes a complete phrase and retains timestamps and English defaults", () => {
  const catalog = {
    "Just now": "À l’instant",
    "{count}m ago": "il y a {count} min",
    "{count}h ago": "il y a {count} h",
    "{count}d ago": "il y a {count} j",
  };
  const t = (message, values) => translate(catalog, message, values);
  const comment = Object.freeze({ ageSeconds: 0, createdAt: 1_000 });
  for (const [seconds, expected] of [
    [0, "À l’instant"],
    [60, "il y a 1 min"],
    [7_200, "il y a 2 h"],
    [259_200, "il y a 3 j"],
  ]) {
    assert.equal(tradeAgeLabel(seconds, t, "fr"), expected);
    assert.equal(
      observedTradeAge(1_000, 1_000 + seconds * 1_000, t, "fr"),
      expected,
    );
    assert.equal(
      demoCommentAge(comment, 1_000 + seconds * 1_000, t, "fr"),
      expected,
    );
  }
  assert.equal(comment.createdAt, 1_000);
  assert.equal(tradeAgeLabel(60), "1m ago");
  assert.equal(demoCommentAge(comment, 121_000), "2m ago");
  assert.equal(observedTradeAge(1_000, 999, t, "fr"), undefined);
});

test("observed chart dates follow the selected locale with identical underlying time", () => {
  const seconds = Date.UTC(2026, 9, 24, 16, 5, 9) / 1_000;
  for (const locale of ["en", "de", "es", "pt", "ko", "zh-Hans", "fr"]) {
    const expected = new Intl.DateTimeFormat(locale, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(new Date(seconds * 1_000));
    assert.equal(tokenObservedTimeLabel(seconds, true, locale), expected);
    assert.equal(
      tokenObservedTimeLabel(seconds, false, locale),
      new Intl.DateTimeFormat(locale, {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).format(new Date(seconds * 1_000)),
    );
  }
  assert.notEqual(
    tokenObservedTimeLabel(seconds, true, "en"),
    tokenObservedTimeLabel(seconds, true, "zh-Hans"),
  );
});

test("sample chart hours stay relative and localize their unit labels", () => {
  const t = (message, values) =>
    translate(
      {
        "{hours}h": "{hours}小时",
        "{hours}h {minutes}m": "{hours}小时{minutes}分钟",
        "Hour {hours}": "第 {hours} 小时",
      },
      message,
      values,
    );
  assert.equal(tokenChartHour(101 * 3_600, t), "101小时");
  assert.equal(tokenChartHour(3_900, t), "1:05");
  assert.equal(tokenChartTimeLabel(3_900, t), "1小时5分钟");
  assert.equal(tokenChartTimeLabel(3_600, t), "第 1 小时");
  assert.equal(tokenChartTimeLabel(3_600), "Hour 1");
});
