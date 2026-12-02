import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createReadStream, existsSync } from 'node:fs';
import { mkdir, readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, resolve, sep } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, type Page } from 'playwright';
import { pageFiles, routeNames } from '../src/legacy/routes.ts';

const project = process.cwd();
const screenshots = join(project, 'scratch', 'next-parity');
const mime: Record<string, string> = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json'
};

const baseline = createServer(async (request, response) => {
    const { pathname } = new URL(request.url || '/', 'http://localhost');
    const asset = pathname === '/' ? 'index.html' : pathname.slice(1);
    const file = resolve(project, asset);
    try {
        const siteFile = pageFiles.some((page) => page === asset) || /^(?:js|icons|Photos)\/[\w.-]+$/.test(asset)
            || /^[\w-]+\.(?:png|css)$/.test(asset);
        if (!siteFile || !file.startsWith(project + sep) || !(await stat(file)).isFile()) throw new Error('Not found');
        response.setHeader('Content-Type', mime[extname(file)] || 'application/octet-stream');
        createReadStream(file).pipe(response);
    } catch {
        response.writeHead(404).end();
    }
});

async function waitFor(url: string) {
    for (let attempt = 0; attempt < 60; attempt++) {
        try { if ((await fetch(url)).ok) return; } catch { /* Starting up. */ }
        await delay(500);
    }
    throw new Error(`The test server did not start at ${url}.`);
}

async function dimensions(page: Page, selectors: string[]) {
    return page.evaluate((targets) => targets.map((selector) => {
        const node = document.querySelector(selector);
        if (!node) throw new Error(`Missing fixture element ${selector}`);
        const style = getComputedStyle(node);
        const bounds = node.getBoundingClientRect();
        return {
            display: style.display, color: style.color, background: style.backgroundColor,
            fontFamily: style.fontFamily, fontSize: style.fontSize, lineHeight: style.lineHeight,
            width: Math.round(bounds.width), height: Math.round(bounds.height)
        };
    }), selectors);
}

await mkdir(screenshots, { recursive: true });
await new Promise<void>((ready) => baseline.listen(0, '127.0.0.1', ready));
const original = `http://127.0.0.1:${(baseline.address() as AddressInfo).port}`;
const port = Number(process.env.EDATHARA_TEST_PORT || 8780);
const upgraded = `http://127.0.0.1:${port}`;
const next = spawn(process.execPath, [join(project, 'node_modules', 'next', 'dist', 'bin', 'next'), 'start', '--hostname', '127.0.0.1', '--port', String(port)], { stdio: 'inherit' });
const systemChrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || (existsSync(systemChrome) ? systemChrome : undefined) });

try {
    await waitFor(upgraded);
    for (const route of ['/', ...routeNames.map((name) => '/' + name)]) {
        const response = await fetch(upgraded + route);
        assert.equal(response.status, 200, route);
        assert.match(response.headers.get('content-type') || '', /text\/html/);
    }
    assert.equal((await fetch(`${upgraded}/unknown-route`)).status, 404);
    for (const asset of ['js/profile-dialog.js', 'manifest.json', 'service-worker.js', 'styles/login.css', 'logo.png']) {
        const response = await fetch(`${upgraded}/${asset}`);
        assert.equal(response.status, 200, asset);
        assert.doesNotMatch(response.headers.get('content-type') || '', /text\/html/);
    }
    for (const file of pageFiles) {
        const source = await readFile(join(project, file), 'utf8');
        const result = await (await fetch(`${upgraded}/${file}`)).text();
        assert.equal(result.replace(/    <link rel="stylesheet" href="\/styles\/[^\"]+">\n/, ''), source
            .replace(/<script src="https:\/\/cdn\.tailwindcss\.com"><\/script>\r?\n?/, '')
            .replace(/<script>\s*tailwind\.config\s*=\s*[\s\S]*?<\/script>\r?\n?/, ''), file);
    }

    for (const width of [360, 1280]) {
        const paths = [original, upgraded];
        const views = [];
        for (const [index, origin] of paths.entries()) {
            const context = await browser.newContext({ viewport: { width, height: 850 }, serviceWorkers: 'block' });
            await context.route(/https:\/\/(?:identitytoolkit|firestore|securetoken|firebaseinstallations)\.googleapis\.com\//, (route) => route.abort());
            const page = await context.newPage();
            const label = index === 0 ? 'original' : 'next';
            await page.goto(`${origin}/`, { waitUntil: 'domcontentloaded' });
            await page.locator('#family-language').waitFor();
            await page.evaluate(() => document.fonts.ready);
            const homepage = await dimensions(page, ['#navbar', '#nav-brand', '#home h1', '#home a[href="directory.html"]']);
            await page.screenshot({ path: join(screenshots, `${label}-home-${width}.png`), animations: 'disabled' });
            if (width === 360) {
                await page.locator('#mobile-menu-btn').click();
                await page.locator('#mobile-menu a[href="events.html"]').waitFor();
                await page.locator('#mobile-menu-btn').click();
                await page.locator('#family-language').click();
                assert.equal(await page.locator('html').getAttribute('lang'), 'ml');
                await page.locator('#family-language').click();
            }
            await page.goto(`${origin}/login.html?join=1`, { waitUntil: 'domcontentloaded' });
            await page.locator('#signup-fields').waitFor();
            await page.evaluate(() => document.fonts.ready);
            for (const selector of ['#signup-photo', '#fullname', '#name-ml', '#phone', '#address', '#hometown', '#country', '#occupation', '#branch', '#generation', '#blood-group', '#dob', '#marital-status', '#gender', '#about', '#email', '#password']) {
                assert.equal(await page.locator(selector).count(), 1, selector);
            }
            assert.equal(await page.locator('#signup-share-photo').isChecked(), true);
            assert.equal(await page.locator('#signup-share-details').isChecked(), true);
            const signup = await dimensions(page, ['#auth-form', '#fullname', '#branch', '#signup-share-details']);
            await page.screenshot({ path: join(screenshots, `${label}-signup-${width}.png`), animations: 'disabled', fullPage: true });

            await page.addStyleTag({ url: `${origin}/member-profile-card.css` });
            await page.evaluate(async () => {
                const profileModule = '/js/profile-dialog.js';
                const familyModule = '/js/profile-family.js';
                const { showProfileCard } = await import(profileModule);
                const { profileFamily, renderProfileFamily } = await import(familyModule);
                const photo = document.createElement('canvas').toDataURL('image/jpeg');
                const parent = { id: 'parent', name: 'Example Parent', generation: 1, photo };
                const person = { id: 'member', name: 'Example Member', generation: 2, parentIds: ['parent'], branch: 'Edathara',
                    country: 'India', occupation: 'Teacher', dob: '1985-04-02', about: 'Example family profile', photo };
                const rel = new Map([['parent', parent], ['member', person]]);
                showProfileCard(person, {
                    opener: document.getElementById('tab-signup'),
                    relations: renderProfileFamily(profileFamily(person, rel), (relative: typeof parent, trigger: HTMLElement) =>
                        showProfileCard(relative, { back: true, returnTo: trigger }))
                });
            });
            const dialog = page.locator('.member-card-dialog');
            assert.match(await dialog.innerText(), /Example Member/iu);
            assert.match(await dialog.innerText(), /Country\s+India/iu);
            const card = await dimensions(page, ['.member-card-dialog', '.member-card-banner', '.member-card-avatar', '.member-card-panel', '.tree-profile-group button']);
            await page.screenshot({ path: join(screenshots, `${label}-profile-${width}.png`), animations: 'disabled' });
            await dialog.getByRole('button', { name: 'Example Parent' }).click();
            assert.match(await dialog.innerText(), /Example Parent/iu);
            await dialog.getByRole('button', { name: 'Back to previous profile' }).click();
            assert.match(await dialog.innerText(), /Example Member/iu);
            views.push({ homepage, signup, card });
            await context.close();
        }
        assert.deepEqual(views[1], views[0], `Computed layout parity at ${width}px`);
    }
    console.log('All Next.js routes, original markup, phone and desktop navigation, signup fields, and family profile navigation passed.');
} finally {
    await browser.close();
    next.kill();
    baseline.close();
}
