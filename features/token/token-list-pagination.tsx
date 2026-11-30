"use client";

import {
  AltArrowDown,
  AltArrowLeft,
  AltArrowRight,
} from "@solar-icons/react-perf/category/arrows/BoldDuotone";
import { useEffect, useId, useState } from "react";
import { useLocale } from "@/components/layout/locale-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ResponsivePanel } from "@/components/ui/responsive-panel";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useMediaQuery } from "@/hooks/use-media-query";
import styles from "./token-list-pagination.module.css";
import {
  parseTokenListPage,
  TOKEN_LIST_PAGE_SIZES,
  type TokenListPageSize,
  tokenListPagination,
} from "./token-list-pagination-state";

/** Token detail prototype; other app lists keep their approved pagination. */
export function TokenListPagination({
  label,
  itemLabel,
  total,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  newItems = 0,
  onShowLatest,
}: {
  label: string;
  itemLabel: string;
  total: number;
  page: number;
  pageSize: TokenListPageSize;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: TokenListPageSize) => void;
  newItems?: number;
  onShowLatest?: () => void;
}) {
  const { t: tr } = useLocale();

  const id = useId();
  const [jump, setJump] = useState("");
  const [optionsOpen, setOptionsOpen] = useState(false);
  const mobile = useMediaQuery("(max-width: 767px)");
  useEffect(() => {
    if (!mobile) setOptionsOpen(false);
  }, [mobile]);
  const range = tokenListPagination(total, page, pageSize);
  const localizedLabel = tr(label);
  const localizedItemLabel =
    itemLabel === "available holders"
      ? tr("available holders")
      : itemLabel === "trades"
        ? tr("trades")
        : tr(itemLabel);
  const newItemsLabel =
    itemLabel === "trades"
      ? tr("{count} new trades", { count: newItems })
      : itemLabel === "available holders"
        ? tr("{count} new holders", { count: newItems })
        : tr("{count} new {items}", {
            count: newItems,
            items: localizedItemLabel,
          });
  const rangeLabel = tr("{start}–{end} of {total} {items}", {
    start: range.total ? range.start + 1 : 0,
    end: range.end,
    total: range.total.toLocaleString("en-US"),
    items: localizedItemLabel,
  });
  const rangeCountLabel = tr("{start}–{end} of {total}", {
    start: range.total ? range.start + 1 : 0,
    end: range.end,
    total: range.total.toLocaleString("en-US"),
  });
  const target = parseTokenListPage(jump, range.pageCount);
  const changePage = (next: number) => {
    setJump("");
    onPageChange(next);
  };
  const rows = (
    <div className={styles.rows}>
      <span id={`${id}-rows`}>{mobile ? tr("Rows per page") : tr("Rows")}</span>
      <Select
        onValueChange={(value) => {
          const size = TOKEN_LIST_PAGE_SIZES.find(
            (item) => String(item) === value,
          );
          if (size === undefined) return;
          setJump("");
          onPageSizeChange(size);
        }}
        value={String(pageSize)}
      >
        <SelectTrigger
          aria-labelledby={`${id}-rows`}
          className={styles.pageSize}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectPopup
          alignItemWithTrigger={false}
          positionerClassName={
            mobile ? styles.sheetSelectPositioner : undefined
          }
        >
          {TOKEN_LIST_PAGE_SIZES.map((size) => (
            <SelectItem
              className={styles.sizeOption}
              key={size}
              value={String(size)}
            >
              {size}
            </SelectItem>
          ))}
        </SelectPopup>
      </Select>
    </div>
  );

  const latest =
    newItems > 0 && onShowLatest ? (
      <Button
        className={styles.latest}
        onClick={() => {
          onShowLatest();
          if (mobile) setOptionsOpen(false);
        }}
        size="sm"
        type="button"
        variant="ghost"
      >
        {newItemsLabel}
      </Button>
    ) : null;
  const controls = (
    <div className={styles.controls}>
      <nav
        aria-label={tr("{value0} pages", { value0: localizedLabel })}
        className={styles.navigation}
      >
        <Button
          aria-label={tr("Previous {value0} page", {
            value0: localizedItemLabel,
          })}
          className={styles.arrow}
          disabled={range.page === 0}
          onClick={() => changePage(range.page - 1)}
          size="icon"
          type="button"
          variant="outline"
        >
          <AltArrowLeft aria-hidden="true" />
        </Button>
        <span aria-live="polite" className={styles.pageStatus}>
          {tr("Page {page} of {pages}", {
            page: range.page + 1,
            pages: range.pageCount,
          })}
        </span>
        <Button
          aria-label={tr("Next {value0} page", { value0: localizedItemLabel })}
          className={styles.arrow}
          disabled={range.page + 1 >= range.pageCount}
          onClick={() => changePage(range.page + 1)}
          size="icon"
          type="button"
          variant="outline"
        >
          <AltArrowRight aria-hidden="true" />
        </Button>
      </nav>
      <form
        className={styles.jump}
        onSubmit={(event) => {
          event.preventDefault();
          if (target !== undefined) {
            changePage(target);
            if (mobile) setOptionsOpen(false);
          }
        }}
      >
        <label htmlFor={`${id}-page`}>{tr("Go to")}</label>
        <Input
          aria-describedby={`${id}-bounds`}
          aria-invalid={Boolean(jump && target === undefined)}
          aria-label={tr("Page number for {value0}", {
            value0: localizedLabel,
          })}
          className={styles.pageInput}
          disabled={range.pageCount === 1}
          id={`${id}-page`}
          inputMode="numeric"
          maxLength={16}
          onChange={(event) => setJump(event.target.value)}
          pattern="[0-9]*"
          placeholder={String(range.page + 1)}
          value={jump}
        />

        <span className="sr-only" id={`${id}-bounds`}>
          {tr("Enter a whole page number from 1 to {pages}.", {
            pages: range.pageCount,
          })}
        </span>
        <Button
          className={styles.go}
          disabled={target === undefined || target === range.page}
          size="sm"
          type="submit"
          variant="secondary"
        >
          {tr("Go")}
        </Button>
      </form>
    </div>
  );

  if (mobile)
    return (
      <section
        aria-label={tr("{value0} pagination", { value0: localizedLabel })}
        className={`${styles.footer} ${styles.compactFooter}`}
      >
        <span className={styles.count}>
          {rangeCountLabel}
          <span className="sr-only"> {localizedItemLabel}</span>
        </span>
        <ResponsivePanel
          onOpenChange={setOptionsOpen}
          open={optionsOpen}
          title={tr("{value0} options", { value0: localizedLabel })}
          trigger={
            <Button
              aria-label={`${tr(
                "{label} options, {rows} rows per page. Page {page} of {pages}.",
                {
                  label: localizedLabel,
                  rows: pageSize,
                  page: range.page + 1,
                  pages: range.pageCount,
                },
              )}${newItems > 0 ? ` ${newItemsLabel}` : ""}`}
              className={styles.optionsTrigger}
              size="sm"
              type="button"
              variant="secondary"
            >
              {tr("{count} rows", { count: pageSize })}
              {newItems > 0 && (
                <i aria-hidden="true" className={styles.newDot} />
              )}
              <AltArrowDown aria-hidden="true" size={16} />
            </Button>
          }
        >
          <div className={styles.sheetOptions}>
            {rows}
            {latest}
            {range.pageCount > 1 && controls}
          </div>
        </ResponsivePanel>
      </section>
    );

  return (
    <section
      aria-label={tr("{value0} pagination", { value0: localizedLabel })}
      className={styles.footer}
    >
      <div className={styles.summary}>
        {rows}
        <span className={styles.count}>{rangeLabel}</span>
        {latest}
      </div>
      {controls}
    </section>
  );
}
