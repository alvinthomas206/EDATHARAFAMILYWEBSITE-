const thumbnail = /^data:image\/jpeg;base64,[a-z0-9+/=]+$/i;
const legacyPhoto = /^https:\/\/aswnttslekiedptmnalw\.supabase\.co\/storage\/v1\/object\/public\/members\/[A-Za-z0-9_./%+~@?=&-]+$/;
const firebasePhoto = /^https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/cypher-projects-6cce3\.(?:firebasestorage\.app|appspot\.com)\/o\/[A-Za-z0-9_./%+~@?=&-]+$/;
const storagePhoto = /^https:\/\/storage\.googleapis\.com\/cypher-projects-6cce3\.(?:firebasestorage\.app|appspot\.com)\/[A-Za-z0-9_./%+~@?=&-]+$/;

export function safeProfilePhoto(value) {
    return typeof value === 'string' && (thumbnail.test(value) || legacyPhoto.test(value) ||
        firebasePhoto.test(value) || storagePhoto.test(value)) ? value : '';
}

export function profilePhoto(profile) {
    return safeProfilePhoto(profile?.photoUrl) || safeProfilePhoto(profile?.privatePhoto);
}

export function sharesFamilyPhoto(profile) {
    return profile?.sharePhoto === true || (profile?.sharePhoto === undefined
        && typeof profile?.photoUrl === 'string' && profile.photoUrl.startsWith('https://')
        && !!safeProfilePhoto(profile.photoUrl));
}
