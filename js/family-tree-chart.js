import { translate } from './family-language.js';
import { safeProfilePhoto } from './profile-photo.js';
import { resetProfileCard, showProfileCard } from './profile-dialog.js?v=20261202-country-optional';
import { displayParentIds, linkedSpouse } from './tree-relationships.js';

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
let allChildren = new Map();
let selected;
let searchMiss = false;

function node(tag, className = '', text = '') {
    const element = document.createElement(tag);
    element.className = className;
    element.textContent = text;
    return element;
}

function portrait(person) {
    const source = safeProfilePhoto(person.photo);
    if (source) {
        const photo = node('img', 'tree-portrait');
        photo.alt = '';
        photo.loading = 'lazy';
        photo.referrerPolicy = 'no-referrer';
        photo.src = source;
        return photo;
    }
    const mark = node('span', 'tree-initials', person.name.split(' ').map((part) => part[0]).join(''));
    mark.setAttribute('aria-hidden', 'true');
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

function earlierGenerations(person) {
    const immediate = person.parentIds.map((id) => byId.get(id));
    const pending = immediate.flatMap((parent) => parent.parentIds);
    const visited = new Set();
    while (pending.length) {
        const id = pending.pop();
        if (visited.has(id)) continue;
        visited.add(id);
        pending.push(...byId.get(id).parentIds);
    }
    return [...visited].map((id) => byId.get(id)).sort((a, b) => a.generation - b.generation);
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
    const open = button('tree-person', '', () => select(person, true));
    open.setAttribute('aria-haspopup', 'dialog');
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

function profileGroup(title, people, together = false) {
    if (!people.length) return null;
    const section = node('section', 'tree-profile-group');
    const list = node('ul', together ? 'tree-profile-pair' : '');
    for (const person of people) {
        const item = node('li');
        if (together && list.childElementCount) item.append(node('span', 'tree-parent-join', '&'));
        item.append(button('', person.name, () => select(person, true)));
        list.append(item);
    }
    section.append(node('h3', '', translate(title)), list);
    return section;
}

function renderProfile(person) {
    const parents = person.parentIds.map((id) => byId.get(id));
    const siblings = new Set(parents.flatMap((parent) => allChildren.get(parent.id)));
    siblings.delete(person);
    const spouse = linkedSpouse(person, byId);
    const parentCouple = parents.length === 2 && linkedSpouse(parents[0], byId)?.id === parents[1].id;
    showProfileCard(person, {
        opener: () => document.getElementById('sample-card-' + person.id)?.querySelector('.tree-person'),
        generation: generationLabel(person.generation),
        relations: [
            profileGroup('treeSpouse', spouse ? [spouse] : []),
            profileGroup(parents.length > 1 ? 'parents' : 'sampleParent', parents, parentCouple),
            profileGroup('sampleSiblings', [...siblings]),
            profileGroup('children', allChildren.get(person.id)),
            profileGroup('sampleEarlierGenerations', earlierGenerations(person))
        ]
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
    allChildren = new Map(family.map((person) => [person.id, []]));
    householdByPerson = new Map();
    const households = [];
    for (const person of family) {
        for (const id of person.parentIds) allChildren.get(id).push(person);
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
