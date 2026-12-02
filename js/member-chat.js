import { auth, db } from './firebase-config.js';
import { canUseMemberTools, directoryEntry, isAdmin, memberProfile, memberRef } from './membership.js?v=20261202-chat';
import { profilePhoto, safeProfilePhoto } from './profile-photo.js';
import { isProfileCardOpen, resetProfileCard, showProfileCard } from './profile-dialog.js?v=20261202-chat-profile';
import { profileFamily, renderProfileFamily } from './profile-family.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js';
import { addDoc, collection, doc, getDocFromServer, getDocsFromServer, limit, onSnapshot, orderBy, query, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js';

const list = document.getElementById('family-chat-messages');
const status = document.getElementById('family-chat-status');
const retry = document.getElementById('family-chat-retry');
const form = document.getElementById('family-chat-form');
const message = form.elements.message;
const send = form.querySelector('button[type="submit"]');
const chat = collection(db, 'familyChat');
const latest = query(chat, orderBy('createdAt', 'desc'), limit(50));
const timestampFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'short', timeStyle: 'short' });
let account = null;
let disconnect;
let ready = false;
let pending = false;
let authRequest = 0;
let profileRequest = 0;
const avatarRequests = new Map();

async function sharedAvatar(uid, viewer) {
    if (uid === viewer.uid && viewer.photo) return viewer.photo;
    const sources = viewer.fullAccess ? ['memberFamilyListing', 'memberSignupListing'] : ['memberSignupListing'];
    for (const source of sources) {
        try {
            const snapshot = await getDocFromServer(doc(db, 'members', uid, source, 'profile'));
            const photo = safeProfilePhoto(snapshot.data()?.photo);
            if (photo) return photo;
        } catch (error) {
            if (error.code !== 'permission-denied') console.warn('Unable to load a chat avatar', error.code);
        }
    }
    return '';
}

function avatarPhoto(uid, viewer) {
    if (!avatarRequests.has(uid)) avatarRequests.set(uid, sharedAvatar(uid, viewer));
    return avatarRequests.get(uid);
}

async function chatProfile(uid, viewer) {
    if (!uid) return {};
    if (uid === viewer.uid || viewer.admin) {
        try {
            const profile = uid === viewer.uid ? viewer.profile : (await getDocFromServer(memberRef(uid))).data();
            if (profile && profile.membershipStatus !== 'declined') return directoryEntry(profile, true);
        } catch (error) {
            console.warn('Unable to load the full chat profile', error.code);
        }
    }
    const read = async (source) => {
        try { return (await getDocFromServer(doc(db, 'members', uid, source, 'profile'))).data(); }
        catch (error) { return undefined; }
    };
    const [signup, family] = await Promise.all([
        read('memberSignupListing'), viewer.fullAccess ? read('memberFamilyListing') : null
    ]);
    return { ...signup, ...family, photo: family?.photo || signup?.photo || '' };
}

async function openChatProfile(uid, name, opener, relativeId, withinCard = false) {
    const viewer = account;
    const request = ++profileRequest;
    if (!viewer) return;
    if (viewer.fullAccess && !viewer.tree) {
        viewer.tree = getDocsFromServer(collection(db, 'treePeople')).then((snapshot) =>
            new Map(snapshot.docs.map((row) => [row.id, { ...row.data(), id: row.id }]))).catch(() => null);
    }
    const [details, tree] = await Promise.all([chatProfile(uid, viewer), viewer.tree]);
    const person = relativeId ? tree?.get(relativeId)
        : tree && [...tree.values()].find((row) => row.accountUid === uid);
    const groups = person ? profileFamily(person, tree) : [];
    const withPhotos = await Promise.all(groups.map(async (group) => {
        if (!group.portraits) return group;
        const people = await Promise.all(group.people.map(async (relative) => ({ ...relative,
            photo: relative.accountUid ? await avatarPhoto(relative.accountUid, viewer) : ''
        })));
        return { ...group, people };
    }));
    if (account !== viewer || request !== profileRequest || (withinCard && !isProfileCardOpen())) return;
    showProfileCard({ ...details, name: details.fullName || person?.name || name,
        branch: details.branch || person?.branch, generation: details.generation || (person ? `Generation ${person.generation}` : '') }, {
        opener,
        relations: renderProfileFamily(withPhotos, (relative) =>
            void openChatProfile(relative.accountUid, relative.name, opener, relative.id, true))
    });
}

function senderAvatar(uid, name) {
    const avatar = document.createElement('button');
    avatar.type = 'button';
    avatar.className = 'chat-avatar';
    avatar.dataset.profileUid = uid;
    avatar.textContent = name.trim().split(/\s+/).slice(0, 2).map((word) => word[0]).join('').toUpperCase();
    avatar.setAttribute('aria-label', `View profile for ${name}`);
    avatar.setAttribute('aria-haspopup', 'dialog');
    avatar.addEventListener('click', () => {
        const opener = () => avatar.isConnected ? avatar
            : [...list.querySelectorAll('.chat-avatar')].find((button) => button.dataset.profileUid === uid);
        void openChatProfile(uid, name, opener);
    });
    const viewer = account;
    avatarPhoto(uid, viewer).then((photo) => {
        if (!photo || account !== viewer) return;
        const image = document.createElement('img');
        image.alt = '';
        image.referrerPolicy = 'no-referrer';
        image.addEventListener('load', () => {
            if (account === viewer) avatar.replaceChildren(image);
        }, { once: true });
        image.src = photo;
    });
    return avatar;
}

function renderMessages(snapshot) {
    const following = !list.childElementCount || list.scrollHeight - list.scrollTop - list.clientHeight < 56;
    list.replaceChildren(...[...snapshot.docs].reverse().map((row) => {
        const { name, text, uid, createdAt } = row.data({ serverTimestamps: 'estimate' });
        const item = document.createElement('li');
        item.className = 'chat-message';
        const bubble = document.createElement('div');
        bubble.className = 'chat-bubble';
        const heading = document.createElement('p');
        heading.className = 'chat-sender';
        heading.textContent = name + (uid === account.uid ? ' (you)' : '');
        const body = document.createElement('p');
        body.className = 'chat-text';
        body.textContent = text;
        bubble.append(heading, body);
        if (createdAt) {
            const time = document.createElement('time');
            const date = createdAt.toDate();
            time.dateTime = date.toISOString();
            time.className = 'chat-time';
            time.textContent = timestampFormat.format(date);
            bubble.append(time);
        }
        item.append(senderAvatar(uid, name), bubble);
        return item;
    }));
    if (following) list.scrollTop = list.scrollHeight;
}

function listen() {
    disconnect?.();
    disconnect = undefined;
    ready = false;
    send.disabled = true;
    list.replaceChildren();
    avatarRequests.clear();
    status.textContent = '';
    retry.hidden = true;
    list.hidden = form.hidden = !account;
    if (!account) return;
    status.textContent = 'Connecting to family chat…';
    const viewer = account;
    disconnect = onSnapshot(latest, { includeMetadataChanges: true }, (snapshot) => {
        if (account !== viewer) return;
        if (snapshot.metadata.fromCache && !ready) {
            status.textContent = 'Waiting for a connection to family chat…';
            return;
        }
        ready = !snapshot.metadata.fromCache;
        send.disabled = !ready || pending;
        renderMessages(snapshot);
        status.textContent = ready ? (snapshot.empty ? 'No messages yet.' : '') : 'Reconnecting to family chat…';
    }, (error) => {
        console.error(error);
        if (account !== viewer) return;
        list.replaceChildren();
        ready = false;
        send.disabled = true;
        status.textContent = 'Could not open chat.';
        retry.hidden = false;
    });
}

async function openChat(user) {
    const request = ++authRequest;
    account = null;
    resetProfileCard();
    pending = false;
    form.reset();
    listen();
    if (!user) {
        location.replace('login.html?next=chat');
        return;
    }
    status.textContent = 'Checking your membership…';
    try {
        const [profile, admin] = await Promise.all([memberProfile(user), isAdmin(user)]);
        if (request !== authRequest || auth.currentUser?.uid !== user.uid) return;
        if (!canUseMemberTools(user, profile, admin)) {
            status.textContent = 'General family chat is available to registered family members.';
            return;
        }
        account = { uid: user.uid, name: profile?.fullName || 'Family committee', profile, admin, photo: profilePhoto(profile),
            fullAccess: admin || profile?.membershipStatus === 'approved' };
        listen();
    } catch (error) {
        console.error(error);
        if (request !== authRequest) return;
        status.textContent = 'Could not check your membership.';
        retry.hidden = false;
    }
}

onAuthStateChanged(auth, openChat);
retry.addEventListener('click', () => {
    if (account) listen();
    else void openChat(auth.currentUser);
});
form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!account || !ready || pending) return;
    const text = message.value.trim();
    if (!text || text.length > 1000) return;
    const { uid, name } = account;
    pending = true;
    send.disabled = true;
    try {
        await addDoc(chat, { uid, name, text, createdAt: serverTimestamp() });
        if (account?.uid === uid && message.value.trim() === text) message.value = '';
    } catch (error) {
        console.error(error);
        if (account?.uid === uid) status.textContent = 'Message could not be sent. Please try again.';
    } finally {
        if (account?.uid === uid) {
            pending = false;
            send.disabled = !ready;
        }
    }
});
