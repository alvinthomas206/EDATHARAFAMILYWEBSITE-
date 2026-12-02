export function linkedSpouse(person, people) {
    const spouse = people.get(person.spouseId);
    return spouse && spouse.id !== person.id && spouse.spouseId === person.id &&
        spouse.generation === person.generation ? spouse : null;
}

export function displayParentIds(person, people) {
    const parents = [...new Set(person.parentIds || [])]
        .filter((id) => people.get(id)?.generation === person.generation - 1);
    if (parents.length === 1) {
        const spouse = linkedSpouse(people.get(parents[0]), people);
        if (spouse && spouse.id !== person.id) parents.push(spouse.id);
    }
    return parents;
}
