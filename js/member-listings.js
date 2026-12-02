import { db } from './firebase-config.js';
import { directoryEntry } from './membership.js?v=20261202-community';
import { familyListing, signupListing } from './member-sharing.js?v=20261202-community';
import { collection, collectionGroup, getDocsFromServer } from 'https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js';

async function readGroup(name) {
    const snapshot = await getDocsFromServer(collectionGroup(db, name));
    return snapshot.docs.map((record) => ({ ...record.data(), id: record.ref.parent.parent.id }));
}

export async function readMemberListings({ admin = false, fullAccess = false } = {}) {
    if (admin) {
        const snapshot = await getDocsFromServer(collection(db, 'members'));
        return snapshot.docs.flatMap((record) => {
            const profile = record.data();
            if (!profile.fullName?.trim() || profile.membershipStatus === 'declined') return [];
            return [{ ...directoryEntry(profile, true), id: record.id }];
        });
    }
    const [signups, family] = await Promise.all([
        readGroup(signupListing), fullAccess ? readGroup(familyListing) : []
    ]);
    const members = new Map(signups.map((profile) => [profile.id, profile]));
    for (const profile of family.filter((record) => record.fullName)) {
        members.set(profile.id, { ...profile, photo: profile.photo || members.get(profile.id)?.photo || '' });
    }
    return [...members.values()];
}
