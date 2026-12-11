// LORE.md, read and parsed when the server, the tools and the tests load (the phone's bundle gets the parsed result
// inlined in place of this file: tools/build.js).
import fs from 'node:fs';
import { parseLore } from './lore-md.js';

export default parseLore(fs.readFileSync(new URL('../../LORE.md', import.meta.url), 'utf8'));
