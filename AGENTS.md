# Working with Atlas

## Reusing the grid

- Start from the example in README.md and the exported types in src/types.ts. Use the named component and import the stylesheet once. In a React Server Components app, render the grid in a client component.
- Keep data access in a stable Source object. Use memorySource for small arrays and a paged adapter for backend datasets. Forward AbortSignal and return totals over the full filtered result.
- Keep display labels separate from field keys. Use stable IDs and revisions across requests. Make columns editable only when writes are supported. Supply the available source methods explicitly.
- Define domain columns, renderers, views, selection actions and validation in the consuming app. Use a distinct React key when exchanging datasets. Use a per-user, per-schema storage key or omit it for sensitive data.
- Use CSS variables scoped to the table. Check keyboard navigation, horizontal scroll, sticky columns, dense display and narrow layouts.

## Maintaining this repository

- src contains the reusable package. Keep business-specific fields and SQL code out of it. demo contains the Vite playground, and server contains the local SQL Server example.
- Keep edits atomic. Compare revisions in the write transaction, return new versions and surface conflicts. Keep server filter, sorting and update allowlists aligned with the example fields.
- Avoid loading a full remote dataset in the browser. Test distant offsets, out-of-order responses, group scope, selection across pages and filtered exports.
- Run npm test and npm run build after changes. Use npm run check with the seeded local app and installed Chrome. Run npm run test:sql only against the dedicated synthetic database. It exercises real writes.
- Regenerate server/setup.sql with node scripts/setup.mjs after changing server/seed.mjs or server/order.sql. Avoid running setup on an existing database.
- Keep local configuration, logs, browser artifacts, build output and real company data out of commits.
