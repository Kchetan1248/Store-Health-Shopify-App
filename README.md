# Store Health — Shopify Product Catalog Health Checker

An open-source, embedded Shopify app that audits every product in a store, gives each one a health score, and uses AI to fix what's missing — descriptions, SEO titles and meta descriptions, and image alt text.

Most catalog problems are boring and invisible: a product with no description, images without alt text, an empty SEO title, no product type or vendor. They quietly hurt search ranking, accessibility and conversion. Store Health finds them across the whole catalog and lets a merchant fix them one at a time or in bulk, with every change logged.

## Features

- **Deterministic rule engine** — checks content, images, SEO and attributes without spending any AI tokens ([`rule.service.ts`](app/services/engine/rule.service.ts)).
- **Weighted health score** — each product gets a 0–100 score across five categories; weights are configurable per store ([`scoring.service.ts`](app/services/engine/scoring.service.ts)).
- **AI fixes** — generate descriptions, SEO metadata and alt text from product context. Providers sit behind one interface, with Gemini and OpenAI implementations ([`app/services/ai`](app/services/ai)).
- **Bulk fix** — generate AI recommendations for many products at once and review them before applying.
- **Audit log** — every fix applied from a product page is recorded and shown on the Reports page.
- **Compare** — put two products side by side to see which fields each one is missing.
- **GDPR webhooks** — the mandatory Shopify privacy webhooks are implemented.

## How scoring works

| Category    | Default weight | Examples of checks                                |
|-------------|---------------:|---------------------------------------------------|
| Content     | 25             | Missing or very short description                 |
| Images      | 20             | No images, missing alt text, only one image       |
| SEO         | 20             | Missing SEO title or meta description             |
| Attributes  | 20             | Missing product type, vendor or tags              |
| Store rules | 15             | Merchant-defined custom rules                     |

Each category starts at 100. A `CRITICAL` issue drops it to 0, a `WARNING` subtracts 40 and a `RECOMMENDATION` subtracts 15. The overall score is the weighted sum.

## Tech stack

Remix · TypeScript · Shopify Polaris & App Bridge · Prisma (SQLite by default) · Google Gemini / OpenAI

## Getting started

**Prerequisites:** Node.js 20.19+ or 22.12+, a [Shopify Partner account](https://partners.shopify.com/signup), a development store, and the [Shopify CLI](https://shopify.dev/docs/apps/tools/cli).

```bash
git clone https://github.com/Kchetan1248/Store-Health-Shopify-App.git
cd Store-Health-Shopify-App
npm install
cp .env.example .env          # add your GEMINI_API_KEY
npx prisma db push            # create the local database
npm run dev                   # runs `shopify app dev` and opens the app in your dev store
```

The first time you run `npm run dev`, the CLI asks you to link or create an app in your Partner account and updates `shopify.app.toml` for you.

### Scripts

| Command         | What it does                       |
|-----------------|------------------------------------|
| `npm run dev`   | Start the app with the Shopify CLI |
| `npm test`      | Run unit tests (Vitest)            |
| `npm run lint`  | Lint the codebase                  |
| `npm run build` | Production build                   |
| `npm run deploy`| Push app config to Shopify         |

## Project structure

```
app/
  routes/            Remix routes (embedded admin pages, auth, webhooks)
  services/
    engine/          Rule engine and health scoring
    ai/              AI provider interface + Gemini / OpenAI implementations
    shopify/         Product fetching and normalisation
  types/             Shared TypeScript types
prisma/              Database schema
docs/                Architecture, AI, database and development notes
test/                Unit tests
```

See [`docs/architecture.md`](docs/architecture.md) for the full design.

## Roadmap

- [ ] Write bulk-fix changes to the audit log too
- [ ] Background job queue for full-catalog scans and bulk AI fixes
- [ ] Merchant-defined custom rules in the UI
- [ ] More AI providers (Claude, local models)
- [ ] Integration and end-to-end tests

## Contributing

Issues and pull requests are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE) © Chetan Kadam
