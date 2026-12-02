# Edathara website rollout

The website is static HTML and JavaScript. Load it over HTTP, for example with `python -m http.server 8765 --bind 127.0.0.1` from this folder. The live site and the Firebase project have separate deployment steps.

## Prepare Firebase

1. Back up the existing Firestore rules and records. Review and test [firestore.rules](firestore.rules) against a staging project before applying them. If the configured Firebase project serves other applications, merge the site-specific rules into the shared rules and check for existing broad grants. Rules that overlap are evaluated with OR.
2. In the Firebase console, find the existing committee administrator's Authentication UID. Create the Firestore document `admins/<uid>` with a field such as `role: "committee"`. The document's presence grants admin access. Client applications cannot create these documents. Retain or add the website's domain under Firebase Authentication authorized domains.
3. Coordinate the Firestore rule update and website upload. Review existing profiles marked **Needs review** in the admin dashboard. Approving a profile updates its status in `members`. A record manually added by an admin appears to approved relatives after approval.
4. Review existing Supabase media before going live. Old profile photo URLs and photos already in the public gallery may still be reachable through their original URLs. The new profile and archive uploads stay behind Firestore access rules. For older files that should be private, publish approved copies in the private archive and revoke public access to the originals in Supabase or on the website host as appropriate. Retain the public bucket paths needed by the public gallery and public announcements.

## Verify after deployment

- As a visitor, check the homepage, language switch, public gallery, and past reunion page.
- Apply as a test member. Confirm basic directory profiles are available while the request is pending. Check that the family tree, private archives, and RSVP still require approval, then approve the test account and verify access.
- Switch phone and photo sharing on and off. Check from a second approved account. Verify that email, full address, date of birth, marital status, and blood group only appear to approved relatives when the relevant sharing option is enabled.
- Publish a test gathering, submit a household RSVP, and confirm the guest count in the dashboard. Post a draft test archive entry on staging and verify that only administrators and approved family members can view it.
- To begin using the tree, add approved profiles and verified parent–child links in **Family and Events**. That tab also contains suggested corrections and the private archive editor.

Announcement preferences show recent notices inside the member area. Password reset email is handled by Firebase Authentication.

## Firebase family tree

The Family Tree page reads members from the Firestore `treePeople` collection. It displays an empty state until the committee adds people. The editor reads and writes Firestore directly and does not require Cloud Functions.

Publish the updated [Firestore rules](firestore.rules) for the default database before opening the editor. Use **Firestore Database → Rules** in the Firebase Console, or run `firebase deploy --only firestore:rules --project cypher-projects-6cce3` from this folder if your Firebase CLI is signed in with deployment access. If this Firebase project is shared, merge the tree functions and collection rules from `ownsVerifiedEmail` through `treeMetadata` into the deployed rules and retain the existing rules for unrelated apps. The deployed rules must already define `admin()`, `approved()`, and `signedIn()`, and let the administrator read their own `admins/<uid>` record.

In **Admin Dashboard → Family Tree**, add each person first. Then select a parent or a linked couple from the preceding generation. Select a spouse from the same generation to show the couple together and include the children linked to either spouse. The spouse link is visible on both tree profiles. Previously stored relatives remain in Firestore.

An email is kept in an admin-only record. The editor matches it against completed signups, including accounts awaiting approval. The tree uses the photo if the member chose to share it with the tree. Use **Refresh account matches** to fix earlier email associations. Members can also link their accounts by opening the Members Area after verifying their email. When a matching member changes their profile photo, the open tree updates automatically.

## Members directory on the Firebase free plan

Member accounts stay in `members`. The directory reads shared fields from documents inside each member record. Signup profiles can show basic directory fields and an opted-in photo. Approved members can also see details and photos shared with approved relatives. Full member documents remain accessible to their owner and administrators. Approved relatives can read shared contact and personal details when members enable the corresponding options in the Members Area. The family tree reads the matched account’s shared photo, using `photoUrl` first and `privatePhoto` for older uploads.

1. Publish the Firestore rules with `firebase deploy --only firestore:rules --project cypher-projects-6cce3`, or use the Firebase Console. The directory only requires Firestore and Firebase Authentication.
2. Publish the updated website to the existing Vercel project.
3. Under **Admin Dashboard → Member List**, select **Refresh directory from members** once to populate shared fields for existing member records. Signup, edits, and approval keep those fields in sync afterward. If this step stops midway, run it again.
4. Verify that a pending account can browse registered members, and check that an approved account can see opted-in family photos and contact details.

## Chat, wishes, and mobile installation

- In the Members Area, open **General family chat** using two registered accounts. Send a message from one account and confirm it appears on the other. The full-page chat uses the sender’s saved name and an available profile photo shared with the viewer.
- New profiles default to sharing contact, personal, and professional details with approved relatives after approval. A member can turn this off during signup or change individual options in **Edit Profile**. Existing profiles keep their saved choices.
- In **Birthdays and important dates**, a member’s birthday wish uses the month and day of their own profile’s date of birth. Custom dates are private and can repeat yearly or be one-time. Check a date set to today and verify it displays a wish.
- On the live HTTPS site, use the browser’s install option to add **Edathara** to the home screen. Open it and verify it starts at the Members Area. The offline page and app assets are cached. Chat, date records, and member profiles require a connection.
- Run **Refresh directory from members** and **Refresh account matches** after deployment to update older signup records and tree links.
