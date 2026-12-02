import { legacyPages } from '../generated/pages';
import type { PageFile } from './routes';

export function legacyPage(file: PageFile): Response {
    return new Response(legacyPages[file], {
        headers: { 'Content-Type': 'text/html; charset=utf-8' }
    });
}
