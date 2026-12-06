# Backend code style

Code must be readable by the project owner, who maintains TypeScript code.

- Put each class, method and property decorator on its own line.
- Write method bodies as normal multi-line blocks. Do not compress them into one line.
- Separate class methods with a blank line.
- Use descriptive names for parameters and intermediate values; avoid one-letter names.
- Use named response types for HTTP contracts instead of large inferred anonymous types.
- Split complex conditions and transformations into understandable steps.
- Run `npm run format:check` and the checks appropriate to the change.
- Use Prisma Client for application reads and writes against the existing schema.
  Raw SQL is limited to migration tooling, catalog checks and the documented
  transaction locks in `src/database/transaction-locks.ts`.
- Edit `prisma/schema.prisma`, then generate the client. Do not edit generated code.
- Keep the Prisma baseline immutable once applied. New changes get new migrations.
- Preserve the legacy SQL baseline and triggers. ORM adoption must not silently
  recreate, rename or reset existing database objects.
