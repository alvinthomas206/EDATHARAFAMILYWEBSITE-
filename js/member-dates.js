import { db } from './firebase-config.js';
import { addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query } from 'https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js';

const form = document.getElementById('family-dates-form');
const calendar = document.getElementById('family-dates-list');
const status = document.getElementById('family-dates-status');
const wishes = document.getElementById('family-date-wishes');
const submit = form.querySelector('button[type="submit"]');
let account = null;
let profile = null;
let dates = [];
let disconnect;

function today() {
    const now = new Date();
    return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part, index) => String(part).padStart(index ? 2 : 4, '0')).join('-');
}

function validDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
    const date = new Date(value + 'T00:00:00Z');
    return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

function renderWishes() {
    const current = today();
    const greetings = [];
    if (validDate(profile?.dob) && profile.dob.slice(5) === current.slice(5)) {
        const name = profile.fullName?.trim() || '';
        greetings.push(name ? `Happy birthday, ${name}!` : 'Happy birthday!');
    }
    for (const { label, date, yearly } of dates) {
        if (validDate(date) && (yearly ? date.slice(5) === current.slice(5) : date === current)) {
            greetings.push(`Warm wishes for ${label}!`);
        }
    }
    const greeting = greetings.join('\n');
    if (wishes.textContent !== greeting) wishes.textContent = greeting;
}

function renderDates(uid) {
    const formatter = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });
    calendar.replaceChildren(...dates.map(({ id, label, date, yearly }) => {
        const row = document.createElement('li');
        row.className = 'flex items-center justify-between gap-3 py-2';
        const info = document.createElement('span');
        info.className = 'min-w-0 break-words text-sm';
        const formatted = validDate(date) ? formatter.format(new Date(date + 'T00:00:00Z')) : date;
        info.textContent = `${label} · ${formatted}${yearly ? ' · Yearly' : ''}`;
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'min-h-11 shrink-0 px-2 text-sm text-maroon underline';
        remove.textContent = 'Remove';
        remove.setAttribute('aria-label', `Remove ${label}`);
        remove.addEventListener('click', async () => {
            if (account !== uid) return;
            remove.disabled = true;
            try {
                await deleteDoc(doc(db, 'members', uid, 'importantDates', id));
            } catch (error) {
                console.error(error);
                if (account === uid) status.textContent = 'Could not remove this date. Please try again.';
                remove.disabled = false;
            }
        });
        row.append(info, remove);
        return row;
    }));
    renderWishes();
}

export function setDateProfile(member) {
    profile = member;
    renderWishes();
}

export function connectDates(uid) {
    disconnect?.();
    account = uid;
    dates = [];
    form.reset();
    submit.disabled = !uid;
    status.textContent = uid ? 'Loading dates…' : '';
    renderDates(uid);
    if (!uid) return;
    const savedDates = query(collection(db, 'members', uid, 'importantDates'), orderBy('date'));
    disconnect = onSnapshot(savedDates, { includeMetadataChanges: true }, (snapshot) => {
        if (account !== uid || snapshot.metadata.fromCache) return;
        dates = snapshot.docs.map((row) => ({ ...row.data(), id: row.id }));
        status.textContent = dates.length ? '' : 'No important dates added yet.';
        renderDates(uid);
    }, (error) => {
        console.error(error);
        if (account === uid) {
            dates = [];
            renderDates(uid);
            status.textContent = 'Could not load important dates.';
        }
    });
}

form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const uid = account;
    if (!uid || submit.disabled) return;
    const input = new FormData(form);
    const label = input.get('label').trim();
    const date = input.get('date');
    if (!label || !validDate(date)) {
        status.textContent = 'Enter an occasion and a valid date.';
        return;
    }
    submit.disabled = true;
    try {
        await addDoc(collection(db, 'members', uid, 'importantDates'), { label, date, yearly: input.has('yearly') });
        if (account === uid) form.reset();
    } catch (error) {
        console.error(error);
        if (account === uid) status.textContent = 'Could not save this date. Please try again.';
    } finally {
        if (account === uid) submit.disabled = false;
    }
});

document.addEventListener('visibilitychange', () => { if (!document.hidden && account) renderWishes(); });
setInterval(() => { if (account && !document.hidden) renderWishes(); }, 60_000);
