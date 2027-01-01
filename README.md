This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

## Food scanning

The scanner (`/scan`) supports food photos, live barcode scanning and typed barcodes.

- **Barcodes** are looked up in [Open Food Facts](https://world.openfoodfacts.org) (no key needed). If a barcode isn't found, the photo falls back to AI analysis.
- **Photos** are analysed by Gemini. Set `GEMINI_API_KEY` (and optionally `GEMINI_VISION_MODEL`) in `.env.local`.
- Every result gets a best-effort Visceral Impact Score (missing nutrients are estimated and shown as such), the factors driving the score, and healthier swaps when the score is 35 or higher.
- Better-product suggestions prefer products sold in the user's country (from the `x-vercel-ip-country` header or browser language), then fall back to global results.
- Signed-in users can add results to their food log; the Progress page shows daily food scores and trends. Apply `supabase/migrations/007_food_log.sql` first — it also enables row level security on `food_entries`.

Run the unit tests with `npm test`. Modules imported by tests must use explicit `.ts` extensions (Node's type stripping requires them).

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
