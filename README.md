# EcoLoop

EcoLoop is a QR-enabled household waste collection and rewards system. The current foundation includes a React welcome page, an Express API, and a Prisma/PostgreSQL database foundation. Authentication and the collection, QR, scheduling, rewards, and dashboard workflows are not implemented yet.

## Project structure

```text
apps/
  api/                 Express + TypeScript API and database access
  web/                 React + Vite + TypeScript frontend
packages/
  shared-types/        Types shared between applications
prisma/                Prisma schema and future migrations
docs/                  Project documentation
```

Prisma Client is generated into `apps/api/src/generated/prisma`. Generated Prisma files are ignored by Git and can be recreated from the schema.

## Technologies

- React, Vite, and TypeScript for the frontend
- Node.js, Express, and TypeScript for the API
- npm workspaces for the monorepo
- PostgreSQL hosted through Supabase
- Prisma ORM 7 for schema validation and database access
- Supabase Auth is planned, but authentication is not implemented yet

## Requirements

- Node.js 20 or newer
- npm (included with Node.js)

## Install dependencies

From the repository root, run:

```powershell
npm.cmd install
```

## Configure the database connection

Copy `.env.example` to `.env` and replace the placeholder `DATABASE_URL` with your Supabase PostgreSQL connection string. Keep `.env` private; it is ignored by Git. Never paste real credentials into source code or commit them.

## Run the frontend

In one terminal at the repository root:

```powershell
npm.cmd run dev:web
```

Open the local URL printed by Vite, usually `http://localhost:5173`.

## Run the backend

In a second terminal at the repository root:

```powershell
npm.cmd run dev:api
```

The API listens on `http://localhost:3001` by default.

## Check the API health endpoint

With the API running, open `http://localhost:3001/api/health` or run:

```powershell
Invoke-RestMethod http://localhost:3001/api/health
```

## Validate and generate Prisma Client

From the repository root, use the Prisma version locked for this project:

```powershell
npm.cmd exec -- prisma validate
npm.cmd exec -- prisma generate
```

The generated client goes to `apps/api/src/generated/prisma`; run `prisma generate` again after changing the schema. It does not apply database migrations.

## Run the read-only database connection check

With a valid local `DATABASE_URL` configured, run:

```powershell
npm.cmd exec -w apps/api -- tsx src/db/test-connection.ts
```

The check connects to PostgreSQL and runs `SELECT 1`; it does not create or change tables.

## Type-check and build

```powershell
npm.cmd run typecheck
npm.cmd run build
```
