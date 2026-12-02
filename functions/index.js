const { createHash } = require('node:crypto');
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');
const { HttpsError, onCall } = require('firebase-functions/v2/https');

initializeApp();
const db = getFirestore();
const auth = getAuth();
const people = db.collection('treePeople');
const privatePeople = db.collection('treePrivate');
const emailIndex = db.collection('treeEmails');

function emailKey(email) {
    return createHash('sha256').update(email).digest('hex');
}

async function requireAdmin(request) {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in to manage the family tree.');
    const admin = await db.collection('admins').doc(request.auth.uid).get();
    if (!admin.exists) throw new HttpsError('permission-denied', 'Committee administrator access is required.');
}

function field(data, name, max) {
    if (data[name] == null) return '';
    if (typeof data[name] !== 'string' || data[name].trim().length > max) {
        throw new HttpsError('invalid-argument', 'Check the length of ' + name + '.');
    }
    return data[name].trim();
}

function validId(id) {
    return typeof id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(id);
}

async function lookupEmail(email) {
    if (!email) return { uid: null, state: 'no-email' };
    try {
        const user = await auth.getUserByEmail(email);
        if (user.disabled) return { uid: null, state: 'disabled' };
        return user.emailVerified ? { uid: user.uid, state: 'linked' } : { uid: null, state: 'unverified' };
    } catch (error) {
        if (error.code === 'auth/user-not-found') return { uid: null, state: 'waiting' };
        throw error;
    }
}

exports.saveTreePerson = onCall(async (request) => {
    await requireAdmin(request);
    const data = request.data || {};
    const id = data.id;
    const name = field(data, 'name', 120);
    const nameMl = field(data, 'nameMl', 120);
    const branch = field(data, 'branch', 100);
    const email = field(data, 'email', 254).toLowerCase();
    const generation = data.generation;
    const parentIds = data.parentIds;
    if (!name || !branch || !Number.isInteger(generation) || generation < 1 || generation > 12 ||
        (id && !validId(id)) ||
        (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) ||
        !Array.isArray(parentIds) || parentIds.length > 2 || !parentIds.every(validId) ||
        new Set(parentIds).size !== parentIds.length || parentIds.includes(id)) {
        throw new HttpsError('invalid-argument', 'Check the name, branch, generation, email, and parents.');
    }

    const person = id ? people.doc(id) : people.doc();
    const privatePerson = privatePeople.doc(person.id);

    await db.runTransaction(async (transaction) => {
        const [current, privateRecord] = await transaction.getAll(person, privatePerson);
        if (id && !current.exists) throw new HttpsError('not-found', 'This person was removed. Reload the tree.');
        const oldEmail = privateRecord.get('email') || '';
        const newIndex = email ? emailIndex.doc(emailKey(email)) : null;
        const oldIndex = oldEmail && oldEmail !== email ? emailIndex.doc(emailKey(oldEmail)) : null;
        const parentRecords = parentIds.length ? await transaction.getAll(...parentIds.map((parent) => people.doc(parent))) : [];
        if (parentRecords.some((record) => !record.exists || record.get('generation') !== generation - 1)) {
            throw new HttpsError('failed-precondition', 'Each parent must be in the generation immediately before this person.');
        }
        if (current.exists && current.get('generation') !== generation) {
            const children = await transaction.get(people.where('parentIds', 'array-contains', person.id));
            if (children.docs.some((child) => child.get('generation') !== generation + 1)) {
                throw new HttpsError('failed-precondition', 'Update or remove this person’s links to their children before changing generation.');
            }
        }
        const existingIndex = newIndex ? await transaction.get(newIndex) : null;
        const previousIndex = oldIndex ? await transaction.get(oldIndex) : null;
        if (existingIndex?.exists && existingIndex.get('personId') !== person.id) {
            throw new HttpsError('already-exists', 'That email is already assigned to another person in the tree.');
        }

        const account = await lookupEmail(email);
        transaction.set(person, { name, nameMl, branch, generation, parentIds, accountUid: account.uid });
        transaction.set(privatePerson, { email, linkState: account.state });
        if (newIndex) transaction.set(newIndex, { personId: person.id });
        if (previousIndex?.get('personId') === person.id) transaction.delete(oldIndex);
    });
    return { id: person.id };
});

exports.removeTreePerson = onCall(async (request) => {
    await requireAdmin(request);
    const id = request.data?.id;
    if (!validId(id)) throw new HttpsError('invalid-argument', 'Select a person to remove.');
    const person = people.doc(id);
    const privatePerson = privatePeople.doc(id);
    await db.runTransaction(async (transaction) => {
        const [current, privateRecord] = await transaction.getAll(person, privatePerson);
        if (!current.exists) return;
        const children = await transaction.get(people.where('parentIds', 'array-contains', id).limit(1));
        if (!children.empty) throw new HttpsError('failed-precondition', 'Remove or reassign this person’s links to their children first.');
        const email = privateRecord.get('email');
        const indexRef = email ? emailIndex.doc(emailKey(email)) : null;
        const index = indexRef ? await transaction.get(indexRef) : null;
        if (index?.get('personId') === id) transaction.delete(indexRef);
        transaction.delete(privatePerson);
        transaction.delete(person);
    });
});

exports.syncMyTreeAccount = onCall(async (request) => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in to link your account.');
    const user = await auth.getUser(request.auth.uid);
    if (!user.emailVerified || !user.email || user.disabled) return { linked: false };
    const email = user.email.toLowerCase();
    const indexRef = emailIndex.doc(emailKey(email));
    return db.runTransaction(async (transaction) => {
        const index = await transaction.get(indexRef);
        const id = index.get('personId');
        if (!id) return { linked: false };
        const person = people.doc(id);
        const privatePerson = privatePeople.doc(id);
        const [current, privateRecord] = await transaction.getAll(person, privatePerson);
        if (!current.exists || privateRecord.get('email') !== email) return { linked: false };
        if (current.get('accountUid') !== user.uid) transaction.update(person, { accountUid: user.uid });
        if (privateRecord.get('linkState') !== 'linked') transaction.update(privatePerson, { linkState: 'linked' });
        return { linked: true };
    });
});

