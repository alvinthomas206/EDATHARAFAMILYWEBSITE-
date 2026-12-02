import { db } from './firebase-config.js';
import { safeProfilePhoto } from './profile-photo.js';
import { addDoc, collection, doc, getDocFromServer, limit, onSnapshot, orderBy, query, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js';

const panel = document.getElementById('family-chat');
const list = document.getElementById('family-chat-messages');
const status = document.getElementById('family-chat-status');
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
const avatarRequests = new Map();

function senderAvatar(uid, name) {
    const avatar = document.createElement('span');
    avatar.className = 'grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-full bg-amber-100 text-xs font-bold text-maroon';
    avatar.textContent = name.trim().split(/\s+/).slice(0, 2).map((word) => word[0]).join('').toUpperCase();
    avatar.setAttribute('aria-hidden', 'true');
    if (!avatarRequests.has(uid)) {
        avatarRequests.set(uid, getDocFromServer(doc(db, 'members', uid, 'memberSignupListing', 'profile'))
            .then((snapshot) => safeProfilePhoto(snapshot.data()?.photo)).catch(() => ''));
    }
    const viewer = account;
    avatarRequests.get(uid).then((photo) => {
        if (!photo || account !== viewer || !panel.open) return;
        const image = document.createElement('img');
        image.src = photo;
        image.alt = '';
        image.referrerPolicy = 'no-referrer';
        image.className = 'h-full w-full object-cover';
        image.addEventListener('load', () => avatar.replaceChildren(image), { once: true });
    });
    return avatar;
}

function renderMessages(snapshot) {
    const following = !list.childElementCount || list.scrollHeight - list.scrollTop - list.clientHeight < 56;
    list.replaceChildren(...[...snapshot.docs].reverse().map((row) => {
        const { name, text, uid, createdAt } = row.data({ serverTimestamps: 'estimate' });
        const item = document.createElement('li');
        item.className = 'flex items-start gap-2';
        const bubble = document.createElement('div');
        bubble.className = 'min-w-0 max-w-full rounded-xl border border-gray-100 bg-white px-3 py-2';
        const heading = document.createElement('p');
        heading.className = 'break-words text-xs font-bold text-maroon';
        heading.textContent = name + (uid === account.uid ? ' (you)' : '');
        const body = document.createElement('p');
        body.className = 'whitespace-pre-wrap break-words text-sm text-gray-800';
        body.textContent = text;
        bubble.append(heading, body);
        if (createdAt) {
            const time = document.createElement('time');
            const date = createdAt.toDate();
            time.dateTime = date.toISOString();
            time.className = 'block text-xs text-gray-500';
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
    if (!panel.open || !account) return;
    status.textContent = 'Connecting to family chat…';
    const uid = account.uid;
    disconnect = onSnapshot(latest, { includeMetadataChanges: true }, (snapshot) => {
        if (account?.uid !== uid || !panel.open) return;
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
        if (account?.uid !== uid) return;
        list.replaceChildren();
        ready = false;
        send.disabled = true;
        status.textContent = 'Could not open chat. Close this section and reopen it to retry.';
    });
}

export function setChatAccount(uid, name) {
    const changed = uid !== account?.uid;
    account = uid ? { uid, name } : null;
    if (changed) {
        pending = false;
        form.reset();
        listen();
    }
}

panel.addEventListener('toggle', listen);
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
