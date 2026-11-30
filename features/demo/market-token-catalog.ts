/**
 * Fictional public market-demo identities, separate from the original fixtures.
 * Photo credits and official source links are retained below. Free Unsplash
 * License: https://unsplash.com/license. No photographer endorsement is implied.
 */
export const MARKET_TOKEN_CATALOG = [
  // Jae Park — https://unsplash.com/photos/7GX5aICb5i4
  {
    name: "Loaf Lord",
    symbol: "LOAF",
    image: "/assets/tokens/market-demo/loaf-lord.webp",
  },
  // Thomas — https://unsplash.com/photos/fLngvWzq3LU
  {
    name: "Quantum Goose",
    symbol: "HONK",
    image: "/assets/tokens/market-demo/quantum-goose.webp",
  },
  // Alvan Nee — https://unsplash.com/photos/5nzfrMJw3Tc
  {
    name: "Zoomie CEO",
    symbol: "ZOOM",
    image: "/assets/tokens/market-demo/zoomie-ceo.webp",
  },
  // Tyler Bernat — https://unsplash.com/photos/lL9Gb9AHwUU
  {
    name: "Pocket Chaos",
    symbol: "CHAOS",
    image: "/assets/tokens/market-demo/pocket-chaos.webp",
  },
  // Jack Hamilton — https://unsplash.com/photos/EP_OHkgn1JI
  {
    name: "Frog Council",
    symbol: "RIB",
    image: "/assets/tokens/market-demo/frog-council.webp",
  },
  // Dušan veverkolog — https://unsplash.com/photos/Hc9G7owDs1s
  {
    name: "Alpaca Lunch",
    symbol: "LUNCH",
    image: "/assets/tokens/market-demo/alpaca-lunch.webp",
  },
  // Biel Morro — https://unsplash.com/photos/VOnCYKI8_T4
  {
    name: "Puddle Duck",
    symbol: "PUDDLE",
    image: "/assets/tokens/market-demo/puddle-duck.webp",
  },
  // Danny Rienecker — https://unsplash.com/photos/4m0v6a2SDCo
  {
    name: "Trash Panda",
    symbol: "BIN",
    image: "/assets/tokens/market-demo/trash-panda.webp",
  },
  // Jeremy Mowery — https://unsplash.com/photos/mg3WjYZ5-D8
  {
    name: "Otter Orbit",
    symbol: "OTTR",
    image: "/assets/tokens/market-demo/otter-orbit.webp",
  },
  // Nandhu Kumar — https://unsplash.com/photos/jAMcUbsTvWE
  {
    name: "Goat Mode",
    symbol: "BLEAT",
    image: "/assets/tokens/market-demo/goat-mode.webp",
  },
  // Cornelius Ventures — https://unsplash.com/photos/Ak81Vc-kCf4
  {
    name: "Waddle Squad",
    symbol: "WADDLE",
    image: "/assets/tokens/market-demo/waddle-squad.webp",
  },
  // Jamison Cameron — https://unsplash.com/photos/_UFixhm7TqA
  {
    name: "Banana Clerk",
    symbol: "CLERK",
    image: "/assets/tokens/market-demo/banana-clerk.webp",
  },
] as const satisfies readonly Readonly<{
  name: string;
  symbol: string;
  image: string;
}>[];
