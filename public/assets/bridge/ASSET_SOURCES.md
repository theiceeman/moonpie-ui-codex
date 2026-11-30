# Bridge network assets

The active carousel asset set uses transparent SVG artwork. Network marks identify their respective networks and remain their owners' trademarks. Preserve their proportions and clear space; do not add tile backgrounds, crop marks into shapes, or redraw them.

## Active SVG set

| File in `networks/` | View box | Source and treatment | Display |
| --- | --- | --- | --- |
| `ethereum.svg` | 1920 x 1920 | Original monochrome black diamond from [Ethereum brand assets](https://ethereum.org/assets/), exact file https://ethereum.org/images/assets/svgs/eth-diamond-black.svg. Its supplied facet opacity is preserved. | Square image slot with `object-fit: contain`; CSS can display white on the dark bridge. |
| `base.svg` | 22 x 22 | Exact existing V1 `public/images/base-logo.svg` from MoonPie interface commit `7603f2832a3887c01ea8241c03c1b116709a7ca3`. This deliberately preserves the existing MoonPie reference's standalone Base mark rather than migrating its brand identity. Its original blue fill is preserved. | Square slot; CSS monochrome treatment makes the original mark white without filling its cutout or adding a background. |
| `arbitrum.svg` | 24 x 24 | Exact [Web3Icons](https://github.com/0xa3k5/web3icons) `packages/core/src/svgs/networks/mono/arbitrum-one.svg`; direct source https://raw.githubusercontent.com/0xa3k5/web3icons/main/packages/core/src/svgs/networks/mono/arbitrum-one.svg. Original white paths preserved. The official Arbitrum brand kit documents a one-color-white variant, but its ZIP download was blocked in this environment. | Square slot. MIT notice retained in `networks/WEB3ICONS_LICENSE`. |
| `bnb.svg` | 96 x 96 | Official [BNB Chain brand guidelines](https://www.bnbchain.org/en/brand-guidelines), exact white symbol https://www.bnbchain.org/images/brand-guidelines/svg/BNB%20Chain_Symbol_White.svg. Original white paths preserved. | Square slot; no tile background. |
| `bitlayer.svg` | 1597.12 x 451.53 | Official [Bitlayer brand kit](https://github.com/bitlayer-org/bitlayer-materials), exact mono-black horizontal lockup `logo/SVG/Asset 2.svg`: https://raw.githubusercontent.com/bitlayer-org/bitlayer-materials/main/logo/SVG/Asset%202.svg. The source artwork and fill are unchanged. | **Wide lockup**, approximately 112 x 32px. Do not squeeze into a square or repeat its text label. CSS monochrome can display white. |
| `assetchain.svg` | 251 x 70 | Original official navigation wordmark from https://assetchain.org/navbarlogo.svg. The supplied wordmark artwork and gradient fills are unchanged. | **Wide lockup**, approximately 112 x 31px. Do not squeeze into a square or repeat its text label. CSS monochrome can display white. |

SVG view boxes were inspected and all six files parsed successfully as XML. None contains script, foreignObject, or external HTTP image references. No network logo was generated, traced, or hand-drawn.

Monochrome presentation is a display treatment requested for the bridge carousel. The source SVG geometry remains intact. Current official brand references: [Arbitrum](https://arbitrum.io/brand-kit), [Base](https://brand.base.org/core-identifiers), [Bitlayer](https://github.com/bitlayer-org/bitlayer-materials/blob/main/README.md). The Base source retained here is the existing V1 mark; the current Base brand kit uses a newer identity.

## MoonPie interface assets

`bridge-emblem.svg` and `secured.svg` are unmodified static SVG exports from the user's [MoonPie Figma Bridge reference](https://www.figma.com/design/Cwj7ttrLTxYytQAd1ZqJ37/Scene-Sample?node-id=31-19954): the GetRWA Icon state and Secured shield slots. They were downloaded from the design-context response and served locally. At the user's explicit request, `features/bridge/bridge-emblem.tsx` adapts the emblem's original SVG paths into separate animation groups so its two arrows exchange places on hover; the path geometry/colors remain identical. The user-requested loading overlay uses one continuous path derived from the two arrows� combined outer contour; it reuses their exterior curves and straight edges without changing the filled artwork. The user also requested its yellow/pink colors for the surrounding ambience. Earlier rejected artwork and raster references remain only in ignored local audit records.

The bridge source/destination matrix is grounded in https://docs.moonpie.fun/moonbridge/supported-networks. It is reference metadata, not a balance scanner or live availability response.

`grain.png` is an original deterministic 256px monochrome noise tile generated locally for the requested grain effect. It is a static repeating background texture; it does not contain a third-party image or logo.

## Detected-asset token marks

`tokens/usdt.svg`, `tokens/usdc.svg`, `tokens/weth.png`, `tokens/wbtc.png` and `tokens/btc.png` are unchanged copies of the pinned MoonPie V1 `public/images/usdt_logo.svg`, `usdc.svg`, `WETH.png`, `WBTC.png` and `BTC.png` at commit `7603f2832a3887c01ea8241c03c1b116709a7ca3`. USDC's existing SVG contains an embedded raster image. These are existing product assets, not newly sourced vector replacements. xRWA reuses V2's existing `public/icons/xRwa.png`. Token marks preserve their natural geometry and color in asset selection; the requested monochrome treatment remains scoped to the network carousel. Demo quantities and token decimals are presentation fixtures, not verified contract configuration.
