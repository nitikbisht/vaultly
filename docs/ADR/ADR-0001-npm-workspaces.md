# ADR-0001: Use npm workspaces for the monorepo

## Status
Proposed

## Context
Vaultly is a monorepo with web, mobile, API, and shared packages. A package manager with workspace support is needed. pnpm is not installed in this environment (npm 11.20.0 is bundled with Node v26.13.0). Turborepo adds orchestration but is an extra dependency not required at M0.

## Decision
Use npm workspaces (`"workspaces": ["apps/*", "packages/*"]` in the root `package.json`). Run workspace scripts with `npm run -w <package> <task>`.

## Rationale
- No new tooling to install (pnpm unavailable; npm already present)
- Native workspace support in npm 11
- Simple and maintainable; aligns with "prefer simple architecture over unnecessary complexity"
- Turborepo can be adopted later if orchestration complexity grows

## Consequences
- Less built-in task orchestration than Turborepo (acceptable at M0 scale)
- Revisit before M4 if cross-app build pipelines are needed
