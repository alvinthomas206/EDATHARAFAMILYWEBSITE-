export function memberCountry(profile) {
    if (typeof profile.country === 'string') return profile.country.trim();
    const address = typeof profile.address === 'string' ? profile.address.trim() : '';
    const hometown = typeof profile.hometown === 'string' ? profile.hometown.trim() : '';
    return /\b(?:india|kerala|kottayam)\b[\s,.\d-]*$/i.test(address || hometown) ? 'India' : '';
}
