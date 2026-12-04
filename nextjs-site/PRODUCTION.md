# Next.js production release

Use a Vercel preview before promoting this version. The application build does not publish Firestore rules, change Supabase policies, or deploy Firebase Functions.

## Preview configuration

1. Set the Vercel root to this Next.js project and use the Next.js preset with `npm run build`. Use a supported Node.js version that satisfies `package.json`.
2. Add `FIREBASE_WEB_API_KEY` and the Supabase `SUPABASE_STORAGE_SECRET_KEY` in Vercel. Use the same Firebase project and Supabase project already configured in the app. Use an `sb_secret_` key for Supabase and give it only to Vercel. The media API stays closed when its configuration is missing. If the Firebase API key is restricted by browser referrers, create a separate server key restricted to Identity Toolkit.
3. Configure the preview hostname in Firebase Auth if the verification or password-reset flow requires it. Restrict access to the Vercel preview while testing with the existing Firebase and Supabase projects. Use disposable test accounts and assets for writes.

## Check authorization in the preview

- Verify logged-out visitors cannot read private Firestore data and get HTTP 401 from the admin media endpoint. Verify an ordinary signed-in user gets HTTP 403 from the same endpoint.
- Verify member signup, verification, password recovery, directory sharing, chat, tree photo matching, and admin access with real test accounts. Compare the live Firestore rules to the repository's rules under `html-site/`. Any changes to the rules need a backend review for both sites.
- Verify a test administrator can upload an approved gallery image and an announcement attachment, then remove a test gallery image. Uploads accept JPEG, PNG, WebP, and PDF for announcements, up to 4 MB.
- Review Supabase Storage policies for the `members` bucket before promotion. Direct anonymous uploads, updates, and deletes are outside the protection of the Next.js endpoint. Restrict those policies only after checking the original site's admin upload workflow, because it shares this bucket and uses the old browser integration.
- Gallery images and announcement attachments remain public by design. Existing public URLs stay valid. Member-only documents or photos need a separate private bucket and an approved signed-URL migration.
- Reset any administrator password previously shared in chat and revoke old sessions. Keep management credentials outside source code.
- Run `npm audit --omit=dev`, `npm test`, `npm run build`, and `npm run test:browser`. Promote the tested Vercel preview after the backend checks pass. Keep the existing production deployment available for rollback.

See the [Firebase Auth REST reference](https://firebase.google.com/docs/reference/rest/auth/), [Firestore REST and Security Rules](https://firebase.google.com/docs/firestore/use-rest-api), and [Supabase API key guidance](https://supabase.com/docs/guides/getting-started/api-keys).

## Stage the shared backend changes

The stricter Firestore rules are in `backend/firestore.rules`. Validate them in an isolated Firebase project before publishing them to the shared family project. Pair the rules release with a tested Next.js preview and keep the previous rule version available for rollback.

1. In Firebase Auth, create a dedicated contact-only account with a strong random password. Using an authorized Firebase Console session, create `contactWriters/{uid}` using that account's UID. Give the account no admin document and no IAM permissions. Configure `CONTACT_WRITER_EMAIL` and `CONTACT_WRITER_PASSWORD` as server-only variables. Generate a separate random `CONTACT_RATE_SECRET` of at least 32 characters for hashing sender IPs. The endpoint stores a keyed hash and timestamp instead of retaining raw IP addresses in Firestore.
2. Test that contact submissions still appear in the admin dashboard and that repeat submissions are blocked. The server commits both rate records and the message in one Firestore write. The candidate rules deny direct public contact writes. The original HTML form still writes directly, so schedule this cutover only after that site has a compatible path or you have retired it. `CONTACT_ALLOW_LEGACY_DIRECT=true` is a temporary opt-in for testing against the previous rules.
3. Test pending, approved, declined, and administrator accounts. Members must confirm their email to open the family directory, tree, or chat. Pending accounts can still view and edit their own profile and important dates. Run **Refresh account matches** in the tree admin panel after users verify their email. Existing assignments and relationships stay in place. A tree node linked through an unverified legacy match will wait for verified ownership before showing that account's details.
4. The staged `backend/supabase-member-storage.sql` restricts direct browser writes in the shared `members` bucket. Apply it only once the original site no longer needs those writes. Test server uploads and deletes against the same policies before production.
5. Inventory legacy public profile-photo links separately from the public gallery. For restricted photos, copy a verified thumbnail into the member's protected Firestore profile using the existing private-photo workflow and verify the intended sharing settings. Retire the old public object and invalidate any cached copy only after verifying the replacement. Private original files, if retained in Supabase, belong in a private bucket with authorized signed URLs. No automatic move or deletion runs during the Next.js build.
6. Rotate the previously shared administrator password using Firebase Auth, revoke existing refresh tokens, and review recent administrator activity. Enable TOTP MFA for administrators if the chosen Firebase plan and rollout permit it. Complete these steps before real-data pilot access.

To run the local access-control test, start the Firestore emulator with these rules and project ID `demo-edathara-security` on port 8085, then run `npm run test:rules`. The test uses sample documents only. Set `EDATHARA_RULES_PORT` if using another local port. Start a fresh emulator before repeating the test.

The Family Tree relationship finder reads existing parent and spouse links. The staged Firestore rules also permit the optional tree value `kinshipTerms` to preserve any previously saved feminine or masculine words. The editor now uses the existing wording. Records without it use neutral relationship words.

The dedicated important dates page uses the existing private dates and authorized birthday fields, plus a staged `memberSpecialDates` collection group for opted-in dates. Publish the tested Firestore rules before enabling sharing. Recurring shared dates omit the original year, and legacy saved dates remain private.

Birthday wish threads also require the staged rules. Approved members can post one editable wish only on the birthday itself, using India time. Members can read wishes on their own birthday even after they turn off birthday sharing. Test using sample profiles with date-of-birth sharing enabled before releasing the feature.

Family posts, likes and comments require the staged Firestore rules. Photo posts store a resized JPEG inside the member-only Firestore post. This uses the existing project and requires no separate public upload bucket. The browser caps the encoded image at 550,000 characters and loads the feed in pages. Test with approved and pending accounts before release.

## Private meeting minutes attachments

In the existing Supabase project, create a bucket called `family-archive` with Public bucket turned off. Set the file limit to 4 MB and allow PDF, JPEG, PNG, WebP and plain text. Keep browser roles out of this bucket. The Next.js server uses its existing `SUPABASE_STORAGE_SECRET_KEY` and `FIREBASE_WEB_API_KEY` to handle storage and check Firebase permissions. The app rechecks that the bucket is private before allowing an upload.

Publish the Next.js build, then test an approved member and a signed-in guest using a sample PDF. The member can download it from **Family Archives → Meeting Minutes**. The guest should be denied. Existing typed minutes and photos stay available. This feature uses the existing `familyArchive` Firestore document permissions.
