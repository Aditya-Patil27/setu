# Setu

## Build and test

There is no `build` script. Use these instead of `npm run build && npm test`:

```bash
npm run typecheck && npm run lint && npm run format:check
docker compose up -d postgres   # every test suite needs a real Postgres
npm test
```

- `npm run typecheck` runs `tsc --build`. It is the build check.
- Tests never mock the database. They fail if Postgres is not running.
