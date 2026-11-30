# MoonPie Launchpad

MoonPie Launchpad lets people create tokens, explore markets, and trade on Asset Chain and BSC. This repository contains the independent frontend, including wallet flows, market charts, profiles, rewards, and Demo and Testnet experiences. It was separated from the earlier [MoonPie web app](https://github.com/moonpie-org/moonpie-web) so it can develop and release on its own.

## Run locally

Use Node.js 24.20.0 and npm 11.19.0.

```sh
npm ci
npm run dev
```

Open http://localhost:3101. To use Launchpad alongside the other MoonPie apps, start the MoonPie V2 workspace and open http://localhost:3001.

## Check the build

```sh
npm run check
npm run build
```

The tracked `.env.example` lists configuration names. Keep credentials and wallet material in local, ignored files. The source, tests, public assets, and package lockfile are maintained in this repository.
