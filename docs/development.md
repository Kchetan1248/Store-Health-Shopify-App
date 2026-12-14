# Development Workflow & Standards

## Setup

See [Getting started](../README.md#getting-started) in the README. In short:

```bash
npm install
cp .env.example .env
npx prisma db push
npm run dev
```

Run `npm test` for the unit tests in `test/`.

## Architectural Rules
1.  **Immutable Logic:** Do not rewrite working code unnecessarily. Always aim for additive changes.
2.  **Strict Separation of Concerns:**
    *   **UI (React/Polaris):** Only handles rendering and user interaction. No complex business logic.
    *   **Remix Actions/Loaders:** Act as thin controllers. They validate inputs and pass data to Services.
    *   **Services:** Handle core business logic, Shopify API communication, Database interactions, and AI processing.
3.  **Deterministic vs AI:** Do not use AI to check deterministic rules. For example, checking if a description is empty is deterministic. AI should only be used for generation and semantic analysis (e.g., "is the tone right?").
4.  **No Silent Failures:** External API operations (Shopify, AI) must be wrapped in `try/catch` blocks. Errors must be logged appropriately and bubbled up to the UI if relevant.
5.  **Safe Bulk Mutations:** Never execute bulk mutations directly without a confirmation step. All bulk updates must write an `AuditLog`.

## Queue Strategy
Background jobs are crucial. The application must handle webhook processing and AI generation off the main thread.
*   The web server must respond to Shopify webhooks within 5 seconds.
*   Therefore, webhooks merely push a payload to the Queue and return 200 OK.
*   Worker processes consume the Queue asynchronously.

## TypeScript Standards
*   Use strict mode.
*   Avoid `any`. Use `unknown` if the type is truly dynamic, and validate it.
*   Rely on Prisma's generated types for database models.

## Testing Strategy
1.  **Unit Tests:** Vitest covers the deterministic rules and health score math (`test/engine.test.ts`). Add tests there for new rules.
2.  **Integration Tests:** Testing the Prisma database interactions and AI Service layer with mock providers.
3.  **E2E Tests:** Playwright for testing the full Shopify App UI flow.
