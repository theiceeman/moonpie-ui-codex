import assert from "node:assert/strict";
import { test } from "node:test";
import { numericFormatter } from "react-number-format";
import { launchClipboardImage } from "../features/create/launch-image-paste.ts";
import {
  bridgeAmountToUnits,
  formatBridgeBalance,
} from "../lib/bridge-amount.ts";
import { launchInitialBuyUnits } from "../lib/launch-demo.ts";
import { tradeAmountFromInputChange } from "../lib/trade-amount-input.ts";
import { MAX_TOKEN_IMAGE_BYTES } from "../lib/validations/token-schema.ts";

const clipboard = (files, { withItems = true, text = false } = {}) => ({
  files,
  items: [
    ...(text
      ? [{ kind: "string", type: "text/plain", getAsFile: () => null }]
      : []),
    ...(withItems
      ? files.map((file) => ({
          kind: "file",
          type: file.type,
          getAsFile: () => file,
        }))
      : []),
  ],
});
const image = (type = "image/png", size = 3) =>
  new File([new Uint8Array(size)], "clipboard-image", { type });

test("editable and reviewed initial-buy grouping retains quantities beyond safe floats and every token-unit digit", () => {
  for (const [raw, grouped] of [
    ["345533434", "345,533,434"],
    [
      "9007199254740993.123456789012345678",
      "9,007,199,254,740,993.123456789012345678",
    ],
    [
      "999999999999999999999999999999.000000000000000001",
      "999,999,999,999,999,999,999,999,999,999.000000000000000001",
    ],
    ["0.000000000000000001", "0.000000000000000001"],
  ]) {
    const shown = numericFormatter(raw, {
      thousandSeparator: ",",
      decimalSeparator: ".",
      allowLeadingZeros: true,
    });
    assert.equal(shown, grouped);
    assert.equal(formatBridgeBalance(raw), grouped);
    assert.equal(shown.replaceAll(",", ""), raw);
    assert.equal(
      launchInitialBuyUnits(shown.replaceAll(",", "")),
      bridgeAmountToUnits(raw, 18),
    );
  }
});
test("typing and grouped decimal paste update exact raw strings while prop/focus/blur presentation never rewrites draft units", () => {
  const typed = "000123456.120000000000000001";
  assert.equal(
    numericFormatter(typed, {
      thousandSeparator: ",",
      allowLeadingZeros: true,
    }).replaceAll(",", ""),
    typed,
  );
  assert.equal(
    tradeAmountFromInputChange(typed, { source: "event", eventType: "change" }),
    typed,
  );
  for (const eventType of ["blur", "focus", undefined])
    assert.equal(
      tradeAmountFromInputChange("123456.12", { source: "event", eventType }),
      undefined,
    );
  assert.equal(
    tradeAmountFromInputChange("123456.12", { source: "prop" }),
    undefined,
  );
  assert.equal(launchInitialBuyUnits("0.0000000000000000001"), undefined);
});
test("clipboard image items populate the same supported file types without duplicating the items/files representation", () => {
  for (const type of [
    "image/jpeg",
    "image/png",
    "image/jpg",
    "image/gif",
    "image/svg+xml",
  ]) {
    const file = image(type);
    const pasted = launchClipboardImage(clipboard([file], { text: true }));
    assert.equal(pasted.kind, "image");
    assert.equal(pasted.file, file);
  }
});
test("file-only clipboard payloads work, while normal text and non-image files are left alone", () => {
  const file = image();
  assert.equal(
    launchClipboardImage(clipboard([file], { withItems: false })).file,
    file,
  );
  for (const value of [
    null,
    clipboard([], { text: true }),
    clipboard([new File(["text"], "notes.txt", { type: "text/plain" })]),
    {
      items: [{ kind: "file", type: "image/png", getAsFile: () => null }],
      files: [],
    },
  ])
    assert.equal(launchClipboardImage(value).kind, "none");
});
test("pasted images obey the existing empty/type/10MB limits and reject multiple images", () => {
  assert.equal(
    launchClipboardImage(clipboard([image("image/png", MAX_TOKEN_IMAGE_BYTES)]))
      .kind,
    "image",
  );
  for (const [file, message] of [
    [image("image/png", 0), "Choose an image that is not empty"],
    [
      image("image/png", MAX_TOKEN_IMAGE_BYTES + 1),
      "Image must be 10 MB or smaller",
    ],
    [image("image/webp"), "Choose a JPG, PNG, SVG, or GIF image"],
  ])
    assert.deepEqual(launchClipboardImage(clipboard([file])), {
      kind: "invalid",
      message,
    });
  assert.deepEqual(launchClipboardImage(clipboard([image(), image()])), {
    kind: "invalid",
    message: "Paste one image at a time.",
  });
});
