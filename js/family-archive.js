import { auth, db } from './firebase-config.js';
import { memberProfile, isAdmin } from './membership.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js';
import { collection, getDocsFromServer, orderBy, query } from 'https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js';

const host = document.getElementById('archive-entries');
const status = document.getElementById('archive-status');
const type = new URLSearchParams(location.search).get('type');
const types = { minutes: 'Meeting Minutes', album: 'Private Photo', story: 'Family Story' };

function renderEntry(entry) {
    const article = document.createElement('article');
    article.className = 'rounded-2xl border bg-white p-5';
    const category = document.createElement('p');
    category.className = 'text-sm font-semibold text-[#791d35]';
    category.textContent = types[entry.type] || 'Family Archive';
    const title = document.createElement('h2');
    title.className = 'text-xl font-bold mt-2';
    title.textContent = entry.title;
    const description = document.createElement('p');
    description.className = 'mt-3 whitespace-pre-wrap break-words';
    description.textContent = entry.description || '';
    article.append(category, title, description);
    if (/^data:image\/jpeg;base64,[a-z0-9+/=]+$/i.test(entry.photo || '')) {
        const photo = document.createElement('img');
        photo.src = entry.photo;
        photo.alt = entry.title;
        photo.className = 'mt-4 rounded-xl w-full object-contain bg-stone-100';
        article.append(photo);
    }
    return article;
}

onAuthStateChanged(auth, async (user) => {
    host.replaceChildren();
    if (!user) {
        location.replace('login.html');
        return;
    }
    try {
        const [profile, admin] = await Promise.all([memberProfile(user), isAdmin(user)]);
        if (profile?.membershipStatus !== 'approved' && !admin) {
            location.replace('members.html');
            return;
        }
        const rows = await getDocsFromServer(query(collection(db, 'familyArchive'), orderBy('createdAt', 'desc')));
        if (auth.currentUser?.uid !== user.uid) return;
        const entries = rows.docs.map((row) => row.data()).filter((entry) => !type || entry.type === type);
        status.textContent = entries.length ? '' : 'No entries have been added here yet.';
        host.replaceChildren(...entries.map(renderEntry));
    } catch (error) {
        console.error(error);
        status.textContent = 'Unable to load the archives. Please try again.';
    }
});
