# Run the Next.js website

Use Node.js 22.18 or newer and run these commands from the website folder.

```sh
npm ci
npm run build
npm start
```

The production build serves the site on `http://localhost:3000`. Use `npm run dev` for development. After editing one of the original HTML templates or a browser module, run `npm run prepare:site` to regenerate the files used by Next.js.

## Structure

- `src/app/` contains the Next.js App Router handlers for the original website URLs. They prerender complete HTML documents and keep the existing document structure, inline scripts, IDs and navigation in place. The original `.html` URLs still work, including query strings, and `/directory` is also available.
- The root HTML and `js/` files are the unchanged compatibility layer. Browser features stay on their working implementations until their own migration passes parity testing. TypeScript implementations in `src/browser/` take precedence for the corresponding generated browser modules.
- `scripts/prepare-site.mts` produces the typed page documents, local Tailwind CSS and public assets. It reads each page's existing Tailwind theme and uses the same Tailwind version as the old CDN. Generated files in `public/` and `src/generated/` are build outputs.
- Firebase Authentication, Firestore, Supabase paths and sharing rules continue to use the existing configuration. The build requires no service keys and does not change the live database or hosting settings.

## Checks

```sh
npm test
npm run typecheck
npm run test:browser
```

The browser checks start both the original local site and the production Next.js build. They compare the homepage, signup and profile card at 360 px and 1280 px and save screenshots in `scratch/next-parity/`. The checks use example data for the profile card and block writes to the production Firebase endpoints. Use `CHROME_PATH` for a local Chrome executable if the default is unavailable. Run `npm run build` before the browser checks.
