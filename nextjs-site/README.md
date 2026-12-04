# Edathara Kudumbayogam – Next.js website

This folder contains the Next.js App Router version, with TypeScript and locally compiled Tailwind CSS. It serves all existing page templates plus the dedicated important dates page and retains their URLs and behavior.

## Run locally

Use Node.js 22.18 or newer. Run these commands from this folder.

```sh
npm ci
npm run dev
```

Open [the homepage](http://localhost:3000/) or [the directory](http://localhost:3000/directory). For a production build:

```sh
npm run build
npm start
```

## Where to edit

- `src/app/` and `src/legacy/` contain the Next.js routes and response logic.
- `src/templates/` contains the HTML source for the existing pages. Next.js serves it at the existing URLs. Root CSS files and the scripts in `js/` provide styles and browser features.
- `src/browser/` contains the TypeScript versions of the migrated browser modules. The build compiles these modules to the matching browser script URLs.
- `scripts/prepare-site.mts` compiles Tailwind and generates `public/` and `src/generated/`. Edit the source, then restart the development server or run `npm run prepare:site` to regenerate those files.

## Checks

```sh
npm test
npm run typecheck
npm run build
npx playwright install chromium
npm run test:browser
```

The browser test uses the adjacent `html-site/` folder to compare mobile and desktop layouts, signup fields, and profile navigation. If it is stored elsewhere, set `EDATHARA_HTML_SITE` to its path. Screenshots are saved under `scratch/next-parity/`.

## Backend and hosting

See [the production release checklist](PRODUCTION.md) for the required preview security checks and server-only settings.

This copy uses the original Firebase and Supabase settings in `js/`. Use separate test projects before testing edits, signups, or uploads that should stay out of production. The Firestore rules and Firebase Functions source are available in the original HTML project for backend maintenance.

For a Vercel preview, use the **Next.js** framework preset and `npm run build`. Select this folder as project root if it sits within a larger repository. Deploy to the **Preview** environment while keeping your production branch separate.
