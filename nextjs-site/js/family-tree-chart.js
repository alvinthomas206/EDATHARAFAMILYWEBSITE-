import { treeRelationshipFinder } from './tree-relationship-finder.js';
import { translate } from './family-language.js';
import { safeProfilePhoto } from './profile-photo.js';
import { resetProfileCard, showProfileCard } from './profile-dialog.js?v=20261202-profile-back';
import { displayParentIds, linkedSpouse } from './tree-relationships.js';
import { profileFamily, renderProfileFamily } from './profile-family.js?v=20261202-profile-back';

const chart = document.getElementById('sample-chart');
const viewport = document.getElementById('sample-viewport');
const search = document.getElementById('sample-search');
const message = document.getElementById('sample-message');
const scrollHint = document.getElementById('sample-scroll-hint');
const content = document.getElementById('tree-content');
const options = document.getElementById('sample-names');
const collapsed = new Set();
let family = [];
let roots = [];
let byId = new Map();
let householdByPerson = new Map();
let selected;
let searchMiss = false;
const finder = treeRelationshipFinder(render);

function node(tag, className = '', text = '') {
    const element = document.createElement(tag);
    element.className = className;
    element.textContent = text;
    return element;
}

function portrait(person) {
    const mark = node('span', 'tree-initials', person.name.split(' ').map((part) => part[0]).join(''));
    mark.setAttribute('aria-hidden', 'true');
    const source = safeProfilePhoto(person.photo);
    if (source) {
        const photo = node('img', 'tree-portrait');
        photo.alt = '';
        photo.loading = 'lazy';
        photo.referrerPolicy = 'no-referrer';
        photo.addEventListener('error', () => photo.replaceWith(mark), { once: true });
        photo.src = source;
        return photo;
    }
    return mark;
}

function button(className, label, action) {
    const element = node('button', className, label);
    element.type = 'button';
    element.addEventListener('click', action);
    return element;
}

function householdAncestors(person) {
    const path = [];
    let household = householdByPerson.get(person.id);
    while (household.parent) {
        household = household.parent;
        path.push(household.id);
    }
    return path;
}

function generationLabel(generation) {
    return generation <= 4 ? translate('sampleGeneration' + generation) : translate('treeGeneration') + ' ' + generation;
}

function centerCard(id, focus = false) {
    const card = document.getElementById('sample-card-' + id);
    if (!card) return;
    const bounds = viewport.getBoundingClientRect();
    const entry = card.getBoundingClientRect();
    viewport.scrollLeft += entry.left + entry.width / 2 - bounds.left - bounds.width / 2;
    if (focus) card.querySelector('.tree-person').focus({ preventScroll: true });
}

function select(person, openProfile = false) {
    for (const id of householdAncestors(person)) collapsed.delete(id);
    selected = person;
    searchMiss = false;
    render();
    centerCard(person.id, !openProfile);
    if (openProfile) renderProfile(person);
}

function toggleBranch(household) {
    if (!collapsed.delete(household.id)) {
        collapsed.add(household.id);
        if (householdAncestors(selected).includes(household.id)) selected = household.people[0];
    }
    render();
    centerCard(household.people[0].id);
    document.getElementById('tree-branch-' + household.id)?.focus({ preventScroll: true });
}

function personCard(person) {
    const card = node('div', 'tree-card');
    card.id = 'sample-card-' + person.id;
    card.dataset.generation = person.generation;
    card.dataset.selected = person.id === selected.id;
    const open = button('tree-person', '', () => {
        if (!finder.choose(person)) select(person, true);
    });
    if (finder.isPicking()) {
        open.setAttribute('aria-label', translate('relationSelect') + ' ' + person.name);
        card.dataset.picking = 'true';
    } else {
        open.setAttribute('aria-haspopup', 'dialog');
    }
    open.append(portrait(person), node('strong', '', person.name), node('small', '', generationLabel(person.generation)));
    card.append(open);
    return card;
}

function renderLevel(households) {
    const list = node('ul', 'tree-level');
    for (const household of households) {
        const item = node('li', 'tree-node');
        const row = node('div', household.people.length === 2 ? 'tree-household tree-couple' : 'tree-household');
        row.append(...household.people.map(personCard));
        if (household.people.length === 2) {
            const bond = node('span', 'tree-marriage', '♥');
            bond.setAttribute('role', 'img');
            bond.setAttribute('aria-label', translate('treeSpouse'));
            row.append(bond);
        }
        item.append(row);

        if (household.children.length) {
            const show = !collapsed.has(household.id);
            const action = button('tree-branch-toggle', translate(show ? 'sampleHideBranch' : 'sampleShowBranch'), () => toggleBranch(household));
            action.id = 'tree-branch-' + household.id;
            action.setAttribute('aria-expanded', String(show));
            action.setAttribute('aria-label', translate(show ? 'sampleHideBranch' : 'sampleShowBranch') + ' · ' + household.people.map((person) => person.name).join(' & '));
            item.append(action);
            if (show) item.append(renderLevel(household.children));
        }
        list.append(item);
    }
    return list;
}

function renderProfile(person, returnTo) {
    showProfileCard(person, {
        opener: () => document.getElementById('sample-card-' + person.id)?.querySelector('.tree-person'),
        generation: generationLabel(person.generation),
        back: Boolean(returnTo),
        returnTo,
        relations: renderProfileFamily(profileFamily(person, byId), (relative, trigger) => renderProfile(relative, trigger))
    });
}

function render() {
    if (!selected) return;
    chart.replaceChildren(renderLevel(roots));
    search.placeholder = translate('sampleFind');
    message.textContent = searchMiss ? translate('sampleNoMatch') : '';
    updateScrollHint();
}

function updateScrollHint() {
    scrollHint.hidden = viewport.scrollWidth <= viewport.clientWidth;
}

export function setTreeRecords(records, { preserve = false } = {}) {
    const previousSelection = selected?.id;
    const data = new Map(records.map((person) => [person.id, person]));
    family = records.map((person) => {
        const parentIds = displayParentIds(person, data);
        return { ...person, parentIds, parent: parentIds[0] || '' };
    }).sort((a, b) => a.generation - b.generation || a.name.localeCompare(b.name));
    byId = new Map(family.map((person) => [person.id, person]));
    householdByPerson = new Map();
    const households = [];
    for (const person of family) {
        if (householdByPerson.has(person.id)) continue;
        const spouse = linkedSpouse(person, byId);
        const people = spouse ? [person, spouse] : [person];
        const household = { id: person.id, people, children: [] };
        households.push(household);
        for (const relative of people) householdByPerson.set(relative.id, household);
    }
    for (const household of households) {
        const parentId = household.people.find((person) => person.parent)?.parent;
        const parent = householdByPerson.get(parentId);
        if (parent) {
            household.parent = parent;
            parent.children.push(household);
        }
    }
    roots = households.filter((household) => !household.parent);
    selected = (preserve ? byId.get(previousSelection) : null) || roots[0]?.people[0];
    if (!preserve) {
        resetProfileCard();
        collapsed.clear();
        search.value = '';
        searchMiss = false;
    }
    finder.setPeople(family, preserve);
    options.replaceChildren(...family.map((person) => new Option(person.name, person.name)));
    content.hidden = !selected;
    if (!selected) {
        chart.replaceChildren();
        message.textContent = '';
        return;
    }
    if (!preserve && family.length > 100) {
        for (const household of roots) if (household.children.length) collapsed.add(household.id);
    }
    render();
    if (!preserve) centerCard(selected.id);
}

document.getElementById('sample-search-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const term = search.value.trim().toLocaleLowerCase();
    if (!term) return;
    const match = family.find((person) => person.name.toLocaleLowerCase() === term)
        || family.find((person) => [person.name, person.nameMl].some((name) => name?.toLocaleLowerCase().includes(term)));
    if (match) {
        search.value = match.name;
        select(match, true);
    } else {
        searchMiss = true;
        message.textContent = translate('sampleNoMatch');
    }
});
search.addEventListener('input', () => {
    searchMiss = false;
    message.textContent = '';
});
document.getElementById('sample-expand').addEventListener('click', () => {
    if (!selected) return;
    collapsed.clear();
    render();
    centerCard(selected.id);
});
document.getElementById('sample-collapse').addEventListener('click', () => {
    if (!selected) return;
    collapsed.clear();
    for (const household of new Set(householdByPerson.values())) if (household.children.length) collapsed.add(household.id);
    selected = roots[0].people[0];
    render();
    viewport.scrollLeft = 0;
});
document.addEventListener('familylanguagechange', render);

const layoutObserver = new ResizeObserver(updateScrollHint);
layoutObserver.observe(viewport);
layoutObserver.observe(chart);
